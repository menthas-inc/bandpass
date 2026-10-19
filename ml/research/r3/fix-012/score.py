"""r3-fix-012: fixed 012 against EASE and RP3 under RH, RHC and TC (prereg.md). 0 calls.

    ml/bin/py [--heavy] research/r3/fix-012/score.py rh|rhc|rhfull|tc|shuf     -> out/<mode>.parquet (tc: out/tc_<T>.parquet)

Built on r2/synthesis/rescore.py (its RH/RHC case builder and TC carts, re-seeded), on the round-3 pin, with:
- populations: train-bucket uniform (confirmation) and val uniform, R0, ooe (selection), the 5,000-fan uniform holdout;
- 012f = lib Port012 served, fixed (fill=False), trained on train-bucket fans minus every design fan; 012bug = fill=True;
  feature ablations (D3) on RH and RHC; the shuffled-graph control (shuf);
- RP3 alpha 0.5 at b in GRID (one walk, divided by pop^b); EASE lambda 1000 by easec.EASEc;
- rhfull: RH's cases on the graph of every crawled fan (D4 density).
"""
import copy, csv, dataclasses, hashlib, os, pickle, sqlite3, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/pop-ship"); sys.path.insert(0, "/work/research/r2/pop-ship/r2b")
sys.path.insert(0, "/work/research/r3/fix-012")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
from lib.port012 import Port012
import pops, carts
from easec import EASEc

PIN = os.environ.get("BP_PIN", "/work/data/snapshots/crawl-20261018T183556.db")
WPKL = os.environ.get("BP_W", "/work/research/r3/fix-012/out/W.pkl")
D = "/work/research/r3/fix-012/out/"; os.makedirs(D, exist_ok=True)
TC_T = [ek.ms(t) for t in ("2025-11-01", "2026-01-01", "2026-03-01", "2026-05-01", "2026-07-01", "2026-09-01")]
# EASE_ONLY=1 (heavy slot): only ease1000, to out/<mode>_ease.parquet; otherwise everything but EASE (3 GB containers)
EASE_ONLY = bool(os.environ.get("EASE_ONLY"))
SFX = "_ease" if EASE_ONLY else ""
GRID = (0.0, 0.1, 0.2, 0.25, 0.3, 0.4, 0.5)
ABL = ["walk", "pop", "ownBand", "nbBand", "ownLabel", "nbLabel", "ownGenre", "nbGenre"]
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)


def strata(W):
    """fan -> [(stratum, pi)]: the 5,000 uniform holdout, R0 (round0-pages100, pi 0.2), ooe; exact page only."""
    con = sqlite3.connect(f"file:{PIN}?mode=ro", uri=True)
    S = {"R0": {int(f): 0.2 for (f,) in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-pages100' and r.outcome = 'ok' and r.endpoint = 'collection_items'")}}
    rd = lambda p, k: {int(r[k]): float(r["pi"]) for r in csv.DictReader(open(p))}
    S["ooe"] = rd("/work/research/r0/replay/out/ego-out-design.csv", "fan_id")
    S["uniform"] = rd("/work/data/holdout/holdout-2026-10-18-5000.csv", "fan_id")
    out = {}
    for s, d in S.items():
        for f, pi in d.items():
            if f in W.pages100 and f != W.person:
                out.setdefault(f, []).append((s, pi))
    return out, set().union(*[set(d) for d in S.values()])


def fit012(W, G, design, fill=False):
    """Served, fixed 012 on train-bucket fans that are in no design (port012 reads evalkit.bucket at construction)."""
    real = ek.bucket
    ek.bucket = lambda f: "val" if int(f) in design else real(f)
    try:
        m = Port012(W, G, W.follows, served=True, split="bucket", fill=fill)
    finally:
        ek.bucket = real
    m.fit(0.01, 120)
    m.wish = []; m.social_ent = np.zeros_like(m.social_ent)  # query fans: no person's wishlist, no social term
    return m


def variants(m):
    """D3: each feature removed from the learned score (zeroed in training rows, weight 0 at scoring); walk only;
    the prior weights untrained (mu/sd as fitted)."""
    out = {}
    for name in ABL + ["walkonly"]:
        j = [m.names.index(name)] if name != "walkonly" else [k for k, n in enumerate(m.names) if n != "walk"]
        v = copy.copy(m)
        v.train_rows = []
        for (E, R), tgt, wt in m.train_rows:
            R = R.copy(); R[:, j] = 0; v.train_rows.append(((E, R), tgt, wt))
        v.fit(0.01, 120); v.w = v.w.copy(); v.w[j] = 0; v.train_rows = None  # 40 MB each: dropped once fitted (3 GB limit)
        out[f"012f-{name}" if name != "walkonly" else "012f-walkonly"] = v
    p = copy.copy(m); p.w = m.w0.copy(); out["012f-prior"] = p
    return out


def score_all(W, G, cs, tag, design, ablate=False, ease=True):
    H = G.hist([c.history for c in cs]); selves = [c.self_row for c in cs]
    P60 = None if EASE_ONLY else np.asarray(pops.scores("pop60m", W, G, H[:1], selves[:1])[0], np.float32)
    E = EASEc(G, 1000.0, drop_rows=[s for s in selves if s >= 0]) if ease else None
    log(tag, "fans", len(G.fans), "ents", len(G.ents), "ease core", len(E.core) if E else "-")
    ms = {}
    if not EASE_ONLY:
        m = fit012(W, G, design); log(tag, "012f w", dict(zip(m.names, np.round(m.w, 3))), "train cases", len(m.train_rows))
        ms["012f"] = m
        mb = fit012(W, G, design, fill=True); ms["012bug"] = mb; log(tag, "012bug w", dict(zip(mb.names, np.round(mb.w, 3))))
    if ablate and not EASE_ONLY:
        ms |= variants(m); m.train_rows = mb.train_rows = None; log(tag, "ablations", {k: dict(zip(v.names, np.round(v.w, 2))) for k, v in ms.items() if k.startswith("012f-")})
    pop = np.maximum(G.pop, 1).astype(np.float32)
    pools, rows = {}, []
    for k in range(0, len(cs), 50):
        ck, Hk, sk = cs[k:k + 50], H[k:k + 50], selves[k:k + 50]
        n = len(ck)
        pools.clear()  # the candidate rows are shared by the 012 variants of one chunk only: kept whole, they OOM-killed 3 GB
        if not EASE_ONLY:
            rows.append(ek.evaluate(G, ck, np.broadcast_to(P60, (n, len(G.ents))), "pop60m"))
            r0 = np.asarray(bl.rp3beta(G, Hk, sk, 0.5, 0.0))
            for b in GRID:
                rows.append(ek.evaluate(G, ck, r0 / pop ** b if b else r0, f"rp3b{b}"))
            del r0
        if E is not None:
            rows.append(ek.evaluate(G, ck, E.scores(Hk), "ease1000"))
        for name, mm in ms.items():
            rows.append(ek.evaluate(G, ck, mm.scores(ck, pools), name))
        if k % 500 == 0:
            log(tag, "cases", k + n, "of", len(cs))
    R = pd.concat(rows)
    hl = {(c.fan, c.origin): int(sum(e in G.ent_index for e in c.history)) for c in cs}
    R["hist_len"] = [hl[(f, o)] for f, o in zip(R.fan, R.origin)]
    return R, {k: dict(zip(v.names, v.w.tolist())) for k, v in ms.items()}


def full_as_of(W, T, unit):
    """D4: every crawled fan is a row, not only those a list of the person's items names."""
    real = ek.admissible
    ek.admissible = lambda W_, t, strict=False: set(W_.edges.fan[W_.edges.src != "list"].unique())
    try:
        return ek.as_of(W, T, unit)
    finally:
        ek.admissible = real


def rh_cases(W, fans, mode, to, mine):
    """rescore.py's RH / RHC holdout, re-seeded for this direction."""
    E0 = W.edges.assign(ent=W.edges.key.map(to))
    P = E0[(E0.src == "p100") & E0.fan.isin(fans)]
    held, spec = set(), []
    CC = carts.fan_carts(W, fans) if mode == "rhc" else {}
    for f, g in P.groupby("fan"):
        ents = sorted(set(g.ent) - mine)
        k = max(2, int(round(0.2 * len(ents))))
        if len(ents) - k < 3:
            continue
        rng = np.random.default_rng(int(hashlib.md5(f"r3-fix-012:{mode}:{f}".encode()).hexdigest()[:8], 16))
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
        spec.append((int(f), sorted(set(g.ent) - set(hid)), hid)); held |= {(int(f), e) for e in hid}
    drop = pd.MultiIndex.from_arrays([E0.fan.astype(int).values, E0.ent.values]).isin(list(held))
    return spec, drop


if __name__ == "__main__":
    mode = sys.argv[1]
    W = pickle.load(open(WPKL, "rb")); log("world", WPKL, "edges", len(W.edges))
    ST, design = strata(W)
    fans = {f for f, v in ST.items() if ek.bucket(f) == "val" or (ek.bucket(f) == "train" and any(s == "uniform" for s, _ in v))}
    pd.DataFrame([(f, s, pi, ek.bucket(f)) for f, v in ST.items() for s, pi in v if f in fans], columns=["fan", "stratum", "pi", "bucket"]).to_parquet(D + "strata.parquet")
    to = ek.unit_of(W, "album"); mine = {to(k) for k in W.owned}
    log("fans", len(fans), "design fans excluded from 012 training", len(design))
    if mode in ("rh", "rhc", "rhfull", "shuf", "rhsub"):
        spec, drop = rh_cases(W, fans, "rhc" if mode == "rhc" else "rh", to, mine)
        keep = ~drop
        if mode == "rhsub":
            # POST HOC (D4 density): the same RH cases with a seeded share of the non-design fans removed from the graph;
            # train-bucket uniform cases only, no ablations, no EASE
            share = float(sys.argv[2]); mode = f"rhsub{sys.argv[2]}"
            fid = W.edges.fan.values
            ids = np.unique(fid)
            hv = {f: int(hashlib.md5(f"r3-fix-012:sub:{f}".encode()).hexdigest()[:8], 16) / 2**32 for f in ids}
            gone = {f for f in ids if hv[f] >= share and int(f) not in design}
            keep &= ~W.edges.fan.isin(gone).values
            spec = [x for x in spec if ek.bucket(x[0]) == "train" and int(x[0]) in ST and any(st == "uniform" for st, _ in ST[int(x[0])])]
            log(mode, "fans removed", len(gone), "of", len(ids))
        W2 = dataclasses.replace(W, edges=W.edges[keep].reset_index(drop=True))
        NOW = int(W.edges.t.max()) + 1
        del W, drop, keep; import gc; gc.collect()  # one copy of the edges, not two (3 GB limit)
        G = full_as_of(W2, NOW, "album") if mode == "rhfull" else ek.as_of(W2, NOW, "album")
        G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
        if mode == "shuf":
            G = dataclasses.replace(G, X=ek.shuffle_X(G, seed=0)); G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
            spec = [s for s in spec if ek.bucket(s[0]) == "val"]
        cs = [ek.Case(f, h, t, G.fan_index.get(f, -1), NOW, "") for f, h, t in spec if sum(e in G.ent_index for e in h) >= 3]
        log(mode, "cases", len(cs), "targets", sum(len(c.targets) for c in cs))
        if os.environ.get("DUMP"):  # the graph and cases alone, for ease_run.py in the heavy slot without the world
            pickle.dump((G, cs), open(D + f"{mode}_Gcs.pkl", "wb"), protocol=5); log("dumped"); sys.exit(0)
        smoke = os.environ.get("SMOKE")  # shortcut: a 120-case run without EASE to catch bugs before the heavy slot
        if smoke:
            cs = cs[:: max(1, len(cs) // 120)][:120]
        if EASE_ONLY:  # the 4.8 GB Gram matrix needs the room the world takes
            del W2; gc.collect(); W2 = None
        R, wts = score_all(W2, G, cs, mode, design, ablate=mode in ("rh", "rhc"), ease=EASE_ONLY)
        out = D + ("smoke_" if smoke else "") + mode + SFX
        R.to_parquet(out + ".parquet"); pickle.dump(wts, open(out + "_w.pkl", "wb"))
    elif mode == "tc":
        C = carts.fan_carts(W, fans)
        for T in TC_T:
            p = D + f"tc_{T}{SFX}.parquet"
            if os.path.exists(p):
                continue
            G = ek.as_of(W, T, "album", strict=True)
            G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
            cs = carts.cases_at(W, G, fans, C, to, mine)
            log("tc", pd.Timestamp(T, unit="ms").date(), "carts", len(cs))
            if cs:
                R, wts = score_all(W, G, cs, f"tc {pd.Timestamp(T, unit='ms').date()}", design, ease=EASE_ONLY)
                R.assign(T=T).to_parquet(p); pickle.dump(wts, open(D + f"tc_{T}{SFX}_w.pkl", "wb"))
            del G; import gc; gc.collect()
    log("done")
