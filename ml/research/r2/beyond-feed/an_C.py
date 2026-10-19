"""Tables for C1 (person, rows_C1) and C2 (fan holdout, rows_C2), prereg addendum 2.
    ml/bin/py research/r2/beyond-feed/an_C.py C1|C2"""
import sys
import numpy as np, pandas as pd
from scipy.stats import binomtest, kendalltau

D = "/work/research/r2/beyond-feed/"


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


def tau(R, names):
    return {n: int(R[R.ranker == n].hit.sum()) for n in names}


if sys.argv[1] == "C1":
    import glob; R = prep(pd.concat([pd.read_parquet(p) for p in glob.glob(D + "C1parts/*.parquet")])); R = R[R.avail]; print("carts", R.origin.nunique())
    R["o"] = pd.to_datetime(R.origin, unit="ms")
    old = R.age_d > 14
    deliv = lambda yw, fw: ((R.age_d <= yw) & R.followed) | (R.fanbuy_d <= fw)
    for yw, fw in ((14, 14), (14, 60), (30, 30), (60, 60)):
        m = ~deliv(yw, fw); sub = R[m]
        print(f"\n## not feed-delivered at {yw}/{fw}: {int((sub.ranker == 'pop|w=60').sum())} targets")
        for a, b in (("pop|w=120", "pop|w=60"), ("pop|w=120", "rp3"), ("pop|w=120", "ease"), ("pop|w=120", "012"),
                     ("feed-mix", "pop|w=60"), ("bcnew-mix", "pop|w=60"), ("rp3", "pop|w=60"), ("ease", "pop|w=60"), ("012", "pop|w=60")):
            print(f"- {a} - {b}: {cmp(sub, a, b, 'origin')}")
    print("\n## Old targets (> 14 d)")
    for a, b in (("pop|w=120", "pop|w=60"), ("bcnew-mix", "pop|w=60"), ("bcnew-mix", "pop|w=120"), ("rec-mix", "pop|w=60"),
                 ("rp3", "pop|w=60"), ("ease", "pop|w=60"), ("012", "pop|w=60"), ("pop|w=120", "rp3"), ("pop|w=120", "ease"), ("pop|w=120", "012")):
        print(f"- {a} - {b}: {cmp(R[old], a, b, 'origin')}")
    print("\n## hits by ranker: all / old / young / not-delivered 14/14")
    for n in sorted(R.ranker.unique()):
        s = R[R.ranker == n]
        print(f"- {n}: {int(s.hit.sum())} / {int(s[s.age_d > 14].hit.sum())} / {int(s[s.age_d <= 14].hit.sum())} / {int(s[~(((s.age_d <= 14) & s.followed) | (s.fanbuy_d <= 14))].hit.sum())}")
    print("\n## uplift band (14/14): feed-delivered targets credited at c")
    dl = deliv(14, 14)
    for c in (0, .25, .5, .75, 1):
        tot = lambda n: (R[(R.ranker == n) & ~dl].hit.sum() + c * R[(R.ranker == n) & dl].hit.sum())
        den = (~dl[R.ranker == "pop|w=60"]).sum() + c * dl[R.ranker == "pop|w=60"].sum()
        print(f"- c={c}: feed-mix - pop60 {100 * (tot('feed-mix') - tot('pop|w=60')) / den:+.2f}; pop120 - pop60 {100 * (tot('pop|w=120') - tot('pop|w=60')) / den:+.2f}")
    print("\n## C3 ceiling, Old availability-proven targets")
    p = R[(R.ranker == "pop|w=60") & old]
    for per, m in (("pooled", p.o >= "2022"), ("E1 2024+", p.o >= "2024"), ("E1b", p.o < "2024")):
        q = p[m]
        print(f"- {per}: {len(q)} Old; in owned+followed discographies {int(q.in_disc.sum())} ({100 * q.in_disc.mean():.0f}%), of them cold in G {int((q.in_disc & q.cold).sum())}; in G {int((~q.cold).sum())}")
    names = ["pop|w=60", "pop|w=120", "rp3", "ease", "rec-mix", "bcnew-mix"]
    print("\nOLD hits for transfer:", tau(R[old], names))
else:
    R = prep(pd.read_parquet(D + "rows_C2.parquet")).rename(columns={"tag": "stratum"})
    R["agecls"] = np.where(R.age_d.isna(), "unknown", np.where(R.age_d <= 14, "young", "old"))
    # addendum 3: old by first sale (earliest dated purchase by another fan > 14 d before this fan's purchase)
    import pickle; sys.path.insert(0, "/work"); from lib import evalkit as ek
    W = pickle.load(open(D + "fanW.pkl", "rb"))[0]; to = ek.unit_of(W, "album")
    E = W.edges[W.edges.src != "p20"][["fan", "key", "t"]].assign(ent=lambda d: d.key.map(to)).groupby(["ent", "fan"]).t.min().reset_index()
    E = E.sort_values(["ent", "t"]); E["r"] = E.groupby("ent").cumcount(); E = E[E.r < 2]
    first = {(e, r): (f, t) for e, f, t, r in zip(E.ent, E.fan, E.t, E.r)}
    tp = W.edges[W.edges.src == "p100"].assign(ent=lambda d: d.key.map(to)).groupby(["fan", "ent"]).t.min().to_dict()
    def fs(f, e):
        a = first.get((e, 0)); b = first.get((e, 1))
        o = b if a and a[0] == f else a
        return o[1] if o and o[0] != f else np.nan
    k = R[R.ranker == "pop|w=60"][["fan", "target"]].drop_duplicates()
    k["gap"] = [(tp[(f, e)] - fs(f, e)) / ek.DAY for f, e in zip(k.fan, k.target)]
    R = R.merge(k, on=["fan", "target"])
    R["old_fs"] = (R.gap > 14) & ~(R.age_d <= 14)
    print("old by first sale:", int(R[R.ranker == "pop|w=60"].old_fs.sum()), "of", int((R.ranker == "pop|w=60").sum()))
    R["cl"] = R.fan
    for st in ("uniform", "R0", "ooe"):
        S = R[R.stratum == st]
        p = S[S.ranker == "pop|w=60"]
        print(f"\n# {st}: {p.fan.nunique()} fans, {p.groupby(['fan', 'origin']).ngroups} cases, {len(p)} targets "
              f"(old {int((p.agecls == 'old').sum())}, young {int((p.agecls == 'young').sum())}, unknown {int((p.agecls == 'unknown').sum())}); "
              f"in G {100 * p.in_universe.mean():.1f}%; old in G {100 * p[p.agecls == 'old'].in_universe.mean():.1f}%")
        print("| ranker | all | old | young | unknown |\n|---|---|---|---|---|")
        for n in ["pop|w=60", "pop|w=120", "rp3", "ease", "own-new", "own-new-mix", "ownold-mix"]:
            s = S[S.ranker == n]
            print(f"| {n} | {int(s.hit.sum())} | " + " | ".join(str(int(s[s.agecls == k].hit.sum())) for k in ("old", "young", "unknown")) + " |")
        for cls in ("old", "young", "unknown", "old_fs"):
            sub = S[S.old_fs] if cls == "old_fs" else S[S.agecls == cls]
            best = max(("pop|w=60", "pop|w=120"), key=lambda n: sub[sub.ranker == n].hit.sum())
            print(f"\n## {st}, {cls} (best pop: {best})")
            for a, b in (("own-new-mix", best), ("own-new-mix", "pop|w=60"), ("ownold-mix", best), ("pop|w=120", "pop|w=60"),
                         ("rp3", best), ("ease", best)):
                print(f"- {a} - {b}: {cmp(sub, a, b, 'cl')}")
        names = ["pop|w=60", "pop|w=120", "rp3", "ease", "own-new-mix", "ownold-mix"]
        print("OLD hits for transfer:", tau(S[S.agecls == "old"], names))
