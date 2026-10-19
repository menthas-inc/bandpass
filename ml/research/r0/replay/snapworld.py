"""The world from a crawl snapshot: dated buyer lists (round0-buyers), 100-item pages (round0-pages100), the person from the export.

    W100 = world_from_snapshot()                  # pages: the 1,000 hash-sampled fans' first 100 items
    W20 = world_from_snapshot(depth=20)           # the same fans cut to 20 items: isolates page depth from fan selection
    ext = out_of_ego_pages()                      # fan -> 100 items for the r0-replay random buyers (never world pages)
"""
from __future__ import annotations
import datetime as dt, json, sys
from collections import defaultdict
sys.path.insert(0, "/work")
import pandas as pd
from lib.bpdata import snapshot, load_export, album_of
import sim

FMT = "%d %b %Y %H:%M:%S GMT"


def ts(s):
    return int(dt.datetime.strptime(s, FMT).replace(tzinfo=dt.timezone.utc).timestamp() * 1000) if s else None


def _by_requester(conn, endpoint, requester_like):
    q = """select r.params, r.body from jobs j join responses r on r.id = j.response_id
           where r.endpoint = ? and j.requester like ? and r.outcome = 'ok' order by r.fetched_at"""
    for p, b in conn.execute(q, (endpoint, requester_like)):
        try:
            yield json.loads(p), json.loads(b)
        except ValueError:
            continue


def first_pages(conn, requester_like):
    """fan -> the first collection_items answer's items (no older_than_token)."""
    out = {}
    for p, b in _by_requester(conn, "collection_items", requester_like):
        if "older_than_token" not in p and b.get("items"):
            out[int(p["fan_id"])] = b["items"]
    return out


def item_rows(items):
    return [{"key": f"{i['tralbum_type']}{i['tralbum_id']}", "type": i["tralbum_type"], "id": i["tralbum_id"], "band_id": i.get("band_id"),
             "art_id": i.get("item_art_id") or 0, "album_id": i.get("album_id"), "label_id": i.get("label_id"), "genre_id": i.get("genre_id")} for i in items]


def lists_from(conn):
    """key -> [(fan, mod_ms)] newest first, pages chained in fetch order (round0-buyers, dated)."""
    acc = defaultdict(dict)
    for p, b in _by_requester(conn, "collectors", "round0-buyers"):
        key = f"{p['tralbum_type']}{p['tralbum_id']}"
        for t in b.get("thumbs") or b.get("results") or []:  # later pages answer in "results"
            acc[key].setdefault(int(t["fan_id"]), ts(t.get("mod_date")))
    return {k: sorted(v.items(), key=lambda x: -(x[1] or 0)) for k, v in acc.items()}


def world_from_snapshot(path=None, depth=100, x=None):
    conn = snapshot(path)
    x = x or load_export()
    pages_raw = first_pages(conn, "round0-pages100")
    items = pd.concat([x.items[["key", "type", "id", "band_id", "art_id", "album_id", "label_id", "genre_id"]],
                       pd.DataFrame([r for its in pages_raw.values() for r in item_rows(its)])]).drop_duplicates("key", keep="last")
    pages = {f: [(f"{i['tralbum_type']}{i['tralbum_id']}", sim.month_of(ts(i["purchased"])) if i.get("purchased") else 0) for i in its[:depth]] for f, its in pages_raw.items()}
    lists = {k: [(f, m) for f, m in v if f != x.fan_id] for k, v in lists_from(conn).items()}
    owned = [(r.key, int(r.purchased_at)) for r in x.owned.itertuples() if r.purchased_at == r.purchased_at and r.purchased_at]
    shared = {int(r.fan_id): int(r.shared or 0) for r in x.fans.itertuples()}
    pages.pop(x.fan_id, None)
    return sim.World(pages, lists, album_of(items), x.fan_id, owned, shared, f"snap{depth}")


def coverage(pages_raw):
    """Share of items with album_id (tracks), label_id and genre_id, on 100-item pages."""
    rows = [r for its in pages_raw.values() for r in item_rows(its)]
    d = pd.DataFrame(rows)
    tr = d[d.type == "t"]
    g = d.genre_id.dropna()
    return {"items": len(d), "fans": len(pages_raw), "tracks": len(tr), "album_id_on_tracks": float(tr.album_id.notna().mean()) if len(tr) else None,
            "label_id": float(d.label_id.notna().mean()), "genre_id": float(d.genre_id.notna().mean()), "genre_values": int(g.nunique()),
            "top_genre_share": float(g.value_counts(normalize=True).iloc[0]) if len(g) else None}
