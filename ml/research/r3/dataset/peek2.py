import json, sqlite3, collections
con = sqlite3.connect("file:/work/data/snapshots/crawl-20261018T183556.db?mode=ro", uri=True)
r = con.execute("select body from responses where endpoint='collection_items' order by id desc limit 1").fetchone()
b = json.loads(r[0])
k, v = next(iter(b["tracklists"].items())); print("tracklists", k, json.dumps(v)[:500])
it = b["items"][0]; print({x: it[x] for x in ("album_id","label_id","genre_id","releases","release_count","is_private","hidden","token","added","updated","sale_item_type","package_details","item_art_ids","merch_ids")})
# label band_details
for (body,) in con.execute("select body from responses where endpoint='band_details' and body like '%\"artists\":[{%' limit 1"):
    d = json.loads(body); print("label artists", len(d["artists"]), json.dumps(d["artists"][0])[:300]); print("disc ex", json.dumps(d["discography"][0])[:300])
# outcome/status distribution and empty bodies
print(con.execute("select endpoint, status, count(*) from responses group by 1,2").fetchall())
n = collections.Counter()
for (p, body) in con.execute("select params, body from responses where endpoint='collection_items' and length(body) < 2000 limit 2000"):
    n[body[:150]] += 1
print(n.most_common(5))
print(con.execute("select count(*) from responses where endpoint='collection_items' and params like '%older_than_token%'").fetchone())
print(con.execute("select min(fetched_at), max(fetched_at), min(id), max(id) from responses").fetchone())
print(con.execute("select * from kv").fetchall()[:20])
