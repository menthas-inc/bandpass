import sys; sys.path.insert(0, "/work")
import sqlite3, pandas as pd
from lib import evalkit as ek
f = sys.argv[1]
d = pd.read_parquet(f)
con = sqlite3.connect("file:data/snapshots/crawl-20261017T184704.db?mode=ro", uri=True)
R0 = {int(x[0]) for x in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-pages100' and r.outcome = 'ok' and r.endpoint='collection_items'")}
for pop, dd in (("R0", d[d.fan.isin(R0)]), ("FULL", d)):
    m = dd.groupby("ranker").apply(lambda g: ek.case_metrics(g)[["recall@20", "recall@100", "auc", "reached", "ceiling"]].mean())
    m["fam"] = [n.split("|")[0] for n in m.index]
    print(pop, dd.fan.nunique())
    for met in ("recall@20", "recall@100", "auc"):
        b = m.loc[m.groupby("fam")[met].idxmax()].sort_values(met, ascending=False)
        print(met, "  ".join(f"{n}={100*v:.2f}" for n, v in b[met].items()))
    print("ceiling", round(100 * m.ceiling.iloc[0], 1))
