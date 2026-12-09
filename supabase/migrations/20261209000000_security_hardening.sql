-- NOT YET APPLIED. Paste the whole file into the Supabase SQL editor of project `cabin`
-- (clhonzagmvgpsaawjwsf) and run it there (it runs as `postgres`; the MCP connector cannot run the
-- REVOKEs). Safe to run more than once (idempotent). Requires the four earlier migrations.
-- Tested on a local Postgres 16 Supabase stub (applied twice, then the checks in the agent report).
--
-- Fixes from the 2026-12-09 security audit:
--   1. events: the 120/min cap counted per client-chosen anon_id, so a script rotating anon_id was
--      unlimited. Adds a global ceiling of 600 anonymous (user_id null) events per minute across all
--      anon_ids (live peak: 11/min). Over-limit rows are still dropped silently (client is
--      fire-and-forget). The count uses a new partial index and stops at the ceiling.
--      Both rate-limit triggers now set created_at = now(): it was client-writable, so a
--      backdated created_at skipped every window.
--   2. scores: anonymous inserts were unlimited. Adds 1 per anon_id per 5 s (as for signed-in
--      users) and a global ceiling of 30 anonymous scores per minute (live peak: 2/min). Raises
--      'rate_limited' (P0001) like today; the client shows its normal "couldn't submit" state.
--   3. scores.anon_id was readable by anyone (whole-table public SELECT), so an attacker could
--      take someone's ranked Daily first or send events as them. anon / authenticated now get
--      SELECT on every scores column except anon_id. The leaderboard views (security_invoker)
--      read only granted columns. Adds public.daily_attempt_used(seed_date, anon_id) so the client
--      can still ask "did I use today's Daily?" without reading anon_id (see CLIENT FOLLOW-UP).
--   4. Grants hygiene: step 2 of 20261015000000 (never applied) plus unused write grants on scores,
--      profiles, events, the leaderboard views and open_runs (only touched through its
--      security-definer RPCs). EXECUTE on the trigger functions events_rate_limit() and
--      scores_rate_limit() is revoked from public, anon and authenticated (the advisor flagged them
--      as callable via /rest/v1/rpc; triggers still fire without it).
--   5. 12-month events retention: public.purge_old_events() (step 5 of 20261015000000, never
--      applied), scheduled monthly with pg_cron as job 'purge-old-events' (03:17 UTC on the 1st).
--
-- BY HAND: nothing, if the run prints no NOTICE. If it prints "pg_cron not available", enable
-- pg_cron under Database > Extensions in the dashboard and run this file again. Check the job with
--   select jobname, schedule, command from cron.job;
--
-- CLIENT FOLLOW-UP: src/supabase.js fetchDailyAttemptUsed() filters scores by anon_id for
-- signed-out players. After this migration that request is refused (42501); the function already
-- catches it and returns false, so the local record decides (no crash, but the server check is
-- lost for signed-out players until the client calls rpc('daily_attempt_used', ...) instead).
-- The unique index still refuses a second ranked Daily (the client shows "practice").

-- 1. Events: global anonymous ceiling on top of the per-identity cap. ----------------------------
create index if not exists events_anon_created_idx
  on public.events (created_at) where user_id is null;

create or replace function public.events_rate_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  new.created_at := now(); -- the window counts created_at, so a client may not backdate it
  if new.user_id is not null then
    select count(*) into n from public.events
      where user_id = new.user_id and created_at > now() - interval '1 minute';
  elsif new.anon_id is not null then
    -- Global ceiling first: rotating anon_id must not bypass the cap. Counts at most 600 rows.
    select count(*) into n from (
      select 1 from public.events
        where user_id is null and created_at > now() - interval '1 minute'
        limit 600
    ) g;
    if n >= 600 then return null; end if;
    select count(*) into n from public.events
      where anon_id = new.anon_id and created_at > now() - interval '1 minute';
  else
    return null; -- no client identity: drop
  end if;
  if n >= 120 then return null; end if; -- silently drop; client is fire-and-forget
  return new;
end $$;
revoke all on function public.events_rate_limit() from public, anon, authenticated;
-- (trigger events_rate_limit_trg from 20261015000000 already points at this function)

-- 2. Scores: anonymous limits. -------------------------------------------------------------------
create index if not exists scores_anon_created_idx
  on public.scores (created_at) where user_id is null;

create or replace function public.scores_rate_limit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.created_at := now(); -- the window counts created_at, so a client may not backdate it
  if new.user_id is not null then
    if exists (
      select 1 from public.scores where user_id = new.user_id and created_at > now() - interval '5 seconds'
    ) then
      raise exception 'rate_limited' using errcode = 'P0001';
    end if;
  else
    if new.anon_id is not null and exists (
      select 1 from public.scores
        where user_id is null and anon_id = new.anon_id and created_at > now() - interval '5 seconds'
    ) then
      raise exception 'rate_limited' using errcode = 'P0001';
    end if;
    if (select count(*) from (
          select 1 from public.scores
            where user_id is null and created_at > now() - interval '1 minute'
            limit 30
        ) g) >= 30 then
      raise exception 'rate_limited' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.scores_rate_limit() from public, anon, authenticated;

-- 3. Hide scores.anon_id from the API roles (column privileges). ---------------------------------
revoke select on public.scores from anon, authenticated;
grant select (id, name, wave, kills, created_at, user_id, mode, seed_date)
  on public.scores to anon, authenticated;

create or replace function public.daily_attempt_used(p_seed_date date, p_anon_id text default null)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is not null then exists (
      select 1 from public.scores
        where mode = 'daily' and seed_date = p_seed_date and user_id = auth.uid())
    when p_anon_id is not null then exists (
      select 1 from public.scores
        where mode = 'daily' and seed_date = p_seed_date and user_id is null and anon_id = p_anon_id)
    else false
  end
$$;
revoke all on function public.daily_attempt_used(date, text) from public;
grant execute on function public.daily_attempt_used(date, text) to anon, authenticated;

-- 4. Grants hygiene. -----------------------------------------------------------------------------
revoke insert, update, delete, truncate, references, trigger on public.entitlements from anon, authenticated;
revoke update, delete, truncate, references, trigger on public.scores from anon, authenticated;
revoke delete, truncate, references, trigger on public.profiles from anon, authenticated;
revoke select, update, delete, truncate, references, trigger on public.events from anon, authenticated;
revoke all on public.open_runs from anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on public.leaderboard from anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on public.leaderboard_week from anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on public.leaderboard_daily from anon, authenticated;

-- 5. 12-month events retention, monthly. ---------------------------------------------------------
create or replace function public.purge_old_events()
returns void language sql security definer set search_path = public as $$
  delete from public.events where created_at < now() - interval '12 months';
$$; -- same signature as step 5 of 20261015000000, so this also works if that was run
revoke all on function public.purge_old_events() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    -- cron.schedule with a job name updates the existing job of that name (pg_cron >= 1.4).
    perform cron.schedule('purge-old-events', '17 3 1 * *', 'select public.purge_old_events()');
  else
    raise notice 'pg_cron not available: enable it in Database > Extensions, then run this file again';
  end if;
end $$;
