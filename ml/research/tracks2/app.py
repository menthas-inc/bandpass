"""The check of prereg.md on Modal. Nothing is deployed and the jobs' volume is mounted read-only.

    uvx modal run ml/research/tracks2/app.py::smoke                3 % of the cases, printed
    uvx modal run --detach ml/research/tracks2/app.py::full        the check; result kept on the research Volume, tracks2/result.json
    uvx modal run ml/research/tracks2/app.py::result               ... read back into result.json here
"""
import json
from pathlib import Path

import modal

HERE = Path(__file__).resolve().parent
ML = HERE.parent.parent
vol = modal.Volume.from_name("bandpass-research")
keep = modal.Volume.from_name("bandpass-keep", version=2).with_mount_options(read_only=True)
app = modal.App("bandpass-tracks2")
image = (modal.Image.debian_slim(python_version="3.12")
         .pip_install("torch", "lightning", "numpy", "pandas", "pyarrow", "scipy", "safetensors")
         .env({"PYTHONUNBUFFERED": "1"})
         .add_local_dir(ML / "cg", "/app/cg", ignore=["__pycache__"])
         .add_local_file(ML / "jobs" / "cg.py", "/app/jobs/cg.py")
         .add_local_file(ML / "local" / "recs.py", "/app/local/recs.py")
         .add_local_file(ML / "dataset" / "like_index.py", "/app/dataset/like_index.py")
         .add_local_file(HERE / "pick.py", "/app/tracks2/pick.py"))
RELEASE, MODEL, DAY = "v36", "t-20260920-109729eb", "2026-09-20"


@app.function(image=image, volumes={"/vol": vol, "/keep": keep}, gpu="T4", cpu=4, memory=(32_768, 98_304), timeout=2 * 3600)
def run(share: float = 1.0) -> dict:
    import hashlib, os, sqlite3, sys, time
    sys.path[:0] = ["/app/tracks2", "/app/cg", "/app/local", "/app/dataset", "/app/jobs"]
    import numpy as np, pandas as pd, torch
    from torch.utils.data import DataLoader
    import cg, data as D, run as R, pick as P
    from like_index import named, RANK
    t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:5.0f}s]", *a, flush=True)
    folder, tables = f"/keep/cg/{MODEL}", f"/keep/dataset/{RELEASE}/tables"
    out = {"release": RELEASE, "model": MODEL, "share": share}

    raw = pd.read_parquet(f"{tables}/collection.parquet", columns=[*cg.COLUMNS, "is_private", "hidden"])
    C = D.purchases(raw)                                                        # a fan and album, at its first purchase
    cat = D.Catalog.load(f"{folder}/catalog.npz"); T = cat.T
    assert cg.day_of(T) == DAY, cg.day_of(T)
    flag = lambda s: s.fillna(False).to_numpy(bool)                           # nullable boolean (build.py): NA is not flagged
    secret = flag(raw.is_private) | flag(raw.hidden)
    dated = raw.purchased.notna() & ~raw.is_person
    S = raw[dated & (raw.item_type == "t") & raw.album.notna()]
    S = pd.DataFrame({"fan": S.fan_id.to_numpy("int64"), "track": S.item_id.to_numpy("int64"), "album": S.album.to_numpy("int64"), "t": S.purchased.to_numpy().astype("int64"),
                      "secret": secret[S.index.to_numpy()]}).sort_values("t", kind="stable").drop_duplicates(["fan", "track"])
    whole = raw[dated & (raw.item_type == "a")]
    whole = pd.MultiIndex.from_arrays([whole.fan_id.to_numpy("int64"), whole.item_id.to_numpy("int64")])
    out["data"] = {"purchases": len(C), "fans": int(C.fan_id.nunique()), "single_track_buys": len(S), "secret": int(S.secret.sum()), "T": DAY, "last": cg.day_of(int(S.t.max())),
                   "flags": {c: {"true": int((raw[c] == True).sum()), "false": int((raw[c] == False).sum()), "na": int(raw[c].isna().sum())} for c in ("is_private", "hidden")}}
    log(out["data"])
    ev = S[~S.secret]; early = ev[ev.t < T]

    # ---- the featured track and the tracklists
    tr = pd.read_parquet(f"{tables}/tracks.parquet"); full = tr[tr.src == "details"].dropna(subset=["track_num"]).rename(columns={"track_id": "track", "album_id": "album", "track_num": "num"})
    size = full.groupby("album").size(); full = full[full.album.map(size) >= 2]

    # ---- coverage: the radios' albums, evidence to today
    db = sqlite3.connect("file:/keep/scenes2/atlas.db?mode=ro&immutable=1", uri=True)
    radio = pd.DataFrame(db.execute("select node, rank, album from radio").fetchall(), columns=["node", "rank", "album"])
    node = pd.DataFrame(db.execute("select id, node from album where node >= 0").fetchall(), columns=["album", "node"])
    cases_albums = S[(S.t >= T)].album.unique()
    W = named("/keep", "words", "album_id", np.union1d(radio.album[radio.album > 0].unique(), cases_albums), ("track_id",))
    W = W[W.src.isin(list(RANK))]; feat = W.dropna(subset=["track_id"]).set_index("album_id").track_id.astype("int64")
    various = set(W.album_id[W.artist.fillna("").str.contains("various", case=False)].astype("int64"))
    n = ev.groupby(["album", "track"]).size().rename("n").reset_index(); R1 = radio[radio.album > 0]
    cover = {"lists": int(radio.node.nunique()), "rows": len(R1), "albums": int(R1.album.nunique())}
    for fl in (1, 2, 3, 5):
        best = n[n.n >= fl].sort_values(["album", "n"], ascending=[True, False]).drop_duplicates("album").set_index("album").track
        b = R1.album.map(best); f = R1.album.map(feat)
        cover[f"floor{fl}"] = {"rows_with_evidence": round(float(b.notna().mean()), 4), "rows_moved": round(float((b.notna() & f.notna() & (b != f)).mean()), 4),
                               "albums_with_evidence": round(float(pd.Series(R1.album.unique()).map(best).notna().mean()), 4)}
    out["coverage"] = cover; log(cover)

    # ---- the cases
    late = S[S.t >= T]; late = late[late.fan.map(lambda f: 60 <= cg_bucket(f, hashlib) < 80).to_numpy(bool)]
    first = C.set_index(["fan_id", "album"]).t
    late = late[late.album.isin(size[size >= 2].index)]
    key = pd.MultiIndex.from_arrays([late.fan, late.album])
    late = late[(first.reindex(key).to_numpy() >= T) & ~key.isin(whole)]
    start = late.groupby(["fan", "album"]).t.transform("min"); late = late[late.t <= start + D.GAP]
    cases = late.groupby(["fan", "album"], as_index=False).t.min()
    cases["h"] = [cg_bucket(f, hashlib) for f in cases.fan]
    if share < 1: cases = cases[cases.fan.map(lambda f: int(hashlib.md5(f"s{f}".encode()).hexdigest(), 16) % 1000 < share * 1000).to_numpy(bool)]
    cases = cases.reset_index(drop=True); cases["case"] = np.arange(len(cases))
    tracks = cases[["case", "fan", "album"]].merge(full[["album", "track", "num"]], on="album")
    tracks["featured"] = tracks.track.to_numpy() == tracks.album.map(feat).fillna(-1).to_numpy()
    hits = pd.MultiIndex.from_arrays([late.fan, late.track]); tracks["hit"] = pd.MultiIndex.from_arrays([tracks.fan, tracks.track]).isin(hits)
    ok = tracks.groupby("case").hit.any(); cases = cases[cases.case.map(ok).fillna(False).to_numpy(bool)]; tracks = tracks[tracks.case.isin(cases.case)]
    out["cases"] = {"cases": len(cases), "fans": int(cases.fan.nunique()), "featured_known": round(float(tracks.groupby("case").featured.any().mean()), 4), "tracks_median": float(tracks.groupby("case").size().median())}
    log(out["cases"])
    held0 = pd.MultiIndex.from_frame(C[C.t < T][["fan_id", "album"]])
    out["checks"] = {"first_case_day": cg.day_of(int(cases.t.min())), "evidence_last_day": cg.day_of(int(early.t.max())), "evidence_rows": len(early), "hash": [int(cases.h.min()), int(cases.h.max())],
                     "cases_holding_before_T": int(pd.MultiIndex.from_arrays([cases.fan, cases.album]).isin(held0).sum()), "single_track_secret_share": round(float(S.secret.mean()), 4)}
    log(out["checks"])

    # ---- vectors as of T
    Cs = C[C.album.isin(cat.albums)]; m = cg.model_of(folder, cat, None, C=Cs); dim = m.m.emb["id"].weight.shape[1]
    with torch.no_grad():
        V = torch.cat([m.m.items(torch.arange(a, min(a + 200_000, len(cat.albums) + 1))) for a in range(0, len(cat.albums) + 1, 200_000)]).numpy()
    norm = np.linalg.norm(V, axis=1, keepdims=True); V = np.where(norm > 0, V / np.maximum(norm, 1e-12), 0).astype(np.float32)
    buyers = early[early.album.isin(cases.album)]
    want = np.union1d(buyers.fan.unique(), cases.fan.unique())
    F = D.Fans(Cs[Cs.fan_id.isin(want)], cat, fans=want); m = m.cuda(); U = []
    with torch.no_grad():
        for b in DataLoader(R.Serving(F, T, cg.config(folder)["max_len"]), batch_size=1024, shuffle=False, collate_fn=D.collate, num_workers=4):
            U.append(torch.nn.functional.normalize(m.m.fans(b["ctx"].cuda(), b["age"].cuda())[:, 0], dim=-1).cpu().numpy())
    U = np.concatenate(U); ufan = pd.Series(np.arange(len(F.fans)), index=F.fans)
    log("vectors", {"dim": dim, "fans": len(U), "albums": int((norm > 0).sum())})
    hold = Cs[Cs.fan_id.isin(want) & (Cs.t < T)][["fan_id", "album"]]

    # ---- a context a case
    rng = np.random.default_rng(0); ctx = {}
    at = ufan.reindex(cases.fan).to_numpy(); good = ~np.isnan(at)
    ctx["fan"] = (cases.case.to_numpy()[good], U[at[good].astype(int)], None)
    cart = C[(C.t >= T) & C.fan_id.isin(cases.fan)].merge(cases.rename(columns={"fan": "fan_id", "album": "target", "t": "t0"}), on="fan_id")
    own = C.drop_duplicates("album").set_index("album").band_id
    cart = cart[(cart.album != cart.target) & ((cart.t - cart.t0).abs() <= D.GAP)]
    cart = cart[cart.album.map(own).to_numpy() != cart.target.map(own).to_numpy()]
    cart["row"] = cat.rows(cart.album.to_numpy()); cart = cart[(cart.row > 0)]; cart = cart[np.abs(V[cart.row.to_numpy()]).sum(1) > 0]
    cart = cart.assign(r=rng.random(len(cart))).sort_values("r").drop_duplicates("case")
    ctx["seed"] = (cart.case.to_numpy(), V[cart.row.to_numpy()], cart.album.to_numpy())
    nodes = node.set_index("album").node; N = node.assign(row=cat.rows(node.album.to_numpy())); N = N[N.row > 0]
    s = np.zeros((int(node.node.max()) + 1, dim), np.float64); np.add.at(s, N.node.to_numpy(), V[N.row.to_numpy()])
    hn = hold.assign(node=hold.album.map(nodes)).dropna(subset=["node"]).groupby(["fan_id", "node"]).size()
    q = cases.assign(node=cases.album.map(nodes)).dropna(subset=["node"])
    q = q[hn.reindex(pd.MultiIndex.from_arrays([q.fan, q.node])).fillna(0).to_numpy() >= 3]
    c = s[q.node.to_numpy(int)] - V[cat.rows(q.album.to_numpy())]; l = np.linalg.norm(c, axis=1); q, c = q[l > 1e-9], c[l > 1e-9] / l[l > 1e-9, None]
    ctx["scene"] = (q.case.to_numpy(), c.astype(np.float32), q.node.to_numpy(int))

    # ---- how apart an album's tracks are, from their buyers
    B = buyers.assign(u=ufan.reindex(buyers.fan).to_numpy()).dropna(subset=["u"]); B["u"] = B.u.astype(int)
    far = pd.Series({a: P.spread(U[g.u.to_numpy()], g.track.to_numpy()) for a, g in B.groupby("album")}, dtype=float).dropna()
    mixed = set(far.index[far >= far.quantile(2 / 3)]); out["mixed"] = {"albums_measured": len(far), "cut": round(float(far.quantile(2 / 3)), 2) if len(far) else None, "various": len(various)}

    fan_of, half, alb = cases.set_index("case").fan, cases.set_index("case").h < 70, cases.set_index("case").album
    heldkey = pd.MultiIndex.from_frame(hold)
    out["contexts"] = {}
    for name, (ids, vec, what) in ctx.items():
        X = tracks[tracks.case.isin(ids)]; where = pd.Series(np.arange(len(ids)), index=ids)
        Z = X[["case", "track"]].merge(B[["track", "fan", "u"]], on="track")
        i = where.reindex(Z.case).to_numpy()
        dots = lambda v: np.concatenate([np.einsum("ij,ij->i", U[Z.u.to_numpy()[a:a + 500_000]], v[i[a:a + 500_000]]) for a in range(0, len(Z), 500_000)]) if len(Z) else np.zeros(0)
        z = dots(vec); mu, sd = float(z.mean()), float(z.std()); Z["z"] = (z - mu) / sd
        R0 = P.rstar(Z).set_index(["case", "track"]).score                 # r* is soft at b = 0 and linear at l = 0
        for k0 in (P.soft(Z, 0.0), P.linear(Z, 0.0)):
            k0 = k0.set_index(["case", "track"]).score
            assert R0.index.equals(k0.index) and np.allclose(R0.to_numpy(), k0.to_numpy()), name
        log(name, "rstar == soft(0) == linear(0) on", len(R0), "(case, track) rows")
        if name == "seed": Z["held"] = pd.MultiIndex.from_arrays([Z.fan, what[i]]).isin(heldkey)
        elif name == "scene": Z["held"] = hn.reindex(pd.MultiIndex.from_arrays([Z.fan, what[i].astype(float)])).fillna(0).to_numpy() >= 3
        else: Z["held"] = False
        swap = Z.assign(z=(dots(vec[np.random.default_rng(1).permutation(len(vec))]) - mu) / sd)
        pick = lambda sc: P.choose(X, sc)
        sel = half.reindex(X.case.unique()); one, two = sel.index[sel], sel.index[~sel]
        def mean_arm(fl, k=3.0):
            g = Z.groupby(["case", "track"], sort=False); s_ = np.zeros((g.ngroups, dim)); gi = g.ngroup().to_numpy(); np.add.at(s_, gi, U[Z.u.to_numpy()])
            G = g.size().rename("n").reset_index(); w = where.reindex(G.case).to_numpy()
            s_ += k * V[cat.rows(alb.reindex(G.case).to_numpy())]; s_ /= np.maximum(np.linalg.norm(s_, axis=1, keepdims=True), 1e-12)
            return G.assign(score=np.einsum("ij,ij->i", s_, vec[w]))[G.n >= fl][["case", "track", "score"]]
        rows, chosen = {}, {}
        base = {"first": X.assign(featured=False), "featured": X}
        H = {"first": P.choose(base["first"], None).hit, "featured": pick(None).hit, "rstar": pick(P.rstar(Z)).hit, "mean": pick(mean_arm(P.FLOOR)).hit}
        grid = {}
        for arm, fn in P.ARMS.items():
            if arm == "held" and name == "fan": continue
            sc = {g: float(P.per_fan(pick(fn(Z, g)).hit.reindex(one), fan_of).mean()) for g in P.GRID[arm]}
            chosen[arm] = max(sc, key=sc.get); grid[arm] = {str(k): round(v * 100, 2) for k, v in sc.items()}
            H[arm] = pick(fn(Z, chosen[arm])).hit
        rate = lambda h, at_: round(float(P.per_fan(h.reindex(at_), fan_of).mean()) * 100, 2)
        cmp = lambda a, b, at_: P.paired(H[a].reindex(at_), H[b].reindex(at_), fan_of)
        arms = [a for a in H if a not in ("first", "featured", "rstar")]
        ev3 = set(P.rstar(Z).case); hitn = set(X[X.hit].merge(P.rstar(Z), on=["case", "track"]).case); sz = X.groupby("case").size()
        two = np.asarray(two); strata = {"mixed": [c for c in two if alb[c] in mixed], "not_mixed_measured": [c for c in two if alb[c] in far.index and alb[c] not in mixed],
                  "various": [c for c in two if alb[c] in various], "two_tracks": [c for c in two if sz[c] == 2], "long_8plus": [c for c in two if sz[c] >= 8], "album_has_evidence": [c for c in two if c in ev3],
                  "bought_has_evidence": [c for c in two if c in hitn], "bought_has_none": [c for c in two if c not in hitn]}
        r = {"cases": [len(one), len(two)], "fans": int(fan_of.reindex(two).nunique()), "pairs": len(Z), "pairs_halves": [int(Z.case.isin(one).sum()), int(Z.case.isin(two).sum())], "z_mean": round(mu, 4), "z_sd": round(sd, 4), "held_share": round(float(Z.held.mean()), 4), "grid": grid, "chosen": chosen,
             "rate": {a: rate(h, two) for a, h in H.items()}, "rstar-featured": cmp("rstar", "featured", two), "rstar-first": cmp("rstar", "first", two),
             **{f"{a}-rstar": cmp(a, "rstar", two) for a in arms}, **{f"{a}-linear": cmp(a, "linear", two) for a in arms if a != "linear"}, "linear-featured": cmp("linear", "featured", two)}
        r["strata"] = {k: {"cases": len(v), "rate": {a: rate(h, v) for a, h in H.items()}, "linear-rstar": cmp("linear", "rstar", v), "soft-rstar": cmp("soft", "rstar", v), "rstar-featured": cmp("rstar", "featured", v)} for k, v in strata.items() if len(v)}
        r["by_case"] = {a: round(float(h.reindex(two).mean()) * 100, 2) for a, h in H.items()}
        r["moved"] = {a: round(float((pick(P.ARMS[a](Z, chosen[a])).track.reindex(two) != pick(P.rstar(Z)).track.reindex(two)).mean()), 4) for a in chosen}
        r["placebo"] = {a: P.paired(pick(P.ARMS[a](swap, chosen[a])).hit.reindex(two), H["rstar"].reindex(two), fan_of) for a in ("soft", "linear")}
        r["floors"] = {}
        for fl in (1, 3, 5):
            rs, li, so = pick(P.rstar(Z, fl)).hit, pick(P.linear(Z, chosen["linear"], fl)).hit, pick(P.soft(Z, chosen["soft"], fl)).hit
            r["floors"][fl] = {"rate": {"rstar": rate(rs, two), "linear": rate(li, two), "soft": rate(so, two)}, "linear-rstar": P.paired(li.reindex(two), rs.reindex(two), fan_of), "rstar-featured": P.paired(rs.reindex(two), H["featured"].reindex(two), fan_of),
                                "rstar-rstar_at_floor": P.paired(rs.reindex(two), H["rstar"].reindex(two), fan_of)}
        out["contexts"][name] = r; log(name, json.dumps({k: r[k] for k in ("cases", "rate", "chosen", "linear-rstar", "soft-rstar")}))
    os.makedirs("/vol/tracks2", exist_ok=True)
    with open(f"/vol/tracks2/result{'' if share == 1 else '-smoke'}.json", "w") as f: json.dump(out, f, indent=1)
    vol.commit(); log("done", f"peak rss {__import__('resource').getrusage(__import__('resource').RUSAGE_SELF).ru_maxrss / 1e6:.1f} GB")
    return json.loads(json.dumps(out))      # plain types: the local side has no numpy to unpickle with


def cg_bucket(fan: int, hashlib) -> int:
    """recs.bucket's number: train < 60 <= val < 80 <= locked."""
    return int(hashlib.md5(str(fan).encode()).hexdigest(), 16) % 100


@app.local_entrypoint()
def smoke(): print(json.dumps(run.remote(0.03), indent=1))


@app.local_entrypoint()
def full(): run.spawn().get()


@app.local_entrypoint()
def result():
    b = b"".join(vol.read_file("tracks2/result.json")); (HERE / "result.json").write_bytes(b); print(b.decode())
