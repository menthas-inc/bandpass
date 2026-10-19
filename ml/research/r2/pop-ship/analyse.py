"""H2 / H3 tables from the stored rows (prereg.md): every ranker's level, then F minus each 012 under the cart-level interval
(primary), the two-stage evalkit interval, micro hits with discordant counts, and leave-one-cart-out.

    ml/bin/py research/r2/pop-ship/analyse.py person album|label     |   fan album|label"""
import json, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
D = "/work/research/r2/pop-ship/out/"
F = json.load(open("/work/research/r2/pop-ship/frozen.json"))["F"]
task, unit = sys.argv[1], sys.argv[2]
c = lambda t: f"{100*t[0]:+.2f} [{100*t[1]:+.2f}, {100*t[2]:+.2f}]"


def cartboot(a, b, metric="recall@100", boot=10000, seed=0):
    d = (ek.case_metrics(a)[metric] - ek.case_metrics(b)[metric]).values
    B = d[np.random.default_rng(seed).integers(0, len(d), (boot, len(d)))].mean(1)
    return d.mean(), np.quantile(B, .025), np.quantile(B, .975)


def micro(a, b, k=100):
    ha = a.sort_values(["fan", "origin", "target"])["rank"].astype(float).fillna(np.inf).values < k
    hb = b.sort_values(["fan", "origin", "target"])["rank"].astype(float).fillna(np.inf).values < k
    return f"{ha.sum()} vs {hb.sum()} of {len(ha)} (only F {int((ha & ~hb).sum())}, only other {int((hb & ~ha).sum())})"


def loo(a, b, metric="recall@100"):
    d = (ek.case_metrics(a)[metric] - ek.case_metrics(b)[metric]).values
    x = [(d.sum() - v) / (len(d) - 1) for v in d]
    return f"[{100*min(x):+.2f}, {100*max(x):+.2f}]"


if task == "person":
    R = pd.read_parquet(D + f"person_{unit}.parquet")
    for tie in ("index", "seed0"):
        for lab, filt in (("carts since 2021", R.origin >= 0), ("carts since 2024", R.origin >= ek.ms("2024-01-01"))):
            d = R[(R.tie == tie) & filt]
            by = {n: g.drop(columns=["tie", "in_G"]) for n, g in d.groupby("ranker")}
            n = d.origin.nunique()
            print(f"\n## {unit}, {lab} ({n} carts, {d[d.ranker == F].shape[0]} targets), tie-break {tie}")
            ceilG = d[d.ranker == F].in_G.mean()
            s0 = ek.summary(by[F], boot=500)
            print(f"ceiling (micro): G {100*ceilG:.1f}, G' {100*d[d.ranker == F].in_universe.mean():.1f}; macro G' {100*s0['ceiling'][0]:.1f}")
            print("| ranker | R@20 | R@100 | reached | micro hits@100 |\n|---|---|---|---|---|")
            for k, g in sorted(by.items()):
                s = ek.summary(g, boot=500)
                print(f"| {k} | {100*s['recall@20'][0]:.2f} | {100*s['recall@100'][0]:.2f} | {100*s['reached'][0]:.1f} | {int((g['rank'].astype(float) < 100).sum())} |")
            print(f"\n| {F} minus | cart-level (primary) | two-stage | micro | leave-one-cart-out |\n|---|---|---|---|---|")
            for o in [x for x in ("012s+d", "012s", "012p", "pop60", "pop2", "pop2m", "pop60m-l") if x in by and x != F]:
                print(f"| {o} | {c(cartboot(by[F], by[o]))} | {c(ek.paired(by[F], by[o], 'recall@100', boot=2000))} | {micro(by[F], by[o])} | {loo(by[F], by[o])} |")
    if unit == "label":
            d = R[R.tie == "index"].drop(columns=["tie", "in_G"]); by = {n: g for n, g in d.groupby("ranker")}
            print(f"\npop60m-l minus 012s, carts since 2021: cart-level {c(cartboot(by['pop60m-l'], by['012s']))}, two-stage {c(ek.paired(by['pop60m-l'], by['012s'], 'recall@100', boot=2000))}, {micro(by['pop60m-l'], by['012s'])}")
else:
    print(f"| T | ranker | R@100 | R@20 | {F} minus it, R@100 | cases |\n|---|---|---|---|---|---|")
    for T in ("T1", "T2", "T3"):
        try:
            d = pd.read_parquet(D + f"fan_{unit}_{T}.parquet")
        except FileNotFoundError:
            continue
        by = {n: g for n, g in d.groupby("ranker")}
        for k, g in sorted(by.items()):
            s = ek.summary(g, boot=500)
            dd = "" if k == F else c(ek.paired(by[F], g, "recall@100", boot=2000))
            print(f"| {T} | {k} | {100*s['recall@100'][0]:.2f} | {100*s['recall@20'][0]:.2f} | {dd} | {s['cases']} |")
    if unit == "label":
        for T in ("T1", "T2", "T3"):
            by = {n: g for n, g in pd.read_parquet(D + f"fan_{unit}_{T}.parquet").groupby("ranker")}
            print(f"{T} pop60m-l minus 012s R@100 {c(ek.paired(by['pop60m-l'], by['012s'], 'recall@100', boot=2000))}, R@20 {c(ek.paired(by['pop60m-l'], by['012s'], 'recall@20', boot=2000))}")
