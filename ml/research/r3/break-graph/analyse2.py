"""break-graph addendum 2 tables (B1 to B6). 0 calls.   ml/bin/py research/r3/break-graph/analyse2.py -> out/tables2.md"""
import os, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from scipy.stats import kendalltau
from lib import evalkit as ek

O = "/work/research/r3/break-graph/out/"
F = pd.read_parquet(O + "fans.parquet")
MET = ["recall@100", "recall@20", "ndcg@20"]
L = []
say = lambda *a: (print(*a, flush=True), L.append(" ".join(str(x) for x in a)))
uni = lambda bk: set(F[(F.stratum == "uniform") & (F.bucket == bk)].fan)


def cm(R):
    return pd.concat({n: ek.case_metrics(g).set_index(["fan", "origin"])[MET + ["ceiling"]] * 100 for n, g in R.groupby("ranker")}, axis=1).dropna()


def boot(M, a, b, metric="recall@100", q=(.025, .975), n=2000):
    fans = M.index.get_level_values(0).values; d = (M[(a, metric)] - M[(b, metric)]).values
    fc, fi = pd.factorize(fans); rng = np.random.default_rng(0); cnt = np.bincount(fc); s = np.bincount(fc, d)
    B = np.array([(k * s).sum() / (k * cnt).sum() for k in (np.bincount(rng.integers(0, len(fi), len(fi)), minlength=len(fi)) for _ in range(n))])
    return (d.mean(),) + tuple(np.quantile(B, q))


f2 = lambda x: f"{x[0]:+.2f} [{x[1]:+.2f}, {x[2]:+.2f}]"
best = lambda M, names: max([n for n in names if (n, "recall@100") in M], key=lambda n: M[(n, "recall@100")].mean())
lev = lambda M, n: M[(n, "recall@100")].mean()

say("# break-graph addendum 2 tables (pin crawl-20261018T183556, 0 calls)")

# ---------------------------------------------------------------- B1
say("\n## B1: shares against the history-matched holdout (RHM), uniform fans")
for bk, art, mt in (("val", "rhcb", "rhm"), ("train", "rhcb", "rhm"), ("val", "rhb", "rhmb"), ("val", "rhc", "rhmc")):
    ps = {m: O + f"{m}_{bk}.parquet" for m in ("rh", mt, art)}
    if not all(os.path.exists(p) for p in ps.values()):
        say(f"- {bk} {art}: missing", [m for m, p in ps.items() if not os.path.exists(p)]); continue
    Ms = {}
    for m, p in ps.items():
        R = pd.read_parquet(p); R = R[R.fan.isin(uni(bk)) & R.ranker.isin(["pop60m", "pop2", "popall", "rp3", "RP3*", "own"])]
        Ms[m] = cm(R)
    bp = {m: best(M, ["pop60m", "pop2", "popall"]) for m, M in Ms.items()}
    say(f"### {bk}, {art.upper()} against {mt.upper()}: best pop " + ", ".join(f"{m} {b}" for m, b in bp.items()))
    for g in ("rp3", "RP3*", "own"):
        D = {m: (M[(g, "recall@100")] - M[(bp[m], "recall@100")]).groupby(level=0).mean() for m, M in Ms.items()}
        fans = D["rh"].index.intersection(D[mt].index).intersection(D[art].index)
        a, h, b = (D[m][fans].values for m in ("rh", mt, art))
        rng = np.random.default_rng(0); S, HL, DM, DD = [], [], [], []
        for _ in range(2000):
            k = rng.integers(0, len(fans), len(fans))
            S.append(1 - b[k].mean() / h[k].mean()); HL.append(1 - h[k].mean() / a[k].mean()); DM.append(h[k].mean()); DD.append(h[k].mean() - b[k].mean())
        qq = lambda x: f"[{np.quantile(x, .025):.0%}, {np.quantile(x, .975):.0%}]"
        say(f"- {g}, {len(fans)} fans: Delta RH {a.mean():+.2f}, {mt.upper()} {h.mean():+.2f} [{np.quantile(DM, .025):+.2f}, {np.quantile(DM, .975):+.2f}], {art.upper()} {b.mean():+.2f}; "
            f"{mt.upper()} - {art.upper()} {h.mean() - b.mean():+.2f} [{np.quantile(DD, .025):+.2f}, {np.quantile(DD, .975):+.2f}]; "
            f"siblings vs matched {1 - b.mean() / h.mean():.0%} {qq(S)}; history loss, share of RH {1 - h.mean() / a.mean():.0%} {qq(HL)}")

# ---------------------------------------------------------------- B2 to B5
B = O + "parts/../fwd2_{}.parquet"
for bk in ("train", "val"):
    p = O + f"fwd2_{bk}.parquet"
    if not os.path.exists(p):
        say(f"\n(fwd2 {bk} missing)"); continue
    R = pd.read_parquet(p); R = R[R.fan.isin(uni(bk))]
    pt = O + f"fwd2thin_{bk}.parquet"
    if os.path.exists(pt):  # addendum 3 C1
        Th = pd.read_parquet(pt); Th = Th[Th.fan.isin(uni(bk))]
        say(f"\n## C1 density control, uniform {bk}: today's graph thinned to the entry count at s (mean kept fraction {Th.frac.mean():.2f})")
        Mc = cm(pd.concat([R[R.ranker.isin(["rp3@today", "rp3@s", "RP3*@today", "RP3*@s"])], Th.drop(columns="frac")]))
        for g in ("rp3", "RP3*"):
            a, t, s_ = (Mc[(f"{g}@{x}", "recall@100")].groupby(level=0).mean() for x in ("today", "thin", "s"))
            fans = a.index; rng = np.random.default_rng(0); Sh = []
            for _ in range(2000):
                k = fans[rng.integers(0, len(fans), len(fans))]
                Sh.append((a[k] - t[k]).mean() / (a[k] - s_[k]).mean())
            say(f"- {g}: today {a.mean():.2f}, thin {t.mean():.2f}, s {s_.mean():.2f}; today - thin {f2(boot(Mc, g + '@today', g + '@thin'))}; thin - s {f2(boot(Mc, g + '@thin', g + '@s'))}; "
                f"density share {(a - t).mean() / (a - s_).mean():.0%} [{np.quantile(Sh, .025):.0%}, {np.quantile(Sh, .975):.0%}]")
    nr = R.ranker.nunique()
    S = pd.read_parquet(O + f"spec_fwd_{bk}.parquet"); BM = pd.read_parquet(O + "bandmap.parquet").set_index("ent").band.to_dict()
    hb = {int(f): {BM.get(e) for e in h} - {None} for f, h in zip(S.fan, S.history)}
    R["rep"] = [BM.get(t) in hb.get(int(f), set()) for f, t in zip(R.fan, R.target)]
    st = dict(zip(S.fan.astype(int), S.start))
    M = cm(R)
    say(f"\n## B2: freshness vs later purchases, FWD uniform {bk}: {R.fan.nunique()} fans, {len(M)} cases, {len(R) // nr} targets, ceiling {M[('rp3@s', 'ceiling')].mean():.1f}")
    say("levels R@100: " + ", ".join(f"{n} {lev(M, n):.2f}" for n in sorted({c[0] for c in M.columns}, key=lambda n: -lev(M, n))))
    early = M.index.get_level_values(0).map(lambda f: st[int(f)] < ek.ms("2026-04-01")).values
    for g in ("rp3", "RP3*"):
        for name, a, b in (("total today - m0", "today", "m0"), ("later purchases today - s", "today", "s"), ("freshness s - m0", "s", "m0"),
                           ("s - s30", "s", "s30"), ("s30 - m0", "s30", "m0"), ("same-fan later purchases today_hp - s_hp", "today_hp", "s_hp"),
                           ("horizon fans today - today_hp", "today", "today_hp"), ("horizon fans at s: s - s_hp", "s", "s_hp"),
                           ("admission by today in run.py's as-of: m0x - m0", "m0x", "m0")):
            x = boot(M, f"{g}@{a}", f"{g}@{b}")
            say(f"- {g} {name}: R@100 {f2(x)}; early cuts {f2(boot(M[early], f'{g}@{a}', f'{g}@{b}'))}; late cuts {f2(boot(M[~early], f'{g}@{a}', f'{g}@{b}'))}")

    say(f"\n## B3: graph vs the best non-graph baseline, cut matched, FWD uniform {bk} (all targets)")
    base = lambda c: [f"{k}@{c}" for k in ("pop7", "pop30", "pop60", "pop180", "pop365", "dec30", "dec90", "bandpop60", "merge10", "merge20", "merge50", "merge100")] + ["own"]

    def against(Mx, label):
        for c, graphs in (("m0", ("rp3@m0", "RP3*@m0", "rp3@m0x")), ("s", ("rp3@s", "RP3*@s")), ("today", ("rp3@today",))):
            cb = "s" if c == "today" else c
            bb = best(Mx, base(cb)); bm = best(Mx, [b for b in base(cb) if b.startswith("merge")]); bpp = best(Mx, [b for b in base(cb) if b.startswith(("pop", "dec", "band"))])
            say(f"- {label}, cut {c}: best non-graph {bb} {lev(Mx, bb):.2f} (best pop {bpp} {lev(Mx, bpp):.2f}, best merge {bm} {lev(Mx, bm):.2f}, own {lev(Mx, 'own'):.2f})")
            for g in graphs:
                say(f"  - {g} {lev(Mx, g):.2f} - {bb}: R@100 {f2(boot(Mx, g, bb))}; R@20 {f2(boot(Mx, g, bb, 'recall@20'))}; nDCG@20 {f2(boot(Mx, g, bb, 'ndcg@20'))}; vs own R@100 {f2(boot(Mx, g, 'own'))}; vs {bpp} R@100 {f2(boot(Mx, g, bpp))}")
        return best(Mx, base("s"))

    against(M, "all targets")
    say(f"\n## B4: discovery (targets whose band is not in the history), FWD uniform {bk}")
    Mn = cm(R[~R.rep]); Mr = cm(R[R.rep])
    say(f"band-new: {int((~R.rep).sum()) // nr} targets, {len(Mn)} cases; band repeats: {int(R.rep.sum()) // nr} targets, {len(Mr)} cases")
    bn = against(Mn, "band-new")
    x95 = boot(Mn, "rp3@s", bn); x99 = boot(Mn, "rp3@s", bn, q=(.005, .995))
    say(f"- B4 registered: rp3@s - {bn} (band-new, rule-picked): R@100 {f2(x95)}; Bonferroni (99%) [{x99[1]:+.2f}, {x99[2]:+.2f}]; R@20 {f2(boot(Mn, 'rp3@s', bn, 'recall@20'))}; nDCG@20 {f2(boot(Mn, 'rp3@s', bn, 'ndcg@20'))}")
    if bk == "train":
        say(f"- B5 frozen for the locked bucket: the band-new non-graph baseline is {bn}")
    against(Mr, "band repeats")

    if bk == "train":
        say("\n## B6: Kendall tau, RH (uniform train) vs FWD on common fans, shared rankers")
        rh = pd.read_parquet(O + "rh_train.parquet"); rh = rh[rh.fan.isin(uni("train"))]
        common = set(rh.fan) & set(R.fan)
        Mh = cm(rh[rh.fan.isin(common) & rh.ranker.isin(["pop60m", "rp3", "RP3*", "own"])]); Mf = M[M.index.get_level_values(0).isin(common)]
        for c in ("m0", "s"):
            pairs = [("pop60m", f"pop60@{c}"), ("rp3", f"rp3@{c}"), ("RP3*", f"RP3*@{c}"), ("own", "own")]
            a = [lev(Mh, x) for x, _ in pairs]; b = [lev(Mf, y) for _, y in pairs]
            fh, ff = Mh.index.get_level_values(0).values, Mf.index.get_level_values(0).values
            ah = np.stack([Mh[(x, "recall@100")].values for x, _ in pairs], 1); af = np.stack([Mf[(y, "recall@100")].values for _, y in pairs], 1)
            gh = pd.DataFrame(ah).groupby(fh).sum(); gf = pd.DataFrame(af).groupby(ff).sum(); nh = pd.Series(fh).value_counts(); nf = pd.Series(ff).value_counts()
            fans = gh.index.intersection(gf.index); rng = np.random.default_rng(0); T = []
            for _ in range(1000):
                k = fans[rng.integers(0, len(fans), len(fans))]
                T.append(kendalltau(gh.loc[k].sum() / nh[k].sum(), gf.loc[k].sum() / nf[k].sum()).statistic)
            say(f"- RH vs FWD@{c}, {len(fans)} fans, {len(pairs)} rankers: tau {kendalltau(a, b).statistic:+.2f} (fan bootstrap 95% [{np.quantile(T, .025):+.2f}, {np.quantile(T, .975):+.2f}]); "
                f"RH {' > '.join(x for _, x in sorted(zip(a, [p[0] for p in pairs]), reverse=True))}; FWD@{c} {' > '.join(x for _, x in sorted(zip(b, [p[1] for p in pairs]), reverse=True))}")

open(O + "tables2.md", "w").write("\n".join(L) + "\n")
