import sys, sqlite3, json; sys.path.insert(0, "/work")
from lib.bpdata import load_export, responses
x = load_export(); P = x.fan_id
conn = sqlite3.connect("file:/work/data/snapshots/crawl-20261017T184704.db?mode=ro", uri=True)
for p, b, _ in responses(conn, "following_bands"):
    if int(p.get("fan_id", 0)) == P:
        fl = b.get("followeers") or b.get("results") or []
        print("person follows (page)", len(fl), list(b.keys()), json.dumps(fl[0])[:400] if fl else None, p)
