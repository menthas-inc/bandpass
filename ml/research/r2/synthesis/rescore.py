"""Synthesis 2: round 1 and 2's front-runners under both protocols on one population (BRIEF steers of 2026-10-18). 0 calls.

    ml/bin/py research/r2/synthesis/rescore.py rh|tc|all          -> out/rh.parquet, out/tc_<T>.parquet (resumable)

Population: val-bucket fans with an exact 100-item page in the uniform holdout, the round0 hash sample (R0) and the
out-of-ego buyers (ooe), on the round-3 pin. pi from their design files.
RH (primary): a seeded random 20% (at least 2) of each fan's page album entities, the person's excluded, is hidden; the fan's
  hidden edges are removed from every source (pages, buyer lists, popularity); the rest of the graph is as of today.
  Popularity windows end today.
TC (confirms): pop-ship H4's cart protocol (carts of 72 h starting in [T, T + 30 d), strict as-of graph) at six cutoffs.
Rankers, frozen from the round-2 reports (no tuning here): pop60m, pop2, popall, rp3 (a 0.5, b 0: beyond-feed, attack-pop),
RP3* (a 0.5, b 0.25: pop-ship), EASE (lambda 1000 pop-ship, 3000 attack-pop), 012s (served port, the appended-target bug),
012s-nofill (critic 2's fix), HYB (RRF k 60, 0.75 pop60m + 0.25 RP3*), mixE (pop2 / EASE-3000 alternating, attack-pop),
mixR (pop2 / rp3 alternating).
"""
import dataclasses, hashlib, os, pickle, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/pop-ship"); sys.path.insert(0, "/work/research/r2/pop-ship/r2b")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
from lib.port012 import Port012, TRAIN_CANDIDATES
import pops, carts

# The pin is the round's snapshot (BP_PIN); the round-2 pin is gone, rebuild it from ml/research/PINS.md if needed.
PIN = os.environ.get("BP_PIN", "/work/data/snapshots/crawl-20261018T183556.db")
D = "/work/research/r2/synthesis/out/"; os.makedirs(D, exist_ok=True)
TC_T = [ek.ms(t) for t in ("2025-11-01", "2026-01-01", "2026-03-01", "2026-05-01", "2026-07-01", "2026-09-01")]
TOP = 150
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)


class EASE:
    """lib's EASE^R (deg-2 core, dual, case rows dropped) without the dense core x fans V (beyond-feed fan.py's form,
    checked there against lib to 9e-8). One eigh serves every lambda."""
    def __init__(self, G, drop_rows=(), min_deg=2):
        import torch
        keep = np.ones(G.X.shape[0], bool); keep[list(drop_rows)] = False
        Xk = G.X[keep]
        self.core = np.flatnonzero(np.asarray(Xk.sum(0)).ravel() >= min_deg)
        Xc = Xk[:, self.core].tocsr(); Xc = Xc[np.asarray(Xc.sum(1)).ravel() > 0].astype(np.float32)
        assert Xc.shape[0] < Xc.shape[1]
        lam, Q = torch.linalg.eigh(torch.from_numpy((Xc @ Xc.T).toarray()))
        self.s, self.Q, self.Xc, self.n, self.den = lam.numpy().clip(min=0), Q.numpy(), Xc, len(G.ents), {}

    def scores(self, H, lam):
        d = (1 / (lam + self.s)).astype(np.float32)
        if lam not in self.den:
            XT = self.Xc.T.tocsr()
            self.den[lam] = 1 - np.concatenate([((XT[i:i + 2048] @ self.Q) ** 2) @ d for i in range(0, XT.shape[0], 2048)])
        x = H[:, self.core].toarray().astype(np.float32)
        xV = (self.Xc @ x.T).T @ self.Q
        num = x - np.asarray(self.Xc.T @ ((xV * d) @ self.Q.T).T).T
        s = x - num / self.den[lam]; s = s - s.min(1, keepdims=True) + 1e-6
        out = np.zeros((H.shape[0], self.n), np.float32); out[:, self.core] = s
        return out


def order_rank(s):
    o = np.lexsort((np.arange(len(s)), -s))
    r = np.full(len(s), np.inf); r[o] = np.arange(len(s)); r[s <= 0] = np.inf
    return r


def alternate(a, b, mask, n):
    """Alternating interleave of two score vectors' top TOP (a first), duplicates and masked skipped; scores descend."""
    out = np.zeros(n, np.float32); seen = set(mask); k = 0
    oa = [j for j in np.argsort(-a, kind="stable")[:TOP + len(mask)] if a[j] > 0 and j not in mask][:TOP]
    ob = [j for j in np.argsort(-b, kind="stable")[:TOP + len(mask)] if b[j] > 0 and j not in mask][:TOP]
    for x, y in zip(oa + [None] * (TOP - len(oa)), ob + [None] * (TOP - len(ob))):
        for j in (x, y):
            if j is not None and j not in seen:
                seen.add(j); out[j] = 2 * TOP - k; k += 1
    return out


def score_all(W, G, cs, tag):
    """Every frozen ranker on cases cs of graph G, evaluated per 50-case chunk."""
    H = G.hist([c.history for c in cs]); selves = [c.self_row for c in cs]; N = len(G.ents)
    P60 = np.asarray(pops.scores("pop60m", W, G, H[:1], selves[:1])[0], np.float32)
    P2 = np.asarray(pops.scores("pop2", W, G, H[:1], selves[:1])[0], np.float32)
    PA = G.pop.astype(np.float32)
    E = EASE(G, drop_rows=[s for s in selves if s >= 0]); log(tag, "ease core", len(E.core), "fans", len(G.fans), "ents", N)
    ms = {}
    for name in ("012s", "012s-nofill"):
        m = Port012(W, G, W.follows, served=True, split="bucket")
        if name == "012s-nofill":
            m.train_rows = [(m._rows(f, h, w, TRAIN_CANDIDATES, [], None), tgt, wt) for f, h, w, tgt, wt in m.cases]
        m.fit(0.01, 120); m.wish = []; m.social_ent = np.zeros_like(m.social_ent)
        ms[name] = m; log(tag, name, "w", dict(zip(m.names, np.round(m.w, 2))))
    rows = []
    for k in range(0, len(cs), 50):
        ck, Hk, sk = cs[k:k + 50], H[k:k + 50], selves[k:k + 50]
        n = len(ck)
        sc = {"pop60m": np.broadcast_to(P60, (n, N)), "pop2": np.broadcast_to(P2, (n, N)), "popall": np.broadcast_to(PA, (n, N)),
              "rp3": np.asarray(bl.rp3beta(G, Hk, sk, 0.5, 0.0)), "RP3*": np.asarray(bl.rp3beta(G, Hk, sk, 0.5, 0.25)),
              "ease1000": E.scores(Hk, 1000.0), "ease3000": E.scores(Hk, 3000.0)}
        for name, m in ms.items():
            sc[name] = m.scores(ck)
        hyb, mxe, mxr = (np.zeros((n, N), np.float32) for _ in range(3))
        for i in range(n):
            mask = set(Hk[i].indices.tolist()) | G.excluded
            a, b = sc["pop60m"][i].copy(), sc["RP3*"][i].copy(); a[list(mask)] = 0; b[list(mask)] = 0
            hyb[i] = 0.75 / (60 + order_rank(a)) + 0.25 / (60 + order_rank(b))
            mxe[i] = alternate(sc["pop2"][i], sc["ease3000"][i], mask, N)
            mxr[i] = alternate(sc["pop2"][i], sc["rp3"][i], mask, N)
        sc |= {"HYB": hyb, "mixE": mxe, "mixR": mxr}
        for name, v in sc.items():
            rows.append(ek.evaluate(G, ck, v, name))
    R = pd.concat(rows)
    first = G.Tm.tocoo()  # target age: its first in-sample edge anywhere before the case's origin, within 60 days -> new
    fe = np.full(N, np.inf); np.minimum.at(fe, first.col, first.data)
    j = R.target.map(G.ent_index)
    R["first_edge"] = [fe[int(x)] if x == x else np.nan for x in j]
    return R


def world():
    p = D + "W.pkl"
    if os.path.exists(p):
        return pickle.load(open(p, "rb"))
    W = ek.load_world(PIN); pickle.dump(W, open(p, "wb")); return W


W = world()
ST = carts.strata(W, PIN, ("uniform", "R0", "ooe"))
fans = {f for f in ST if ek.bucket(f) == "val"}
pd.DataFrame([(f, s, pi) for f, v in ST.items() for s, pi in v if f in fans], columns=["fan", "stratum", "pi"]).to_parquet(D + "strata.parquet")
to = ek.unit_of(W, "album"); mine = {to(k) for k in W.owned}
log("val fans", len(fans), {s: sum(any(x[0] == s for x in ST[f]) for f in fans) for s in ("uniform", "R0", "ooe")})
what = sys.argv[1] if len(sys.argv) > 1 else "all"

# rhc (post hoc control, synthesis 2): the same holdout with whole carts (72 h groups) hidden instead of single items, until
# at least 20% of the fan's entities are hidden: a cart's siblings never sit in the history of its own targets.
for mode in [m for m in ("rh", "rhc") if what in (m, "all") and not os.path.exists(D + f"{m}.parquet")]:
    E0 = W.edges.assign(ent=W.edges.key.map(to))
    P = E0[(E0.src == "p100") & E0.fan.isin(fans)]
    held, cases_spec = set(), []
    CC = carts.fan_carts(W, fans) if mode == "rhc" else {}
    for f, g in P.groupby("fan"):
        ents = sorted(set(g.ent) - mine)
        k = max(2, int(round(0.2 * len(ents))))
        if len(ents) - k < 3:
            continue
        rng = np.random.default_rng(int(hashlib.md5(f"synthesis-r2:{mode}:{f}".encode()).hexdigest()[:8], 16))
        if mode == "rh":
            hid = sorted(rng.choice(ents, k, replace=False).tolist())
        else:
            cs_ = [sorted({to(x) for x in keys} - mine) for _, keys in CC.get(int(f), [])]
            hid = set()
            for j in rng.permutation(len(cs_)):
                if len(hid) >= k:
                    break
                hid |= set(cs_[j])
            hid = sorted(hid)
            if len(ents) - len(hid) < 3 or len(hid) < 2:
                continue
        cases_spec.append((int(f), sorted(set(g.ent) - set(hid)), hid)); held |= {(int(f), e) for e in hid}
    drop = pd.MultiIndex.from_arrays([E0.fan.astype(int).values, E0.ent.values]).isin(list(held))
    W2 = dataclasses.replace(W, edges=W.edges[~drop].reset_index(drop=True))
    NOW = int(W.edges.t.max()) + 1
    G = ek.as_of(W2, NOW, "album")
    G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
    cs = [ek.Case(f, h, t, G.fan_index.get(f, -1), NOW, "") for f, h, t in cases_spec if sum(e in G.ent_index for e in h) >= 3]
    log(mode, ": dropped edges", int(drop.sum()), "cases", len(cs), "targets", sum(len(c.targets) for c in cs), "now", pd.Timestamp(NOW, unit="ms"))
    score_all(W2, G, cs, mode).to_parquet(D + f"{mode}.parquet")
    del G, W2; import gc; gc.collect()

if what in ("tc", "all"):
    C = carts.fan_carts(W, fans)
    for T in TC_T:
        p = D + f"tc_{T}.parquet"
        if os.path.exists(p):
            continue
        G = ek.as_of(W, T, "album", strict=True)
        G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
        cs = carts.cases_at(W, G, fans, C, to, mine)
        log("tc", pd.Timestamp(T, unit="ms").date(), "carts", len(cs))
        if cs:
            score_all(W, G, cs, f"tc {pd.Timestamp(T, unit='ms').date()}").assign(T=T).to_parquet(p)
        del G; import gc; gc.collect()
log("done")
