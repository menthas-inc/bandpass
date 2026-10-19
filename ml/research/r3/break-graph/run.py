"""break-graph: the protocol ladder of prereg.md. 0 calls.

    ml/bin/py research/r3/break-graph/run.py rh|rhb|rhc|rhcb [val|train]   -> out/<mode>_<bucket>.parquet
    ml/bin/py research/r3/break-graph/run.py fwd                            -> out/fwd_val.parquet (FWD and FWD-asof rows)
    ml/bin/py research/r3/break-graph/run.py sel                            -> out/sel_val.parquet (KP and RND graphs)
"""
import dataclasses, gc, hashlib, os, sys, time
sys.path.insert(0, "/work/research/r3/break-graph")
from common import *
import scipy.sparse as sp
import pops
from lib import baselines as bl
from lib.port012 import Port012

OUT = D + "out/"; os.makedirs(OUT, exist_ok=True)
GAP = 72 * 3_600_000
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)
mode = sys.argv[1]; bk = sys.argv[2] if len(sys.argv) > 2 else "val"
SPEC = len(sys.argv) > 3 and sys.argv[3] == "spec"   # write the case spec (histories) for post hoc strata, then stop
assert bk in ("val", "train")

W = world(); ST = strata(W)
to = ek.unit_of(W, "album"); mine = {to(k) for k in W.owned}
fans = {f for f in ST if ek.bucket(f) == bk}
if mode == "fwd":
    fans = {f for f in fans if any(s == "uniform" for s, _ in ST[f])}
if bk == "train":  # C (uniform) and G (ooe, offw pooled with val)
    fans = {f for f in fans if any(s in ("uniform", "ooe", "offw") for s, _ in ST[f])}
NOW = int(W.edges.t.max()) + 1
W.edges["ent"] = W.edges.key.map(to)
P = W.edges[(W.edges.src == "p100") & W.edges.fan.isin(fans)]
bandof = W.meta.band.to_dict()
log(mode, bk, "fans", len(fans))


class Find:
    def __init__(self): self.p = {}
    def __call__(self, x):
        self.p.setdefault(x, x)
        while self.p[x] != x:
            self.p[x] = self.p[self.p[x]]; x = self.p[x]
        return x
    def join(self, a, b): self.p[self(a)] = self(b)


def holdout(mode):
    """(fan, history ents, hidden ents) per fan: a seeded random 20% (at least 2), hidden by group (rh: the album;
    rhb: every album of its band on the page; rhc: its 72 h cart; rhcb: both, joined; rhm: album by album, as many
    as that fan's rhcb set, prereg addendum 2 B1)."""
    MATCH = {"rhm": "rhcb", "rhmb": "rhb", "rhmc": "rhc"}   # rhmb, rhmc: matched to rhb, rhc (val; critique-1 asks every share restated)
    kk = {f: len(hid) for f, _, hid in holdout(MATCH[mode])} if mode in MATCH else None
    out = []
    for f, g in P.groupby("fan"):
        g = g.sort_values("t")
        ents = sorted(set(g.ent) - mine)
        k = max(2, int(round(0.2 * len(ents)))) if kk is None else kk.get(int(f), 0)
        if len(ents) - k < 3 or k < 2:
            continue
        uf = Find()
        for e in ents:
            uf(e)
        if mode in ("rhb", "rhcb"):
            first = {}
            for e, key in zip(g.ent, g.key):
                if e in mine:
                    continue
                b = bandof.get(key) or bandof.get(e)
                if b and not b.startswith("b?"):
                    if b in first:
                        uf.join(e, first[b])
                    else:
                        first[b] = e
        if mode in ("rhc", "rhcb"):
            t, es = g.t.values, g.ent.values
            cut = np.r_[0, np.flatnonzero(np.diff(t) > GAP) + 1, len(t)]
            for a, b in zip(cut[:-1], cut[1:]):
                c = [e for e in es[a:b] if e not in mine]
                for e in c[1:]:
                    uf.join(e, c[0])
        comp = {}
        for e in ents:
            comp.setdefault(uf(e), []).append(e)
        rng = np.random.default_rng(int(hashlib.md5(f"r3-break-graph:{mode}:{f}".encode()).hexdigest()[:8], 16))
        hid = set()
        for j in rng.permutation(len(ents)):
            if len(hid) >= k:
                break
            hid |= set(comp[uf(ents[j])])
        if len(ents) - len(hid) < 3 or len(hid) < 2:
            continue
        out.append((int(f), sorted(set(g.ent) - hid), sorted(hid)))
    return out


def drop_edges(pairs):
    """W without the (fan, ent) pairs, from every source."""
    idx = pd.MultiIndex.from_arrays([W.edges.fan.astype(np.int64).values, W.edges.ent.values])
    drop = idx.isin(pd.MultiIndex.from_tuples(list(pairs))) if pairs else np.zeros(len(W.edges), bool)
    return dataclasses.replace(W, edges=W.edges[~drop].drop(columns="ent").reset_index(drop=True)), int(drop.sum())


def free():
    """memory (3 GB box): the full edge table and the case pages are not needed once W2 exists."""
    global P
    W.edges = None; P = None; gc.collect()


class EaseK:
    """EASE^R (Steck 2019) on the K highest-degree entities, primal, float32, case rows left out. Full-core EASE (34k
    fans x 257k albums) does not fit the box: shortcut: capped core, upgrade with the heavy slot if a kill rests on it."""
    def __init__(self, G, drop_rows, K=10000, lam=1000.0):
        import torch
        keep = np.ones(G.X.shape[0], bool); keep[list(drop_rows)] = False
        Xk = G.X[keep]
        deg = np.asarray(Xk.sum(0)).ravel()
        self.core = np.sort(np.argsort(-deg, kind="stable")[:K]); self.core = self.core[deg[self.core] >= 2]
        Xc = Xk[:, self.core].astype(np.float32).tocsc()
        Gm = torch.from_numpy((Xc.T @ Xc).toarray()); Gm += lam * torch.eye(len(self.core))
        Pm = torch.linalg.inv(Gm); del Gm
        d = torch.diagonal(Pm).clone()
        Pm /= -d[None, :]; Pm.fill_diagonal_(0)
        self.B, self.n = Pm.numpy(), len(G.ents)

    def scores(self, H):
        s = H[:, self.core].toarray().astype(np.float32) @ self.B
        s = s - s.min(1, keepdims=True) + 1e-6
        out = np.zeros((H.shape[0], self.n), np.float32); out[:, self.core] = s
        return out


def own_fast(G, H):
    """bl.own_items vectorised: count of history entities sharing the candidate's band, plus its label; pop tie-break."""
    bc = pd.factorize(G.attrs["band"].values)[0]; lc = pd.factorize(G.attrs["label"].values)[0]
    tie = (np.log1p(G.pop) / (10 * np.log1p(G.pop.max() + 1))).astype(np.float32)
    out = np.zeros((H.shape[0], len(G.ents)), np.float32)
    for i in range(H.shape[0]):
        idx = H[i].indices
        out[i] = np.bincount(bc[idx], minlength=bc.max() + 1)[bc] + np.bincount(lc[idx], minlength=lc.max() + 1)[lc] + tie
    return out


def rankers(W2, G, cs, which, tag, part=None):
    """rows of every ranker in `which` on cases cs of G."""
    H = G.hist([c.history for c in cs]); selves = [c.self_row for c in cs]; N = len(G.ents)
    one = lambda name: np.asarray(pops.scores(name, W2, G, H[:1], selves[:1])[0], np.float32)
    base = {"pop60m": one("pop60m"), "pop2": one("pop2"), "popall": G.pop.astype(np.float32)}
    pops._page.clear(); gc.collect()
    blocks = list(range(0, len(cs), 200))
    path = lambda k: OUT + f"parts/{part}_{k}.parquet"
    if part:
        os.makedirs(OUT + "parts", exist_ok=True)
        todo = [k for k in blocks if not os.path.exists(path(k))]
    else:
        todo = blocks
    if not todo:
        return finish(G, pd.concat([pd.read_parquet(path(k)) for k in blocks]))
    E = EaseK(G, [s for s in selves if s >= 0]) if "easeK" in which else None
    m = None
    if "012n" in which:
        m = Port012(W2, G, W2.follows, served=True, split="bucket"); m.fit(0.01, 120); m.wish = []; m.social_ent = np.zeros_like(m.social_ent)
        log(tag, "012n w", dict(zip(m.names, np.round(m.w, 2))))
        m.train_rows = m.cases = None; gc.collect()
    Xsh = ek.shuffle_X(G) if "rp3-shuf" in which else None
    if "own" in which:  # own_fast is bl.own_items
        assert np.allclose(own_fast(G, H[:2]), bl.own_items(G, H[:2], selves[:2]), atol=1e-5)
    allrows = []
    for kb in blocks:
      if kb not in todo:
        allrows.append(pd.read_parquet(path(kb))); continue
      log(tag, "scoring", kb, "of", len(cs))
      rows = []
      for k in range(kb, min(kb + 200, len(cs)), 10):
        ck, Hk, sk = cs[k:k + 10], H[k:k + 10], selves[k:k + 10]
        n = len(ck); sc = {}
        for b, v in base.items():
            if b in which:
                sc[b] = np.broadcast_to(v, (n, N))
        if "rp3" in which: sc["rp3"] = np.asarray(bl.rp3beta(G, Hk, sk, 0.5, 0.0))
        if "RP3*" in which: sc["RP3*"] = np.asarray(bl.rp3beta(G, Hk, sk, 0.5, 0.25))
        if "own" in which: sc["own"] = own_fast(G, Hk)
        if E is not None: sc["easeK"] = E.scores(Hk)
        if m is not None: sc["012n"] = m.scores(ck)
        if Xsh is not None: sc["rp3-shuf"] = np.asarray(bl.rp3beta(G, Hk, sk, 0.5, 0.0, X=Xsh))
        for name, v in sc.items():
            rows.append(ek.evaluate(G, ck, v, name))
        del sc
      R = pd.concat(rows)
      if part:
          R.to_parquet(path(kb))
      allrows.append(R)
    return finish(G, pd.concat(allrows))


def finish(G, R):
    R["tdeg"] = R.target.map(lambda t: G.pop[G.ent_index[t]] if t in G.ent_index else 0.0)
    return R


ALL = ["pop60m", "pop2", "popall", "rp3", "RP3*", "own"]

if mode in ("rh", "rhb", "rhc", "rhcb", "rhm", "rhmb", "rhmc", "sel"):
    spec = holdout("rh" if mode == "sel" else mode)
    if mode.startswith("rhm"):  # B1: the hidden count matches rhcb (rhb, rhc) fan by fan
        rc = {f: len(h) for f, _, h in holdout({"rhm": "rhcb", "rhmb": "rhb", "rhmc": "rhc"}[mode])}; assert all(len(t) == rc[f] for f, _, t in spec); log("rhm matched", len(spec), "of", len(rc))
    if SPEC:
        pd.DataFrame(spec, columns=["fan", "history", "targets"]).to_parquet(OUT + f"spec_{mode}_{bk}.parquet"); sys.exit()
    W2, nd = drop_edges({(f, e) for f, _, hid in spec for e in hid})
    log(mode, "cases", len(spec), "dropped edges", nd); free()
    if mode != "sel":
        G = ek.as_of(W2, NOW, "album"); G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
        cs = [ek.Case(f, h, t, G.fan_index.get(f, -1), NOW, "") for f, h, t in spec if sum(e in G.ent_index for e in h) >= 3]
        log(mode, "graph fans", len(G.fans), "ents", len(G.ents), "cases", len(cs), "targets", sum(len(c.targets) for c in cs))
        which = ALL + ([] if mode.startswith("rhm") else ["012n"]) + (["rp3-shuf"] if mode == "rh" else [])
        rankers(W2, G, cs, which, mode, part=f"{mode}_{bk}").to_parquet(OUT + f"{mode}_{bk}.parquet")
    else:
        RQ = requesters()
        kp = {f for f, r in RQ.items() if r & {"holdout", "round0-pages100", "r0-replay", "synthesis-r2"}}
        kp |= set(pd.read_csv(R0D + "offworld-design.csv").fan_id.astype(int))
        cf = {f for f, _, _ in spec}
        Gf = ek.as_of(W2, NOW, "album")
        kp &= set(Gf.fans)
        rnd = set(np.random.default_rng(7).choice(sorted(Gf.fans), len(kp), replace=False).tolist())
        log("sel: graph fans", len(Gf.fans), "kp", len(kp), "rnd", len(rnd), "rnd & kp", len(rnd & kp))
        del Gf; gc.collect()
        out = []
        for name, keep in (("KP", kp | cf), ("RND", rnd | cf)):
            e = W2.edges
            G = ek.as_of(W2, NOW, "album", edges=e[e.fan.isin(keep)]); G.excluded = {G.ent_index[x] for x in mine if x in G.ent_index}
            cs = [ek.Case(f, h, t, G.fan_index.get(f, -1), NOW, "") for f, h, t in spec if sum(x in G.ent_index for x in h) >= 3]
            log(name, "graph fans", len(G.fans), "ents", len(G.ents), "cases", len(cs))
            out.append(rankers(W2, G, cs, ALL, name, part=f"sel{name}").assign(graph=name))
            del G; gc.collect()
        pd.concat(out).to_parquet(OUT + "sel_val.parquet")

if mode == "fwd":
    lo, hi = ek.ms("2025-10-01"), ek.ms("2026-10-01")
    spec = []
    for f, g in P.groupby("fan"):
        g = g.sort_values("t"); t, es = g.t.values, g.ent.values
        cut = np.r_[0, np.flatnonzero(np.diff(t) > GAP) + 1, len(t)]
        ok = []
        for a, b in zip(cut[:-1], cut[1:]):
            if lo <= t[a] < hi:
                hist = sorted(set(es[:a]) - mine); tg = sorted(set(es[a:b]) - set(hist) - mine)
                if len(hist) >= 3 and tg:
                    ok.append((int(t[a]), hist, tg))
        if ok:
            rng = np.random.default_rng(int(hashlib.md5(f"r3-break-graph:fwd:{f}".encode()).hexdigest()[:8], 16))
            spec.append((int(f),) + ok[rng.integers(len(ok))])
    if SPEC:
        pd.DataFrame(spec, columns=["fan", "start", "history", "targets"]).to_parquet(OUT + f"spec_fwd_{bk}.parquet"); sys.exit()
    # the case fans' own edges at or after their cart's start leave every source
    start = {f: s for f, s, _, _ in spec}
    e = W.edges
    drop = e.fan.map(start).fillna(np.inf).values <= e.t.values
    W2 = dataclasses.replace(W, edges=e[~drop].drop(columns="ent").reset_index(drop=True))
    log("fwd cases", len(spec), "dropped edges", int(drop.sum())); del e; free()
    Gt = ek.as_of(W2, NOW, "album")
    Tc = Gt.Tm.tocoo(); o = np.argsort(Tc.data, kind="stable"); tt, tcol = Tc.data[o], Tc.col[o]
    rows = []
    for m0 in sorted({ek.ms(pd.Timestamp(s, unit="ms", tz="UTC").to_period("M").start_time.tz_localize("UTC")) for _, s, _, _ in spec}):
        pm = OUT + f"parts/fwd_{bk}_{m0}.parquet"
        if os.path.exists(pm):
            rows.append(pd.read_parquet(pm)); continue
        grp = [x for x in spec if ek.ms(pd.Timestamp(x[1], unit="ms", tz="UTC").to_period("M").start_time.tz_localize("UTC")) == m0]
        Gm = ek.as_of(W2, NOW, "album", edges=W2.edges[W2.edges.t < m0]); Gm.excluded = {Gm.ent_index[x] for x in mine if x in Gm.ent_index}
        cs = [ek.Case(f, [h for h in hist if h in Gm.ent_index], tg, Gm.fan_index.get(f, -1), s, "") for f, s, hist, tg in grp]
        cs = [c for c in cs if len(c.history) >= 3]
        if not cs:
            continue
        idx = np.array([Gt.ent_index.get(x, -1) for x in Gm.ents]); okc = idx >= 0
        Hm = Gm.hist([c.history for c in cs]); Ht = Gt.hist([c.history for c in cs])
        sm = [c.self_row for c in cs]; st = [Gt.fan_index.get(c.fan, -1) for c in cs]
        n, N = len(cs), len(Gm.ents)
        def onto(v):  # today's scores on the m0 candidates
            out = np.zeros((v.shape[0], N), np.float32); out[:, okc] = v[:, idx[okc]]; return out
        Rm = []
        for c0 in range(0, n, 40):  # 40 cases at a time: seven n x N score arrays OOM-killed the train run
            cc, Hc, Htc, smc, stc = cs[c0:c0 + 40], Hm[c0:c0 + 40], Ht[c0:c0 + 40], sm[c0:c0 + 40], st[c0:c0 + 40]
            p60, pall = np.zeros((len(cc), N), np.float32), np.zeros((len(cc), N), np.float32)
            for i, c in enumerate(cc):
                a, b = np.searchsorted(tt, [c.origin - 60 * ek.DAY, c.origin])
                p60[i] = onto(np.bincount(tcol[a:b], minlength=len(Gt.ents))[None].astype(np.float32))[0]
                pall[i] = onto(np.bincount(tcol[:b], minlength=len(Gt.ents))[None].astype(np.float32))[0]
            sc = {"pop60s": p60, "popall_s": pall, "own": own_fast(Gm, Hc),
                  "rp3@asof": np.asarray(bl.rp3beta(Gm, Hc, smc, 0.5, 0.0)), "RP3*@asof": np.asarray(bl.rp3beta(Gm, Hc, smc, 0.5, 0.25)),
                  "rp3@today": onto(np.asarray(bl.rp3beta(Gt, Htc, stc, 0.5, 0.0))), "RP3*@today": onto(np.asarray(bl.rp3beta(Gt, Htc, stc, 0.5, 0.25)))}
            Rm += [ek.evaluate(Gm, cc, v, name).assign(m0=m0) for name, v in sc.items()]
            del sc
        Rm = pd.concat(Rm)
        os.makedirs(OUT + "parts", exist_ok=True); Rm.to_parquet(pm); rows.append(Rm)
        log("fwd", pd.Timestamp(m0, unit="ms").date(), "cases", len(cs), "graph fans", len(Gm.fans), "ents", N)
        del Gm; gc.collect()
    pd.concat(rows).to_parquet(OUT + f"fwd_{bk}.parquet")
log("done")
