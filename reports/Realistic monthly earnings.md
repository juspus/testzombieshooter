# Realistic monthly earnings (Cabin, model of 2026-12-20)

Model: `reports/earnings-model.py` (python3 standard library only, fixed seeds; run with `python3 -I reports/earnings-model.py`). Every number below is printed by it. Money is EUR per month. "Net" means after fixed hosting costs and Lithuanian tax.

## Bottom line

At month 12 the most likely result is a small loss. The median Monte Carlo outcome is **EUR -5.05/month**, with a 45.5% chance of making more than EUR 0. The P90 is **EUR 248.28/month**. A meaningful income (EUR 1,000+/month) has about a 1.3% chance, and almost all of that comes from a breakout or a CrazyGames promotion, not from ads on your own site.

## What one player is worth

| Player profile | Pass 3-min grace | Videos / player | Banners / player | Ads EUR | Purchases EUR | Total EUR | Per 1,000 players |
|---|---|---|---|---|---|---|---|
| Today (median 50 s, mean 231 s) | 23.3% | 0.47 | 0.94 | 0.0013 | 0.0189 | 0.0202 | 20.16 |
| Retention fixed (median 5 min, mean 10 min) | 66.8% | 1.33 | 2.66 | 0.0037 | 0.0189 | 0.0225 | 22.54 |

- The grace share comes from a lognormal fitted to the measured session data: median 50 s and mean 231 s give sigma 1.75, so 23.3% of players reach 180 s. With the retention fixes (median run reaching wave 5, a 5-minute median) it rises to 66.8%. The 3-minute grace costs almost nothing once players stay longer. Today it hides ads from about three quarters of players.
- Ads earn very little per player: about EUR 3.69 per 1,000 own-site players a month even after the retention fixes. **The Supporter Pack carries the own-site value** (0.5% conversion at EUR 3.77 net each, about EUR 18.85 per 1,000 players). That conversion rate is the least certain input in the model.
- A CrazyGames player is worth about EUR 0.0022 (2 plays at $1.2 per 1,000 plays). That is less per player, but the portal brings the traffic.

## Scenarios (mid inputs)

| Scenario | Prob | Month | Own-site players | CG players | Ads | Purchases | CG ads | Gross | Net |
|---|---|---|---|---|---|---|---|---|---|
| S0 status quo | 35% | 3 | 30 | 0 | 0.04 | 0.57 | 0.00 | 0.60 | -44.40 |
| | | 6 | 20 | 0 | 0.03 | 0.38 | 0.00 | 0.40 | -44.60 |
| | | 12 | 20 | 0 | 0.03 | 0.38 | 0.00 | 0.40 | -44.60 |
| S1 retention fixes + ads + pack + modest marketing | 40% | 3 | 300 | 0 | 1.11 | 5.66 | 0.00 | 6.76 | -38.24 |
| | | 6 | 600 | 0 | 2.22 | 11.31 | 0.00 | 13.53 | -31.47 |
| | | 12 | 1,000 | 0 | 3.69 | 18.85 | 0.00 | 22.54 | -22.46 |
| S2 S1 + CrazyGames Full Launch | 18% | 3 | 500 | 3,000 | 1.85 | 9.43 | 6.62 | 17.90 | -27.10 |
| | | 6 | 1,000 | 15,000 | 3.69 | 18.85 | 33.12 | 55.66 | 9.60 |
| | | 12 | 1,500 | 25,000 | 5.54 | 28.28 | 55.20 | 89.02 | 39.61 |
| S3 breakout (viral clip or portal feature) | 7% | 3 | 2,000 | 5,000 | 7.39 | 37.70 | 11.04 | 56.13 | 10.02 |
| | | 6 | 25,000 | 80,000 | 92.36 | 471.25 | 176.64 | 740.25 | 579.74 |
| | | 12 | 10,000 | 60,000 | 36.94 | 188.50 | 132.48 | 357.92 | 274.23 |

- The scenarios are mutually exclusive, and their probabilities sum to 100%. S2 at 18% matches the research estimate of a 15-25% chance of Full Launch after the retention fixes. S3 at 7% matches the 50k+ traffic bucket. S3 peaks around month 6 and then decays.
- **Expected net (probability-weighted):** month 3 EUR -35.01, month 6 EUR 14.11, month 12 EUR 1.74.
- **Median scenario at month 12:** S1, net EUR -22.46.
- Fixed costs are EUR 45/month (Vercel Pro, Supabase Pro, domain). Selling ads makes the site commercial, which the free Vercel Hobby plan does not allow. The S0 rows still charge that EUR 45. If you stay on free tiers with no monetization, S0 is about EUR -6.

## Monte Carlo, month 12 (100,000 draws)

The scenario is drawn by its probability. Traffic is lognormal around the scenario value (sigma 0.8). Unit economics are triangular (low/mid/high below). Fixed costs are EUR 6 in 1 of 4 draws and EUR 45 otherwise.

| P10 | P50 | P90 | Mean | P99 |
|---|---|---|---|---|
| -44.54 | -5.05 | 248.28 | 70.04 | 1,111.33 |

| Net per month above | Probability |
|---|---|
| EUR 0 | 45.5% |
| EUR 100 | 19.8% |
| EUR 500 | 4.6% |
| EUR 1,000 | 1.3% |

The mean (EUR 70) is far above the median (EUR -5) because a few breakout draws pull it up. Plan around the median.

## Break-even

- With EUR 45/month fixed costs and the retention fixes: **about 1,996 own-site players a month**.
- On free tiers (EUR 6/month): about 266 own-site players a month.
- From CrazyGames alone: about 20,380 CG players a month.
- Today you get roughly 20-50 players a month without sharing the link.

## What moves the number most

The table shows the swing in expected month-12 net when one input goes from low to high with the others at mid.

| Rank | Input | Low -> high | Swing |
|---|---|---|---|
| 1 | Supporter Pack conversion (0.1% / 0.5% / 2%) | -17.13 -> 67.88 | 85.01 |
| 2 | Own-site traffic (x1/3 .. x3) | -17.05 -> 55.06 | 72.11 |
| 3 | CrazyGames revenue per 1k plays ($0.5 / 1.2 / 5) | -8.08 -> 52.88 | 60.96 |
| 4 | CrazyGames traffic (x1/3 .. x3) | -9.49 -> 34.51 | 44.00 |
| 5 | Plays per CG player (1.5 / 2 / 3) | -2.46 -> 10.07 | 12.53 |

Video eCPM (4.30), retention's direct effect on ad exposure (2.95), banner RPM (2.53), paying-impression share (2.28) and the AdSense revenue share (0.84) barely matter at this scale. Retention still matters a lot, but indirectly: it decides whether CrazyGames gives a Full Launch and whether players come back. The model captures that through the scenario probabilities, not through this row.

## What would make me revise the estimate

- **Up:** real Supporter Pack sales at or above 1 in 200 players. CrazyGames Basic Launch metrics that pass their bar (about 10+ min average playtime and good day-1 retention). Any organic week above 300 devices without you sharing the link. A day-7 return rate above 15%.
- **Down:** zero sales after the first ~1,000 own-site players. H5 Games Ads not approved, or approved with a low fill rate. CrazyGames keeps the game at Basic Launch.
- After 4-6 weeks of live ads, put the measured numbers in place of the assumptions here: eCPM, fill rate, conversion and the grace-pass rate. The ad dashboard plus the analytics events give all of them.

## Assumptions and confidence

| Assumption | Value | Confidence |
|---|---|---|
| Play-time distribution | lognormal, median 50 s / mean 231 s today; 300 s / 600 s after fixes | Medium today (88 devices), low after fixes |
| Ad cadence | 1 video at the first death after 3 min, then 1 per run (runs at least 180 s); 2 banner views per video (start + death screen) | Medium |
| Video eCPM | $2 / 4 / 8 | Low |
| Paying-impression share (adblock + fill) | 50 / 70 / 85% | Low |
| H5 Games Ads revenue share | 60 / 68 / 80% (not verified; no web check made) | Low |
| Banner RPM on game menus | $0.3 / 0.8 / 1.5 per 1k views | Low |
| Supporter Pack conversion | 0.1 / 0.5 / 2% of monthly own-site players; EUR 3.77 net per sale | Low, probably optimistic |
| CrazyGames dev revenue | $0.5 / 1.2 / 5 per 1k plays, 2 plays per player | Low |
| USD to EUR | 0.92 | High |
| Fixed costs | EUR 45/month (EUR 6 on free tiers) | High |
| Tax kept | 90% up to EUR 100 profit, 80% at EUR 1,000, 62% at EUR 5,000 (if you are employed elsewhere) | Low (not verified) |
| Losses | Not tax-deductible against other income in the model | Simplification |

If you have **no other job**, the health-insurance minimum (about EUR 80/month) dominates at these amounts, and the net would be far worse than shown. Do not register self-employment for this game alone until it clears several hundred euros a month. Check with a Lithuanian accountant (the VSD/PSD rules for individual activity).

## Sources

- Measured: Supabase analytics, 25 Oct - 19 Dec 2026, bots excluded.
- https://dev.to/yitao/post-mortem-how-my-web-game-hit-130k-mau-with-0-marketing-and-survived-an-adsense-ban-883 (130k MAU gave about $430/month in AdSense)
- https://howtomarketagame.com/2025/05/12/benchmark-itch-io-traffic/
- https://stripe.com/en-be/payments/pricing
- https://vercel.com/docs/limits/fair-use-guidelines
- https://supabase.com/docs/guides/platform/manage-your-usage/egress
- https://docs.crazygames.com/resources/basic-launch-metrics/
- https://newsletter.gamediscover.co/p/deep-dive-shell-shockers-multi-million
- https://tech4gamers.com/?p=330831
- https://github.com/pocketagent98-ai/html5-game-opportunity-report
- No web searches were made for this model. The AdSense and H5 Games Ads revenue shares and the banner RPM remain unverified research inputs.
