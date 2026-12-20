"""Realistic monthly earnings model for Cabin. python3 -I model.py (stdlib only, seed fixed)."""
import math, random, statistics as st
random.seed(20261220)
USD_EUR = 0.92
GRACE = 180.0          # s of total play before first ad
VIDEO_GAP = 180.0      # min s between videos
FIXED = 45.0           # EUR/mo once monetised (Vercel Pro + Supabase Pro + domain)
SALE_NET = 3.77        # EUR per 4.99 sale after VAT + Stripe
MID = dict(ecpm=4.0, paying=0.70, share=0.68, banner_rpm=0.8, conv=0.005, cg_rpm=1.2, plays_per_cg_player=2.0)
LO  = dict(ecpm=2.0, paying=0.50, share=0.60, banner_rpm=0.3, conv=0.001, cg_rpm=0.5, plays_per_cg_player=1.5)
HI  = dict(ecpm=8.0, paying=0.85, share=0.80, banner_rpm=1.5, conv=0.020, cg_rpm=5.0, plays_per_cg_player=3.0)

def lognorm_from_median_mean(med, mean):
    return math.log(med), math.sqrt(2 * math.log(mean / med))

# Player play-time profiles (total monthly play seconds per player), lognormal
PROFILES = {
    "today (median 50 s, mean 231 s)": lognorm_from_median_mean(50, 231),
    "retention fixed (median 5 min, mean 10 min)": lognorm_from_median_mean(300, 600),
}
def ad_profile(mu, sg, n=200000, rng=random.Random(7)):
    """share of players past grace, video and banner impressions per player (all players)."""
    elig = vids = bans = 0
    for _ in range(n):
        t = math.exp(rng.gauss(mu, sg))
        if t <= GRACE: continue
        elig += 1
        extra = t - GRACE
        run = max(VIDEO_GAP, min(t, 600) * 0.8)       # a run ends every ~run seconds
        v = 1 + int(extra // run)                    # one death video after grace, then one per run
        vids += v
        bans += 2 * v                                # death screen + start screen per death
    return elig / n, vids / n, bans / n
AD = {k: ad_profile(*v) for k, v in PROFILES.items()}
TODAY, FIXED_P = list(AD.values())

def value_per_player(prof, p, own=True):
    """EUR per own-site monthly player: ads + purchases."""
    _, v, b = prof
    ads = (v / 1000 * p["ecpm"] * p["paying"] * p["share"] + b / 1000 * p["banner_rpm"] * p["paying"]) * USD_EUR
    buy = p["conv"] * SALE_NET if own else 0.0
    return ads, buy

def keep(profit):
    """share kept after Lithuanian individual activity tax (base: employed elsewhere)."""
    if profit <= 0: return 1.0
    pts = [(0, 0.90), (100, 0.90), (1000, 0.80), (5000, 0.62), (1e9, 0.55)]
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        if profit <= x1: return y0 + (y1 - y0) * (profit - x0) / (x1 - x0)

def month(own, cg, prof, p, fixed=FIXED):
    ads, buy = value_per_player(prof, p)
    a = own * ads; pu = own * buy
    c = cg * p["plays_per_cg_player"] / 1000 * p["cg_rpm"] * USD_EUR
    gross = a + pu + c
    profit = gross - fixed
    net = profit * keep(profit)
    return a, pu, c, gross, net

# Scenarios: prob, profile, own-site players and CrazyGames players at months 3/6/12
SCEN = [
    ("S0 status quo",              0.35, TODAY,   (30, 20, 20),          (0, 0, 0)),
    ("S1 fixes+ads+pack+marketing",0.40, FIXED_P, (300, 600, 1000),      (0, 0, 0)),
    ("S2 S1 + CrazyGames Full",    0.18, FIXED_P, (500, 1000, 1500),     (3000, 15000, 25000)),
    ("S3 breakout",                0.07, FIXED_P, (2000, 25000, 10000),  (5000, 80000, 60000)),
]

def main():
    print("== Ad exposure per player (grace 180 s, video max once per 180 s) ==")
    for k, (e, v, b) in AD.items():
        print(f"{k:45s} past grace {e*100:5.1f}%  videos/player {v:5.2f}  banners/player {b:5.2f}")
    print("\n== What one own-site monthly player is worth (EUR, mid inputs) ==")
    for k, prof in AD.items():
        a, b = value_per_player(prof, MID)
        print(f"{k:45s} ads {a:.4f}  purchases {b:.4f}  total {a+b:.4f}  per 1k players {1000*(a+b):.2f}")
    a, b = value_per_player(FIXED_P, MID)
    be = FIXED / (a + b)
    print(f"Break-even (EUR {FIXED:.0f}/mo fixed, retention fixed, mid): {be:,.0f} own-site players/month")
    print(f"Break-even on free tiers (EUR 6/mo): {6/(a+b):,.0f} players/month")
    cgv = MID['plays_per_cg_player'] / 1000 * MID['cg_rpm'] * USD_EUR
    print(f"CrazyGames player worth EUR {cgv:.4f}; break-even on CG alone: {FIXED/cgv:,.0f} CG players/month")

    print("\n== Scenarios (mid inputs), EUR per month ==")
    print(f"{'scenario':30s} {'prob':>5s} {'mo':>3s} {'own':>7s} {'CG':>7s} {'ads':>8s} {'buys':>8s} {'CGads':>8s} {'gross':>8s} {'net':>8s}")
    ev = {0: 0, 1: 0, 2: 0}; nets12 = []
    for name, pr, prof, own, cg in SCEN:
        for i, m in enumerate((3, 6, 12)):
            a, pu, c, g, n = month(own[i], cg[i], prof, MID)
            ev[i] += pr * n
            print(f"{name:30s} {pr*100:4.0f}% {m:3d} {own[i]:7,d} {cg[i]:7,d} {a:8.2f} {pu:8.2f} {c:8.2f} {g:8.2f} {n:8.2f}")
            if m == 12: nets12.append((n, pr))
    print("Expected net (probability-weighted): " + "  ".join(f"m{m}: {ev[i]:.2f}" for i, m in enumerate((3, 6, 12))))
    acc = 0
    for n, pr in sorted(nets12):
        acc += pr
        if acc >= 0.5: print(f"Median scenario outcome at month 12: net {n:.2f}"); break

    print("\n== Monte Carlo, month-12 net monthly income (100,000 draws) ==")
    rng = random.Random(42)
    tri = lambda k: rng.triangular(LO[k], HI[k], MID[k])
    out = []
    for _ in range(100000):
        r = rng.random(); acc = 0
        for name, pr, prof, own, cg in SCEN:
            acc += pr
            if r <= acc: break
        p = {k: tri(k) for k in MID}
        o = own[2] * math.exp(rng.gauss(0, 0.8))
        c = cg[2] * math.exp(rng.gauss(0, 0.8))
        fixed = rng.choice([FIXED, FIXED, FIXED, 6.0])
        out.append(month(o, c, prof, p, fixed)[4])
    out.sort(); N = len(out)
    q = lambda x: out[int(x * N)]
    print(f"P10 {q(0.10):.2f}   P50 {q(0.50):.2f}   P90 {q(0.90):.2f}   mean {st.fmean(out):.2f}   P99 {q(0.99):.2f}")
    for t in (0, 100, 500, 1000):
        print(f"P(net > EUR {t:>5,d}/mo) = {sum(1 for x in out if x > t)/N*100:5.1f}%")

    print("\n== Sensitivity: swing in expected month-12 net, each input low->high, others mid ==")
    def ev12(p, scale_own=1.0, scale_cg=1.0, prof_override=None):
        s = 0
        for name, pr, prof, own, cg in SCEN:
            s += pr * month(own[2] * scale_own, cg[2] * scale_cg, prof_override or prof, p)[4]
        return s
    rows = []
    for k in MID:
        lo = dict(MID, **{k: LO[k]}); hi = dict(MID, **{k: HI[k]})
        rows.append((ev12(hi) - ev12(lo), k, ev12(lo), ev12(hi)))
    rows.append((ev12(MID, 3, 1) - ev12(MID, 1/3, 1), "own-site traffic x1/3..x3", ev12(MID, 1/3, 1), ev12(MID, 3, 1)))
    rows.append((ev12(MID, 1, 3) - ev12(MID, 1, 1/3), "CrazyGames traffic x1/3..x3", ev12(MID, 1, 1/3), ev12(MID, 1, 3)))
    rows.append((ev12(MID) - ev12(MID, prof_override=TODAY), "retention (today vs fixed)", ev12(MID, prof_override=TODAY), ev12(MID)))
    for i, (sw, k, l, h) in enumerate(sorted(rows, reverse=True), 1):
        print(f"{i:2d}. {k:30s} {l:8.2f} -> {h:8.2f}  swing {sw:8.2f}")

if __name__ == "__main__":
    main()
