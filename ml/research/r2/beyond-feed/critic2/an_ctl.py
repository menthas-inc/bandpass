"""critic-2: tables for ctl.py rows against C2's."""
import numpy as np, pandas as pd
from scipy.stats import binomtest
def prep(R):
    R = R.copy(); R["hit"] = R["rank"].astype(float).fillna(np.inf) < 100
    return R.sort_values(["ranker", "origin", "fan", "target"])


def cmp(sub, a, b, cl, boot=10000):
    A, B = sub[sub.ranker == a], sub[sub.ranker == b]
    assert (A[["origin", "fan", "target"]].values == B[["origin", "fan", "target"]].values).all()
    ha, hb = A.hit.values, B.hit.values
    if not len(ha):
        return "no targets"
    x, y = int((ha & ~hb).sum()), int((~ha & hb).sum())
    g = pd.DataFrame({"c": A[cl].values, "a": ha, "b": hb}).groupby("c").agg(a=("a", "sum"), b=("b", "sum"), n=("a", "size"))
    i = np.random.default_rng(0).integers(0, len(g), (boot, len(g)))
    dm = 100 * (g.a.values[i].sum(1) - g.b.values[i].sum(1)) / g.n.values[i].sum(1)
    return (f"{100 * (ha.sum() - hb.sum()) / len(ha):+.2f} [{np.quantile(dm, .025):+.2f}, {np.quantile(dm, .975):+.2f}] "
            f"({int(ha.sum())} vs {int(hb.sum())} of {len(ha)}, {len(g)} clusters), {x}:{y} p {binomtest(x, x + y).pvalue if x + y else 1:.2f}")


D = "/work/research/r2/beyond-feed/"
C = prep(pd.read_parquet(D + "rows_C2.parquet")); X = prep(pd.read_parquet(D + "critic2/rows_ctl.parquet"))
a = C[C.ranker == "rp3"].set_index(["origin", "fan", "target"])["rank"]; b = X[X.ranker == "rp3"].set_index(["origin", "fan", "target"])["rank"]
print("rp3 reproduces C2:", bool((a.sort_index().fillna(-1).values == b.sort_index().fillna(-1).values).all()), len(a), len(b))
R = pd.concat([C[C.ranker.isin(["pop|w=60", "pop|w=120"])], X[X.ranker != "pop|w=60"]]).rename(columns={"tag": "stratum"})
R = R.sort_values(["ranker", "origin", "fan", "target"]); R["cl"] = R.fan
R["agecls"] = np.where(R.age_d.isna(), "unknown", np.where(R.age_d <= 14, "young", "old"))
for st in ("uniform", "R0"):
    S = R[R.stratum == st]
    print(f"\n# {st}: hits all / old / unknown")
    for n in sorted(S.ranker.unique()):
        s = S[S.ranker == n]; print(f"- {n}: {int(s.hit.sum())} / {int(s[s.agecls == 'old'].hit.sum())} / {int(s[s.agecls == 'unknown'].hit.sum())}")
    for lab, sub in (("all", S), ("old", S[S.agecls == "old"]), ("old+unknown", S[S.agecls != "young"])):
        print(f"## {st} {lab}")
        for x, y in (("rp3", "pop|all"), ("rp3", "pop|w=365"), ("rp3", "bandpop|all"), ("rp3", "rp3|shuf"), ("rp3|b=0.5", "rp3"),
                     ("pop|all", "pop|w=60"), ("rp3|shuf", "pop|w=60")):
            print(f"- {x} - {y}: {cmp(sub, x, y, 'cl')}")
