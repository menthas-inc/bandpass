"""Round 2 of the tracks check (prereg-addendum-2.md): the context's definition varied, everything else held. Nothing is deployed
and the jobs' volume is mounted read-only. Round 1's data preparation (app.py lines 40-56, 58-59, 65-67, 79-93, 101-112, 116-131)
is copied here, because app.py's `run` is one function: the edits are the case hashes (60-69 chosen on; 80-99 only behind the flag),
the seed draw (a hash of the case's own rows, so it does not move with the other cases in the table) and the fan vectors on demand.

    uvx modal run ml/research/tracks2/round2.py::smoke                                          3 % of the fans; never opens the locked bucket
    uvx modal run --detach ml/research/tracks2/round2.py::full --weights fan=soft,seed=soft,scene=soft [--open-locked]
    uvx modal run ml/research/tracks2/round2.py::result                                         round2*.json read back here
"""
import json
from pathlib import Path

import modal

HERE = Path(__file__).resolve().parent
ML = HERE.parent.parent
vol = modal.Volume.from_name("bandpass-research")
keep = modal.Volume.from_name("bandpass-keep", version=2).with_mount_options(read_only=True)
app = modal.App("bandpass-tracks2-r2")
image = (modal.Image.debian_slim(python_version="3.12")
         .pip_install("torch", "lightning", "numpy", "pandas", "pyarrow", "scipy", "safetensors")
         .env({"PYTHONUNBUFFERED": "1"})
         .add_local_dir(ML / "cg", "/app/cg", ignore=["__pycache__"])
         .add_local_file(ML / "jobs" / "cg.py", "/app/jobs/cg.py")
         .add_local_file(ML / "local" / "recs.py", "/app/local/recs.py")
         .add_local_file(ML / "dataset" / "like_index.py", "/app/dataset/like_index.py")
         .add_local_file(HERE / "pick.py", "/app/tracks2/pick.py")
         .add_local_file(HERE / "contexts.py", "/app/tracks2/contexts.py"))
RELEASE, MODEL, DAY = "v36", "t-20260920-109729eb", "2026-09-20"
SEL, LOCK = (60, 70), (80, 100)                       # the fans chosen on, and the locked bucket's, by hash
R1 = {"fan": "model", "seed": "album", "scene": "mean"}   # round 1's definition of each context
GRIDS = {"soft": (0.25, 0.5, 1.0, 1.5, 2.0, 3.0, 4.0), "linear": (0.1, 0.25, 0.5, 1.0, 2.0)}   # addendum 3: soft gets 1.5 and 3 (pick.py's GRID is left as round 1 ran it)
CM_B, CM_K = (0.5, 1.0, 2.0, 4.0, 8.0), (3.0, 10.0)   # count_mean (addendum 3)
KS = (1.0, 3.0, 10.0)                                 # mean_album's k
BUYERS_CAP, HOLDERS_CAP = 500, 2000                   # the newest buyers of a seed; holders of a scene drawn by a fixed seed


@app.function(image=image, volumes={"/vol": vol, "/keep": keep}, gpu="T4", cpu=4, memory=(32_768, 98_304), timeout=4 * 3600)
def run(share: float = 1.0, weights: str = "fan=soft,seed=soft,scene=soft", open_locked: bool = False, dry: bool = False) -> dict:
    import gc, hashlib, os, resource, sqlite3, sys, time
    sys.path[:0] = ["/app/tracks2", "/app/cg", "/app/local", "/app/dataset", "/app/jobs"]
    import numpy as np, pandas as pd, torch
    from torch.utils.data import DataLoader
    import cg, data as D, run as R, pick as P, contexts as K
    from like_index import named, RANK
    from recs import bucket
    t0 = time.time(); peak = lambda: round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1e6, 1)
    log = lambda *a: print(f"[{time.time() - t0:5.0f}s {peak():5.1f}GB]", *a, flush=True)
    W = dict(kv.split("=") for kv in weights.split(","))
    assert set(W) == set(R1) and set(W.values()) <= {"soft", "linear"}, weights
    folder, tables = f"/keep/cg/{MODEL}", f"/keep/dataset/{RELEASE}/tables"
    out = {"release": RELEASE, "model": MODEL, "share": share, "weights": W, "open_locked": open_locked, "dry": dry}
    h_of = lambda f: int(hashlib.md5(str(f).encode()).hexdigest(), 16) % 100          # recs.bucket's number: train < 60 <= val < 80 <= locked

    # ---- data, round 1's (app.py 40-59, 65-67)
    raw = pd.read_parquet(f"{tables}/collection.parquet", columns=[*cg.COLUMNS, "is_private", "hidden"])
    C = D.purchases(raw)
    cat = D.Catalog.load(f"{folder}/catalog.npz"); T = cat.T
    assert cg.day_of(T) == DAY, cg.day_of(T)
    flag = lambda s: s.fillna(False).to_numpy(bool)
    secret = flag(raw.is_private) | flag(raw.hidden)
    dated = raw.purchased.notna() & ~raw.is_person
    S = raw[dated & (raw.item_type == "t") & raw.album.notna()]
    S = pd.DataFrame({"fan": S.fan_id.to_numpy("int64"), "track": S.item_id.to_numpy("int64"), "album": S.album.to_numpy("int64"), "t": S.purchased.to_numpy().astype("int64"),
                      "secret": secret[S.index.to_numpy()]}).sort_values("t", kind="stable").drop_duplicates(["fan", "track"])
    whole = raw[dated & (raw.item_type == "a")]
    whole = pd.MultiIndex.from_arrays([whole.fan_id.to_numpy("int64"), whole.item_id.to_numpy("int64")])
    # new: C without the private-flagged and the person's rows (the same fold), before T: who bought an album (whole or any track), for the seed's and the album's buyers
    BT = D.purchases(raw[(~secret) & (~raw.is_person)]); BT = BT[BT.t < T][["fan_id", "album", "t"]].reset_index(drop=True)
    del raw; gc.collect()
    ev = S[~S.secret]; early = ev[ev.t < T]
    tr = pd.read_parquet(f"{tables}/tracks.parquet"); full = tr[tr.src == "details"].dropna(subset=["track_num"]).rename(columns={"track_id": "track", "album_id": "album", "track_num": "num"})
    size = full.groupby("album").size(); full = full[full.album.map(size) >= 2]
    W_ = named("/keep", "words", "album_id", S[S.t >= T].album.unique(), ("track_id",))
    W_ = W_[W_.src.isin(list(RANK))]; feat = W_.dropna(subset=["track_id"]).set_index("album_id").track_id.astype("int64")
    first = C.set_index(["fan_id", "album"]).t
    log("data", {"purchases": len(C), "buyer_rows": len(BT), "single_track_buys": len(S), "evidence_rows": len(early)})

    # ---- the cases of round 1 (app.py 79-93), for the fans whose hash is in [lo, hi)
    def build_cases(lo, hi):
        K.guard(lo, hi, open_locked)                                     # no case is built for the locked bucket without --open-locked
        late = S[S.t >= T]; h = pd.Series({f: h_of(f) for f in late.fan.unique()})
        late = late[late.fan.map(h).between(lo, hi - 1).to_numpy()]
        late = late[late.album.isin(size[size >= 2].index)]
        key = pd.MultiIndex.from_arrays([late.fan, late.album])
        late = late[(first.reindex(key).to_numpy() >= T) & ~key.isin(whole)]
        start = late.groupby(["fan", "album"]).t.transform("min"); late = late[late.t <= start + D.GAP]
        cases = late.groupby(["fan", "album"], as_index=False).t.min(); cases["h"] = cases.fan.map(h).to_numpy()
        if share < 1: cases = cases[cases.fan.map(lambda f: int(hashlib.md5(f"s{f}".encode()).hexdigest(), 16) % 1000 < share * 1000).to_numpy(bool)]
        cases = cases.reset_index(drop=True); cases["case"] = np.arange(len(cases))
        tracks = cases[["case", "fan", "album"]].merge(full[["album", "track", "num"]], on="album")
        tracks["featured"] = tracks.track.to_numpy() == tracks.album.map(feat).fillna(-1).to_numpy()
        hits = pd.MultiIndex.from_arrays([late.fan, late.track]); tracks["hit"] = pd.MultiIndex.from_arrays([tracks.fan, tracks.track]).isin(hits)
        ok = tracks.groupby("case").hit.any(); cases = cases[cases.case.map(ok).fillna(False).to_numpy(bool)]; tracks = tracks[tracks.case.isin(cases.case)]
        assert cases.h.between(lo, hi - 1).all() and len(cases)
        return cases, tracks

    # ---- the model's vectors as of T (app.py 101-112); fans' vectors on demand
    Cs = C[C.album.isin(cat.albums)]; m = cg.model_of(folder, cat, None, C=Cs); dim = m.m.emb["id"].weight.shape[1]
    with torch.no_grad():
        V = torch.cat([m.m.items(torch.arange(a, min(a + 200_000, len(cat.albums) + 1))) for a in range(0, len(cat.albums) + 1, 200_000)]).numpy()
    norm = np.linalg.norm(V, axis=1, keepdims=True); V = np.where(norm > 0, V / np.maximum(norm, 1e-12), 0).astype(np.float32)
    m = m.cuda(); max_len = cg.config(folder)["max_len"]
    Hs = Cs[Cs.t < T][["fan_id", "album", "t"]]                       # what a fan held before T
    ustore = {"fans": np.zeros(0, np.int64), "U": np.zeros((0, dim), np.float32), "ver": 0}

    def need(fans):
        """Fan vectors as of T for these fans, kept sorted by fan id. A position (`pos`) holds until the next `need` that adds a fan."""
        new = np.setdiff1d(np.unique(np.asarray(fans, np.int64)), ustore["fans"])
        for a in range(0, len(new), 250_000):
            part = new[a:a + 250_000]; F = D.Fans(Cs[Cs.fan_id.isin(part)], cat, fans=part); U = []
            with torch.no_grad():
                for b in DataLoader(R.Serving(F, T, max_len), batch_size=1024, shuffle=False, collate_fn=D.collate, num_workers=4):
                    U.append(torch.nn.functional.normalize(m.m.fans(b["ctx"].cuda(), b["age"].cuda())[:, 0], dim=-1).cpu().numpy())
            f = np.r_[ustore["fans"], F.fans]; M = np.concatenate([ustore["U"], *U]); o = np.argsort(f)
            ustore.update(fans=f[o], U=M[o], ver=ustore["ver"] + 1)

    def pos(fans):
        fans = np.asarray(fans, np.int64); f = ustore["fans"]
        if not len(f): return np.full(len(fans), -1)
        at = np.searchsorted(f, fans).clip(max=len(f) - 1)
        return np.where(f[at] == fans, at, -1)

    # ---- scene sums (app.py 126-127): the atlas's albums by node, plain and weighted by their buyers before T
    db = sqlite3.connect("file:/keep/scenes2/atlas.db?mode=ro&immutable=1", uri=True)
    node = pd.DataFrame(db.execute("select id, node from album where node >= 0").fetchall(), columns=["album", "node"])
    nodes = node.set_index("album").node; N = node.assign(row=cat.rows(node.album.to_numpy())); N = N[N.row > 0]
    nn = int(node.node.max()) + 1
    Ssum = K.group_sums(V, N.row.to_numpy(), N.node.to_numpy(), nn); Swt = K.group_sums(V, N.row.to_numpy(), N.node.to_numpy(), nn, w=cat.count[N.row.to_numpy()])
    bandof = C.drop_duplicates("album").set_index("album").band_id
    log("vectors", {"dim": dim, "albums": int((norm > 0).sum()), "row0_norm": float(np.abs(V[0]).sum()), "scene_nodes": nn})

    # ---- one context's definitions: {name: (case ids, unit vectors)}; round 1's first
    def definitions(name, cases):
        d, cid = {}, cases.case.to_numpy()
        if name == "fan":
            need(cases.fan); p = pos(cases.fan); ok = p >= 0
            d["model"] = (cid[ok], ustore["U"][p[ok]])
            cf = np.unique(cases.fan.to_numpy()); h = Hs[Hs.fan_id.isin(cf)]; fi = np.searchsorted(cf, h.fan_id.to_numpy()); rows = cat.rows(h.album.to_numpy())
            fp = np.searchsorted(cf, cases.fan.to_numpy())
            L, ok = K.last_mean(fi, h.t.to_numpy(), rows, V, len(cf), 20); ok = ok[fp]
            d["last20"] = (cid[ok], L[fp][ok])
            o = np.argsort(fi, kind="stable"); item = rows[o]; ptr = np.searchsorted(fi[o], np.arange(len(cf) + 1))
            crow = cat.rows(cases.album.to_numpy()); cok = (crow > 0) & (np.abs(V[crow]).sum(1) > 0)      # the case album needs a vector: a new release has none
            near, ok = K.nearest_mean(fp[cok], V[crow[cok]], ptr, item, V, 10, skip=crow[cok])
            d["near10"] = (cid[cok][ok], near[ok])
        elif name == "seed":
            cart = C[(C.t >= T) & C.fan_id.isin(cases.fan)].merge(cases.rename(columns={"fan": "fan_id", "album": "target", "t": "t0"}), on="fan_id")
            cart = cart[(cart.album != cart.target) & ((cart.t - cart.t0).abs() <= D.GAP)]
            cart = cart[cart.album.map(bandof).to_numpy() != cart.target.map(bandof).to_numpy()]
            cart["row"] = cat.rows(cart.album.to_numpy()); cart = cart[cart.row > 0]; cart = cart[np.abs(V[cart.row.to_numpy()]).sum(1) > 0]
            cart["r"] = pd.util.hash_pandas_object(cart[["fan_id", "target", "album"]], index=False).to_numpy()    # a fixed draw that does not move with the other cases
            cart = cart.sort_values("r").drop_duplicates("case")
            d["album"] = (cart.case.to_numpy(), V[cart.row.to_numpy()])
            sa = cart.album.unique()
            mem = BT[BT.album.isin(sa)].sort_values(["album", "t"], ascending=[True, False], kind="stable")
            mem = mem[mem.groupby("album").cumcount() < BUYERS_CAP]             # the 500 newest buyers of a seed: a popular album has thousands
            need(mem.fan_id)
            s, n = K.loo_sum(mem.album.to_numpy(), mem.fan_id.to_numpy(), pos(mem.fan_id), ustore["U"], cart.album.to_numpy(), cart.fan_id.to_numpy())
            v, ok = K.unit(s); ok &= n > 0
            d["buyers"] = (cart.case.to_numpy()[ok], v[ok])
        else:
            q = cases.assign(node=cases.album.map(nodes)).dropna(subset=["node"]); q["node"] = q.node.astype("int64")
            hn = Hs.album.map(nodes); hit = hn.notna().to_numpy() & hn.isin(q.node.unique()).to_numpy()
            hc = Hs[hit][["fan_id"]].assign(node=hn[hit].astype("int64").to_numpy()).groupby(["fan_id", "node"]).size()
            hc = hc[hc >= 3].reset_index()[["fan_id", "node"]]                  # who holds 3 or more of a scene's albums before T
            q = q[pd.MultiIndex.from_arrays([q.fan, q.node]).isin(pd.MultiIndex.from_frame(hc))]
            qn, crow = q.node.to_numpy(), cat.rows(q.album.to_numpy())
            for nm, Sx, wx in (("mean", Ssum, None), ("weighted", Swt, cat.count)):
                v, ok = K.leave_album_out(Sx, qn, crow, V, wx); d[nm] = (q.case.to_numpy()[ok], v[ok])
            hc = hc[K.cap_sample(hc.node.to_numpy(), hc.fan_id.to_numpy(), HOLDERS_CAP, seed=0)]   # at most 2,000 holders a scene, by a fixed seed
            need(hc.fan_id)
            s, n = K.loo_sum(hc.node.to_numpy(), hc.fan_id.to_numpy(), pos(hc.fan_id), ustore["U"], qn, q.fan.to_numpy())
            v, ok = K.unit(s); ok &= n > 0
            d["holders"] = (q.case.to_numpy()[ok], v[ok])
        return d

    # ---- one context's pairs: the cases every definition has, their candidates and buyers, a z a definition
    class Ctx: pass

    def prepare(name, d, cases, tracks):
        c = Ctx(); c.name = name; c.ids, c.vecs = K.pair(d)
        c.sizes = {k: len(v[0]) for k, v in d.items()}; c.fan_of = cases.set_index("case").fan
        c.X = tracks[tracks.case.isin(c.ids)]; alb = c.X.album.unique()
        B = early[early.album.isin(alb)][["album", "track", "fan"]]; ab = BT[BT.album.isin(alb)]
        need(np.r_[B.fan.to_numpy(), ab.fan_id.to_numpy()]); U = ustore["U"]; c.ver = ustore["ver"]
        c.B = B.assign(u=pos(B.fan)); c.B = c.B[c.B.u >= 0]
        c.Z0 = c.X[["case", "track"]].merge(c.B[["track", "u"]], on="track"); c.u = c.Z0.u.to_numpy(); c.Z0 = c.Z0[["case", "track"]]
        c.i = np.searchsorted(c.ids, c.Z0.case.to_numpy())
        ap = pos(ab.fan_id); okp = ap >= 0; c.albs, ai = np.unique(ab.album.to_numpy()[okp], return_inverse=True)
        c.Amean = K.group_sums(U, ap[okp], ai, len(c.albs)) / np.maximum(np.bincount(ai, minlength=len(c.albs)), 1)[:, None]   # the album's own buyers' mean vector
        c.z, c.mu = {}, {}
        for dn, v in c.vecs.items():
            z = dots(c, v); mu, sd = float(z.mean(dtype=np.float64)), float(z.std(dtype=np.float64)); c.mu[dn] = (mu, sd); c.z[dn] = ((z - mu) / sd).astype(np.float32)
        c.groups = None
        return c

    def dots(c, v):
        assert c.ver == ustore["ver"], "a fan position is stale"
        U = ustore["U"]
        return np.concatenate([np.einsum("ij,ij->i", U[c.u[a:a + 500_000]], v[c.i[a:a + 500_000]]) for a in range(0, len(c.u), 500_000)]) if len(c.u) else np.zeros(0, np.float32)

    def groups(c):
        """(case, track) groups: the buyers' sum, the album's mean and the round 1 context of each, for mean_album."""
        if c.groups is not None: return c.groups
        assert c.ver == ustore["ver"]
        g = c.Z0.groupby(["case", "track"], sort=False); gid = g.ngroup().to_numpy(); G = g.size().rename("n").reset_index()
        a = c.X.drop_duplicates("case").set_index("case").album.reindex(G.case).to_numpy(); at = np.searchsorted(c.albs, a)
        assert (c.albs[at.clip(max=len(c.albs) - 1)] == a).all(), "an album with buyers has no mean"
        w = np.searchsorted(c.ids, G.case.to_numpy())
        c.groups = (G, K.group_sums(ustore["U"], c.u, gid, len(G)).astype(np.float32), c.Amean[at].astype(np.float32), c.vecs[R1[c.name]][w])
        return c.groups

    pick = lambda c, sc: P.choose(c.X, sc).hit
    view = lambda c, dn: c.Z0.assign(z=c.z[dn])
    arm = lambda c, dn, g: pick(c, P.ARMS[W[c.name]](view(c, dn), g))
    rate = lambda c, h: float(P.per_fan(h.reindex(c.ids), c.fan_of).mean()) * 100
    rd = lambda x: None if x is None else round(float(x), 2)

    cmhit = lambda c, dn, b, k: pick(c, K.count_mean(view(c, dn), b, k, P.FLOOR))
    ends = lambda best, grid: bool(best in (grid[0], grid[-1]))

    def mean_hit(c, k):
        G, Sg, Ag, Cg = groups(c)
        return pick(c, G[["case", "track"]].assign(score=K.mean_album_score(Sg, G.n.to_numpy(), Ag, k, Cg, P.FLOOR)).dropna(subset=["score"]))

    def select(c):
        """The choice, on the fans at 60 to 69: each definition's setting, the definition, mean_album's k."""
        w = W[c.name]; H = {"first": P.choose(c.X.assign(featured=False), None).hit, "featured": pick(c, None), "rstar": pick(c, P.rstar(c.Z0))}
        r = {"weight": w, "cases": len(c.ids), "fans": int(c.fan_of.reindex(c.ids).nunique()), "pairs": len(c.Z0), "vectors_a_definition": c.sizes,
             "rate": {a: rd(rate(c, h)) for a, h in H.items()}, "defs": {}}
        for dn in c.vecs:
            sc = {g: rate(c, arm(c, dn, g)) for g in GRIDS[w]}; best = max(sc, key=sc.get)
            r["defs"][dn] = {"grid": {str(g): rd(v) for g, v in sc.items()}, "chosen": best, "at_grid_end": ends(best, GRIDS[w]), "rate": rd(sc[best]), "z_mean_sd": [round(x, 4) for x in c.mu[dn]]}
        r["chosen_def"] = max(r["defs"], key=lambda dn: r["defs"][dn]["rate"])          # a tie goes to round 1's, the first
        sk = {k: rate(c, mean_hit(c, k)) for k in KS}; kb = max(sk, key=sk.get)
        r["mean_album"] = {"grid": {str(k): rd(v) for k, v in sk.items()}, "k": kb, "at_grid_end": ends(kb, KS), "rate": rd(sk[kb])}
        r["count_mean"], r["soft"] = {}, {}
        for dn in dict.fromkeys([R1[c.name], r["chosen_def"]]):          # round 1's context and the chosen one: count_mean's b and k, and soft at its own best
            g = {(b, k): rate(c, cmhit(c, dn, b, k)) for b in CM_B for k in CM_K}; best = max(g, key=g.get)
            r["count_mean"][dn] = {"grid": {f"b={b},k={k}": rd(v) for (b, k), v in g.items()}, "chosen": list(best), "rate": rd(g[best]),
                                   "at_grid_end": {"b": ends(best[0], CM_B), "k": ends(best[1], CM_K)}}
            if w == "soft": r["soft"][dn] = {k_: r["defs"][dn][k_] for k_ in ("grid", "chosen", "rate", "at_grid_end")}
            else:
                sg = {b: rate(c, pick(c, P.soft(view(c, dn), b))) for b in GRIDS["soft"]}; sb = max(sg, key=sg.get)
                r["soft"][dn] = {"grid": {str(b): rd(v) for b, v in sg.items()}, "chosen": sb, "rate": rd(sg[sb]), "at_grid_end": ends(sb, GRIDS["soft"])}
        return r

    def read(c, s):
        """One reading on this context's cases with the choice `s` fixed: chosen vs rstar, chosen vs round 1's, rstar vs featured, and the rest."""
        w, r1, ch = s["weight"], R1[c.name], s["chosen_def"]; ids = c.ids
        H = {"featured": pick(c, None), "rstar": pick(c, P.rstar(c.Z0)), **{f"def:{dn}": arm(c, dn, s["defs"][dn]["chosen"]) for dn in c.vecs}, "mean_album": mean_hit(c, s["mean_album"]["k"])}
        for dn, e in s["count_mean"].items(): H[f"count_mean:{dn}"] = cmhit(c, dn, *e["chosen"]); H[f"soft:{dn}"] = pick(c, P.soft(view(c, dn), s["soft"][dn]["chosen"]))
        H["r1"], H["chosen"] = H[f"def:{r1}"], H[f"def:{ch}"]
        cmp = lambda a, b, at=ids: P.paired(H[a].reindex(at), H[b].reindex(at), c.fan_of)
        diffs = {"chosen-rstar": cmp("chosen", "rstar"), "chosen-r1": cmp("chosen", "r1"), "rstar-featured": cmp("rstar", "featured"), "r1-rstar": cmp("r1", "rstar"),
                 "mean_album-rstar": cmp("mean_album", "rstar"), "mean_album-chosen": cmp("mean_album", "chosen"), "mean_album-r1": cmp("mean_album", "r1"),
                 **{f"{dn}-rstar": cmp(f"def:{dn}", "rstar") for dn in c.vecs},
                 **{f"count_mean:{dn}-rstar": cmp(f"count_mean:{dn}", "rstar") for dn in s["count_mean"]}, **{f"count_mean:{dn}-soft:{dn}": cmp(f"count_mean:{dn}", f"soft:{dn}") for dn in s["count_mean"]}}
        pick_def = ch if (ch != r1 and (diffs["chosen-r1"]["lo"] or 0) > 0) else r1                # a new definition replaces round 1's only with an interval above 0 against it
        lo = (diffs["chosen-rstar"] if pick_def == ch else diffs["r1-rstar"])["lo"]
        r = {"weight": w, "setting": {dn: s["defs"][dn]["chosen"] for dn in c.vecs}, "chosen_def": ch, "k": s["mean_album"]["k"], "cases": len(ids), "fans": int(c.fan_of.reindex(ids).nunique()),
             "pairs": len(c.Z0), "vectors_a_definition": c.sizes, "rate": {a: rd(rate(c, h)) for a, h in H.items()}, "count_mean_setting": {dn: e["chosen"] for dn, e in s["count_mean"].items()}, "diff": diffs,
             "rule": {"pick_definition": pick_def, "replaces_round1": pick_def != r1, "pick_vs_rstar_lo": lo, "ships": bool(lo is not None and lo > 0)}}
        far = pd.Series({a: P.spread(ustore["U"][g.u.to_numpy()], g.track.to_numpy()) for a, g in c.B.groupby("album")}, dtype=float).dropna()
        a_ = c.X.drop_duplicates("case").set_index("case").album.reindex(ids).to_numpy(); cut = far.quantile(2 / 3) if len(far) else np.nan
        mixed = a_[np.isin(a_, far.index[far >= cut].to_numpy())] if len(far) else a_[:0]
        st = {"mixed": ids[np.isin(a_, far.index[far >= cut].to_numpy())] if len(far) else ids[:0],
              "not_mixed_measured": ids[np.isin(a_, far.index[far < cut].to_numpy())] if len(far) else ids[:0]}
        r["mixed"] = {"albums_measured": len(far), "cut": rd(cut) if len(far) else None}
        r["strata"] = {k: {"cases": len(v), "rate": {a: rd(rate_at(c, H[a], v)) for a in ("featured", "rstar", "r1", "chosen")},
                           "chosen-rstar": cmp("chosen", "rstar", v), "r1-rstar": cmp("r1", "rstar", v), "chosen-r1": cmp("chosen", "r1", v)} for k, v in st.items() if len(v)}
        perm = np.random.default_rng(1).permutation(len(ids)); r["placebo"] = {}
        for dn in dict.fromkeys([r1, ch]):                                 # each case given another case's context: the chosen setting's pick minus rstar's
            z = (dots(c, c.vecs[dn][perm]) - c.mu[dn][0]) / c.mu[dn][1]
            r["placebo"][dn] = P.paired(pick(c, P.ARMS[w](c.Z0.assign(z=z), s["defs"][dn]["chosen"])).reindex(ids), H["rstar"].reindex(ids), c.fan_of)
        return r

    rate_at = lambda c, h, at: float(P.per_fan(h.reindex(at), c.fan_of).mean()) * 100

    def free(c): del c.Z0, c.u, c.i, c.z, c.groups, c.B, c.X; gc.collect()

    # ---- stage 1: the choice, on the fans at 60 to 69
    cases, tracks = build_cases(*SEL)
    train = [f for f in cases.fan.unique()[:2000]]
    out["checks"] = {"hash": [int(cases.h.min()), int(cases.h.max())], "cases": len(cases), "fans": int(cases.fan.nunique()), "model_trained_on": "hash < 60 (recs.bucket == 'train'; ml/jobs/cg.py prep)",
                     "case_fans_in_training": int(sum(h_of(f) < 60 for f in cases.fan.unique())),
                     "recs_bucket_agrees": bool(all(bucket(int(f)) == ("train" if h_of(f) < 60 else "val" if h_of(f) < 80 else "locked") for f in train)),
                     "cases_holding_before_T": int(pd.MultiIndex.from_arrays([cases.fan, cases.album]).isin(pd.MultiIndex.from_frame(Hs[["fan_id", "album"]])).sum())}
    assert out["checks"]["case_fans_in_training"] == 0 and out["checks"]["recs_bucket_agrees"] and out["checks"]["cases_holding_before_T"] == 0, out["checks"]
    log("checks", out["checks"]); out["selection"], out["dry_read_on_selection_fans"] = {}, {}
    for name in R1:
        c = prepare(name, definitions(name, cases), cases, tracks)
        out["selection"][name] = s = select(c)
        if dry: out["dry_read_on_selection_fans"][name] = read(c, s)             # the read's code path, on the fans the choice was made on: a check of the code, not a result
        log(name, json.dumps({k: s[k] for k in ("cases", "rate", "chosen_def", "mean_album")}), {k: v["chosen"] for k, v in s["defs"].items()}); free(c); del c
    if not dry: del out["dry_read_on_selection_fans"]
    stem = f"/vol/tracks2/round2{'' if share == 1 else '-smoke'}"
    os.makedirs("/vol/tracks2", exist_ok=True)

    def save(path, obj):
        with open(path, "w") as f: json.dump(obj, f, indent=1, default=lambda o: o.item() if hasattr(o, "item") else str(o))
        vol.commit()
    save(f"{stem}.json", out); log("selection saved", f"{stem}.json")

    # ---- stage 2: one reading on the locked bucket, only behind the flag
    if open_locked:
        cases2, tracks2 = build_cases(*LOCK); out["read"] = {}
        assert cases2.h.min() >= LOCK[0] and not any(h_of(f) < 60 for f in cases2.fan.unique())
        out["read_cases"] = {"cases": len(cases2), "fans": int(cases2.fan.nunique())}
        for name in R1:
            c = prepare(name, definitions(name, cases2), cases2, tracks2)
            out["read"][name] = read(c, out["selection"][name]); free(c); del c
            log("read", name, json.dumps({k: out["read"][name][k] for k in ("cases", "rate", "rule")}))
        save(f"{stem}-locked.json", out)
    out["peak_gb"] = peak(); log("done", "peak rss", out["peak_gb"], "GB")
    return json.loads(json.dumps(out, default=lambda o: o.item() if hasattr(o, "item") else str(o)))      # plain types: the local side has no numpy


@app.local_entrypoint()
def smoke(): print(json.dumps(run.remote(0.03, "fan=soft,seed=soft,scene=soft", False, True), indent=1))


@app.local_entrypoint()
def full(weights: str, open_locked: bool = False): run.spawn(1.0, weights, open_locked, False).get()


@app.local_entrypoint()
def result():
    for name in ("round2", "round2-locked"):
        try: b = b"".join(vol.read_file(f"tracks2/{name}.json"))
        except Exception as e: print(name, "not there:", type(e).__name__); continue
        (HERE / f"{name}.json").write_bytes(b); print(name, len(b), "bytes")
