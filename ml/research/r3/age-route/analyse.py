"""r3-age-route analysis (prereg.md): H0 by age bin, H1 cold on young, H2 slice vs all tuning, H3 route, H4 fixed split.
    ml/bin/py research/r3/age-route/analyse.py [rh rhc tc]    -> out/tables.md
Selection on train-bucket uniform fans under TC (prereg); report on val-bucket uniform (R0, ooe beside)."""
import sys
sys.path.insert(0, "/work/research/r3/age-route")
import numpy as np, pandas as pd
from lib_an import *

PARENTS = ["pop60m", "pop2", "rp3", "RP3*", "ease1000", "012"]
COLD = ["pop7d", "pop14d", "pop30d", "pop60d", "pop90d", "pop60m", "pop2", "ownband", "ownlabel", "coband", "colabel"]
CAT = ["rp3", "RP3*", "rp3b5", "ease300", "ease1000", "ease3000", "ease10000", "012"]
FAM = {"pop window": ["pop7d", "pop14d", "pop30d", "pop60d", "pop90d"], "rp3 beta": ["rp3", "RP3*", "rp3b5"],
       "ease lambda": ["ease300", "ease1000", "ease3000", "ease10000"]}
L = []
say = lambda *a: (print(*a, flush=True), L.append(" ".join(map(str, a))))


class Pop:
    def __init__(self, mode):
        R, S = load(mode)
        self.mode = mode
        self.key, self.cols, self.names = wide(R)
        self.codes, self.fans, self.Ts = case_index(self.key)
        self.n = len(self.fans)
        st = S.groupby("fan").stratum.apply(set).to_dict()
        from lib_an import np as _
        import hashlib
        bk = lambda f: (lambda h: "train" if h < 60 else "val" if h < 80 else "locked")(int(hashlib.md5(f"bandpass-r0-bucket:{int(f)}".encode()).hexdigest(), 16) % 100)
        self.bucket = np.array([bk(f) for f in self.fans])
        self.strat = [st.get(f, set()) for f in self.fans]
        self.two = mode == "tc"

    def sel(self, stratum, bucket):
        return np.array([(stratum in s) and b == bucket for s, b in zip(self.strat, self.bucket)])

    def pc(self, hit, mask):
        return per_case(hit, mask, self.codes, self.n)

    def slice(self, name, B, which, K=100):
        return self.pc(slice_hits(self.cols, name, self.key, B, which, K), slice_mask(self.key, B, which))

    def route(self, cold, cat, B, q, K=100):
        return self.pc(routed_hits(self.cols, self.key, cold, cat, B, q, K), np.ones(len(self.key), bool))

    def diff(self, a, b, m):
        return boot_diff(a[m], b[m], self.fans[m], self.Ts[m] if self.two else None)


def h0(P, m):
    """the parents' paired deltas by first-sale age bin, micro over in-bin targets, case-clustered by fan."""
    bins = [(-1, 14), (14, 30), (30, 60), (60, 90), (90, 365), (365, 1e9)]
    pairs = [(a, b) for a, b in [("pop60m", "ease1000"), ("pop60m", "RP3*"), ("pop60m", "rp3"), ("pop2", "rp3"), ("pop30d", "rp3"), ("012", "ease1000"), ("pop60m", "012")] if a in P.names and b in P.names]
    tsel = m[P.codes]
    say(f"\n### H0 {P.mode.upper()} uniform val: micro R@100 delta by first-sale age bin (points), [fan{' x cutoff' if P.two else ''}]")
    say("| bin | targets | " + " | ".join(f"{a} - {b}" for a, b in pairs) + " |"); say("|---" * (len(pairs) + 2) + "|")
    a = P.key.age.values
    for lo, hi in bins:
        tm = tsel & np.isfinite(a) & (a > lo) & (a <= hi)
        cells = []
        for x, y in pairs:
            hx = (P.cols["r_all"][x].values < 100).astype(float); hy = (P.cols["r_all"][y].values < 100).astype(float)
            # micro: per-fan sums, ratio of sums under the resample
            d = boot_micro(hx - hy, tm, P)
            cells.append(f"{d[0]:+.1f} [{d[1]:+.1f}, {d[2]:+.1f}] ({int(hx[tm].sum())}:{int(hy[tm].sum())})")
        say(f"| ({lo if lo >= 0 else 0:g}, {hi:g}] | {int(tm.sum())} | " + " | ".join(cells) + " |")
    out_g = tsel & ~np.isfinite(a)
    say(f"- targets not in G (no ranker reaches them): {int(out_g.sum())} of {int(tsel.sum())}")


def boot_micro(d, tm, P, n=2000, seed=0):
    f = P.fans[P.codes][tm]; T = P.Ts[P.codes][tm]; dd = d[tm]
    if not len(dd):
        return (np.nan,) * 3
    fc, fi = pd.factorize(f); rng = np.random.default_rng(seed)
    S = np.bincount(fc, dd, len(fi)); N = np.bincount(fc, minlength=len(fi)).astype(float)
    if P.two:
        tc, ti = pd.factorize(T); key = fc * len(ti) + tc
        S2 = np.bincount(key, dd, len(fi) * len(ti)).reshape(len(fi), -1); N2 = np.bincount(key, minlength=len(fi) * len(ti)).reshape(len(fi), -1).astype(float)
    B = []
    for _ in range(n):
        k = np.bincount(rng.integers(0, len(fi), len(fi)), minlength=len(fi)).astype(float)
        if P.two:
            kt = np.bincount(rng.integers(0, len(ti), len(ti)), minlength=len(ti)).astype(float); W = np.outer(k, kt)
            B.append((S2 * W).sum() / max((N2 * W).sum(), 1))
        else:
            B.append((S * k).sum() / max((N * k).sum(), 1))
    return 100 * dd.mean(), 100 * np.quantile(B, .025), 100 * np.quantile(B, .975)


def best(P, m, names, B, which):
    lv = {n: level(P.slice(n, B, which)[m]) for n in names if n in P.names}
    return max(lv, key=lv.get), lv


def main(modes):
    Ps = {md: Pop(md) for md in modes}
    for md, P in Ps.items():
        say(f"\n## {md.upper()}: {P.n} cases; uniform train {P.sel('uniform', 'train').sum()}, val {P.sel('uniform', 'val').sum()}")
        h0(P, P.sel("uniform", "val"))
    sel = Ps.get("tc") or next(iter(Ps.values()))
    tr = sel.sel("uniform", "train")
    say(f"\n## Selection on train-bucket uniform ({sel.mode.upper()}, {tr.sum()} cases)")
    choice = {}
    for B in BS:
        c, lc = best(sel, tr, COLD + PARENTS, B, "young")
        k, lk = best(sel, tr, CAT + ["pop60m"], B, "cat")
        choice[B] = (c, k)
        say(f"- B {B}: young slice best {c} {lc[c]:.2f} (" + ", ".join(f"{n} {v:.2f}" for n, v in sorted(lc.items(), key=lambda x: -x[1])[:6]) + f"); catalog best {k} {lk[k]:.2f} (" + ", ".join(f"{n} {v:.2f}" for n, v in sorted(lk.items(), key=lambda x: -x[1])[:5]) + ")")
    grid = {}
    for B in BS:
        for cold in sorted(set([choice[B][0]] + ["pop30d", "pop60m", "ownband", "coband"]) & set(sel.names)):
            for cat in sorted(set([choice[B][1], "ease1000", "RP3*", "rp3"]) & set(sel.names)):
                for q in QS:
                    grid[(B, cold, cat, q)] = level(sel.route(cold, cat, B, q)[tr])
    pb = {n: level(sel.slice(n, 90, "all")[tr]) for n in PARENTS if n in sel.names}
    star = max(grid, key=grid.get)
    say(f"- routed grid best {star}: R@100 {grid[star]:.2f}; best parent on train {max(pb, key=pb.get)} {max(pb.values()):.2f}")
    for B in BS:
        bb = max((k for k in grid if k[0] == B), key=grid.get)
        say(f"  - B {B}: best {bb[1:]} {grid[bb]:.2f}; q curve with that pair: " + ", ".join(f"q{q} {grid[(B, bb[1], bb[2], q)]:.2f}" for q in QS))
    Bs, cold, cat, q = star
    # addendum 1, C1: the same pair mixed without the age split, q chosen on train like the route's
    ctl = lambda P, qq: P.pc((P.cols["r_all"][cold].values < qq) | (P.cols["r_all"][cat].values < 100 - qq), np.ones(len(P.key), bool))
    qc = max(QS, key=lambda qq: level(ctl(sel, qq)[tr]))
    say(f"- C1 (no age split) on train: " + ", ".join(f"q{qq} {level(ctl(sel, qq)[tr]):.2f}" for qq in QS) + f"; chosen q {qc}")
    # report on val, every protocol, every stratum
    for md, P in Ps.items():
        for st in ("uniform", "R0", "ooe"):
            m = P.sel(st, "val")
            if m.sum() < 20:
                continue
            say(f"\n### {md.upper()} {st} val: {m.sum()} cases")
            lv = {n: level(P.slice(n, Bs, "all")[m]) for n in PARENTS if n in P.names}
            bp = max(lv, key=lv.get)
            say(f"- parents R@100: " + ", ".join(f"{n} {v:.2f}" for n, v in sorted(lv.items(), key=lambda x: -x[1])) + f"; best {bp}")
            # H1: cold model on its own slice
            for B in BS:
                c = choice[B][0]
                yl = {n: level(P.slice(n, B, "young")[m]) for n in PARENTS + [c] if n in P.names}
                bpy = max((n for n in PARENTS if n in P.names), key=lambda n: yl[n])
                d = P.diff(P.slice(c, B, "young"), P.slice(bpy, B, "young"), m)
                d20 = P.diff(P.slice(c, B, "young", 20), P.slice(bpy, B, "young", 20), m)
                k = choice[B][1]
                cl = {n: level(P.slice(n, B, "cat")[m]) for n in PARENTS + [k] if n in P.names}
                bpc = max((n for n in PARENTS if n in P.names), key=lambda n: cl[n])
                dc = P.diff(P.slice(k, B, "cat"), P.slice(bpc, B, "cat"), m)
                say(f"- B {B}: young slice ({np.isfinite(P.slice(c, B, 'young')[m]).sum()} cases) {c} {yl[c]:.2f} vs best parent {bpy} {yl[bpy]:.2f}: R@100 {fmt(d)}, R@20 {fmt(d20)}; "
                    f"catalog slice {k} {cl[k]:.2f} vs {bpc} {cl[bpc]:.2f}: {fmt(dc)}")
            # H3: routed vs best parent, all targets
            rv = P.route(cold, cat, Bs, q)
            say(f"- H3 routed {star} R@100 {level(rv[m]):.2f} minus best parent {bp}: {fmt(P.diff(rv, P.slice(bp, Bs, 'all'), m))}; minus {cat} alone (all targets): {fmt(P.diff(rv, P.slice(cat, Bs, 'all'), m))}")
            # control: the same two models mixed without the age split (top q of the cold model over everything, the rest
            # from the catalog model; duplicates leave a slot empty, so the control has at most 100 distinct items)
            mix = ctl(P, qc)
            say(f"  - C1 control, no age split (top {qc} of {cold} + top {100 - qc} of {cat}): {level(mix[m]):.2f}; routed minus it {fmt(P.diff(rv, mix, m))}; C1 minus {bp} {fmt(P.diff(mix, P.slice(bp, Bs, 'all'), m))}; {cold} alone on all targets {level(P.slice(cold, Bs, 'all')[m]):.2f}")
            r20 = P.route(cold, cat, Bs, q, 20)
            say(f"  - R@20: routed {level(r20[m]):.2f} minus {bp} {fmt(P.diff(r20, P.slice(bp, Bs, 'all', 20), m))}")
            # H4: fixed separate split 20 + 80 against q*
            for qq in QS:
                if qq != q:
                    say(f"  - q {qq} (separate lists {qq} + {100 - qq}): {level(P.route(cold, cat, Bs, qq)[m]):.2f}, minus routed q*: {fmt(P.diff(P.route(cold, cat, Bs, qq), rv, m))}")
            # H2: slice-tuned vs all-tuned within each family, on val
            for fam, ns in FAM.items():
                ns = [n for n in ns if n in P.names and n in sel.names]
                a_all = max(ns, key=lambda n: level(sel.slice(n, Bs, "all")[tr]))
                for which in ("young", "cat"):
                    a_s = max(ns, key=lambda n: level(sel.slice(n, Bs, which)[tr]))
                    dd = P.diff(P.slice(a_s, Bs, which), P.slice(a_all, Bs, which), m) if a_s != a_all else (0, 0, 0, 0)
                    say(f"  - H2 {fam} {which}_{Bs}: slice-tuned {a_s} vs all-tuned {a_all}: {fmt(dd)}")
    # H7: followed bands on the probe fans; and the feed confound: the cold gain on fans who follow few bands
    import json
    pf = json.load(open("/work/research/r3/age-route/probe_fans.json"))
    nf = pd.Series([r["fan"] for r in json.load(open(D + "probe_follows.json"))]).value_counts()
    for md, P in Ps.items():
        if "followed" not in P.names:
            continue
        for bucket in ("val", "train"):
            m = np.isin(P.fans, pf[bucket])
            if m.sum() < 10:
                continue
            say(f"\n### H7 {md.upper()} probe {bucket} fans: {len(set(P.fans[m]))} fans, {m.sum()} cases")
            for B in BS:
                yf, yo = P.slice("followed", B, "young"), P.slice("ownband", B, "young")
                c = choice[B][0]
                say(f"- B {B}: young slice followed {level(yf[m]):.2f}, ownband {level(yo[m]):.2f}, {c} {level(P.slice(c, B, 'young')[m]):.2f}, pop60m {level(P.slice('pop60m', B, 'young')[m]):.2f}; followed - ownband {fmt(P.diff(yf, yo, m))}")
        # confound: ownband's young-slice gain over pop60m on fans with few follows (< 10) vs the rest, probe fans of both buckets
        allp = pf["val"] + pf["train"]
        few = np.array([nf.get(f, 0) < 10 for f in P.fans]) & np.isin(P.fans, allp)
        many = ~few & np.isin(P.fans, allp)
        for nm, m in (("follow < 10 bands", few), ("follow >= 10", many)):
            d = P.diff(P.slice("ownband", Bs, "young"), P.slice("pop60m", Bs, "young"), m)
            say(f"- feed confound, {md.upper()} probe fans who {nm} ({len(set(P.fans[m]))} fans): ownband - pop60m on young_{Bs} {fmt(d)}")
    open(D + "tables.md", "w").write("\n".join(L) + "\n")


if __name__ == "__main__":
    main(sys.argv[1:] or ["rh", "rhc", "tc"])
