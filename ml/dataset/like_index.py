"""The night's index for Like this (spec 020, docs/specs/020-like-this-server/impl-spec.md): the newest dataset release ->
<DATA>/like/index.db, the one SQLite file the server's POST /like walks. Parquet in, one file out: titles come from the
words part (021), so no stored answer is opened here.

    python ml/dataset/like_index.py index [--data DIR] [--out PATH]      (DIR: $BANDPASS_DATA, the server's volume)

The file is written under another name, closed, then renamed: a reader always opens a whole file with no side file,
and a build that fails leaves last night's in place.
"""
from __future__ import annotations
import argparse, glob, os, sqlite3, sys, time
import numpy as np, pandas as pd

VERSION = "like@020.1"
DAY = 86_400_000
SCHEMA = """
create table ent(id integer primary key, type text, item integer, title text, artist text, band integer, label integer, art integer, released integer, fans integer, unique(type, item));
create table buys(ent integer, fan integer, at integer, primary key(ent, fan)) without rowid;
create table owns(fan integer, at integer, ent integer, primary key(fan, at, ent)) without rowid;
create table track(id integer primary key, ent integer);
create table meta(built_at integer, version text, fans integer);
"""
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)


def release_dir(data: str) -> str:
    vs = [d for d in glob.glob(os.path.join(data, "dataset", "v*")) if os.path.basename(d)[1:].isdigit()]
    if not vs:
        raise FileNotFoundError("no dataset release")
    return max(vs, key=lambda d: int(os.path.basename(d)[1:]))


def words(data: str, albums: np.ndarray) -> pd.DataFrame:
    """One row an album of the words part: a release's own answer over a page's, then the highest rid (as ml/local/recs.py words)."""
    import pyarrow.parquet as pq
    fs = sorted(glob.glob(os.path.join(data, "dataset", "parts", "words", "c*.parquet")))
    best = pd.DataFrame(columns=["rid", "album_id", "band_id", "title", "artist", "art_id", "src"])
    for i in range(0, len(fs), 50):   # fifty chunks at a time: the part holds a row for every page an album was seen on
        # An empty chunk's columns are untyped: skipped by its row count.
        got = [pd.read_parquet(f, columns=list(best.columns)) for f in fs[i:i + 50] if pq.ParquetFile(f).metadata.num_rows]
        W = pd.concat([best] + [g[g.album_id.isin(albums)] for g in got], ignore_index=True) if got else best
        best = W.assign(own=W.src == "details").sort_values(["own", "rid"]).drop_duplicates("album_id", keep="last").drop(columns="own")
    return best


def index(data: str, out: str, now: int | None = None) -> dict:
    R = os.path.join(release_dir(data), "tables")
    C = pd.read_parquet(os.path.join(R, "collection.parquet"), columns=["fan_id", "item_type", "item_id", "album", "purchased", "is_private", "hidden", "is_person"])
    # The rows albums.parquet counts (dated, not the person's), less anything marked private or hidden.
    C = C[~C.is_person & C.purchased.notna() & ~C.is_private.fillna(False).astype(bool) & ~C.hidden.fillna(False).astype(bool)]
    log("release", os.path.basename(os.path.dirname(R)), "dated rows", len(C))
    # An entity is an album, or a track with no known album; the two never share a key.
    folded = C.album.notna().to_numpy()
    key = C.album.fillna(C.item_id).to_numpy("int64") * 2 + (~folded & (C.item_type == "t").to_numpy())
    fold = pd.DataFrame({"id": C.item_id.to_numpy("int64")[folded], "album": C.album.to_numpy("int64", na_value=0)[folded]})[(C.item_type == "t").to_numpy()[folded]].drop_duplicates("id")
    E = pd.DataFrame({"fan": C.fan_id.to_numpy("int64"), "key": key, "at": (C.purchased.to_numpy("int64") // DAY).astype("int32")})
    del C, key
    E = E.groupby(["fan", "key"], sort=False, as_index=False)["at"].min()   # an album and its tracks are one purchase, the earliest
    keys, E["ent"] = np.unique(E.key.to_numpy(), return_inverse=True)
    E["ent"] += 1
    ent = pd.DataFrame({"id": np.arange(1, len(keys) + 1), "type": np.where(keys % 2, "t", "a"), "item": keys // 2, "fans": np.bincount(E.ent.to_numpy(), minlength=len(keys) + 1)[1:]})
    A = pd.read_parquet(os.path.join(R, "albums.parquet"), columns=["ent_type", "ent_id", "band_id", "label_id", "release_date"]).rename(columns={"ent_type": "type", "ent_id": "item"})
    ent = ent.merge(A.drop_duplicates(["type", "item"]), on=["type", "item"], how="left")
    W = words(data, ent.item[ent.type == "a"].to_numpy()).rename(columns={"album_id": "item", "band_id": "wband"}).assign(type="a")
    ent = ent.merge(W[["type", "item", "title", "artist", "art_id", "wband"]], on=["type", "item"], how="left")
    ent["band_id"] = ent.band_id.fillna(ent.wband)
    ent["released"] = ent.release_date // 1000
    log("entities", len(ent), "titled", int(ent.title.notna().sum()), "purchases", len(E))
    # A track's album: the page's own fold first, then the tracklists; only albums that are entities.
    T = pd.read_parquet(os.path.join(R, "tracks.parquet"), columns=["track_id", "album_id"]).rename(columns={"track_id": "id", "album_id": "album"})
    T = pd.concat([fold, T], ignore_index=True).drop_duplicates("id")
    T["ent"] = T.album.map(ent[ent.type == "a"].set_index("item").id)
    T = T.dropna(subset=["ent"])

    os.makedirs(os.path.dirname(out), exist_ok=True)
    tmp = out + ".tmp"
    for p in (tmp, tmp + "-journal"):
        if os.path.exists(p):
            os.remove(p)
    con = sqlite3.connect(tmp)
    try:
        con.executescript("pragma journal_mode = delete; pragma synchronous = off;" + SCHEMA)
        nn = lambda s: [None if pd.isna(v) else v if isinstance(v, str) else int(v) for v in s]
        con.executemany("insert into ent values (?,?,?,?,?,?,?,?,?,?)", zip(*(nn(ent[c]) for c in ("id", "type", "item", "title", "artist", "band_id", "label_id", "art_id", "released", "fans"))))
        # Each table goes in in its key's order, a million rows at a time.
        for table, cols in (("buys", ["ent", "fan", "at"]), ("owns", ["fan", "at", "ent"])):
            S = E.sort_values(cols[:2] if table == "buys" else cols)
            for i in range(0, len(S), 1_000_000):
                con.executemany(f"insert into {table} values (?,?,?)", zip(*(S[c].iloc[i:i + 1_000_000].tolist() for c in cols)))
            log(table, len(S))
        con.executemany("insert into track values (?,?)", zip(T.id.astype("int64").tolist(), T.ent.astype("int64").tolist()))
        con.execute("insert into meta values (?,?,?)", (int(now if now is not None else time.time()), VERSION, int(E.fan.nunique())))
        con.commit()
    finally:
        con.close()
    fd = os.open(tmp, os.O_RDONLY); os.fsync(fd); os.close(fd)
    os.replace(tmp, out)
    stats = {"entities": len(ent), "titled": int(ent.title.notna().sum()), "purchases": len(E), "bytes": os.path.getsize(out)}
    log("index written", stats)
    return stats


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("command", choices=["index"])
    # No default folder: the Mac's research data is never this step's to write into by accident.
    ap.add_argument("--data", default=os.environ.get("BANDPASS_DATA"), help="the folder holding dataset/ (the server's volume)")
    ap.add_argument("--out", default=None, help="the index file; default <data>/like/index.db")
    a = ap.parse_args()
    if not a.data:
        sys.exit("name the data folder: --data DIR or BANDPASS_DATA")
    index(a.data, a.out or os.path.join(a.data, "like", "index.db"))
