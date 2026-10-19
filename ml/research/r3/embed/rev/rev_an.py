"""The revision's tables (prereg addendum 5), from rev/out rows. Sections are skipped while their rows are missing.
0 calls.   ml/bin/py research/r3/embed/rev/rev_an.py  -> rev/out/tables_rev.md"""
import os, pickle, sys
sys.path.insert(0, "/work/research/r3/embed/rev"); sys.path.insert(0, "/work/research/r3/embed")
from common import *
import models as M
L = []
p = lambda *a: (L.append(" ".join(str(x) for x in a)), print(*a, flush=True))
have = lambda f: os.path.exists(RO + f)
MET = ("recall@100", "recall@20", "ndcg@20")


def table(CM, a, b, title, pops=POPS, CMb=None):
    CMb = CMb or CM
    p(f"\n### {title}: {a} - {b}\n\n| Population | n | {b} R@100 | R@100 | R@20 | nDCG@20 |\n| --- | --- | --- | --- | --- | --- |")
    for st, bk, cl in pops:
        ff = [f for f in fans(CMb, b, st, bk, cl) if f in CM[a].index]
        if len(ff) < 20:
            continue
        p(f"| {lab(st, bk, cl)} | {len(ff)} | {100 * CMb[b].loc[ff, 'recall@100'].mean():.2f} | " + " | ".join(fmt(delta(CM, a, CMb, b, ff, m)) for m in MET) + " |")


sel = {}
# ---------------------------------------------------------------- A5.4 served length: the RRF grid
for mode in ("rhc", "rh"):
    if not have(f"{mode}_fuse.parquet"):
        continue
    R = pd.read_parquet(RO + f"{mode}_fuse.parquet"); CM = cms(R); S0 = cms(stored(mode))
    ff = fans(CM, "rp3_b0.25", "all", "all")
    p(f"\n## {mode}: self-check, this run's 'orig' vs the stored blend_rrf_fold (R@100, mean over {len(ff)} cases): "
      f"{100 * CM['orig'].loc[ff, 'recall@100'].mean():.3f} vs {100 * S0['blend_rrf_fold'].loc[ff, 'recall@100'].mean():.3f}; "
      f"rp3 {100 * CM['rp3_b0.25'].loc[ff, 'recall@100'].mean():.3f} vs {100 * S0['rp3_b0.25'].loc[ff, 'recall@100'].mean():.3f}")
    vf = fans(CM, "rp3_b0.25", "uniform", "val") + fans(CM, "rp3_b0.25", "R0", "val")
    g = [n for n in CM if n.startswith("rrf_")]
    p(f"\n## A5.4 {mode}: RRF grid on val (uniform + R0, {len(vf)} fans), minus rp3 b0.25\n\n| Cell | R@20 | R@100 | nDCG@20 |\n| --- | --- | --- | --- |")
    for n in sorted(g, key=lambda n: -CM[n].loc[vf, "recall@20"].mean()):
        p(f"| {n} | " + " | ".join(f"{100 * (CM[n].loc[vf, m].mean() - CM['rp3_b0.25'].loc[vf, m].mean()):+.2f}" for m in ("recall@20", "recall@100", "ndcg@20")) + " |")
    sel[mode] = max(g, key=lambda n: CM[n].loc[vf, "recall@20"].mean())
SEL = sel.get("rhc")   # A5.4: the RHC val choice is the frozen cell, applied to RH too
for mode in ("rhc", "rh"):
    if not SEL or not have(f"{mode}_fuse.parquet"):
        continue
    CM = cms(pd.read_parquet(RO + f"{mode}_fuse.parquet"))
    p(f"\n## A5.4 {mode}: selected cell {SEL} (RHC val; this mode's own val pick: {sel.get(mode)})")
    table(CM, SEL, "rp3_b0.25", f"{mode}, selected cell")
    table(CM, "rrf_k60_w1.0", "rp3_b0.25", f"{mode}, k 60 w 1 (first report's cell, masked ranks)")
# ---------------------------------------------------------------- A5.5 router on the core share of the visible history
if SEL:
    Sp = pickle.load(open(O + "split_rhc.pkl", "rb")); G = Sp["G"]; cs = Sp["cases"]; del Sp
    cix, _ = M.core_items(G.X, 10); inc = np.zeros(len(G.ents), bool); inc[cix] = True
    share = {c.fan: np.mean([inc[G.ent_index[e]] for e in c.history if e in G.ent_index]) for c in cs}
    for mode in ("rhc", "rh"):
        if not have(f"{mode}_fuse.parquet"):
            continue
        CM = cms(pd.read_parquet(RO + f"{mode}_fuse.parquet"))
        if mode == "rh":   # RH's own core and shares
            Sp = pickle.load(open(O + "split_rh.pkl", "rb")); G = Sp["G"]; cs = Sp["cases"]; del Sp
            cix, _ = M.core_items(G.X, 10); inc = np.zeros(len(G.ents), bool); inc[cix] = True
            share = {c.fan: np.mean([inc[G.ent_index[e]] for e in c.history if e in G.ent_index]) for c in cs}
        def routed(ff, s, m="recall@100"):
            use = np.array([share[f] >= s for f in ff])
            return np.where(use, CM[SEL].loc[ff, m].values, CM["rp3_b0.25"].loc[ff, m].values) - CM["rp3_b0.25"].loc[ff, m].values
        if mode == "rhc":
            p(f"\n## A5.5 router (rhc val, min over strata of the mean R@100 delta)\n\n| s | uniform | R0 | ooe | min |\n| --- | --- | --- | --- | --- |")
            best = None
            for s in (0, 0.2, 0.3, 0.4, 0.5, 0.6):
                ds = [100 * routed(fans(CM, "rp3_b0.25", st, "val"), s).mean() for st in ("uniform", "R0", "ooe")]
                p(f"| {s} | " + " | ".join(f"{d:+.2f}" for d in ds) + f" | {min(ds):+.2f} |")
                best = (min(ds), s) if best is None or min(ds) > best[0] else best
            S_R = best[1]
            for st in ("uniform", "R0", "ooe"):
                v = [share[f] for f in fans(CM, "rp3_b0.25", st, "val")]
                p(f"- core share of the visible history, {st} val: median {np.median(v):.2f}, share routed to rp3 at s {S_R}: {np.mean(np.array(v) < S_R):.2f}")
        p(f"\n### {mode}: router s {S_R} ({SEL} where the core share >= s, else rp3) - rp3 b0.25\n\n| Population | n | R@100 | R@20 | nDCG@20 |\n| --- | --- | --- | --- | --- |")
        for st, bk, cl in POPS:
            ff = fans(CM, "rp3_b0.25", st, bk, cl)
            p(f"| {lab(st, bk, cl)} | {len(ff)} | " + " | ".join(fmt(ci(routed(ff, S_R, m))) for m in MET) + " |")
# ---------------------------------------------------------------- A5.3 shuffled-iALS fusion
if have("rhc_shuf.parquet"):
    CM = cms(pd.read_parquet(RO + "rhc_shuf.parquet"))
    ff = fans(CM, "rp3_b0.25", "uniform", "val") + fans(CM, "rp3_b0.25", "uniform", "train")
    p(f"\n## A5.3 chance control (rhc, uniform val + train, {len(ff)} fans): RRF(rp3, shuffled iALS) k 60 w 1 - rp3 b0.25: "
      + "; ".join(f"{m} {fmt(delta(CM, 'rrf_k60_w1.0', CM, 'rp3_b0.25', ff, m))}" for m in MET)
      + f"; shuffled iALS alone R@100 {100 * CM['ials_fold'].loc[ff, 'recall@100'].mean():.2f}")
# ---------------------------------------------------------------- A5.1 EASE
for mode in ("rhc", "rh"):
    es = [f for f in sorted(os.listdir(RO)) if f.startswith(f"{mode}_ease") and "scale" not in f and f.endswith(".parquet")]
    if not es or not have(f"{mode}_fuse.parquet"):
        continue
    R = pd.concat([pd.read_parquet(RO + f"{mode}_fuse.parquet")] + [pd.read_parquet(RO + f) for f in es]); CM = cms(R)
    va = fans(CM, "rp3_b0.25", "all", "val")
    lams = [n for n in CM if n.startswith("ease")]
    p(f"\n## A5.1 {mode}: EASE val (pooled, R@100): " + ", ".join(f"{n} {100 * CM[n].loc[va, 'recall@100'].mean():.2f}" for n in lams)
      + f"; rp3 b0.25 {100 * CM['rp3_b0.25'].loc[va, 'recall@100'].mean():.2f}")
    E = max(lams, key=lambda n: CM[n].loc[va, "recall@100"].mean())
    for a, b in ((E, "rp3_b0.25"), ("rrf_k60_w1.0", E), (SEL, E), ("rrf_rp3_" + E, "rrf_k60_w1.0"), ("rrf_rp3_" + E, SEL)):
        if a and a in CM:
            table(CM, a, b, f"{mode}, EASE chosen on val {E}")
# ---------------------------------------------------------------- A5.2 extension scale
for mode in ("rhc", "rh"):
    for N in ("5000", "15000", "all"):
        f = f"{mode}_scale_{N}.parquet"
        if not have(f):
            continue
        CM = cms(pd.read_parquet(RO + f))
        lg = open(RO + f"log_{mode}_scale_{N}.txt").read().splitlines()
        p(f"\n## A5.2 {mode}, {N} fans, page edges + the person's lists. " + " / ".join(x.split("] ", 1)[-1] for x in lg if "fans" in x or "core" in x or "TIMING" in x or "trained" in x))
        p("ceiling (share of targets with a buyer in this graph): " + ", ".join(f"{st} {100 * CM['rp3_b0.25'].loc[fans(CM, 'rp3_b0.25', st, 'all'), 'ceiling'].mean():.1f}" for st in ("uniform", "R0", "ooe")))
        for a in ("rrf_k60_w1.0", SEL, "ials_fold"):
            if a in CM:
                table(CM, a, "rp3_b0.25", f"{mode} scale {N}")
# ---------------------------------------------------------------- A5.7 012 on this split
for mode in ("rhc", "rh"):
    if not (have(f"{mode}_012f.parquet") and have(f"{mode}_fuse.parquet")):
        continue
    CM = cms(pd.concat([pd.read_parquet(RO + f"{mode}_fuse.parquet"), pd.read_parquet(RO + f"{mode}_012f.parquet")]))
    for a, b in (("012f", "rp3_b0.25"), ("rrf_k60_w1.0", "012f"), (SEL, "012f")):
        table(CM, a, b, f"{mode}, 012 on this split")
# ---------------------------------------------------------------- addendum 6, H8: iALS beside 012f
for mode in ("rhc", "rh"):
    for sfx in ("", "_5000"):
        if not have(f"{mode}_rrf012{sfx}.parquet"):
            continue
        CM = cms(pd.read_parquet(RO + f"{mode}_rrf012{sfx}.parquet"))
        for a in [n for n in CM if n.startswith("rrf012_")]:
            table(CM, a, "012f", f"H8 {mode}{sfx}")
        es = [f for f in sorted(os.listdir(RO)) if f.startswith(f"{mode}_ease") and "scale" not in f and f.endswith(".parquet")]
        if not sfx and es:   # the frozen cell against EASE (its lambda chosen on val as in A5.1) and every baseline per stratum
            CE = cms(pd.concat([pd.read_parquet(RO + f) for f in es])); va = fans(CE, list(CE)[0], "all", "val")
            E = max([n for n in CE if n.startswith("ease")], key=lambda n: CE[n].loc[va, "recall@100"].mean())
            CM |= {E: CE[E]}
            table(CM, "rrf012_k10_w0.5", E, f"H8 {mode} frozen cell vs EASE")
        if sfx and have(f"{mode}_scale{sfx}.parquet"):   # same graph: 012f and the fusion against rp3 at 5,000 fans
            CM |= {k: v for k, v in cms(pd.read_parquet(RO + f"{mode}_scale{sfx}.parquet")).items() if k == "rp3_b0.25"}
            for a in ("012f", "rrf012_k10_w0.5"):
                table(CM, a, "rp3_b0.25", f"H8 {mode}{sfx}")
# ---------------------------------------------------------------- A5.6 GF-CF
gp = O + "rhc_k10_gfcf_grid.csv"
if os.path.exists(gp):
    g = pd.read_csv(gp); CM = cms(stored("rhc")); va = fans(CM, "rp3_b0.25", "all", "val")
    p(f"\n## A5.6 GF-CF val grid (rhc, R@100 over val cases, core albums only):\n\n{g.to_string(index=False)}\n\nfold-in iALS on the same cases: "
      f"{100 * CM['ials_d256_a0.01_l0.01_e16_fold'].loc[va, 'recall@100'].mean():.2f}; rp3 b0.25 {100 * CM['rp3_b0.25'].loc[va, 'recall@100'].mean():.2f}")
open(RO + "tables_rev.md", "w").write("# r3-embed revision tables (prereg addendum 5)\n" + "\n".join(L) + "\n")
