"""critic-2: what K9 and direction 2's kill can still show, from rows_C2 alone (0 calls)."""
import sys
import numpy as np, pandas as pd
from scipy.stats import kendalltau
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
R = prep(pd.read_parquet(D + "rows_C2.parquet")).rename(columns={"tag": "stratum"}); R["cl"] = R.fan
R["agecls"] = np.where(R.age_d.isna(), "unknown", np.where(R.age_d <= 14, "young", "old"))
names = ["pop|w=60", "pop|w=120", "rp3", "ease", "own-new-mix", "ownold-mix"]
for st in ("uniform", "R0"):
    S = R[R.stratum == st]
    print(f"\n# {st}")
    print("- all targets rp3 - pop60:", cmp(S, "rp3", "pop|w=60", "cl"))
    print("- all targets ease - pop60:", cmp(S, "ease", "pop|w=60", "cl"))
    # K9 projections: unknown targets all Old (likely), and the adversarial split
    keyhit = S.pivot_table(index=["origin", "fan", "target"], columns="ranker", values="hit", aggfunc="first")
    ag = S[S.ranker == "pop|w=60"].set_index(["origin", "fan", "target"]).agecls
    unk = ag == "unknown"
    rp_only = unk & keyhit["rp3"] & ~keyhit["pop|w=60"]
    for lab, oldmask in (("unknown -> Old", (ag == "old") | unk), ("adversarial (rp3-only unknown -> Young, rest Old)", (ag == "old") | (unk & ~rp_only))):
        keys = set(ag[oldmask].index)
        sub = S[[k in keys for k in zip(S.origin, S.fan, S.target)]]
        print(f"- K9 {lab}: rp3 - pop60 {cmp(sub, 'rp3', 'pop|w=60', 'cl')}; rp3 - pop120 {cmp(sub, 'rp3', 'pop|w=120', 'cl')}")
        if lab.startswith("unknown"):
            o = [int(sub[sub.ranker == n].hit.sum()) for n in names]; a = [int(S[S.ranker == n].hit.sum()) for n in names]
            print(f"  direction-2 kill under this projection: tau(Old order, all order) = {kendalltau(o, a)[0]:.2f}  old {o} all {a}")
            print("  K10 now (unknown -> Old, own-new cannot rank undated): own-new-mix - rp3", cmp(sub, "own-new-mix", "rp3", "cl"))
    # how much of the dated set is the person's neighbourhood: share of pop60 hits on dated targets
    p = S[S.ranker == "pop|w=60"]
    print(f"- pop60 hits on dated targets {int(p[p.agecls != 'unknown'].hit.sum())} of {int(p.hit.sum())}; dated share of targets {100 * (p.agecls != 'unknown').mean():.0f}%")
    print(f"- in-G share: dated {100 * p[p.agecls != 'unknown'].in_universe.mean():.1f}%, undated {100 * p[p.agecls == 'unknown'].in_universe.mean():.1f}%")
