"""Load the person's export and the crawl snapshots into tables.

    from lib.bpdata import load_export, album_of, responses
    x = load_export()            # the newest ml/data/exports/bandpass-export-*.json
    x.edges                      # fan_id, key, month, pos (0 = newest on their page)
    fold = album_of(x.items)     # key -> album key (a track joins its album by id, else band and art)
"""
from __future__ import annotations
import glob, json, os, sqlite3
from lib.body import text
from dataclasses import dataclass
import pandas as pd

ML = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


@dataclass
class Export:
    fan_id: int
    owned: pd.DataFrame      # key, purchased_at (ms)
    wished: list
    following: list          # fan ids the person follows
    fans: pd.DataFrame       # fan_id, slug, shared, source, fetched_at
    edges: pd.DataFrame      # fan_id, key, month, pos  (page items, newest first)
    items: pd.DataFrame      # key, type, id, band_id, art_id, album_id, label_id, genre_id, supporters, title, artist
    buyers: pd.DataFrame     # key, fan_id  (buyer lists, undated)
    listens: pd.DataFrame    # key, at, seconds, outcome, origin
    follows: pd.DataFrame    # fan_id, follows (close fans' follow lists)
    raw: dict


def load_export(path: str | None = None) -> Export:
    path = path or max(glob.glob(os.path.join(ML, "data", "exports", "bandpass-export-*.json")), key=os.path.getmtime)
    raw = json.load(open(path))
    st, g = raw["storage"], raw["graph"]
    colls = {k: v for k, v in st.items() if k.startswith("collection:")}
    ck = max(colls, key=lambda k: colls[k].get("writtenAt", 0))
    c = colls[ck]
    owned = pd.DataFrame([{"key": k, "purchased_at": c.get("purchasedAt", {}).get(k)} for k in c["owned"]])
    fans = pd.DataFrame([{k: f.get(k) for k in ("fanId", "slug", "shared", "source", "fetchedAt")} for f in g["fans"]]).rename(columns={"fanId": "fan_id", "fetchedAt": "fetched_at"})
    edges = pd.DataFrame([{"fan_id": f["fanId"], "key": it["key"], "month": it.get("month"), "pos": i} for f in g["fans"] for i, it in enumerate(f["items"])])
    items = pd.DataFrame([{"key": i["key"], "type": i["type"], "id": i["id"], "band_id": i["bandId"], "art_id": i.get("artId", 0), "album_id": i.get("albumId"),
                           "label_id": i.get("labelId"), "genre_id": i.get("genreId"), "supporters": i.get("supporters", 0), "title": i.get("title"), "artist": i.get("artist")} for i in g["items"]])
    buyers = pd.DataFrame([{"key": k[len("collectors:"):], "fan_id": fid} for k, v in st.items() if k.startswith("collectors:") for fid in v.get("fanIds", [])])
    listens = pd.DataFrame(g["listen"])
    follows = pd.DataFrame([{"fan_id": f["fanId"], "follows": i} for f in g.get("follows", []) for i in f["ids"]])
    return Export(int(ck.split(":")[1]), owned, c.get("wishlisted", []), c.get("following", []), fans, edges, items, buyers, listens, follows, raw)


def album_of(items: pd.DataFrame):
    """key -> album key: an album is itself; a track joins its album by album_id, else the album with its band and art; else itself."""
    by_id = {r.key: f"a{int(r.album_id)}" for r in items.itertuples() if r.type == "t" and r.album_id and r.album_id == r.album_id}
    art = {(r.band_id, r.art_id): r.key for r in items.itertuples() if r.type == "a" and r.art_id}
    rows = {r.key: (r.band_id, r.art_id) for r in items.itertuples()}
    def fold(key: str) -> str:
        if key[0] == "a":
            return key
        if key in by_id:
            return by_id[key]
        return art.get(rows.get(key, (None, None)), key)
    return fold


def snapshot(path: str | None = None) -> sqlite3.Connection:
    """The newest crawl snapshot (take one with POST /api/snapshot), read-only."""
    path = path or max(glob.glob(os.path.join(ML, "data", "snapshots", "crawl-*.db")), key=os.path.getmtime)
    return sqlite3.connect(f"file:{path}?mode=ro", uri=True)


def responses(conn: sqlite3.Connection, endpoint: str):
    """Every kept answer of one endpoint: (params dict, body dict, fetched_at ms), newest first."""
    for params, body, at in conn.execute("select params, body, fetched_at from responses where endpoint = ? and outcome = 'ok' order by fetched_at desc", (endpoint,)):
        try:
            yield json.loads(params), json.loads(text(body)), at
        except ValueError:
            continue
