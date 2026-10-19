import json, sqlite3
c = sqlite3.connect("file:/work/data/snapshots/crawl-20261017T222218.db?mode=ro", uri=True)
for ep in ("collectors", "following_bands", "collection_items", "band_details"):
    p, b = c.execute(f"select params, body from responses where endpoint='{ep}' and outcome='ok' limit 1").fetchone()
    j = json.loads(b); print(ep, p, {k: (v if not isinstance(v, (list, dict)) else type(v).__name__ + str(len(v))) for k, v in j.items()})
rows = c.execute("select params, body, fetched_at from responses where endpoint='following_bands' and json_extract(params,'$.fan_id')=9000001 order by fetched_at").fetchall()
for p, b, t in rows: j = json.loads(b); print(p, j.get("more_available"), j.get("last_token"), len(j.get("followeds") or j.get("results") or []))
