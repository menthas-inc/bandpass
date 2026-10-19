"""Absolute levels behind the headline differences (R0, strict): value, ranker reach, R@100 / ceiling."""
import sys, sqlite3; sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
D = "research/r1/structure/"
con = sqlite3.connect("file:data/snapshots/crawl-20261017T184704.db?mode=ro", uri=True)
R0 = {int(x[0]) for x in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-pages100' and r.outcome = 'ok' and r.endpoint='collection_items'")}
show = {"album": ["pop|w=60", "pop2|w=30,g=0.5", "rp3|a=0.5,b=0.0", "blend|w=60,g=2", "ease|l=10000"],
        "track": ["pop|w=60", "rp3|a=0.5,b=0.0"],
        "band": ["pop|w=730", "pop2|w=30,g=2", "rp3|a=0.75,b=0.0", "ease|l=1000", "blend|w=30,g=2", "pop|w=120", "rrp3|w=120,a=0.5"],
        "label": ["pop|w=730", "rp3|a=0.5,b=0.25"]}
print("| unit | cutoff | ranker | R@20 | R@100 | AUC | ranker reach | ceiling | R@100 / ceiling |\n|---|---|---|---|---|---|---|---|---|")
for u, names in show.items():
    for k, f in (("T1", "out_s_T1"), ("T2", "out_s_T2"), ("T3", "out_s_T3")):
        d = pd.concat([pd.read_parquet(f"{D}{f}/{p}_{u}.parquet", filters=[("ranker", "in", names)]) for p in ("fan", "ctl_fan")])
        d = d[d.fan.isin(R0)]
        for n in names:
            cm = ek.case_metrics(d[d.ranker == n])
            print(f"| {u} | {k} | `{n}` | {100 * cm['recall@20'].mean():.2f} | {100 * cm['recall@100'].mean():.2f} | {100 * cm['auc'].mean():.2f} | {100 * cm['reached'].mean():.1f} | {100 * cm['ceiling'].mean():.1f} | {cm['recall@100'].mean() / cm['ceiling'].mean():.3f} |")
