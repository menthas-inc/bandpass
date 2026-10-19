"""Read the 300 H3b probe answers through the service (no snapshot needed) -> out/probe_items.parquet."""
import json, urllib.request, pandas as pd
API = "http://host.docker.internal:8787"
get = lambda p: json.load(urllib.request.urlopen(API + p, timeout=60))
rows = []
for j in get("/api/jobs?requester=r3-density&limit=400"):
    r = get(f"/api/jobs/{j['id']}")["response"]
    if r.get("outcome") != "ok":
        continue
    f = json.loads(j["params"])["fan_id"]
    for it in r["body"].get("items", []):
        if it.get("purchased") in (None, "None"):
            continue
        k = f"{it['tralbum_type']}{it['tralbum_id']}"; a = it.get("album_id")
        rows.append((f, k, k if k[0] == "a" else (f"a{a}" if a not in (None, "None", 0) else k), it["purchased"], j["id"]))
df = pd.DataFrame(rows, columns=["fan", "key", "album", "d", "job"])
df["t"] = pd.to_datetime(df.pop("d"), format="%d %b %Y %H:%M:%S GMT").astype("datetime64[ms]").astype("int64")
df.to_parquet("/work/research/r3/density/out/probe_items.parquet"); print(len(df), df.fan.nunique(), df.t.min())
