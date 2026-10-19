"""Host-side: pull my probe answers from the crawl service into out/probe-answers.json (local only; holds fan ids)."""
import json, os, urllib.request
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
ids = json.load(open(os.path.join(OUT, "probe-ids.json")))
res = []
for i in ids:
    j = json.load(urllib.request.urlopen(f"http://127.0.0.1:8787/api/jobs/{i}"))
    r = j.get("response") or {}
    res.append({"endpoint": j["endpoint"], "fan_id": j["params"]["fan_id"], "state": j["state"], "outcome": r.get("outcome"), "body": r.get("body")})
json.dump(res, open(os.path.join(OUT, "probe-answers.json"), "w"))
from collections import Counter
print(Counter((r["endpoint"], r["state"], r["outcome"]) for r in res))
