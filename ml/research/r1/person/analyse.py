"""Tables from grid.py's rows: per unit and target, every ranker's summary (cart interval), the paired difference against
the fixed best baseline (cart interval, cart-only bootstrap, leave-one-cart-out jackknife and sign stability), and the
power table.

    ml/bin/py research/r1/person/analyse.py research/r1/person/out/grid-2024-g72 [pre|all]
"""
import os, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek

D = sys.argv[1]
SCOPE = sys.argv[2] if len(sys.argv) > 2 else "pre"
SINCE = ek.ms(sys.argv[3]) if len(sys.argv) > 3 else 0
TAGOUT = sys.argv[4] if len(sys.argv) > 4 else ""
BEST = {"recall@100": {"track": "pop|w=120", "album": "pop|w=60", "band": "rp3|a=0.5,b=0.25", "label": "rp3|a=0.5,b=0.25"},
        "auc": {"track": "pop|w=365", "album": "ctl|own", "band": "rp3|a=0.5,b=0.0", "label": "rp3|a=0.5,b=0.0"}}
COMP = ["pop|w=30", "pop|w=365", "pop|w=None", "rp3|a=0.5,b=0.0", "ctl|own", "pop|w=60", "pop|w=120", "rp3|a=0.5,b=0.25"]
f = lambda t, k=100: f"{k * t[0]:.2f} [{k * t[1]:.2f}, {k * t[2]:.2f}]"
Z = 1.96 + 0.84


def per_cart(rows, metric):
    cm = ek.case_metrics(rows).sort_values("origin")
    return cm.set_index("origin")[metric]


def cart_boot(d, boot=4000, seed=0):
    rnd = np.random.default_rng(seed)
    d = np.asarray(d.dropna())
    b = d[rnd.integers(0, len(d), (boot, len(d)))].mean(1)
    return d.mean(), np.quantile(b, .025), np.quantile(b, .975)


def jack(d):
    d = np.asarray(d.dropna()); n = len(d)
    th = np.array([np.delete(d, i).mean() for i in range(n)])
    se = np.sqrt((n - 1) / n * ((th - th.mean()) ** 2).sum())
    return se, th.min(), th.max()


def sim_power(d, delta, n, boot=400, reps=300, seed=1):
    """Share of simulated studies of n carts (resampled from the centred per-cart differences, shifted by delta) whose
    cart-bootstrap percentile interval excludes zero."""
    rnd = np.random.default_rng(seed)
    d = np.asarray(d.dropna()); d = d - d.mean() + delta
    hit = 0
    for _ in range(reps):
        s = d[rnd.integers(0, len(d), n)]
        b = s[rnd.integers(0, n, (boot, n))].mean(1)
        hit += (np.quantile(b, .025) > 0) or (np.quantile(b, .975) < 0)
    return hit / reps


power_rows = []
for target in ("disc", "keep"):
    print(f"\n## Target: {'discovery' if target == 'disc' else 'keep'} ({SCOPE})\n")
    for unit in ek.UNITS:
        p = f"{D}/{unit}_{target}.parquet"
        if not os.path.exists(p):
            continue
        R = pd.read_parquet(p)
        R = R[R.origin >= SINCE]
        if SCOPE == "pre":
            R = R[R.tag == "pre"]
        by = {n: g for n, g in R.groupby("ranker")}
        s0 = ek.summary(by["pop|w=60"], 1000)
        print(f"### {unit}: {s0['cases']} carts, {s0['targets']} targets, reach ceiling {f(s0['ceiling'])}\n")
        print("| ranker | R@20 | R@100 | AUC |\n|---|---|---|---|")
        for n in sorted(by):
            s = ek.summary(by[n], 1000)
            print(f"| {n} | {f(s['recall@20'])} | {f(s['recall@100'])} | {f(s['auc'])} |")
        for metric in ("recall@100", "auc"):
            best = BEST[metric][unit]
            print(f"\n{metric} against the fixed best baseline {best}:\n")
            print("| ranker | paired (cart, then target) | cart-only bootstrap | LOCO jackknife SE | LOCO range | sign flips on dropping one cart |\n|---|---|---|---|---|---|")
            sds = []
            for n in [c for c in COMP + ["own|decay", "ease|l=300", "shuf-rp3|a=0.5,b=0.0", "ctl|random"] if c in by and c != best]:
                pr = ek.paired(by[n], by[best], metric)
                d = (per_cart(by[n], metric) - per_cart(by[best], metric))
                cb = cart_boot(d)
                se, lo, hi = jack(d)
                flips = "yes" if np.sign(lo) != np.sign(hi) else "no"
                print(f"| {n} | {f(pr)} | {f(cb)} | {100 * se:.2f} | [{100 * lo:.2f}, {100 * hi:.2f}] | {flips} |")
                if n in COMP:
                    sds.append(d.dropna().std(ddof=1))
                    power_rows.append((target, unit, metric, n, len(d.dropna()), d.dropna().std(ddof=1), d.mean()))
            sd = float(np.median(sds))
            print(f"\nmedian sd of per-cart differences: {100 * sd:.2f} points over {len(d.dropna())} carts; MDE at this n: {100 * Z * sd / np.sqrt(len(d.dropna())):.2f} points")

P = pd.DataFrame(power_rows, columns=["target", "unit", "metric", "against", "carts", "sd", "mean"])
P.to_csv(f"{D}/power_pairs_{SCOPE}{TAGOUT}.csv", index=False)
print("\n## Power: carts needed for 80% power at two-sided 0.05 (analytic, median sd over the fixed pairs)\n")
deltas = {"recall@100": (1, 2, 5, 10), "auc": (2, 5, 10)}
print("| target | unit | metric | sd (points) | carts now | MDE now | " + " | ".join(f"n for {d}" for d in (1, 2, 5, 10)) + " |\n|---|---|---|---|---|---|---|---|---|---|")
for (t, u, m), g in P.groupby(["target", "unit", "metric"], sort=False):
    sd = g.sd.median(); n = int(g.carts.iloc[0])
    cells = [f"{int(np.ceil((Z * sd / (d / 100)) ** 2))}" if d in deltas[m] else "" for d in (1, 2, 5, 10)]
    print(f"| {t} | {u} | {m} | {100 * sd:.1f} | {n} | {100 * Z * sd / np.sqrt(n):.1f} | " + " | ".join(cells) + " |")

# Simulation cross-check at album and track R@100, discovery, against pop|w=30 (one fixed pair).
print("\n## Simulated power (cart bootstrap interval excludes zero), discovery R@100, best vs pop|w=365 differences\n")
for unit in ("track", "album", "band"):
    p = f"{D}/{unit}_disc.parquet"
    if not os.path.exists(p):
        continue
    R = pd.read_parquet(p)
    R = R[R.origin >= SINCE]
    R = R[R.tag == "pre"] if SCOPE == "pre" else R
    by = {n: g for n, g in R.groupby("ranker")}
    d = per_cart(by["pop|w=365"], "recall@100") - per_cart(by[BEST["recall@100"][unit]], "recall@100")
    line = []
    for delta in (0.02, 0.05, 0.10):
        line.append(" ".join(f"n={n}:{sim_power(d, delta, n):.2f}" for n in (16, 40, 100)))
    print(f"- {unit}: " + " | ".join(f"delta {int(100 * dl)}: {l}" for dl, l in zip((0.02, 0.05, 0.10), line)))
