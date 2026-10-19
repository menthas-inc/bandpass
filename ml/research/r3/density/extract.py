"""r3-density: flatten the pin's pages and buyer lists into parquet, with each answer's first requester. 0 calls.

    ml/bin/py research/r3/density/extract.py [i N]  -> out/resp.parquet, out/pitems.parquet, out/lmem.parquet
"""
import json, os, sqlite3, sys
import pandas as pd, pyarrow as pa, pyarrow.parquet as pq

PIN = os.environ.get("BP_PIN", "/work/data/snapshots/crawl-20261018T183556.db")
D = "/work/research/r3/density/out/"
I, N = (int(x) for x in sys.argv[1:3]) if len(sys.argv) > 2 else (0, 1)
S = f"-{I}" if N > 1 else ""
db = sqlite3.connect(f"file:{PIN}?mode=ro", uri=True)
req = dict(db.execute("select response_id, requester from jobs where response_id is not null group by response_id having id = min(id)"))
FMT = "%d %b %Y %H:%M:%S GMT"
to_ms = lambda s: (pd.to_datetime(pd.Series(s), format=FMT, errors="coerce").astype("int64") // 10**6).values

resp, W = [], {}
def flush(name, cols):
    if not cols[next(iter(cols))]:
        return
    df = pd.DataFrame(cols)
    df["t"] = to_ms(df.pop("d"))
    t = pa.Table.from_pandas(df, preserve_index=False)
    if name not in W:
        W[name] = pq.ParquetWriter(D + f"{name}{S}.parquet", t.schema)
    W[name].write_table(t)
    for v in cols.values():
        v.clear()

P = {k: [] for k in ("rid", "fan", "key", "album", "band", "label", "acc", "d")}
L = {k: [] for k in ("rid", "key", "fan", "d")}
n = 0
for rid, ep, params, at, body in db.execute("select id, endpoint, params, fetched_at, body from responses where outcome='ok' and endpoint in ('collection_items','collectors') and id % ? = ? order by id", (N, I)):
    p = json.loads(params)
    try:
        b = json.loads(body)
    except ValueError:
        continue
    if ep == "collection_items":
        fan = int(p["fan_id"])
        its = b.get("items", [])
        resp.append((rid, ep, fan, "", "older_than_token" in p, req.get(rid, ""), at, len(its), bool(b.get("more_available"))))
        for it in its:
            if it.get("purchased") in (None, "None"):
                continue
            k = f"{it['tralbum_type']}{it['tralbum_id']}"
            a = it.get("album_id")
            P["rid"].append(rid); P["fan"].append(fan); P["key"].append(k)
            P["album"].append(k if k[0] == "a" else (f"a{a}" if a not in (None, "None", 0) else k))
            P["band"].append(int(it.get("band_id") or 0)); P["label"].append(int(it.get("label_id") or 0))
            P["acc"].append(int(it.get("also_collected_count") or 0)); P["d"].append(it["purchased"])
    else:
        k = f"{p['tralbum_type']}{p['tralbum_id']}"
        th = b.get("thumbs") or b.get("results") or []
        resp.append((rid, ep, 0, k, "token" in p, req.get(rid, ""), at, len(th), bool(b.get("more_thumbs_available") or b.get("more_available"))))
        for x in th:
            if x.get("mod_date"):
                L["rid"].append(rid); L["key"].append(k); L["fan"].append(int(x["fan_id"])); L["d"].append(x["mod_date"])
    n += 1
    if len(P["rid"]) > 500_000:
        flush("pitems", P)
    if len(L["rid"]) > 500_000:
        flush("lmem", L)
    if n % 5000 == 0:
        print(n, flush=True)
flush("pitems", P); flush("lmem", L)
for w in W.values():
    w.close()
pd.DataFrame(resp, columns=["rid", "endpoint", "fan", "key", "deep", "requester", "at", "n", "more"]).to_parquet(D + f"resp{S}.parquet")
print("done", n)
