"""S0: round 0's album and track numbers on the pinned snapshot (non-strict, T1, R0 fans), and the 012 port."""
import sys; sys.path.insert(0, "/work")
import sqlite3, pandas as pd, numpy as np
from lib import evalkit as ek
con = sqlite3.connect("file:data/snapshots/crawl-20261017T184704.db?mode=ro", uri=True)
R0 = {int(x[0]) for x in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-pages100' and r.outcome = 'ok' and r.endpoint='collection_items'")}
c = lambda t: f"{100 * t[0]:.2f} [{100 * t[1]:.2f}, {100 * t[2]:.2f}]"
for u, checks in (("album", [("pop|w=60", "recall@100", 2.80), ("rp3|a=0.5,b=0.0", "recall@20", 0.92), ("pop|w=120", "recall@20", 0.91), ("ctl|own", "auc", 77.53)]),
                  ("track", [("pop|w=30", "recall@20", 0.30), ("pop|w=120", "recall@100", 1.46), ("pop|w=365", "auc", 69.97)]),
                  ("band", [("rp3|a=0.75,b=0.0", "recall@20", 4.57), ("rp3|a=0.5,b=0.25", "recall@100", 12.52), ("rp3|a=0.5,b=0.0", "auc", 81.43)]),
                  ("label", [("ease|l=300", "recall@20", 5.37), ("rp3|a=0.5,b=0.25", "recall@100", 14.80), ("rp3|a=0.5,b=0.0", "auc", 83.63)])):
    try:
        d = pd.read_parquet(f"research/r1/structure/out_n_T1/fan_{u}.parquet")
    except Exception:
        continue
    for p, dd in (("R0", d[d.fan.isin(R0)]), ("FULL", d)):
        print(f"## {u} {p}: {dd.fan.nunique()} cases, {len(dd[dd.ranker == 'ctl|random'])} targets")
        for n, m, r0 in checks:
            s = ek.summary(dd[dd.ranker == n], 1000)
            print(f"- `{n}` {m}: {c(s[m])} (round 0: {r0:.2f}); ceiling {100 * s['ceiling'][0]:.1f}")
        if u in ("album", "label") and p == "R0":
            for n in sorted(x for x in dd.ranker.unique() if x.startswith("012"))[:12]:
                cm = ek.case_metrics(dd[dd.ranker == n])
                print(f"- `{n}` R@20 {100 * cm['recall@20'].mean():.2f} R@100 {100 * cm['recall@100'].mean():.2f} AUC {100 * cm['auc'].mean():.2f} reach {100 * cm['reached'].mean():.1f}")
            for n in ("rp3|a=0.5,b=0.0", "rp3|a=1.0,b=0.0", "pop|w=60"):
                x = dd[dd.ranker == n]; r = x["rank"].astype(float)
                print(f"- `{n}` reach {100 * r.notna().groupby(x.fan).mean().mean():.1f}, top-1,000 {100 * (r < 1000).groupby(x.fan).mean().mean():.1f}")
