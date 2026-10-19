"""Amendment 6, H5c: fix.py's H5b on the 900 owned bands' full discographies (synthesis-r0, snapshot 200735).
usage: h5c.py <snapshot with synthesis-r0 band_details>"""
import sys, json, sqlite3
snap = sys.argv[1]; sys.argv = [sys.argv[0], snap]
sys.path.insert(0, "/work/research/r1/content")
import fix as F
import pandas as pd
from lib import evalkit as ek
d = pd.read_csv("/work/research/r0/synthesis/design-r0.csv")
own = {f"b{int(i)}" for i in d[d.stratum == "band-owned"].id}
F.DISC.clear(); F.DBAND.clear()
con = sqlite3.connect(f"file:{snap}?mode=ro", uri=True)
for p, b in con.execute("select r.params, r.body from responses r join jobs j on j.response_id = r.id where j.requester='synthesis-r0' and r.endpoint='band_details' and r.outcome='ok'"):
    bid = f"b{json.loads(p)['band_id']}"
    if bid not in own: continue
    for x in json.loads(b).get("discography", []):
        if x.get("release_date") and x.get("item_id"):
            e = F.to(("a" if x.get("item_type") == "album" else "t") + str(x["item_id"]))
            F.DISC.setdefault(bid, []).append((e, ek.ms(x["release_date"]))); F.DBAND.setdefault(e, bid)
F.P.clear(); F.P.update(own & set(F.DISC))
print(f"H5c probe: {len(F.P)} owned bands with discographies, {sum(len(F.DISC[b]) for b in F.P)} dated releases")
for Tn, T in (("T1", "2026-07-01"), ("T2", "2026-04-01")):
    for w in ("ego", "ooe"):
        F.run_fan(Tn + "-h5c", ek.ms(T), w)
