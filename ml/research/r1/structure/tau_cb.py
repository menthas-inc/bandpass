"""P4 extra: point tau at band R@100, fan R0-val T1 vs the person's carts, with co-buyer popularity in the config set."""
import sqlite3, sys
sys.path.insert(0, "/work")
import pandas as pd
from scipy.stats import kendalltau
from lib import evalkit as ek
D = "research/r1/structure/"; O = D + "out_rev/"
con = sqlite3.connect("file:data/snapshots/crawl-20261017T184704.db?mode=ro", uri=True)
R0 = {int(x[0]) for x in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id "
                                     "where j.requester = 'round0-pages100' and r.outcome = 'ok' and r.endpoint = 'collection_items'")}
fan = pd.concat([pd.read_parquet(f"{D}out_s_T1/fan_band.parquet"), pd.read_parquet(f"{D}out_s_T1/ctl_fan_band.parquet")])
cb = pd.read_parquet(O + "cb_band_T1.parquet"); cb = cb[cb.tag == "val"]
fan = pd.concat([fan, cb[fan.columns.intersection(cb.columns)]]); fan = fan[fan.fan.isin(R0)]
fm = {n: ek.case_metrics(g)["recall@100"].mean() for n, g in fan.groupby("ranker")}
for side, files in (("carts 2024", ["person_cart_band.parquet", "cb_person_cart_band.parquet"]), ("carts 2021", ["person_cart_band_2021.parquet"])):
    p = pd.concat([pd.read_parquet(O + f) for f in files]); p = p[p.tag == "pre"]
    pm = {n: ek.case_metrics(g)["recall@100"].mean() for n, g in p.groupby("ranker")}
    for fams in (("rp3", "cbpop"), ("rp3", "pop", "pop2"), ("rp3", "pop", "pop2", "cbpop")):
        ns = sorted(n for n in fm if n in pm and n.split("|")[0] in fams)
        if len(ns) > 3:
            print(f"{side} {'+'.join(fams)} n={len(ns)} tau {kendalltau([fm[n] for n in ns], [pm[n] for n in ns]).statistic:.2f}")
