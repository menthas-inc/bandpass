"""Round 3 of the tracks check (prereg-addendum-4.md, judged by addendum 5): the radio's own tracks, scene only. Nothing is deployed and the
jobs' volume is mounted read-only. The data preparation is round2.py's (lines 55-77, 80-96, 98-122, 124-127), itself app.py's, copied because
`run` there is one function; the edits are the guard (RT.guard: 70-79 only behind --read, 80-99 never), no model vectors of albums, and no holders.

    uvx modal run ml/research/tracks2/round3.py::smoke                 3 % of the radios and fans, 60-69 only, with a dry read on the same radios and fans
    uvx modal run --detach ml/research/tracks2/round3.py::full [--read]
    uvx modal run ml/research/tracks2/round3.py::result
"""
import json
from pathlib import Path

import modal

HERE = Path(__file__).resolve().parent
ML = HERE.parent.parent
vol = modal.Volume.from_name("bandpass-research")
keep = modal.Volume.from_name("bandpass-keep", version=2).with_mount_options(read_only=True)
app = modal.App("bandpass-tracks2-r3")
image = (modal.Image.debian_slim(python_version="3.12")
         .pip_install("torch", "lightning", "numpy", "pandas", "pyarrow", "scipy", "safetensors")
         .env({"PYTHONUNBUFFERED": "1"})
         .add_local_dir(ML / "cg", "/app/cg", ignore=["__pycache__"])
         .add_local_file(ML / "jobs" / "cg.py", "/app/jobs/cg.py")
         .add_local_file(ML / "local" / "recs.py", "/app/local/recs.py")
         .add_local_file(ML / "dataset" / "like_index.py", "/app/dataset/like_index.py")
         .add_local_file(HERE / "pick.py", "/app/tracks2/pick.py")
         .add_local_file(HERE / "contexts.py", "/app/tracks2/contexts.py")
         .add_local_file(HERE / "radio_tracks.py", "/app/tracks2/radio_tracks.py"))
RELEASE, MODEL, DAY = "v36", "t-20260920-109729eb", "2026-09-20"
SEL, READ = (60, 70), (70, 80)
GB, GK = (0.25, 0.5, 1.0, 2.0, 4.0), (3.0, 10.0)      # addendum 4: b and k
FIRST = 50                                            # addendum 5: the first 50 albums of a radio
SALT, RSALT = "tracks2-r3-half-", "tracks2-r3-radio-"  # the buyers' halves, the radios' halves: their own hashes


@app.function(image=image, volumes={"/vol": vol, "/keep": keep}, gpu="T4", cpu=4, memory=(32_768, 98_304), timeout=4 * 3600)
def run(share: float = 1.0, read: bool = False, dry: bool = False) -> dict:
    import gc, hashlib, os, resource, sqlite3, sys, time
    sys.path[:0] = ["/app/tracks2", "/app/cg", "/app/local", "/app/dataset", "/app/jobs"]
    import numpy as np, pandas as pd, torch
    from torch.utils.data import DataLoader
    import cg, data as D, run as R, pick as P, contexts as K, radio_tracks as RT
    from like_index import named, RANK
    from recs import bucket
    t0 = time.time(); peak = lambda: round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1e6, 1)
    log = lambda *a: print(f"[{time.time() - t0:5.0f}s {peak():5.1f}GB]", *a, flush=True)
    folder, tables = f"/keep/cg/{MODEL}", f"/keep/dataset/{RELEASE}/tables"
    out = {"release": RELEASE, "model": MODEL, "share": share, "read": read, "dry": dry,
           "notes": ["radios' lists: atlas.db `radio` (node, rank, album), the table app.py's coverage step reads, in rank order, albums > 0; the atlas is this month's, NEWER than T",
                     "a radio's neighbours: the rstar tracks (floor 2) of its list's other albums; the consistency measure takes the first 50 albums, the neighbours are the whole list"]}
    h_of = lambda f: int(hashlib.md5(str(f).encode()).hexdigest(), 16) % 100

    # ---- data (round2.py 55-77)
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
    del raw; gc.collect()
    ev = S[~S.secret]; early = ev[ev.t < T][["fan", "track", "album"]]          # single-track buyers before T, no private-flagged and no person's rows
    tr = pd.read_parquet(f"{tables}/tracks.parquet"); full = tr[tr.src == "details"].dropna(subset=["track_num"]).rename(columns={"track_id": "track", "album_id": "album", "track_num": "num"})
    size = full.groupby("album").size(); full = full[full.album.map(size) >= 2]; full = full[["album", "track", "num"]]
    first = C.set_index(["fan_id", "album"]).t

    def featured_for(ids):
        W_ = named("/keep", "words", "album_id", np.asarray(ids), ("track_id",)); W_ = W_[W_.src.isin(list(RANK))]
        return W_.dropna(subset=["track_id"]).set_index("album_id").track_id.astype("int64")

    # ---- the cases (round2.py 80-96), the guard first
    def build_cases(lo, hi):
        RT.guard(lo, hi, read)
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
        feat = featured_for(S[S.t >= T].album.unique())
        tracks["featured"] = tracks.track.to_numpy() == tracks.album.map(feat).fillna(-1).to_numpy()
        hits = pd.MultiIndex.from_arrays([late.fan, late.track]); tracks["hit"] = pd.MultiIndex.from_arrays([tracks.fan, tracks.track]).isin(hits)
        ok = tracks.groupby("case").hit.any(); cases = cases[cases.case.map(ok).fillna(False).to_numpy(bool)]; tracks = tracks[tracks.case.isin(cases.case)]
        assert cases.h.between(lo, hi - 1).all() and len(cases) and cases.h.max() < 80
        return cases, tracks

    # ---- the model's fan vectors as of T, on demand (round2.py 98-122)
    Cs = C[C.album.isin(cat.albums)]; m = cg.model_of(folder, cat, None, C=Cs); dim = m.m.emb["id"].weight.shape[1]
    m = m.cuda(); max_len = cg.config(folder)["max_len"]
    Hs = Cs[Cs.t < T][["fan_id", "album", "t"]]
    ustore = {"fans": np.zeros(0, np.int64), "U": np.zeros((0, dim), np.float32), "ver": 0}

    def need(fans):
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

    # ---- the atlas: albums by scene, and the radios' lists in their stored order
    db = sqlite3.connect("file:/keep/scenes2/atlas.db?mode=ro&immutable=1", uri=True)
    node = pd.DataFrame(db.execute("select id, node from album where node >= 0").fetchall(), columns=["album", "node"]); nodes = node.set_index("album").node
    radio = pd.DataFrame(db.execute("select node, rank, album from radio").fetchall(), columns=["node", "rank", "album"]); radio = radio[radio.album > 0]
    radio = radio.sort_values(["node", "rank"], kind="stable").drop_duplicates(["node", "album"]).reset_index(drop=True); radio["pos"] = radio.groupby("node").cumcount()
    rhalf = lambda nd: int(hashlib.md5(f"{RSALT}{nd}".encode()).hexdigest(), 16) % 2        # 0: the choice's half of the radios, 1: the reading's
    rn = pd.Series(radio.node.unique()); rn = rn[rn.map(rhalf).to_numpy() >= 0]
    out["radios"] = {"lists": int(radio.node.nunique()), "albums_listed": len(radio), "even_half": int((rn.map(rhalf) == 0).sum()), "odd_half": int((rn.map(rhalf) == 1).sum())}
    log("data", out["radios"], {"single_track_buyers": len(early)})

    # ---- track statistics: the buyers' count and unit mean vector of each track
    class St: pass

    def tstats(E):
        p = pos(E.fan.to_numpy()); ok = p >= 0
        ut, inv = np.unique(E.track.to_numpy()[ok], return_inverse=True)
        sums = K.group_sums(ustore["U"], p[ok], inv, len(ut)); M, vok = K.unit(sums)
        s = St(); s.n = E.groupby("track").size(); s.nv = pd.Series(np.bincount(inv, minlength=len(ut)), index=ut)
        s.row = pd.Series(np.arange(len(ut)), index=ut)[vok]; s.M = M
        s.Q = (sums / np.maximum(np.bincount(inv, minlength=len(ut)), 1)[:, None]).astype(np.float32)      # the plain mean (addendum 6)
        return s

    def vec(s, tracks):
        r = s.row.reindex(np.asarray(tracks)); return s.M[r.fillna(0).astype(int).to_numpy()], r.notna().to_numpy()

    def radio_cols(L, rs, s):
        """{radio: (list positions, unit vectors, tracks)} of the rstar tracks of its list's albums that have a vector."""
        d = L[["node", "album", "pos"]].merge(rs[["album", "track"]], on="album"); v, ok = vec(s, d.track); d = d[ok].reset_index(drop=True); Mv = v[ok]
        return {nd: (g.pos.to_numpy(), Mv[g.index.to_numpy()], g.track.to_numpy()) for nd, g in d.groupby("node")}

    def near_for(key, own, fan, Cm, Rof, eb=None):
        """Per row: near and centre against the radio `key`'s columns, the row's own album (`own`: list position, -1 none) and the tracks its fan bought left out."""
        near = np.full(len(key), np.nan); cen = near.copy(); o = np.argsort(key, kind="stable"); ks = key[o]
        cuts = np.r_[0, np.flatnonzero(np.diff(ks)) + 1, len(ks)]
        for a, b in zip(cuts[:-1], cuts[1:]):
            nd = ks[a]; idx = o[a:b]
            if nd not in Rof: continue
            rk, Rm, tk = Rof[nd]; rows = cols = np.zeros(0, int)
            if eb is not None and fan is not None:
                bb = eb[eb.track.isin(tk)]
                if len(bb):
                    r = pd.DataFrame({"row": np.arange(len(idx)), "fan": fan[idx]}).merge(bb, on="fan")
                    rows, cols = r.row.to_numpy(), pd.Series(np.arange(len(tk)), index=tk).reindex(r.track).to_numpy()
            near[idx], cen[idx] = RT.nearness(Cm[idx], Rm, RT.radio_valid(rk, own[idx], (rows, cols)), 10)
        return near, cen

    def near_all(rows, cv, idx, Rof, eb, need_placebo):
        """near and centre for the rows `idx` with a vector, against their own radio and (placebo) the next radio's tracks."""
        key, own = rows.node.to_numpy()[idx], rows.own.to_numpy()[idx]; fan = rows.fan.to_numpy()[idx] if "fan" in rows else None
        nr = {False: near_for(key, own, fan, cv[idx], Rof, eb)}
        if need_placebo:
            ns = sorted(Rof); alt = {nd: ns[(i + 1) % len(ns)] for i, nd in enumerate(ns)}          # another scene's radio, fixed
            nr[True] = near_for(pd.Series(key).map(alt).fillna(-1).to_numpy(np.int64), np.full(len(key), -1), fan, cv[idx], Rof, eb)
        return nr

    def arm_pick(X, rows, idx, nr, arm):
        kind, b, k, plc = arm
        if kind == "first": return P.choose(X.assign(featured=False), None)
        if kind == "featured": return P.choose(X, None)
        if kind == "rstar": return P.choose(X, rows[rows.n >= P.FLOOR][["case", "track"]].assign(score=rows.n[rows.n >= P.FLOOR].astype(float)))
        near = nr[plc][0 if kind == "near" else 1]
        return P.choose(X, RT.radio_score(rows.iloc[idx][["case", "track", "n"]].assign(near=near), b, k, P.FLOOR))

    ARMS = {"first": ("first", 0, 0, False), "featured": ("featured", 0, 0, False), "rstar": ("rstar", 0, 0, False),
            **{f"{kd}|b={b}|k={k}": (kd, b, k, False) for kd in ("near", "centre") for b in GB for k in GK}}

    # ---- consistency (addendum 5): picks from half A, vectors from half B, on the first 50 albums of each radio
    def consistency(L, arms, mixed_on):
        L = L.reset_index(drop=True); albums = L.album.unique(); feat = featured_for(albums)
        log("consistency: featured", len(feat)); E = early[early.album.isin(albums)].copy(); need(E.fan); log("consistency: buyers", len(E), "fans", len(ustore["fans"]))
        fu = E.fan.unique(); E["A"] = E.fan.map(pd.Series(RT.split_a(fu, SALT), index=fu)).to_numpy()
        EA, EB = E[E.A], E[~E.A]; SA, SB = tstats(EA), tstats(EB)                    # the picks see EA only
        rs = RT.rstar_tracks(EA.groupby(["album", "track"]).size().rename("n").reset_index(), P.FLOOR)
        Rof = radio_cols(L, rs, SA); log("consistency: radio tracks", len(Rof))
        rows = L[L.pos < FIRST][["node", "album", "pos"]].merge(full, on="album").rename(columns={"pos": "own"})
        rows["case"] = rows.groupby(["node", "album"]).ngroup().to_numpy()
        rows["featured"] = rows.track.to_numpy() == rows.album.map(feat).fillna(-1).to_numpy()
        rows["n"] = SA.n.reindex(rows.track).fillna(0).to_numpy(); cv, cok = vec(SA, rows.track); idx = np.flatnonzero(cok & (rows.n.to_numpy() >= 1))
        nr = near_all(rows, cv, idx, Rof, None, any(a[3] for a in arms.values())); log("consistency: nearness", len(rows), len(idx))
        X = rows[["case", "track", "num", "featured"]]
        picks = {a: arm_pick(X, rows, idx, nr, ar) for a, ar in arms.items()}; picks = {a: p.track for a, p in picks.items()}
        log("consistency: picks", len(picks)); ok = RT.counted(picks, SB.nv); cs = rows.drop_duplicates("case").set_index("case")[["node", "album"]]
        kept = ok.index[ok.to_numpy()]; codes, nu = pd.factorize(cs.loc[kept, "node"]); nR = len(nu)
        info = {"radios": int(cs.node.nunique()), "albums_first50_with_tracklist": len(cs), "albums_counted": len(kept), "share_counted": round(len(kept) / max(len(cs), 1), 4),
                "share_counted_of_all_first50": round(len(kept) / max(int((L.pos < FIRST).sum()), 1), 4), "radios_with_figure": 0}
        mixed = np.zeros(len(kept), bool)
        if mixed_on and len(kept):                                                  # mixed albums: the top third by the between-track F of all their buyers' vectors
            Ek = E[E.album.isin(cs.loc[kept, "album"])]; p = pos(Ek.fan.to_numpy()); q = p >= 0; Ek = Ek[q].assign(u=p[q])
            far = pd.Series({a: P.spread(ustore["U"][g.u.to_numpy()], g.track.to_numpy()) for a, g in Ek.groupby("album")}, dtype=float).dropna()
            cut = far.quantile(2 / 3) if len(far) else np.nan; mixed = cs.loc[kept, "album"].isin(far.index[far >= cut]).to_numpy()
            info["mixed"] = {"albums_measured": len(far), "cut": None if not len(far) else round(float(cut), 2), "cases": int(mixed.sum())}
        cons, mix, info["unit_cosine_x100"] = {}, {}, {}                                     # addendum 5's measure, printed only
        for a, tk in picks.items():
            t_ = tk.reindex(kept).to_numpy(); W, wok = vec(SB, t_); assert wok.all(), "a counted album's pick has no half B vector"
            info["unit_cosine_x100"][a] = round(float(np.nanmean(RT.radio_consistency(W, codes, nR))) * 100, 3)
            W = SB.Q[SB.row.reindex(t_).astype(int).to_numpy()]; cons[a] = pd.Series(RT.radio_consistency(W, codes, nR), index=nu)
            if mixed_on: mix[a] = pd.Series(RT.mixed_part(W, codes, nR, mixed), index=nu)
        info["radios_with_figure"] = int(cons["rstar"].notna().sum()) if "rstar" in cons else 0
        info["picks_differing_from_rstar"] = {a: round(float((tk.reindex(kept) != picks["rstar"].reindex(kept)).mean()), 4) for a, tk in picks.items() if a != "rstar" and "rstar" in picks and len(kept)}
        return cons, mix, info

    # ---- hits (the cases of 60-69 or 70-79): the scene's radio's rstar tracks as neighbours, all buyers before T
    def hits(cases, tracks, arms):
        cf = np.unique(cases.fan.to_numpy()); h = Hs[Hs.fan_id.isin(cf)]; hn = h.album.map(nodes); ok = hn.notna().to_numpy()
        hc = h[ok][["fan_id"]].assign(node=hn[ok].astype("int64").to_numpy()).groupby(["fan_id", "node"]).size(); hc = hc[hc >= 3].reset_index()[["fan_id", "node"]]
        q = cases.assign(node=cases.album.map(nodes)).dropna(subset=["node"]); q["node"] = q.node.astype("int64")
        q = q[pd.MultiIndex.from_arrays([q.fan, q.node]).isin(pd.MultiIndex.from_frame(hc))]; scene_cases = len(q)    # the fan holds 3+ of the scene's albums before T
        L2 = radio[radio.node.isin(q.node.unique())]; q = q[q.node.isin(L2.node.unique())]
        info = {"scene_cases": scene_cases, "with_a_radio_list": len(q), "fans": int(q.fan.nunique())}
        X = tracks[tracks.case.isin(q.case)]; alb = np.union1d(L2.album.unique(), X.album.unique())
        E = early[early.album.isin(alb)]; need(E.fan); Sx = tstats(E)
        rs = RT.rstar_tracks(E.groupby(["album", "track"]).size().rename("n").reset_index(), P.FLOOR)
        Rof = radio_cols(L2, rs, Sx)
        rows = X[["case", "album", "track", "num", "featured"]].merge(q[["case", "node", "fan"]], on="case").merge(L2[["node", "album", "pos"]].rename(columns={"pos": "own"}), on=["node", "album"], how="left")
        rows["own"] = rows.own.fillna(-1).astype(int); rows["n"] = Sx.n.reindex(rows.track).fillna(0).to_numpy(); cv, cok = vec(Sx, rows.track)
        idx = np.flatnonzero(cok & (rows.n.to_numpy() >= 1)); eb = E[E.fan.isin(q.fan)][["fan", "track"]]
        nr = near_all(rows, cv, idx, Rof, eb, any(a[3] for a in arms.values())); log("hits: nearness", len(rows), len(idx))
        Xc = X[["case", "fan", "album", "track", "num", "featured", "hit"]]; picks = {a: arm_pick(Xc, rows, idx, nr, ar) for a, ar in arms.items()}
        fan_of = q.set_index("case").fan; ids = np.sort(q.case.to_numpy())
        return {"hit": {a: p.hit for a, p in picks.items()}, "track": {a: p.track for a, p in picks.items()}, "fan_of": fan_of, "ids": ids, "info": info}

    rate = lambda H, a: float(P.per_fan(H["hit"][a].reindex(H["ids"]), H["fan_of"]).mean()) * 100
    rd = lambda x: None if x is None else round(float(x), 2)

    def radios_of(half, lim=None):
        r = radio[radio.node.map(rhalf).to_numpy() == half]
        if share < 1: r = r[r.node.map(lambda nd: int(hashlib.md5(f"s{nd}".encode()).hexdigest(), 16) % 1000 < share * 1000).to_numpy(bool)]
        return r

    def reading(Lh, cases, tracks, arm, label):
        """chosen vs rstar on consistency (radios of half `Lh`) and hits (the cases): the one reading."""
        a2 = {"first": ARMS["first"], "featured": ARMS["featured"], "rstar": ARMS["rstar"], "chosen": arm, "placebo": (arm[0], arm[1], arm[2], True)}
        cons, mix, info = consistency(Lh, a2, True); H = hits(cases, tracks, a2)
        rid = pd.Series(cons["rstar"].dropna().index, index=cons["rstar"].dropna().index)
        pc = lambda a, b, S_=cons: P.paired(S_[a].reindex(rid.index), S_[b].reindex(rid.index), rid)      # P.paired already reports x100
        mx = rid.index.intersection(mix["rstar"].dropna().index); rm = pd.Series(mx, index=mx)
        ph = lambda a, b: P.paired(H["hit"][a].reindex(H["ids"]), H["hit"][b].reindex(H["ids"]), H["fan_of"])
        r = {"label": label, "arm": list(arm[:3]), "consistency_info": info, "hits_info": H["info"],
             "consistency_mean_x100": {a: rd(c.reindex(rid.index).mean() * 100) for a, c in cons.items()},
             "consistency_diff_x100": {"chosen-rstar": pc("chosen", "rstar"), "chosen-featured": pc("chosen", "featured"), "rstar-featured": pc("rstar", "featured"), "chosen-first": pc("chosen", "first"), "placebo-rstar": pc("placebo", "rstar")},
             "mixed_part_mean_x100": {a: rd(c.reindex(rm.index).mean() * 100) for a, c in mix.items()}, "mixed_radios": len(rm),
             "mixed_part_diff_x100": {"chosen-rstar": P.paired(mix["chosen"].reindex(rm.index), mix["rstar"].reindex(rm.index), rm) if len(rm) else None},
             "hits_rate": {a: rd(rate(H, a)) for a in a2}, "hits_diff": {"chosen-rstar": ph("chosen", "rstar"), "chosen-featured": ph("chosen", "featured"), "rstar-featured": ph("rstar", "featured"), "placebo-rstar": ph("placebo", "rstar")},
             "hits_picks_differing_from_rstar": {a: round(float((H["track"][a].reindex(H["ids"]) != H["track"]["rstar"].reindex(H["ids"])).mean()), 4) for a in ("chosen", "placebo")}}
        c, hh = r["consistency_diff_x100"]["chosen-rstar"], r["hits_diff"]["chosen-rstar"]
        r["rule"] = {"consistency_lo": c["lo"], "hits_lo": hh["lo"], "to_the_listening_test": bool(c["lo"] is not None and c["lo"] > 0 and hh["lo"] is not None and hh["lo"] > -1.0)}
        return r

    def save(path, obj):
        os.makedirs("/vol/tracks2", exist_ok=True)
        with open(path, "w") as f: json.dump(obj, f, indent=1, default=lambda o: o.item() if hasattr(o, "item") else str(o))
        vol.commit()

    # ---- the choice: consistency on the even half of the radios, hits on fans at 60 to 69
    Lc = radios_of(0); cases, tracks = build_cases(*SEL)
    out["checks"] = {"hash": [int(cases.h.min()), int(cases.h.max())], "cases": len(cases), "case_fans_below_60": int(sum(h_of(f) < 60 for f in cases.fan.unique())), "radios_in_choice": int(Lc.node.nunique()),
                     "recs_bucket_agrees": bool(all(bucket(int(f)) == ("train" if h_of(f) < 60 else "val" if h_of(f) < 80 else "locked") for f in cases.fan.unique()[:2000]))}
    assert out["checks"]["recs_bucket_agrees"], out["checks"]
    log("checks", out["checks"])
    cons, _, cinfo = consistency(Lc, ARMS, False); log("consistency", cinfo)
    Hc = hits(cases, tracks, ARMS); log("hits", Hc["info"])
    tab = {}
    for a in ARMS:
        c = cons[a]; tab[a] = {"consistency_x100": round(float(c.mean()) * 100, 4), "hits": rd(rate(Hc, a)), "hits_vs_rstar": rd(rate(Hc, a) - rate(Hc, "rstar"))}
        tab[a]["eligible"] = bool(tab[a]["hits_vs_rstar"] >= -1.0)
    el = {a: v for a, v in tab.items() if v["eligible"] and ARMS[a][0] in ("near", "centre")}
    chosen = max(el, key=lambda a: el[a]["consistency_x100"]) if el else None
    ends = lambda a: None if a is None else {"b": ARMS[a][1] in (GB[0], GB[-1]), "k": ARMS[a][2] in (GK[0], GK[-1])}
    out["selection"] = {"consistency": cinfo, "hits": Hc["info"], "settings": tab, "chosen": chosen, "chosen_at_grid_end": ends(chosen), "rstar_stands": chosen is None,
                        "best_by_consistency_ignoring_hits": max((a for a in ARMS if ARMS[a][0] in ("near", "centre")), key=lambda a: tab[a]["consistency_x100"])}
    log("chosen", chosen, tab.get(chosen), "rstar", tab["rstar"])
    if dry:
        a = chosen or out["selection"]["best_by_consistency_ignoring_hits"]
        out["dry_read_on_choice_half_and_fans"] = reading(Lc, cases, tracks, ARMS[a], "code check on the radios and fans the choice was made on; not a result")
    save(f"/vol/tracks2/round3{'' if share == 1 else '-smoke'}.json", out)

    # ---- the one reading: the odd half of the radios and hits on 70 to 79, behind --read
    if read and chosen is not None:
        Lr = radios_of(1); cases2, tracks2 = build_cases(*READ)
        out["read"] = reading(Lr, cases2, tracks2, ARMS[chosen], "reading"); log("read", json.dumps(out["read"]["rule"]))
        save(f"/vol/tracks2/round3{'' if share == 1 else '-smoke'}-read.json", out)
    out["peak_gb"] = peak(); log("done", "peak rss", out["peak_gb"], "GB")
    return json.loads(json.dumps(out, default=lambda o: o.item() if hasattr(o, "item") else str(o)))


@app.local_entrypoint()
def smoke(): print(json.dumps(run.remote(0.03, False, True), indent=1))


@app.local_entrypoint()
def full(read: bool = False): run.spawn(1.0, read, False).get()


@app.local_entrypoint()
def result():
    for name in ("round3", "round3-read"):
        try: b = b"".join(vol.read_file(f"tracks2/{name}.json"))
        except Exception as e: print(name, "not there:", type(e).__name__); continue
        (HERE / f"{name}.json").write_bytes(b); print(name, len(b), "bytes")
