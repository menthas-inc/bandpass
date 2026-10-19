import json, sqlite3
from collections import Counter
c = sqlite3.connect("file:/work/data/snapshots/crawl-20261017T222218.db?mode=ro", uri=True)
cnt = Counter()
for p, b in c.execute("select params, body from responses where endpoint='collectors' and outcome='ok' and json_extract(params,'$.token') is not null"):
    j = json.loads(b); cnt[(tuple(sorted(j)), len(j.get("results") or []), j.get("more_available"))] += 1
print(cnt.most_common(8))
