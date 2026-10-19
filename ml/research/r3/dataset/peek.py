"""Print the field set and one example (truncated) of each endpoint's body."""
import json, sqlite3, sys
con = sqlite3.connect("file:/work/data/snapshots/crawl-20261018T183556.db?mode=ro", uri=True)
def short(v, n=200):
    s = json.dumps(v); return s[:n]
for ep in ["collection_items", "collectors", "wishlist_items", "band_details", "tralbum_details", "following_bands", "following_fans", "followers", "discover"]:
    rows = con.execute("select id, params, body from responses where endpoint=? order by id desc limit 3", (ep,)).fetchall()
    print("=====", ep)
    for rid, p, b in rows[:2]:
        b = json.loads(b)
        print("params", p)
        print("top keys", {k: type(v).__name__ for k, v in b.items()} if isinstance(b, dict) else type(b))
        for k, v in (b.items() if isinstance(b, dict) else []):
            if isinstance(v, list) and v and isinstance(v[0], dict):
                print(" ", k, len(v), "item keys", sorted(v[0].keys()))
                print("   ex", short(v[0], 600))
            elif isinstance(v, dict):
                print(" ", k, "dict keys", list(v.keys())[:30])
            else:
                print(" ", k, short(v, 120))
