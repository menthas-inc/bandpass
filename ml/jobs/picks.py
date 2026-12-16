"""The track pick's weekly file (spec 036, docs/specs/036-track-pick/impl-spec.md): picks.db, which the server reads and serves as POST /picks.

    python ml/jobs/picks.py run [KEEP]       the model models/cg.json names + the newest release on the volume -> picks.db -> the bucket, its pointer (models/picks.json) last

The weekly `cg` function runs it after `near` as a process of its own (cg.run_picks), so its memory is given back and a failure costs the
week nothing. By hand: `modal run ml/jobs/app.py --job picks`. The evidence, the vectors and the score are the check's
(ml/research/tracks2: round2.py, contexts.count_mean); the contract is the spec's table. Nothing here opens a file of the person's or
names a fan in the output.
"""
from __future__ import annotations
import hashlib, json, os, re, sqlite3, subprocess, sys, time
import numpy as np, pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "cg"), os.path.join(HERE, "..", "local"), os.path.join(HERE, "..", "dataset")]
import cg  # noqa: E402

DIM, FLOOR = 64, 2
# The check's choice on 60 to 69 (round2-locked.json): count_mean with the fan's last 20 albums (b 2, k 3), with the seed's vector (b 4, k 10).
FAN_B, FAN_K, SEED_B, SEED_K = 2.0, 3.0, 4.0, 10.0
# The deviation of the check's z over its pairs: selection.fan.defs.last20.z_mean_sd[1] and selection.seed.defs.album.z_mean_sd[1].
# shortcut: constants from the check's own day (2026-12-15); `measure` prints tonight's beside them every run: switch to the measured ones when they stay apart by more than a tenth for a month.
FAN_SD, SEED_SD = 0.1486, 0.1532
# The radio's second method, addendum 4's `near` (round3.json selection.chosen: b 4, k 3), on since the person asked for it as a choice to listen to
# (2026-12-16); None turns it off.
SECOND = "near"
NEAR_B, NEAR_K, NEAR_TOP = 4.0, 3.0, 10
REC = np.dtype([("track", "<i8"), ("n", "<i4"), ("scale", "<f4"), ("q", "i1", (DIM,))])      # 80 bytes
RUN = re.compile(r"^p-\d{8}-[0-9a-f]{8}$")
MAX_BYTES = 2 << 30
SCHEMA = """
create table meta(k text primary key, v);
create table vec(id integer primary key, v blob);
create table pick(album integer primary key, v blob);
create table second(node integer primary key, v blob);
"""


def must(ok, why):
    if not ok: raise AssertionError(why)


def records(blob: bytes) -> np.ndarray: return np.frombuffer(blob, REC)


def unitrows(x) -> np.ndarray:
    x = np.asarray(x, np.float64); n = np.linalg.norm(x, axis=1, keepdims=True)
    return np.where(n > 1e-9, x / np.maximum(n, 1e-12), 0).astype(np.float32)


# ---- the evidence: the check's (round2.py 56-73)
def evidence(raw: pd.DataFrame, tracks: pd.DataFrame) -> pd.DataFrame:
    """One row a (fan, track): a single-track purchase with a day, of a fan that is not the person, on no private or hidden row, of a track the release
    names (`details`, with its number) on an album of two such tracks or more. The first purchase of a track by a fan counts, as the check's."""
    flag = lambda s: s.fillna(False).to_numpy(bool)
    take = (raw.purchased.notna() & ~raw.is_person & (raw.item_type == "t") & raw.album.notna()).to_numpy(bool)
    secret = (flag(raw.is_private) | flag(raw.hidden))[take]; S = raw[take]
    S = pd.DataFrame({"fan": S.fan_id.to_numpy("int64"), "track": S.item_id.to_numpy("int64"), "album": S.album.to_numpy("int64"), "t": S.purchased.to_numpy().astype("int64"), "secret": secret})
    S = S.sort_values("t", kind="stable").drop_duplicates(["fan", "track"]); S = S[~S.secret]
    full = tracks[tracks.src == "details"].dropna(subset=["track_num"]).rename(columns={"track_id": "track", "album_id": "album", "track_num": "num"})
    full = full[full.album.map(full.groupby("album").size()) >= 2][["album", "track", "num"]].astype("int64")
    return S.merge(full, on=["album", "track"])[["fan", "album", "track", "num"]].reset_index(drop=True)


def featured(keep: str, albums) -> pd.Series:
    """album -> its featured (lead) track, from the words part as the check read it (a release's answer or a page's)."""
    from like_index import named, RANK
    W = named(keep, "words", "album_id", np.asarray(albums), ("track_id",))
    W = W[W.src.isin(list(RANK))].dropna(subset=["track_id"])
    return W.set_index("album_id").track_id.astype("int64")


# ---- the sums
class Groups:
    """The evidence as one row a (album, track): `n` its buyers (with a vector), `G` the sum of their vectors; groups stand album by album in
    the order ties are settled (n, featured, number, id). `amean`: the mean over every buyer row of the album, the tracks under the floor in it."""


def make_groups(ev: pd.DataFrame, fans: np.ndarray, U: np.ndarray, feat: pd.Series, chunk: int = 200_000) -> Groups:
    fan = ev.fan.to_numpy("int64"); fans = np.asarray(fans, np.int64)
    pos = np.searchsorted(fans, fan).clip(max=max(len(fans) - 1, 0)); ok = (fans[pos] == fan) if len(fans) else np.zeros(len(fan), bool)      # a fan with no vector is no buyer
    album, track, num, pos = (a[ok] for a in (ev.album.to_numpy("int64"), ev.track.to_numpy("int64"), ev.num.to_numpy("int64"), pos))
    o = np.lexsort((track, album)); album, track, num, pos = album[o], track[o], num[o], pos[o]
    new = np.r_[True, (album[1:] != album[:-1]) | (track[1:] != track[:-1])] if len(album) else np.zeros(0, bool)
    s = np.flatnonzero(new); ng = len(s); n = np.diff(np.r_[s, len(album)]); ga, gt, gnum = album[s], track[s], num[s]
    G = np.zeros((ng, DIM), np.float32)
    for a in range(0, ng, chunk):                                      # whole groups a chunk: no Python loop a row
        b = min(ng, a + chunk); r0, r1 = s[a], (s[b] if b < ng else len(album))
        G[a:b] = np.add.reduceat(U[pos[r0:r1]].astype(np.float64), s[a:b] - r0, axis=0)
    gfeat = feat.reindex(ga).fillna(-1).to_numpy("int64") == gt
    o = np.lexsort((gt, gnum, ~gfeat, -n, ga)); g = Groups()
    g.album, g.track, g.num, g.n, g.feat, g.G = ga[o], gt[o], gnum[o], n[o], gfeat[o], G[o]
    g.start = np.flatnonzero(np.r_[True, g.album[1:] != g.album[:-1]]) if ng else np.zeros(0, np.int64)
    g.aidx = np.repeat(np.arange(len(g.start)), np.diff(np.r_[g.start, ng])); g.albums = g.album[g.start]
    rows = np.add.reduceat(g.n, g.start) if ng else np.zeros(0, np.int64); A = np.zeros((len(g.start), DIM), np.float64)
    for a in range(0, len(g.start), chunk):
        b = min(len(g.start), a + chunk); lo, hi = g.start[a], (g.start[b] if b < len(g.start) else ng)
        A[a:b] = np.add.reduceat(g.G[lo:hi].astype(np.float64), g.start[a:b] - lo, axis=0)
    g.amean = (A / np.maximum(rows, 1)[:, None]).astype(np.float32)
    g.rows_album, g.rows_pos, g.fans, g.U = album, pos, fans, U      # the buyer rows by album, for `measure`
    return g


def second(g: Groups, radio: pd.DataFrame, b: float = NEAR_B, k: float = NEAR_K, top: int = NEAR_TOP) -> dict:
    """addendum 4's `near`: node -> the (album, track) pairs, 16 bytes each, of the radio's albums whose pick differs from most bought. A radio track is its
    album's most bought (floor 2, the lower id among equals) as the unit mean of its buyers; a candidate's nearness is the mean cosine to its `top` nearest
    radio tracks, its own album's left out; s = that less the album's buyer-weighted mean, over the deviation of s over every candidate; score n exp(b s n/(n+k))."""
    if not len(radio) or not len(g.album): return {}
    big = np.flatnonzero(g.n >= FLOOR)
    if not len(big): return {}
    o = big[np.lexsort((g.track[big], -g.n[big], g.album[big]))]; first = np.r_[True, g.album[o][1:] != g.album[o][:-1]]
    rs_alb, rs_g = g.album[o][first], o[first]
    mean = lambda ix: unitrows(g.G[ix] / g.n[ix][:, None])
    nodes = []
    for node, rg in radio.groupby("node", sort=True):
        alb = rg.album.to_numpy("int64"); alb = alb[alb > 0]; lo, hi = np.searchsorted(g.album, alb, "left"), np.searchsorted(g.album, alb, "right"); has = hi > lo
        alb, lo, hi = alb[has], lo[has], hi[has]
        at = np.searchsorted(rs_alb, alb).clip(max=len(rs_alb) - 1); hasr = rs_alb[at] == alb
        if not hasr.any(): continue
        R, Ralb = mean(rs_g[at[hasr]]), alb[hasr]; nr = len(Ralb); kk = min(top, nr)
        cnt = hi - lo; gi = np.repeat(lo - (np.cumsum(cnt) - cnt), cnt) + np.arange(int(cnt.sum())); case = np.repeat(np.arange(len(alb)), cnt)
        sims = np.where(Ralb[None, :] != g.album[gi][:, None], mean(gi) @ R.T, -np.inf)
        tp = np.partition(sims, nr - kk, axis=1)[:, nr - kk:]; fin = np.isfinite(tp); c = fin.sum(1)
        near = np.where(c > 0, np.where(fin, tp, 0).sum(1) / np.maximum(c, 1), np.nan)
        n = g.n[gi].astype(np.float64); w = np.where(np.isfinite(near), n, 0.0); ws = np.bincount(case, w, len(alb)); wn = np.bincount(case, w * np.nan_to_num(near), len(alb))
        s = np.where(np.isfinite(near) & (ws[case] > 0), near - wn[case] / np.maximum(ws[case], 1e-12), 0.0)
        nodes.append((node, alb, lo, gi, case, n, s, np.isfinite(near)))
    seen = np.concatenate([x[6][x[7]] for x in nodes]) if nodes else np.zeros(0); sd = float(seen.std()) if len(seen) else 0.0
    out = {}
    for node, alb, lo, gi, case, n, s, ok in nodes:
        s = s / sd if sd > 0 else s * 0
        score = np.where(n >= FLOOR, np.log(n) + b * s * n / (n + k), -np.inf)
        o = np.lexsort((g.track[gi], g.num[gi], ~g.feat[gi], -score, case)); f = o[np.r_[True, case[o][1:] != case[o][:-1]]]; f = f[np.isfinite(score[f])]
        f = f[gi[f] != lo[case[f]]]                                           # most bought is the album's first group
        if len(f): out[int(node)] = np.stack([alb[case[f]], g.track[gi[f]]], 1).astype("<i8").tobytes()
    return out


def read_radio(atlas: str) -> pd.DataFrame:
    """The atlas's radio lists (node, album) in rank order; none when there is no atlas, which is an empty `second`, not an error."""
    if not os.path.exists(atlas): return pd.DataFrame({"node": np.zeros(0, np.int64), "album": np.zeros(0, np.int64)})
    db = sqlite3.connect(f"file:{atlas}?mode=ro", uri=True)
    try: return pd.DataFrame(db.execute("select node, album from radio order by node, rank").fetchall(), columns=["node", "album"], dtype="int64")
    finally: db.close()


# ---- the file
def write(out: str, g: Groups, keys, V, meta: dict, seconds: dict) -> None:
    """`keys`, `V`: the albums (and minus the stand-alone tracks) with their unit vectors; a row of zeros is none. Written whole under another name, then renamed."""
    for old in (out + ".part",):
        if os.path.exists(old): os.remove(old)
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    db = sqlite3.connect(out + ".part"); db.executescript(SCHEMA)
    db.executemany("insert into meta values (?, ?)", [*meta.items(), ("dim", DIM), ("floor", FLOOR), ("fan_b", FAN_B), ("fan_k", FAN_K), ("fan_sd", FAN_SD), ("seed_b", SEED_B), ("seed_k", SEED_K), ("seed_sd", SEED_SD)])
    keys, V = np.asarray(keys), np.asarray(V, np.float32); has = np.abs(V).sum(1) > 0; keys, V = keys[has], V[has]
    for a in range(0, len(keys), 200_000):
        q = np.rint(127 * V[a:a + 200_000]).astype(np.int8)
        db.executemany("insert into vec values (?, ?)", zip(keys[a:a + 200_000].tolist(), (r.tobytes() for r in q)))
    keep = np.flatnonzero(g.n >= FLOOR)                                      # never a record of one buyer
    if len(keep):
        D = g.G[keep] / g.n[keep][:, None] - g.amean[g.aidx[keep]]
        scale = (np.abs(D).max(1) / 127).astype(np.float32); rec = np.zeros(len(keep), REC)
        rec["track"], rec["n"], rec["scale"] = g.track[keep], g.n[keep], scale
        rec["q"] = np.clip(np.rint(D / np.where(scale > 0, scale, 1)[:, None]), -127, 127).astype(np.int8)
        ua, st = np.unique(g.aidx[keep], return_index=True); en = np.r_[st[1:], len(keep)]
        db.executemany("insert into pick values (?, ?)", ((int(g.albums[u]), rec[a:b].tobytes()) for u, a, b in zip(ua, st, en)))
    db.executemany("insert into second values (?, ?)", list(seconds.items()))
    db.commit(); db.close(); os.replace(out + ".part", out)


def verify(path: str) -> None:
    """What the server's take will check, and the floor: the four tables and nothing that runs, every blob of its length, no record under two buyers."""
    db = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    try:
        must(sorted(r[0] for r in db.execute("select name from sqlite_master where type = 'table'")) == ["meta", "pick", "second", "vec"], "tables")
        must(db.execute("select count(*) from sqlite_master where type not in ('table', 'index')").fetchone()[0] == 0, "something that runs")
        must(db.execute("select count(*) from vec where typeof(v) != 'blob' or length(v) != ?", (DIM,)).fetchone()[0] == 0, "a vector")
        must(db.execute("select count(*) from second where length(v) % 16 != 0").fetchone()[0] == 0, "a second")
        for album, v in db.execute("select album, v from pick"):
            must(len(v) % REC.itemsize == 0 and len(v) > 0, f"a pick of {album} is not whole records")
            r = records(v); must((r["n"] >= FLOOR).all(), f"a record of one buyer under {album}")
        must(os.path.getsize(path) <= MAX_BYTES, "over 2 GB")
    finally: db.close()


def check(path: str, albums, c=None, by: str = "popular") -> dict:
    """Albums -> the picked track, scored from the finished file in plain numpy as the server will: ln n + b n/(n+k) (d . c) / sd, the first highest wins;
    `by`: popular (the first record), fan or seed (the context `c`, a unit vector). An album with no record is not there."""
    db = sqlite3.connect(f"file:{path}?mode=ro", uri=True); out = {}
    try:
        m = dict(db.execute("select k, v from meta")); b, k, sd = (m[f"{by}_b"], m[f"{by}_k"], m[f"{by}_sd"]) if by != "popular" else (0, 0, 1)
        for a in albums:
            row = db.execute("select v from pick where album = ?", (int(a),)).fetchone()
            if row is None: continue
            r = records(row[0]); n = r["n"].astype(np.float64)
            if by == "popular": out[int(a)] = int(r["track"][0]); continue
            d = r["q"].astype(np.float64) * r["scale"].astype(np.float64)[:, None]
            out[int(a)] = int(r["track"][int(np.argmax(np.log(n) + b * n / (n + k) * (d @ np.asarray(c, np.float64)) / sd))])
    finally: db.close()
    return out


# ---- the vectors: the night's (cg.vectors), untimed, for the albums and for the evidence's fans as of the release's newest purchase + 1
def vectors(folder: str, C: pd.DataFrame, fans, workers: int = 0, device: str | None = None) -> tuple:
    """(catalogue with the albums first sold since the model, V unit rows by catalogue row - 1, the fans with a purchase, their unit vectors U)."""
    import torch
    import data as D, run as R
    from torch.utils.data import DataLoader
    dev = device or ("cuda" if torch.cuda.is_available() else "cpu")
    cat = D.Catalog.load(os.path.join(folder, "catalog.npz")); T = int(C.t.max()) + 1
    new = C[~C.album.isin(cat.row.index)].drop_duplicates("album")
    ext = cat.appended(new.album.to_numpy(), band=new.band_id.to_numpy(), label=new.label_id.to_numpy(), genre=new.genre_id.to_numpy())
    Cs, later = D.stale(C, ext, T); cfg = cg.config(folder); must(cfg["dim"] == DIM, "the model is not of 64 dimensions")
    m = cg.model_of(folder, later, None, C=Cs); n = len(later.albums)
    with torch.no_grad():
        V = np.concatenate([unitrows(m.m.items(torch.arange(a, min(a + 200_000, n + 1))).numpy()) for a in range(1, n + 1, 200_000)]) if n else np.zeros((0, DIM), np.float32)
        F = D.Fans(Cs, later, fans=np.asarray(fans)); m = m.to(dev)
        U = [torch.nn.functional.normalize(m.m.fans(b["ctx"].to(dev), b["age"].to(dev))[:, 0], dim=-1).cpu().numpy()
             for b in (DataLoader(R.Serving(F, T, cfg["max_len"]), batch_size=1024, shuffle=False, collate_fn=D.collate, num_workers=workers) if len(F) else ())]
    return later, V, F.fans, (np.concatenate(U) if U else np.zeros((0, DIM), np.float32))


def measure(g: Groups, hold: pd.DataFrame, cat, V, n: int = 20_000, seed: int = 0) -> dict:
    """Tonight's z deviations, for the eye (never used): `n` evidence rows by a fixed seed; the context is that row's fan's last 20 albums (fan) or another
    album the fan holds (seed); the pairs are the other buyers of the row's album; the deviation of the cosines of every pair. `hold`: fan_id, album, t."""
    rng = np.random.default_rng(seed); L = len(g.rows_album)
    if not L: return {}
    at = np.sort(rng.choice(L, min(n, L), replace=False)); sa, sp = g.rows_album[at], g.rows_pos[at]; sf = g.fans[sp]
    H = hold[hold.fan_id.isin(sf)].assign(row=lambda d: cat.rows(d.album.to_numpy())); H = H[H.row > 0]; H = H[np.abs(V[H.row.to_numpy() - 1]).sum(1) > 0]
    H = H.sort_values(["fan_id", "t"], ascending=[True, False], kind="stable"); X = V[H.row.to_numpy() - 1].astype(np.float64)
    last = H.groupby("fan_id").cumcount().to_numpy() < 20
    fanc = pd.DataFrame(X[last]).groupby(H.fan_id.to_numpy()[last]).sum(); fanc = pd.DataFrame(unitrows(fanc.to_numpy()), index=fanc.index)
    S = pd.DataFrame({"i": np.arange(len(at)), "fan_id": sf, "target": sa}).merge(H[["fan_id", "album", "row"]], on="fan_id"); S = S[S.album != S.target]
    S = S.assign(r=rng.random(len(S))).sort_values("r").drop_duplicates("i").sort_values("i")
    lo, hi = np.searchsorted(g.rows_album, sa, "left"), np.searchsorted(g.rows_album, sa, "right")
    def sd(idx, ctx):
        z = []
        for i, c in zip(idx, ctx):
            p = g.rows_pos[lo[i]:hi[i]]; p = p[g.fans[p] != sf[i]]; z.append(g.U[p] @ c)
        z = np.concatenate(z) if z else np.zeros(0)
        return round(float(z.std()), 4) if len(z) else None
    have = np.flatnonzero(np.isin(sf, fanc.index.to_numpy()))
    return {"fan_sd": sd(have, fanc.loc[sf[have]].to_numpy()), "seed_sd": sd(S.i.to_numpy(), V[S.row.to_numpy() - 1]), "rows": int(len(at)), "constants": [FAN_SD, SEED_SD]}


def build(folder: str, release: str, keep: str, out: str, atlas: str | None = None, meta: dict | None = None, workers: int = 0, device: str | None = None, say=print) -> dict:
    """The file at `out` from the model in `folder`, the release `release` (its tables), `keep` (the words part, the atlas under scenes2/)."""
    import data as D
    t0 = time.time(); tables = os.path.join(release, "tables")
    raw = pd.read_parquet(os.path.join(tables, "collection.parquet"), columns=[*cg.COLUMNS, "is_private", "hidden"])
    ev = evidence(raw, pd.read_parquet(os.path.join(tables, "tracks.parquet")))
    C = D.purchases(raw[cg.COLUMNS]); del raw
    cat, V, fans, U = vectors(folder, C, ev.fan.unique(), workers, device)
    hold = C[C.fan_id.isin(fans)][["fan_id", "album", "t"]]; del C
    g = make_groups(ev, fans, U, featured(keep, ev.album.unique()))
    try: say("measured " + json.dumps(measure(g, hold, cat, V)))
    except Exception as e: say(f"measured {type(e).__name__}")
    seconds = second(g, read_radio(atlas)) if SECOND and atlas else {}
    write(out, g, cat.albums, V, {"built_at": int(time.time()), "cg_run": "", "release": os.path.basename(release), **(meta or {})}, seconds)
    verify(out)
    return {"evidence": len(ev), "fans": len(fans), "albums": len(g.albums), "records": int((g.n >= FLOOR).sum()), "seconds": len(seconds), "second_rows": sum(len(v) // 16 for v in seconds.values()), "bytes": os.path.getsize(out), "took": round(time.time() - t0)}


# ---- the week's step
def run(work, keep: str, say=print, now=lambda: int(time.time() * 1000), workers: int = 0, device: str | None = None) -> int:
    """The model models/cg.json names and the newest release on the volume -> keep/picks/picks.db -> the bucket (models/picks/<run>/picks.db), its pointer last."""
    d = os.path.join(keep, "picks"); os.makedirs(d, exist_ok=True)
    ptr = cg.work_json(work, "models/cg.json", d); run_ = str((ptr or {}).get("run"))
    if not re.match(r"^t-\d{8}-[0-9a-f]{8}$", run_): say("picks: no candidate model in use"); return 1
    v = cg.newest(keep)
    if not v: say("picks: no release on the volume"); return 1
    folder = os.path.join(keep, "cg", run_)
    if not all(os.path.exists(os.path.join(folder, n)) for n in ("weights.safetensors", "catalog.npz")):
        folder = os.path.join(d, "model"); files = {f.get("name"): f for f in ptr.get("files", []) if isinstance(f, dict)}
        for n in ("weights.safetensors", "catalog.npz"):
            to = os.path.join(folder, n)
            if n not in files or not work.get(f"models/{run_}/{n}", to) or cg.sha(to) != files[n].get("sha256"): raise ValueError("the model in use is not the one named")
    out = os.path.join(d, "picks.db"); made = build(folder, os.path.join(keep, "dataset", v), keep, out, os.path.join(keep, "scenes2", "atlas.db"), {"cg_run": run_}, workers, device, say)
    say(f"picks {run_} {v} {json.dumps(made)}")
    h = cg.sha(out); name = f"p-{time.strftime('%Y%m%d', time.gmtime(now() / 1000))}-{h[:8]}"
    work.put(out, f"models/picks/{name}/picks.db")
    tmp = os.path.join(d, "pointer.json")
    with open(tmp, "w") as f: json.dump({"run": name, "trained_at": now(), "files": [{"name": "picks.db", "size": os.path.getsize(out), "sha256": h}]}, f)
    work.put(tmp, "models/picks.json")
    return 0


if __name__ == "__main__":
    if sys.argv[1:2] == ["run"] and len(sys.argv) in (2, 3):
        import night as nt
        e = os.environ; root = os.path.abspath(os.path.join(HERE, "../.."))
        work = nt.Bucket("bandpass-work", root, e["BANDPASS_R2_ENDPOINT"], e["BANDPASS_WORK_ID"], e["BANDPASS_WORK_PASS"])
        try: sys.exit(run(work, sys.argv[2] if len(sys.argv) == 3 else e.get("KEEP_DIR", "/keep"), workers=4))
        except Exception as ex: print(f"picks {type(ex).__name__}"); sys.exit(1)       # the class only (BP-6)
    print(__doc__); sys.exit(2)
