"""Critic 2: is C1's label clause (real-label share of label-unit fan targets rises above 23.8%) moved by more pages, or a
base rate? label_id comes on every 100-item page item, so the share of real labels among fans' purchases is per-fan.
Share among page items in [2026-07-01, 2026-09-29) by fan, and its spread over random halves of the 1,000 fans."""
import json, sqlite3, sys, hashlib, random
from datetime import datetime, timezone
con = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
T = datetime(2026, 7, 1, tzinfo=timezone.utc).timestamp(); H = T + 90 * 86400
per = {}
allk = {}
for (body,) in con.execute("select body from responses where endpoint='collection_items' and body is not null"):
    try: b = json.loads(body)
    except Exception: continue
    for it in b.get("items", []):
        lab = it.get("label_id") not in (None, "None", "", 0, "0")
        allk.setdefault(f"{it['tralbum_type']}{it['tralbum_id']}", lab)
        p = it.get("purchased")
        if not p: continue
        try: t = datetime.strptime(p, "%d %b %Y %H:%M:%S %Z").replace(tzinfo=timezone.utc).timestamp()
        except Exception: continue
        if T <= t < H:
            f = int(it["fan_id"]); a = per.setdefault(f, [0, 0]); a[0] += lab; a[1] += 1
fans = sorted(per)
tot = sum(v[0] for v in per.values()) / sum(v[1] for v in per.values())
print(f"fans with a window purchase: {len(fans)}; real-label share of window items: {100*tot:.1f}%; of all page keys: {100*sum(allk.values())/len(allk):.1f}%")
sh = []
for s in range(200):
    random.Random(s).shuffle(fans); h = fans[:len(fans)//2]
    sh.append(100 * sum(per[f][0] for f in h) / sum(per[f][1] for f in h))
sh.sort(); print(f"half-sample share, 200 random halves: median {sh[100]:.1f}, 2.5-97.5% [{sh[5]:.1f}, {sh[194]:.1f}]")
