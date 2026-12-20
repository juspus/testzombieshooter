# Marketing and monetization path

2026-12-20. Four research agents (distribution channels, money models, growth tactics, product audit),
live numbers from Supabase, and a check of the key portal rules against CrazyGames' own docs.
Numbers marked (U) are unverified: public data on web-game revenue is thin and mostly third-party.

## The short answer

1. **Nothing earns money at today's traffic.** Every model below rounds to zero under ~1,000 monthly
   players. The game has no organic traffic yet: two bursts when the link was shared, almost nothing between.
2. **The game leaks players, so fix that first.** Marketing a game where the median player dies on wave 2
   and 92% never come back pays for traffic that leaves straight away.
3. **Then distribute through a portal, not your own domain alone.** For browser shooters, traffic comes from
   portals: Shell Shockers had 35M plays on CrazyGames. CrazyGames' rules now match your "no ads mid-run" line;
   details below. Keep the own domain as the home for co-op, versus, the Daily and the Supporter Pack.
4. **Your no-ads stance caps income, and that trade-off is yours.** Shell Shockers, the best-documented
   comparable, makes about 80-90% of its revenue from ads. Cosmetics and VIP together are only 10-20%.
   Cosmetics-only is honest, but small.
5. **Marketing should be cheap and repeatable:** short clips (co-op, Director, last stands), a few Reddit and
   Hacker News launches, built-in sharing. Skip paid ads, Steam, the App Store and Poki for now.

## Where the game stands (Supabase, 25 Oct - 19 Dec, webdriver excluded)

| Metric | Value |
|---|---|
| Devices | 88 (60 desktop, 28 mobile) |
| Came back another day | 7 (8%) |
| Sessions / runs started | 167 / 106: about a third leave before playing |
| Median death wave | 2 |
| Locker opens / purchases | 1 / 0 (Stripe not live) |
| Traffic by week | 47 devices in the week of 26 Oct, 25 in the week of 14 Dec, 1-8 in the weeks between |

For scale, the mobile median D1 retention is about 22% and D7 about 4% (GameAnalytics 2026). PC is lower,
around 15% D1 for the top quarter of games.

## Gaps the audit found (checked in code)

Blockers:
- **No share preview for the main page.** `index.html` has only `<title>Cabin</title>`: no description,
  Open Graph, Twitter card or canonical URL. A shared link shows as a bare URL.
- **The score share card won't show as an image.** `api/og.js` serves the card as SVG, which Discord, X,
  Facebook and iMessage generally don't display (U). It needs to be a 1200x630 PNG.
- **The legal pages are unfinished.** `public/privacy.html` and `public/terms.html` still have `[OWNER_*]`
  placeholders. Stripe and the Google OAuth consent screen need these filled in.
- **The Supporter Pack can't take money yet.** The code is done, but nothing can be bought until the Stripe
  env vars are set (`docs/LAUNCH_CHECKLIST.md`).

Important:
- **Run 1 has everything.** The cosmetic unlocks sit at levels 3, 4, 10, 14 and 20, so the median player
  sees at most one of them. The progression cards (P1-P3) have had no picks since 11 Nov.
- **No way to measure acquisition or sharing.** There are no events for `share_click`, `invite_join`,
  referrer/UTM, or the first-session funnel (menu to first shot). Your own and preview traffic is mixed in
  with real players. `supabase/queries/retention.sql` has never been run.
- **The Daily Run has no share button.** It is the cheapest Wordle-style hook the game has.
- **"Cabin" is impossible to search for.** It is consistent across the UI, manifest and domain, but no one
  will find it. Adding a genre word would help, e.g. "Cabin: Zombie Siege" (your call).
- **No trailer, screenshots or landing text** that a portal, a press contact or Reddit can use.
- **Portal and wrapper builds would break today.**
  - Supabase and the share links use fixed origins.
  - Pointer lock has no iframe handling.
  - There is no service worker, which an Android (Google Play) build also needs.
  - The main chunk is 160.7 of 162 kB, so a portal SDK must load lazily.

## Distribution channels

| Channel | Why / why not | Fit |
|---|---|---|
| **CrazyGames** | Biggest open portal (~35-60M MAU (U)), no exclusivity. Basic Launch is a free test with ads off and no pay; good play numbers lead to Full Launch with an ad revenue share (split not published; 60% in one 2026 jam (U)). | 4 |
| **itch.io + Newgrounds** | Upload the HTML, no SDK. Little traffic, but real player comments. A gory zombie shooter suits Newgrounds. | 3 |
| **Discord Activities** | 2-player co-op in a voice channel is a natural fit, and purchases are built in. Risks: pointer lock and PeerJS inside Discord's iframe and proxy. Needs a one-day test first. | 4 |
| Google Play (TWA) | $25 one-time; the PWA already exists. Needs a service worker and a Digital Asset Links file. Worth adding once the funnel works. | 3 |
| Steam (Electron/Tauri wrapper) | $100 fee and a 30% cut. High effort: store page, trailer, wishlists. Whether a free web version helps or hurts sales is unproven. Defer until there is demand. | 3 |
| Poki | Curated and hard to get into. Prefers web exclusivity, which clashes with your own domain. | 2 |
| YouTube Playables, Telegram, GameDistribution, Y8, Kongregate | Certification or touch-first audiences, likely no WebRTC co-op, poor splits. | 2 |
| Apple App Store, Facebook Instant Games, Reddit Devvit | Apple rejects plain web wrappers (guideline 4.2); Facebook is winding legacy games down; Devvit needs a rebuild. | 1 |

### The portal question, with facts (you skipped portals on 27 Oct)

CrazyGames' own docs (checked 2026-12-20):
- **When ads may run:** midgame ads only at natural breaks, such as the death screen or a level or map change.
  Never on a menu, settings or shop button. It is "not allowed" to show an ad during play.
- **How often:** the SDK caps midgame ads at **one every 3 minutes**. The docs advise none until the player
  has played 3-5 minutes. Rewarded ads are opt-in.
- **Only their ads:** no other ad networks, no branding from another portal, and in Basic Launch no other
  login options.
- **Purchases:** in-game purchases are invite-only and go through Xsolla. A CrazyGames build would therefore
  leave out the Google login and the Stripe Supporter Pack. It becomes a free funnel, plus ad income at
  death and wave clear once in Full Launch.

That is close to the rules you already set in `docs/MONETIZATION.md`: no interruptions, breaks only.
The one difference is that someone who isn't paying sees an ad at death, at most once every 3 minutes.

## Revenue models (EUR per month to you; assumptions are the agents', mostly (U))

| Model | 1k MAU | 10k MAU | 100k MAU | Effort | Fit |
|---|---|---|---|---|---|
| Supporter Pack EUR 4.99 (built) | 10-30 | 100-300 | 1-3k | Owner setup only | 5 |
| More skin packs, EUR 1.99-4.99 | 20-80 | 200-800 | 2-8k | Medium: content work | 4 |
| Portal ads at breaks only (CrazyGames Full Launch) | 20-60 | 200-600 | 2-6k | Low-medium: SDK | 4 |
| Opt-in rewarded ad for cosmetic currency | 1-3 | 10-30 | 100-300 | Medium | 3 |
| Ad-free VIP subscription (Shell Shockers' model) | 5-15 | 50-150 | 0.5-1.5k | Medium; only makes sense if ads exist | 3 |
| Tip jar (Ko-fi / Stripe link) | 0-10 | 20-60 | 200-500 | Very low | 5 |
| Season pass, free track + cosmetics | 10-40 | 100-400 | 1-4k | High; deadlines push players into buying | 2 |
| Steam premium (EUR 4.99) + free web demo | One-off; likely < EUR 1-3k at today's audience | | | High | 3 |

How the estimates were made:
- **Ads:** about $1-3 per 1,000 plays (one dev reported EUR 1.20 per 1,000 across 451k plays; calculators
  give $0.50-1.60 (U)). One CrazyGames Basic Launch dev of a Three.js shooter reported $0 so far, as
  expected, since ads are off in Basic.
- **Cosmetics:** 0.3-1% of players buy (U); no web-specific figure exists.
- **Outliers to ignore:** Vampire Survivors (~$39M) and Brotato (~$23M) at $4.99 on Steam. They are not
  a guide for a solo browser shooter.

**Payments.**
- **Keep plain Stripe for the EUR 4.99 pack.** Paddle's flat $0.50 fee takes about 15% of a $5 item.
- **VAT.** You file it yourself (Stripe Tax plus the EU OSS return). If that becomes a burden, Stripe
  Managed Payments (about 3.5% extra) is the merchant-of-record option, where they handle VAT for you.

## Marketing tactics (ranked)

1. **Retention fixes before any push.**
   - Ease waves 1-3.
   - Show one clear goal on the death screen ("next unlock: X, 40 XP away").
   - Put the Daily up front.
   - Show a NEW BEST.
2. **Built-in sharing.**
   - Daily result share (text only, no emoji).
   - PNG share card.
   - Page meta tags.
   - Make the co-op invite link more prominent.
3. **Short-form video, 3-4 posts a week** (TikTok, Shorts, Reels). Clips under 20 s that hook in the first
   second:
   - "a zombie shooter you play from a link"
   - a Director vs survivor match
   - boarding a window at the last second
   - Mystery Box luck
   - Evidence: one TikTok video took a game from 400 to 20k wishlists. Results are skewed, so posting more
     often mostly raises the odds of one hit.
4. **Reddit + Hacker News.**
   - r/WebGames, r/playmygame, r/IndieDev, r/threejs, Screenshot Saturday. Read each sidebar first (rules
     not verified).
   - Show HN with the tech angle: a 160 kB 3D shooter with no image assets and WebRTC co-op.
5. **Discord server** linked from the death screen. It helps co-op players find each other.
6. **Direct pitches to 15-20 small horror and co-op streamers.** "Free, no download, one of you is the
   Director." Key services like Keymailer are built for Steam keys and don't fit a free web game.
7. **SEO: basics only** (title, meta, a little crawlable text). Big portals own "zombie games online".
8. **Paid ads: no.** Mobile action games cost $2.60-5 per install. Players who mostly leave within a week
   cannot pay that back.

## The plan

**Phase 0 - stop the leak (now, ~2 weeks).** Pass when the median death is wave 5 or later and D1 is 15% or more.
- Pick the progression cards P1-P3 on the panel (your decision).
- First-run easing and the next-goal line on the death screen.
- Measurement: share, invite and referrer events, first-session funnel, exclude your own and preview
  traffic, run `retention.sql`.

**Phase 1 - ready to share (~1 week, in parallel).**
- Meta tags and a PNG share card.
- Daily share button and a Discord link.
- A trailer clip and 5 screenshots.
- Owner-only: legal placeholders, Stripe keys (turns the Supporter Pack on), Supabase Pro or keep it awake.
- Decide whether the name gets a genre word.

**Phase 2 - test distribution (weeks 3-6).**
- CrazyGames Basic Launch: build flag with no login and no Stripe, SDK lazy-loaded.
- itch.io and Newgrounds.
- Video 3-4 times a week.
- One Reddit post a week, then Show HN.

**Phase 3 - earn (week 6 on, only if Phase 0's targets hold).**
- CrazyGames Full Launch with ads at death and wave clear.
- A Discord Activity test.
- A second skin pack.
- Google Play (TWA).
- Steam only once there is real demand.

**Not doing:** paid ads, Poki exclusivity, loot boxes, a season pass with deadlines, the App Store, Facebook
Instant Games, or ads during play anywhere.

## Your decisions

1. **Portals.** A: try CrazyGames Basic Launch (free, no ads in the test). B: itch.io and Newgrounds only.
   C: no portals.
2. **Ads at breaks on the portal build only** (death and wave clear, at most once every 3 min), once in Full
   Launch. Yes / no / later.
3. **The progression cards P1-P3.** They are the retention fix.
4. **A genre word in the name.** Yes (suggest one) / keep "Cabin".
5. **Owner-only setup:** legal placeholders, Stripe keys, Supabase plan. The steps are in `docs/LAUNCH_CHECKLIST.md`.

## Not verified

CrazyGames' and Poki's official revenue splits; web-specific cosmetic conversion; Ko-fi and itch.io
pay-what-you-want rates; whether a free web version hurts a Steam launch; Discord's current fee; current
subreddit self-promotion rules; real earnings of comparable 3D browser shooters (only 2018-19 anecdotes exist).

## Sources

- CrazyGames docs: [ads](https://docs.crazygames.com/requirements/ads/),
  [pacing](https://docs.crazygames.com/resources/midgame-ads-pacing/),
  [purchases](https://docs.crazygames.com/sdk/in-game-purchases/),
  [requirements](https://docs.crazygames.com/requirements/intro/), [FAQ](https://docs.crazygames.com/faq/)
- CrazyGames and Poki terms (third-party): https://app.cinevva.com/guides/publish-game-crazygames ,
  https://app.cinevva.com/guides/publish-game-poki , https://sdk.poki.com/deals ,
  https://playgama.com/blog/business-faqs/poki-vs-crazygames-vs-gamedistribution-revenue-share/
- Shell Shockers: https://newsletter.gamediscover.co/p/deep-dive-shell-shockers-multi-million ,
  https://europeangaming.eu/portal/latest-news/2021/08/20/98169/shell-shockers-passes-35-million-game-plays-on-crazygames-web-portals/
- Krunker / FRVR: https://www.gamedeveloper.com/press-release/frvr-acquires-popular-free-to-play-shooter-krunkerio ,
  https://discord.com/build-case-studies/frvr
- Portal earnings: https://donislawdev.com/earnings-and-statistics-from-my-8-games-android-ios-webgl/ ,
  https://manalens.dev/tools/web-portal-revenue-calculator , https://x.com/froessell/status/2110671824279179694
- Steam: https://partner.steamgames.com/doc/gettingstarted/appfee , https://gamalytic.com/game/1794680 ,
  https://gamalytic.com/game/1942280
- Payments: https://www.withorb.com/pricing-atlas/paddle , https://www.paritydeals.com/stripe-managed-payments-fees/
- Retention benchmarks: https://gamedevreports.substack.com/p/gameanalytics-mobile-and-pc-game
- Growth: https://www.pushtotalk.gg/p/asking-game-devs-where-they-found ,
  https://www.gamedeveloper.com/game-platforms/from-400-to-20-000-wishlists-with-1-video-how-tiktok-can-make-your-game-go-viral ,
  https://buffer.com/resources/how-often-should-you-post-on-tiktok/ ,
  https://www.indiehackers.com/post/we-built-a-multiplayer-game-launched-it-quietly-and-barely-anyone-came-now-were-learning-distribution-from-scratch-6d51341527
- Paid user acquisition: https://gamegrowthadvisor.com/blog/2026-03-17-user-acquisition-cpi-benchmarks-2026/
- Other platforms: https://docs.discord.com/developers/monetization/implementing-iap-for-activities ,
  https://developers.google.com/youtube/gaming/playables/reference/monetization ,
  https://developers.facebook.com/blog/post/2025/07/31/web-and-instant-games-changes/ ,
  https://developer.apple.com/forums/thread/806726
