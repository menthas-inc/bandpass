"""H4: EASE* lambda on R0 T1 val 90-day fan task (the budget RP3* got: 4 configs). Run before any H4 row. 0 calls."""
import json, pickle, sqlite3, sys
sys.path.insert(0, "/work")
from lib import evalkit as ek, baselines as bl
W = pickle.load(open("/work/research/r2/pop-ship/world.pkl", "rb"))
con = sqlite3.connect("file:/work/data/snapshots/crawl-20261017T222218.db?mode=ro", uri=True)
R0 = {int(f) for (f,) in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-pages100' and r.outcome = 'ok' and r.endpoint='collection_items'")}
G = ek.as_of(W, ek.ms("2026-07-01"), "album", strict=True)
cases = [x for x in ek.fan_cases(W, G) if x.fan in R0]
H = G.hist([x.history for x in cases]); selves = [x.self_row for x in cases]
E = bl.EASE(G, drop_rows=[s for s in selves if s >= 0])
res = {lam: ek.summary(ek.evaluate(G, cases, E.scores(H, lam), f"ease{lam}"), boot=50)["recall@100"][0] for lam in (100, 300, 1000, 3000)}
best = max(res, key=res.get)
print(len(cases), "cases", {k: round(100 * v, 2) for k, v in res.items()}, "best", best)
json.dump({"lambda": best, "R@100": res}, open("/work/research/r2/pop-ship/r2b/ease_tuned.json", "w"))
