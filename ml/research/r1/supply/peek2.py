import sys, json, sqlite3; sys.path.insert(0, "/work")
from lib.bpdata import load_export, responses
x = load_export(); P = x.fan_id
conn = sqlite3.connect("file:/work/data/snapshots/crawl-20261017T184704.db?mode=ro", uri=True)
n = lab = 0; items = {}
for p, b, _ in responses(conn, "collection_items"):
    if int(p.get("fan_id", 0)) != P: continue
    for it in b.get("items", []):
        items[f"{it['tralbum_type']}{it['tralbum_id']}"] = it
print("person page items", len(items), "of owned", len(x.owned), "pages fetched?", sum(1 for p,b,_ in responses(conn,'collection_items') if int(p.get('fan_id',0))==P))
print("label_id filled", sum(1 for it in items.values() if it.get("label_id")), "distinct labels", len({it['label_id'] for it in items.values() if it.get('label_id')}))
it = next(iter(items.values())); print({k: it[k] for k in ("band_id","album_id","label_id","label","purchased","tralbum_type")})
print(conn.execute("select count(*) from jobs j join responses r on j.response_id=r.id where j.requester='round0-pages100' and r.outcome='ok'").fetchone())
