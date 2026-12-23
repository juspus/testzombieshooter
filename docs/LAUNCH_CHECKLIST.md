# Launch checklist — Supporter Pack

Things only the product owner can do. The code is live-safe without them
(supporter items show "coming soon" until Stripe is configured).

## 1. Stripe (≈20 min)
- [ ] Create a Stripe account (business or individual; VAT/OSS: Stripe Tax can be enabled later — start without it, prices are tax-inclusive).
- [ ] Dashboard → Developers → API keys → copy the **Secret key** (`sk_live_…`; use `sk_test_…` first on a preview deployment).
- [ ] Developers → Webhooks → Add endpoint: `https://cabin.puodzius.dev/api/stripe-webhook`, event `checkout.session.completed`. Copy the **Signing secret** (`whsec_…`).
- [ ] Branding: upload the icon (`public/icon-512.png`), set public business name "Cabin".

## 2. Supabase (≈5 min)
- [ ] Project `cabin` must not be paused (free tier pauses after 7 days idle — the leaderboard and login die with it). Either upgrade to Pro (~$25/mo) or keep it awake; a paused project is the #1 reason a purchase would fail.
- [ ] Settings → API → copy the **service_role** key (server only).
- [ ] SQL Editor → paste and run `supabase/migrations/20261015000000_harden_scores_events_entitlements.sql`. It is safe to run twice. It stops fake ★ leaderboard scores and rate-limits analytics inserts. (The first migration in that folder is already applied.)
- [ ] SQL Editor → then paste and run `supabase/migrations/20261027000000_daily_weekly_leaderboards.sql` (idempotent; run it after the hardening one). It adds the Daily Run (one ranked attempt per player per UTC day) and the weekly/daily leaderboard views. Until it is applied the game still works: "This week" falls back to a date filter on the all-time board and the "Daily" tab shows "coming soon". Check afterwards: play a Daily Run signed out, die, submit — the Daily tab should list it, and a second ranked submit the same day must be rejected.

## 3. Vercel env vars (project `testzombieshooter`, Production + Preview)
- [ ] `STRIPE_SECRET_KEY`
- [ ] `STRIPE_WEBHOOK_SECRET`
- [ ] `SUPABASE_SERVICE_ROLE_KEY`
- [ ] Redeploy after adding.

### Co-op on mobile data (TURN relay, optional)
Carrier NATs often block direct WebRTC, so co-op needs a TURN relay on mobile data. `api/turn.js`
serves it to the game; with nothing set, co-op works as before (direct/STUN only).
- [ ] Pick any TURN provider, then set in Vercel: `TURN_URLS` (comma-separated `turn:` / `turns:` URLs,
  include a `turns:...:443?transport=tcp` one), `TURN_USERNAME`, `TURN_CREDENTIAL`. Redeploy.
- [ ] Check `/api/turn` returns your server in `iceServers`.
- [ ] Confirm: host and join from a phone on mobile data, open `chrome://webrtc-internals` on the
  desktop peer and look for a candidate of type `relay`.
- Short-lived-credential providers (e.g. Cloudflare Realtime TURN) are not supported yet.

## 4. Legal (required by Stripe & Google OAuth consent screen)
- [x] Fill in the placeholders (your name/entity, contact email, country) in `public/terms.html` and `public/privacy.html` (2026-12-23, pending owner review).
- [ ] Link the privacy URL in the Google Cloud OAuth consent screen.

## 5. Verify end to end (test mode first)
- [ ] Sign in with Google → Locker → "Support the dev €4.99" → Stripe test card `4242 4242 4242 4242`.
- [ ] After redirect, locker shows Gold/Obsidian unlocked; leaderboard shows ★ next to your name.
- [ ] Stripe dashboard → webhook shows 200.
- [ ] Switch keys to live, repeat with a real card, then refund yourself from the dashboard.

## 6. Measure
- Funnel events land in the `events` table (`game_start → death → locker_open → supporter_cta_view → checkout_start → checkout_success`).
- Query: `select name, count(*) from events where created_at > now() - interval '7 days' group by 1 order by 2 desc;`
- Decide on price/contents after ~500 deaths of data, not before.

## 7. Distribution (revenue multiplier — after the above works)
- Submit to CrazyGames and Poki (rev-share on their ads, they bring traffic). Needs their SDK; see TODO.md.
- itch.io page (pay-what-you-want) pointing at cabin.puodzius.dev.

## 8. Ads (own site, Google): all of it is OFF until step 8.7
The code is live-safe without any of this: with `VITE_ADSENSE_CLIENT` unset the build has no ad code at all.
- [x] 8.1 Hosting: owner decision 2026-12-21, stay on Vercel Hobby with ads on. Known risk: Hobby is for non-commercial use only (vercel.com/docs/limits/fair-use-guidelines), so Vercel may pause the project, which takes the whole game offline (a paused Hobby team usually waits 30 days). If that happens: upgrade to Pro to restore at once, or move hosting (Cloudflare Pages: static files free, the api/ functions need porting). Revisit when the game reaches ~1-2k players a month.
- [ ] 8.2 Apply for Google AdSense for `cabin.puodzius.dev` (needs the privacy page filled in: step 4). Wait for site approval.
- [ ] 8.3 In AdSense apply for H5 Games Ads (Ad Placement API) for the same site. Until it is approved the video break returns no ad; the banner works with plain AdSense.
- [ ] 8.4 AdSense -> Ads -> By ad unit -> Display ads -> fixed size, create one unit (any size; the code requests 728x90, 320x100 or 320x50 fixed). Copy its slot id (digits).
- [ ] 8.5 **Consent, REQUIRED before 8.7** (EEA, UK, Switzerland): AdSense -> Privacy & messaging -> create a GDPR message (Google's CMP, IAB TCF) and publish it for the site. No code is needed; `adsbygoogle.js` shows it. Do not set `VITE_ADSENSE_CLIENT` until this is published: ads go to everyone at once, EEA visitors included.
- [x] 8.6 Fill the `[OWNER_*]` placeholders in `public/privacy.html` and `terms.html` (step 4); they now describe the ads.
- [ ] 8.7 Vercel env vars (Production only, not Preview), then redeploy:
  - `VITE_ADSENSE_CLIENT` = `ca-pub-XXXXXXXXXXXXXXXX` (build time; this is the kill switch; a malformed id counts as unset)
  - `VITE_ADSENSE_BANNER_SLOT` = the unit's slot id (without it there is no banner, only the video)
  - `ADSENSE_PUB_ID` = `pub-XXXXXXXXXXXXXXXX` (server; serves `/ads.txt`)
- [ ] 8.8 Check `https://cabin.puodzius.dev/ads.txt` shows `google.com, pub-..., DIRECT, f08c47fec0942fa0`, and that AdSense shows the site as "Ready".
- [ ] 8.9 Test before real traffic: open `https://cabin.puodzius.dev/?ads=test` after setting `{"ms":200000,"lastBreakAt":0}` in localStorage under `cabin.ads.v1` (or play 3 minutes). Expect: Google test banner on the start and death screens, a test video about 3 s after dying, game audio muted during it, buttons usable after. Also check: no ad for a Supporter Pack account, none with `?noads`.
- [ ] 8.10 Watch `ad_banner_view`, `ad_break` (props.result: `viewed`, `dismissed`, `noAdPreloaded`, `frequencyCapped`...) and `ad_grace_done` in the `events` table, and the D1 return rate, for a week. If returns drop, lengthen the grace or the cap (`src/ads/eligibility.js`).
