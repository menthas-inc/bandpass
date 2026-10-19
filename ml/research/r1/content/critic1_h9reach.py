"""Critic 1 check: an upper bound on H9's reach for the person's pre-ship COLD album targets, from the probe's discographies
(every band of those targets was probed). In the origin list: own band before t AND released in [t-90d, t). Daily feed: released in [t-90d, t+90d)."""
import sys, json, pickle, sqlite3
sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
W = pickle.load(open("/work/research/r1/content/out/world.pkl", "rb"))
to = ek.unit_of(W, "album"); BAND = W.meta.band.to_dict()
conn = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
rel = {}
for p, b in conn.execute("select r.params, r.body from responses r join jobs j on j.response_id = r.id where j.requester='r1-content' and r.endpoint='band_details' and r.outcome='ok'"):
    for d in json.loads(b).get("discography", []):
        if d.get("release_date"): rel[to(("a" if d["item_type"] == "album" else "t") + str(d["item_id"]))] = ek.ms(d["release_date"])
D = 90 * ek.DAY
rows = []
for G, c in ek.person_cases(W, "album"):
    if c.tag != "pre": continue
    ob = {BAND.get(h) for h in c.history} - {None}
    for t in c.targets:
        r = rel.get(t)
        rows.append(dict(origin=c.origin, cold=t not in G.ent_index, own=BAND.get(t) in ob, dated=r is not None,
                         in_list=(r is not None and c.origin - D <= r < c.origin), in_feed=(r is not None and c.origin - D <= r < c.origin + D)))
X = pd.DataFrame(rows)
print("all pre-ship album targets", len(X), "cold", X.cold.sum(), "cold dated", (X.cold & X.dated).sum())
c = X[X.cold]
print("cold & own band:", c.own.sum(), "| own & released [t-90,t):", (c.own & c.in_list).sum(), "| own & released [t-90,t+90):", (c.own & c.in_feed).sum())
print("per origin (targets, cold own in origin list):", X.groupby("origin").apply(lambda g: (len(g), int((g.cold & g.own & g.in_list).sum()))).tolist())
w = X[~X.cold & X.own]
print("warm & own band:", len(w), "dated:", w.dated.sum(), "| warm own released [t-90,t):", w.in_list.sum())
R = pd.read_parquet("/work/research/r1/content/out/rows_person.parquet")
p = R[(R.ranker == "pop|w=60") & (R.scope == "all") & (R.tag == "pre")]
print("pop|w=60 pre-ship hits@100 (count):", int((p["rank"] < 100).sum()), "of", len(p))
