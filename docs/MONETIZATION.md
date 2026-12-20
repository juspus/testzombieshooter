# Monetization — design & contracts

Status: v1 design, implemented on branch `claude/monetization-supporter-pack`.
Owner decisions still needed are listed in `docs/LAUNCH_CHECKLIST.md`.

## Principles (from SOUL.md — non-negotiable)

- Cosmetics only. Nothing sold affects damage, HP, money, ammo, speed, or
  unlock pacing. If a reviewer can show a paid item changes a gameplay
  number, it's a bug.
- No dark patterns: no timers, no "limited offer", no fake scarcity, no
  interrupting a run (ads: see "Ads"; only on the start and death screens, after a 3-minute grace, never for
  Supporter Pack owners). One calm CTA on the start screen and one line on the death screen. Players who never pay get the full
  game forever.
- Every paid cosmetic has a free sibling earnable by playing. The locker
  shows both side by side; the paid one is a "thanks", not a gate.
- Performance: no new shader programs. Skins swap `color/metalness/
  roughness` on the existing `meshStandardMaterial`s in `Gun.jsx` (same
  material type, same flags => same program). Crosshairs are CSS.

## Revenue model (v1)

**Supporter Pack — one-time €4.99** via Stripe Checkout (hosted page).
Contents (all cosmetic):

| Item | Type | Free sibling (milestone) |
|---|---|---|
| Gold finish (all guns) | weapon skin | Blood-Rust finish — reach wave 10 |
| Obsidian finish | weapon skin | Field-Worn finish — 250 total kills |
| 3 crosshair styles (dot, chevron, circle) + colour picker | HUD | Classic cross + 2 colours — free for all; Green — reach wave 5 |
| ★ Supporter badge on leaderboard + name tint | social | — |
| Knife: ember-glow blade | weapon skin | — |

Later (not in v1, see TODO): daily challenge with its own board, portal
distribution (CrazyGames/Poki rev-share), more skin packs.

## Architecture

```
Browser (React)                         Vercel functions          Supabase
──────────────                          ────────────────          ────────
Locker UI ──POST /api/checkout───────▶ api/checkout.js ──verify JWT──▶ auth
  (Bearer <supabase access_token>)        │ stripe.checkout.sessions.create
  ◀── { url } ── redirect to Stripe ──────┘   metadata: { user_id, sku }
Stripe ──checkout.session.completed──▶ api/stripe-webhook.js ─service role─▶ entitlements (insert)
Locker UI ──select entitlements where user_id = auth.uid() (RLS)───────────▶ entitlements
GET /api/store-config ──▶ { checkoutEnabled: bool, priceLabel: '€4.99' }
```

Return URLs: success `/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
cancel `/?checkout=cancel`. On success the client re-fetches entitlements
(poll up to ~10 s — webhook may lag) and opens the locker.

### Env vars (Vercel project settings — server only, never VITE_*)

| Var | Used by |
|---|---|
| `STRIPE_SECRET_KEY` | checkout, webhook |
| `STRIPE_WEBHOOK_SECRET` | webhook signature verification |
| `SUPABASE_SERVICE_ROLE_KEY` | checkout (JWT verify), webhook (grant) |
| `SUPABASE_URL` | optional; defaults to the project URL in `src/supabase.js` |
| `SUPPORTER_PRICE_CENTS` | optional, default `499` (EUR, inline `price_data`) |

If any of `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` or `SUPABASE_SERVICE_ROLE_KEY` is missing, `/api/store-config` reports
`checkoutEnabled:false` and the locker shows supporter items as
"coming soon" (no broken button).

### Database (Supabase project `cabin`, ref `clhonzagmvgpsaawjwsf`)

```sql
-- existing: profiles(id uuid pk → auth.users, username text), scores(...)
alter table public.profiles
  add column if not exists stats jsonb not null default '{}'::jsonb,       -- { bestWave, totalKills, runs, totalHeadshots, totalKnifeKills }
  add column if not exists cosmetics jsonb not null default '{}'::jsonb;   -- { skin, crosshair, crosshairColor, knifeSkin }
-- NOTE: no `is_supporter` column on profiles — the client can UPDATE its own
-- profile row, so a flag there would be spoofable. Supporter status is derived
-- from `entitlements` (service-role-only writes) via `is_supporter(uuid)`.

create table public.entitlements (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  sku text not null,                       -- 'supporter_pack'
  source text not null default 'stripe',   -- 'stripe' | 'manual'
  stripe_session_id text unique,
  stripe_event_id text unique,             -- idempotency
  amount_cents integer,
  currency text,
  granted_at timestamptz not null default now(),
  unique (user_id, sku)
);
-- RLS: owner can SELECT; no client INSERT/UPDATE/DELETE (service role only)

create table public.events (                -- product analytics, insert-only from clients
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid,                            -- null for anonymous
  anon_id text,                            -- random id in localStorage
  session_id text,                         -- per page load
  name text not null check (char_length(name) <= 64),
  props jsonb not null default '{}'::jsonb,
  client text                              -- 'desktop' | 'mobile'
);
-- RLS: anon + authenticated may INSERT (user_id must be null or auth.uid()); nobody may SELECT via anon key

-- Leaderboard with badge (scores.user_id → auth.users, so no PostgREST join to profiles):
create function public.is_supporter(uid uuid) returns boolean security definer ...;  -- exists() on entitlements
create view public.leaderboard with (security_invoker = true) as
  select s.id, s.name, s.wave, s.kills, s.created_at, public.is_supporter(s.user_id) as is_supporter
  from public.scores s;
```
All of the above is APPLIED to the live project (migration
`supporter_pack_entitlements_events_leaderboard`).

Leaderboard badge: `fetchLeaderboard` selects from the `leaderboard` view
(`id, name, wave, kills, created_at, is_supporter`) instead of `scores`.
Anonymous scores (null user_id) never get a badge.

### Client contracts (so parallel work lines up)

- `src/cosmetics.js` — catalog + pure helpers:
  - `COSMETICS` array of `{ id, kind: 'skin'|'crosshair'|'knifeSkin'|'badge', label, unlock: {type:'free'} | {type:'supporter'} | {type:'milestone', stat:'bestWave'|'totalKills', value}, ...visual params }`
  - `isUnlocked(item, { entitlements, stats })`
  - `applySkinToGunMat(skinId, role, baseColor, metalness, roughness)` → `{ color, metalness, roughness }` (pure, no allocations in render path; precomputed palette maps)
- Store (`store.js`) additions: `cosmetics` (equipped), `setCosmetic(kind, id)`,
  `entitlements: []`, `setEntitlements(list)`, `stats` (lifetime), `recordRunEnd()`.
- `src/supabase.js` additions: `fetchEntitlements()`, `loadProfileExtras()`
  (stats+cosmetics), `saveProfileExtras({stats, cosmetics})`, leaderboard badge.
- `src/analytics.js`: `track(name, props?)` — fire-and-forget, batched,
  never throws, no-ops in vitest. Subscribes to the store for
  `game_start`, `wave_clear`, `death` so `store.js` needs no edits for those.
  Explicit calls from UI: `locker_open`, `supporter_cta_view`,
  `checkout_start`, `checkout_success`, `checkout_cancel`, `cosmetic_equip`.
- `src/components/Screens.jsx`: start-screen view `'locker'`; death screen
  shows "NEW UNLOCK" line when a milestone flips during this run.
- Anonymous players: stats/cosmetics persist in `localStorage`
  (`cabin.profile.v1`); on login they merge (max of stats) and upload.

## Ads

Owner decision 2026-12-20: ads on the own site (Google AdSense display + Google H5 Games Ads), not a portal SDK.
Code: `src/ads/` (lazy chunk, plain DOM; `eligibility.js` is the pure rule set, `__tests__/ads.test.js` pins it),
`api/ads-txt.js`, the slot divs are added to the start and death screens by the ads chunk itself.

| Rule | Value |
|---|---|
| Where | A fixed-size display banner on the START screen and on the DEATH screen; one full-screen video break on the DEATH screen (H5 `adBreak` type `next`, name `death`, about 3 s after the death screen appears). |
| Never | During a wave, on intermission / wave-clear, on pause, on navigation buttons (the start banner is skipped if it would touch a menu button or the iOS install tip), in versus / duel / director / co-op runs. |
| Grace | No ad of any kind (banner included) until the player has 3 minutes of total in-wave play time: unpaused, tab visible, summed across sessions in `localStorage` (`cabin.ads.v1`). `ad_grace_done` fires once. |
| Cap | At most one video break per 3 minutes (stored in the same key, so a Menu reload does not reset it), on top of Google's own pacing. A break that does not show (no fill, frequency cap) does not use the cap. |
| Supporter Pack | Owners (`entitlements` includes `supporter_pack`) see no ads. The Locker says so. |
| During a video | From the moment the break is requested, `#root` is `inert` (no click or key reaches the death buttons), at most 3 s if the ad is slow. Once the ad shows, game audio is held (`setAudioHold(true, 'ad')`; the hold is per owner, so it never resumes under a paused game) and `#root` stays inert until `afterAd` / `adBreakDone` (90 s failsafe). If the player already pressed Retry when the ad starts, the world is paused through `pauseGame()` and stays paused. No fill or a blocked script leaves the screen usable at once. |
| Kill switch | Everything is off unless the build has `VITE_ADSENSE_CLIENT` (`ca-pub-...`). The banner also needs `VITE_ADSENSE_BANNER_SLOT`. Off in dev / test builds, with `?noads`, and when `navigator.webdriver` is set (smoke and perf scripts are untouched). `?ads=test` turns on Google test ads (`data-adbreak-test`, `data-adtest`) and lifts the dev and webdriver checks, never the kill switch or `?noads`. |
| Bundle | Without the variable the build contains no ad code and no chunk. With it the main chunk grows by a dynamic `import()` line; the ad chunk is about 3 kB gzip and loads after first paint. The Google script loads only when an ad is about to be requested (after the grace, not a supporter). |
| Consent | EEA / UK / CH need a Google-certified CMP. We use Google's own (AdSense, Privacy & messaging), served by `adsbygoogle.js`; no custom banner code. Owner step in `docs/LAUNCH_CHECKLIST.md` section 8 (step 8.5, required before the client id is set). `public/privacy.html` and `terms.html` describe the ads. |
| Analytics | `ad_banner_view` ({ where }), `ad_break` ({ name, result: Google's `breakStatus` }), `ad_grace_done`. |

`/ads.txt` is a Vercel rewrite to `api/ads-txt.js`, built from the server env var `ADSENSE_PUB_ID` (404 when unset).

Ads are not interstitials in the old sense: nothing interrupts a run, and the one video sits on the screen the
player already stopped on. Revisit the numbers (grace, cap) from the `ad_break` results and the D1 return rate.

## Why not subscriptions / loot boxes

- Subscription has nothing recurring to sell. Loot boxes are a dark pattern.
- Portal ads (CrazyGames / Poki, their SDK) stay a separate decision; this section is only the own-site ads.

## Server implementation notes

Files: `api/checkout.js`, `api/stripe-webhook.js`, `api/store-config.js`; shared
helpers in `api/_lib/` (underscore-prefixed, so Vercel does not deploy them as
functions). Tests: `npx vitest run api` (offline, no keys; signature tests use
the real `stripe` lib with a fake `whsec_test` secret).

| Endpoint | Request | Responses |
|---|---|---|
| `GET /api/store-config` | — | `200 { checkoutEnabled, priceLabel: '€4.99', sku: 'supporter_pack' }`, `Cache-Control: public, max-age=60` |
| `POST /api/checkout` | `Authorization: Bearer <supabase access_token>` | `200 { url }` (redirect to Stripe) · `401 unauthorized` · `409 already_owned` · `503 checkout_unavailable` · `405` |
| `POST /api/stripe-webhook` | Stripe-signed raw body | `200 { received: true }` · `400 invalid_signature` · `500 db_error` (Stripe retries) · `503` |

- Checkout verifies the token with `supabase.auth.getUser(token)` using the
  service-role client, then rejects if an `entitlements` row exists.
  Redirect origin comes from `x-forwarded-host`/`host` but only if allowlisted
  (`cabin.puodzius.dev`, `testzombieshooter.vercel.app`,
  `*-juspus-projects.vercel.app`, `localhost:*`); otherwise `https://cabin.puodzius.dev`.
- Webhook grants only on `checkout.session.completed` /
  `async_payment_succeeded` with `payment_status === 'paid'`. `user_id` must be
  a UUID and `sku` in the allowlist (metadata is untrusted). Unique violations
  (`23505`) count as success, so redelivery is harmless.
- Env: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`
  (required); `SUPABASE_URL`, `SUPPORTER_PRICE_CENTS` (optional).
- In the Stripe dashboard, point a webhook endpoint at
  `https://<domain>/api/stripe-webhook` for `checkout.session.completed` and
  `checkout.session.async_payment_succeeded`.

Local webhook testing (`vercel dev` serves `api/`):

```sh
vercel dev --listen 3000
stripe listen --forward-to localhost:3000/api/stripe-webhook   # prints a whsec_... secret
# put that secret in STRIPE_WEBHOOK_SECRET, then:
stripe trigger checkout.session.completed
```
(`stripe trigger` fixtures lack our metadata, so they are acknowledged but
ignored; do a real test-mode checkout to see a grant.)

### Gotchas found in review

- **Raw body on Vercel.** `export const config = { api: { bodyParser: false } }`
  is a Next.js option. Plain `api/*.js` functions on Vercel ignore it: the
  runtime reads the body before the handler and replays it via
  `req.on('data'/'end')`. `api/_lib/rawBody.js` reads through those events,
  accepts `req.body` only as Buffer/string, and fails closed on a parsed
  object (never re-serialises JSON, which would break the signature).
- **Checkout idempotency.** Sessions use a per-user, per-10-minute Stripe
  idempotency key, so two tabs can't create two payable sessions.
- **Duplicate purchase.** If a second paid session still slips through, the
  webhook logs `stripe-webhook: duplicate purchase, refund needed` and returns
  200. Refund it from the Stripe dashboard.
- **Refunds/chargebacks** do not revoke the pack. Accepted: it is cosmetic.
