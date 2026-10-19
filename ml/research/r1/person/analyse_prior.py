"""P3 tables: behaviourally weighted popularity against uniform over the same fans, the person (P3a fixed tau, P3b
forward-chained tau) and the validation fans (P3-fan); both against full-graph popularity.

    ml/bin/py research/r1/person/analyse_prior.py
"""
import sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek

D = "research/r1/person/out/prior"
f = lambda t: f"{100 * t[0]:+.2f} [{100 * t[1]:+.2f}, {100 * t[2]:+.2f}]"
s_ = lambda t: f"{100 * t[0]:.2f} [{100 * t[1]:.2f}, {100 * t[2]:.2f}]"
WIN = {"track": 120, "album": 60}
for unit in ("track", "album"):
    R = pd.read_parquet(f"{D}/person_{unit}.parquet")
    for scope in ("pre", "all"):
        Rs = R[R.tag == "pre"] if scope == "pre" else R
        by = {n: g for n, g in Rs.groupby("ranker")}
        print(f"\n### person {unit} ({scope}), carts {Rs.origin.nunique()}\n")
        print("| ranker | R@20 | R@100 | AUC | ceiling |\n|---|---|---|---|---|")
        for n, g in by.items():
            s = ek.summary(g, 1000)
            print(f"| {n} | {s_(s['recall@20'])} | {s_(s['recall@100'])} | {s_(s['auc'])} | {s_(s['ceiling'])} |")
        # P3b: tau per cart chosen on the earlier carts' mean R@100 (first cart: tau = 1; ties keep the smaller distance to 1)
        cm = {n: ek.case_metrics(g).set_index("origin")["recall@100"] for n, g in by.items() if n.startswith("bpop")}
        taus = sorted(cm, key=lambda n: abs(np.log(float(n.split("=")[1])) if n.split("=")[1] != "inf" else 9))
        pick = []
        orig = sorted(Rs.origin.unique())
        for i, o in enumerate(orig):
            if i == 0:
                pick.append("bpop|tau=1.0"); continue
            prev = orig[:i]
            pick.append(max(taus, key=lambda n: cm[n].reindex(prev).mean()))
        P3b = pd.concat([by[n][by[n].origin == o] for n, o in zip(pick, orig)]).assign(ranker="bpop|fwd")
        print(f"\nP3b picks: {pick}\n")
        print("| arm | against | R@100 | AUC | R@20 |\n|---|---|---|---|---|")
        for a, arm in (("bpop|tau=1.0", by["bpop|tau=1.0"]), ("bpop|fwd", P3b)):
            for b in ("bpop|tau=inf", f"pop|w={WIN[unit]}"):
                print(f"| {a} | {b} | " + " | ".join(f(ek.paired(arm, by[b], m)) for m in ("recall@100", "auc", "recall@20")) + " |")
        print(f"| bpop|tau=inf | pop|w={WIN[unit]} (1,000 fans vs all) | " + " | ".join(f(ek.paired(by['bpop|tau=inf'], by[f'pop|w={WIN[unit]}'], m)) for m in ("recall@100", "auc", "recall@20")) + " |")

    F = pd.read_parquet(f"{D}/fan_{unit}.parquet")
    by = {n: g for n, g in F.groupby("ranker")}
    print(f"\n### P3-fan {unit}: {F.fan.nunique()} validation fans of round0-pages100, T = 2026-07-01\n")
    print("| ranker | R@20 | R@100 | AUC | ceiling |\n|---|---|---|---|---|")
    for n, g in by.items():
        s = ek.summary(g, 1000)
        print(f"| {n} | {s_(s['recall@20'])} | {s_(s['recall@100'])} | {s_(s['auc'])} | {s_(s['ceiling'])} |")
    for b in ("bpop|tau=inf", f"pop|w={WIN[unit]}"):
        print(f"- bpop|tau=1.0 - {b}: " + "; ".join(f"{m} {f(ek.paired(by['bpop|tau=1.0'], by[b], m))}" for m in ("recall@100", "auc", "recall@20")))
