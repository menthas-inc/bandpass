"""r2-tracks review 1 (prereg.md, addendum 1): P1-P4 on rows_*_r1.parquet. Writes results_r1.md. 0 calls.

    ml/bin/py research/r2/tracks/analyse_r1.py
"""
import numpy as np, pandas as pd
from scipy.stats import kendalltau

D = "/work/research/r2/tracks/"
B = 2000
GAP = 72 * 3_600_000
BETAS = ("0.0", "0.25", "0.5", "0.75")
LAMS = ("50", "200", "1000", "5000")
MS = ("rstar", "thr2", "thr3", "thr5", "thr10", "feat")   # thr1 is r*, m = infinity is featured
out = []
say = lambda *a: (print(*a), out.append(" ".join(str(x) for x in a)))


def carts(d):
    """Cart id per row: a fan's targets at one cutoff, split where consecutive purchase times are more than 72 h apart.
    The person's cases are already one cart each (cart origins)."""
    d = d.copy()
    if (d["pop"] == "person").all():
        d["cart"] = pd.factorize(d.origin)[0]
        return d
    d = d.sort_values(["fan", "tag", "tt"])
    new = (d.fan != d.fan.shift()) | (d.tag != d.tag.shift()) | (d.tt - d.tt.shift() > GAP)
    d["cart"] = new.cumsum()
    return d


def per_cart(d, v):
    g = pd.DataFrame({"cart": d.cart.values, "unit": d.fan.values if (d["pop"] != "person").any() else d.cart.values, "v": v.values})
    return g.groupby("cart").agg(unit=("unit", "first"), v=("v", "mean"))


def boot(d, v, seed=0):
    """Mean over carts of per-cart means; 95% bootstrap of fans (each carries all its carts), or of carts for the person."""
    pc = per_cart(d, v)
    point = pc.v.mean()
    groups = [g.values for _, g in pc.groupby("unit").v]
    rnd = np.random.default_rng(seed)
    bs = [np.concatenate([groups[i] for i in rnd.integers(0, len(groups), len(groups))]).mean() for _ in range(B)]
    return point, *np.quantile(bs, [0.025, 0.975]), len(pc), len(groups)


def fmt(t):
    return f"{100 * t[0]:+.2f} [{100 * t[1]:+.2f}, {100 * t[2]:+.2f}] ({t[3]} carts, {t[4]} units)"


def lvl(d, v):
    return 100 * per_cart(d, v).v.mean()


C = lambda d, r: (d[f"w_{r}"] == 0).astype(float)
two_pop = lambda d: ((d.a30.notna()) & (d.w_rstar == 0) & (d.s30k1 < 100)).astype(float)
two_pop_i = lambda d: ((d.a30i.notna()) & (d.w_rstar == 0) & (d.a30i < 100)).astype(float)
two_rp3 = lambda d, b: ((d[f"ar_{b}"].notna()) & (d.w_rstar == 0) & (d[f"ar_{b}"] < 100)).astype(float)
alb_pop = lambda d: ((d.a30.notna()) & (d.a30 < 100)).astype(float)
alb_rp3 = lambda d, b: ((d[f"ar_{b}"].notna()) & (d[f"ar_{b}"] < 100)).astype(float)
direct = lambda d, col: (d[col].notna() & (d[col] < 100)).astype(float)

Fv = carts(pd.read_parquet(D + "rows_fans_r1.parquet"))
Ft = carts(pd.read_parquet(D + "rows_fans_train_r1.parquet"))
P = carts(pd.read_parquet(D + "rows_person_strict_r1.parquet"))
P = P[P.tag == "pre"]
known = lambda d: d[(d.n >= 2) & (d.n_src != "unknown")]

# reproduction: the round-2 columns of the review-1 rows equal the round-2 rows
old = pd.read_parquet(D + "rows_fans.parquet")
same = [c for c in old.columns if c in Fv.columns]
a = old.sort_values(["fan", "tag", "target"]).reset_index(drop=True)[same]
b = Fv.sort_values(["fan", "tag", "target"]).reset_index(drop=True)[same]
say("# r2-tracks review 1 results (prereg addendum 1)\n")
say(f"Reproduction: review-1 val rows {b.shape}, round-2 rows {a.shape}; round-2 columns equal: {a.equals(b)}\n")
say(f"Populations: R0 train {Ft.fan.nunique()} fans / {Ft.cart.nunique()} carts / {len(Ft)} targets; "
    f"R0 val {Fv.fan.nunique()} / {Fv.cart.nunique()} / {len(Fv)}; person strict pre-ship {P.cart.nunique()} carts / {len(P)} targets.\n")

# ---------------- P1
say("## P1: C(r*) against featured and position 1 (tracks[0]); known-size albums, n >= 2, cart units\n")
say("| population | r* - featured | r* - position | featured - position | C r* / feat / pos / 1/n |\n|---|---|---|---|---|")
for lab, d in (("**R0 train (fresh, decisive now)**", known(Ft)), ("R0 train T1", known(Ft[Ft.tag == "T1"])),
               ("R0 train T2", known(Ft[Ft.tag == "T2"])), ("R0 train T3", known(Ft[Ft.tag == "T3"])),
               ("R0 val (seen)", known(Fv)), ("person strict, pre-ship (exposure-confounded)", known(P))):
    r, f, p = C(d, "rstar"), C(d, "feat"), C(d, "pos")
    say(f"| {lab} | {fmt(boot(d, r - f))} | {fmt(boot(d, r - p))} | {fmt(boot(d, f - p))} | "
        f"{lvl(d, r):.1f} / {lvl(d, f):.1f} / {lvl(d, p):.1f} / {lvl(d, 1 / d.n):.1f} |")
for lab, d in (("R0 train", known(Ft)), ("R0 val", known(Fv)), ("person strict", known(P))):
    for z, e in (("target has 0 in-sample buyers", d[d.buyers_t == 0]), ("target has >= 1", d[d.buyers_t > 0])):
        say(f"- {lab}, {z} ({len(e)} targets): C r* {lvl(e, C(e, 'rstar')):.1f}, feat {lvl(e, C(e, 'feat')):.1f}, "
            f"pos {lvl(e, C(e, 'pos')):.1f}, 1/n {lvl(e, 1 / e.n):.1f}")
say("")

# ---------------- P2
say("## P2: the thresholded rule, m frozen on R0 train\n")
d = known(Ft)
cm = {m: lvl(d, C(d, m)) for m in MS}
say("| rule | C on R0 train (pooled, cart-level) |\n|---|---|")
for m in MS:
    say(f"| {m} | {cm[m]:.2f} |")
mstar = max(MS, key=lambda m: (round(cm[m], 9), -MS.index(m)))
say(f"\nFrozen: {mstar}.\n")
for lab, d in (("R0 val", known(Fv)), ("person strict", known(P))):
    say(f"- {lab}: {mstar} - r* {fmt(boot(d, C(d, mstar) - C(d, 'rstar')))}; {mstar} - featured {fmt(boot(d, C(d, mstar) - C(d, 'feat')))}; "
        f"{mstar} - position {fmt(boot(d, C(d, mstar) - C(d, 'pos')))}")
say("")

# ---------------- P3
say("## P3: direction 2 against RP3beta and EASE (track R@100, all single-track targets, cart units)\n")
t1 = Ft[Ft.tag == "T1"]
dcols = {"pop w=120": "d120", **{f"rp3 b={b}": f"rp3_{b}" for b in BETAS}, **{f"ease l={l}": f"ease_{l}" for l in LAMS}, "own items (neg)": "neg"}
say("Tuning on R0 train T1:\n\n| ranker | R@100 |\n|---|---|")
tr = {k: lvl(t1, direct(t1, c)) for k, c in dcols.items()}
for k, v in tr.items():
    say(f"| direct {k} | {v:.2f} |")
ta = {b: lvl(t1, two_rp3(t1, b)) for b in BETAS}
for b, v in ta.items():
    say(f"| two-stage RP3 album b={b}, r* | {v:.2f} |")
say(f"| two-stage pop w=30, r* | {lvl(t1, two_pop(t1)):.2f} |")
brp3 = max(BETAS, key=lambda b: tr[f"rp3 b={b}"])
bease = max(LAMS, key=lambda l: tr[f"ease l={l}"])
balb = max(BETAS, key=ta.get)
dir_best = max(("pop w=120", f"rp3 b={brp3}", f"ease l={bease}"), key=tr.get)
two_best = "rp3" if ta[balb] > lvl(t1, two_pop(t1)) else "pop"
say(f"\nFrozen: direct RP3 b={brp3}, EASE l={bease}, album RP3 b={balb}; best direct = {dir_best}; best two-stage = {two_best}.\n")
two_f = (lambda d: two_rp3(d, balb)) if two_best == "rp3" else two_pop
say("| population | quantity | value |\n|---|---|---|")
for lab, d in (("R0 val", Fv), ("R0 val T1", Fv[Fv.tag == "T1"]), ("R0 val T2", Fv[Fv.tag == "T2"]), ("R0 val T3", Fv[Fv.tag == "T3"]),
               ("person strict", P)):
    say(f"| {lab} | **best direct ({dir_best}) - best two-stage ({two_best})** | {fmt(boot(d, direct(d, dcols[dir_best]) - two_f(d)))} |")
    for k in (f"rp3 b={brp3}", f"ease l={bease}", "pop w=120", "own items (neg)"):
        say(f"| {lab} | direct {k} - two-stage pop | {fmt(boot(d, direct(d, dcols[k]) - two_pop(d)))} |")
    say(f"| {lab} | two-stage RP3 album - two-stage pop | {fmt(boot(d, two_rp3(d, balb) - two_pop(d)))} |")
    say(f"| {lab} | album R@100: RP3 - pop | {fmt(boot(d, alb_rp3(d, balb) - alb_pop(d)))} |")
    say(f"| {lab} | levels: album pop / album RP3 / two pop / two RP3 / direct pop / RP3 / EASE / neg | "
        f"{lvl(d, alb_pop(d)):.2f} / {lvl(d, alb_rp3(d, balb)):.2f} / {lvl(d, two_pop(d)):.2f} / {lvl(d, two_rp3(d, balb)):.2f} / "
        f"{lvl(d, direct(d, 'd120')):.2f} / {lvl(d, direct(d, dcols[f'rp3 b={brp3}'])):.2f} / {lvl(d, direct(d, dcols[f'ease l={bease}'])):.2f} / "
        f"{lvl(d, direct(d, 'neg')):.2f} |")
    ga, gt = lvl(d, alb_rp3(d, balb) - alb_pop(d)), lvl(d, two_rp3(d, balb) - two_pop(d))
    say(f"| {lab} | carry-over factor (two-stage gain / album gain) | {gt / ga if abs(ga) > 1e-9 else float('nan'):.2f} |")
say("")

# ---------------- P4
say("## P4: controls and leftovers\n")
for lab, d in (("R0 val", Fv), ("person strict", P)):
    say(f"- {lab}: two-stage pop w=30 r*, seeded ties {lvl(d, two_pop(d)):.2f}, index ties {lvl(d, two_pop_i(d)):.2f}; "
        f"difference {fmt(boot(d, two_pop_i(d) - two_pop(d)))}")
R4 = ("rstar", "feat", "pos", "buyers")
fv, pp = known(Fv), known(P)


def cvec(d, idx_units=None):
    return [per_cart(d, C(d, r)).v.mean() for r in R4]


tau0 = kendalltau(cvec(fv), cvec(pp)).statistic
rnd = np.random.default_rng(0)
fu, pu = fv.fan.unique(), pp.cart.unique()
fg, pg = {u: g for u, g in fv.groupby("fan")}, {u: g for u, g in pp.groupby("cart")}
taus = []
for _ in range(1000):
    a = pd.concat([fg[u].assign(cart=fg[u].cart.astype(str) + f"_{i}") for i, u in enumerate(rnd.choice(fu, len(fu)))])
    b = pd.concat([pg[u].assign(cart=f"{i}") for i, u in enumerate(rnd.choice(pu, len(pu)))])
    t = kendalltau(cvec(a), cvec(b)).statistic
    taus.append(0.0 if np.isnan(t) else t)
say(f"- H4 without the random anchor, R0 val (known size) vs person strict over {R4}: tau {tau0:.2f}, "
    f"bootstrap [{np.quantile(taus, .025):.2f}, {np.quantile(taus, .975):.2f}]")
say("  fan order: " + " > ".join(sorted(R4, key=lambda r: -lvl(fv, C(fv, r)))) + "; person order: "
    + " > ".join(sorted(R4, key=lambda r: -lvl(pp, C(pp, r)))))
open(D + "results_r1.md", "w").write("\n".join(out) + "\n")

# reproduction of the person: the round-2 strict rows' columns, one origin at a time against person_cases' list
po = pd.read_parquet(D + "rows_person_strict.parquet")
pn = pd.read_parquet(D + "rows_person_strict_r1.parquet")
same = [c for c in po.columns if c in pn.columns]
ok = po.sort_values(["origin", "target"]).reset_index(drop=True)[same].equals(pn.sort_values(["origin", "target"]).reset_index(drop=True)[same])
say(f"\nReproduction, person strict: round-2 {po.shape}, review-1 {pn.shape}, round-2 columns equal: {ok}")
open(D + "results_r1.md", "w").write("\n".join(out) + "\n")
