"""The night's index for Like this (spec 020, docs/specs/020-like-this-server/impl-spec.md): the newest dataset release ->
<DATA>/like/index.db, the one SQLite file the server's POST /like walks. Parquet in, one file out: titles come from the
words and singles parts (021, 020), so no stored answer is opened here.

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
create table ent(id integer primary key, type text, item integer, title text, artist text, band integer, label integer, art integer, released integer, fans integer, track integer, unique(type, item));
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


RANK = {"details": 2, "page": 1}   # then `track`: the name a track bought on its own gives its album


def named(data: str, part: str, key: str, ids: np.ndarray, more: tuple = ()) -> pd.DataFrame:
    """One row an id of a words part (ml/dataset/build.py: `words` by album, `singles` by track): a release's own answer
    over a page's, a page's over a track's name for its album, then the highest rid (as ml/local/recs.py words)."""
    import pyarrow.parquet as pq
    fs = sorted(glob.glob(os.path.join(data, "dataset", "parts", part, "c*.parquet")))
    best = pd.DataFrame(columns=["rid", key, "band_id", "title", "artist", "art_id", *more, "src"])
    for i in range(0, len(fs), 50):   # fifty chunks at a time: a part holds a row for every page an item was seen on
        # An empty chunk's columns are untyped: skipped by its row count.
        got = [pd.read_parquet(f, columns=list(best.columns)) for f in fs[i:i + 50] if pq.ParquetFile(f).metadata.num_rows]
        W = pd.concat([best] + [g[g[key].isin(ids)] for g in got], ignore_index=True) if got else best
        best = W.assign(own=W.src.map(RANK).fillna(0)).sort_values(["own", "rid"]).drop_duplicates(key, keep="last").drop(columns="own")
    return best


def purchases(C: pd.DataFrame) -> pd.DataFrame:
    """One row a fan and entity, at its earliest day. An entity is an album, or a track with no known album; the two never share a key."""
    key = C.album.fillna(C.item_id).to_numpy("int64") * 2 + (C.album.isna() & (C.item_type == "t")).to_numpy()
    E = pd.DataFrame({"fan": C.fan_id.to_numpy("int64"), "key": key, "at": (C.purchased.to_numpy("int64") // DAY).astype("int32")})
    return E.groupby(["fan", "key"], sort=False, as_index=False)["at"].min()


def index(data: str, out: str, now: int | None = None) -> dict:
    R = os.path.join(release_dir(data), "tables")
    C = pd.read_parquet(os.path.join(R, "collection.parquet"), columns=["fan_id", "item_type", "item_id", "album", "purchased", "is_person"])
    # The rows albums.parquet counts: dated, not the person's. One a fan's page flags private or hidden is walked like any
    # other since 2026-12-03 (the person's call; spec 024 change 6). The index names albums, never who bought them.
    C = C[C.purchased.notna()]
    P = C[C.is_person]   # the person's own: kept for `owns` alone (spec 036, Your taste), never an entity, a buyer or a count
    C = C[~C.is_person]
    log("release", os.path.basename(os.path.dirname(R)), "dated rows", len(C))
    folded = C.album.notna().to_numpy()
    fold = pd.DataFrame({"id": C.item_id.to_numpy("int64")[folded], "album": C.album.to_numpy("int64", na_value=0)[folded]})[(C.item_type == "t").to_numpy()[folded]].drop_duplicates("id")
    E = purchases(C); P = purchases(P)
    del C
    keys, E["ent"] = np.unique(E.key.to_numpy(), return_inverse=True)
    E["ent"] += 1
    P["ent"] = np.searchsorted(keys, P.key.to_numpy()) + 1
    P = P[np.isin(P.key.to_numpy(), keys)]
    ent = pd.DataFrame({"id": np.arange(1, len(keys) + 1), "type": np.where(keys % 2, "t", "a"), "item": keys // 2, "fans": np.bincount(E.ent.to_numpy(), minlength=len(keys) + 1)[1:]})
    A = pd.read_parquet(os.path.join(R, "albums.parquet"), columns=["ent_type", "ent_id", "band_id", "label_id", "release_date"]).rename(columns={"ent_type": "type", "ent_id": "item"})
    ent = ent.merge(A.drop_duplicates(["type", "item"]), on=["type", "item"], how="left")
    # An album's words, with its lead track; a single's, which leads with itself. Two parts, since the two ids are separate numbers.
    W = named(data, "words", "album_id", ent.item[ent.type == "a"].to_numpy(), ("track_id",)).rename(columns={"album_id": "item"}).assign(type="a")
    S = named(data, "singles", "track_id", ent.item[ent.type == "t"].to_numpy()).assign(type="t", item=lambda d: d.track_id)
    N = pd.concat([x for x in (W, S) if len(x)] or [W], ignore_index=True).rename(columns={"band_id": "wband"})
    ent = ent.merge(N[["type", "item", "title", "artist", "art_id", "wband", "track_id"]], on=["type", "item"], how="left")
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
        con.executemany("insert into ent values (?,?,?,?,?,?,?,?,?,?,?)", zip(*(nn(ent[c]) for c in ("id", "type", "item", "title", "artist", "band_id", "label_id", "art_id", "released", "fans", "track_id"))))
        # Each table goes in in its key's order, a million rows at a time.
        for table, cols in (("buys", ["ent", "fan", "at"]), ("owns", ["fan", "at", "ent"])):
            S = E.sort_values(cols[:2]) if table == "buys" else pd.concat([E, P]).sort_values(cols)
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
