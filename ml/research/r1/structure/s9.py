"""S9 (prereg addendum 2): the band-to-album bridge against the stronger popularity and its shuffled twin."""
import sys, sqlite3; sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
D = "research/r1/structure/"
con = sqlite3.connect("file:data/snapshots/crawl-20261017T184704.db?mode=ro", uri=True)
R0 = {int(x[0]) for x in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-pages100' and r.outcome = 'ok' and r.endpoint='collection_items'")}
c = lambda t: f"{100 * t[0]:+.2f} [{100 * t[1]:+.2f}, {100 * t[2]:+.2f}]"
fam = lambda n: n.split("|")[0]
MET = ("recall@20", "recall@100", "auc")
by = {}
for k, f in (("T1", "out_s_T1"), ("T2", "out_s_T2"), ("T3", "out_s_T3")):
    keep = lambda d: d[d.fan.isin(R0) & d.ranker.map(fam).isin(["pop", "pop2", "bridge", "shufbridge"])]
    d = pd.concat([keep(pd.read_parquet(f"{D}{f}/{p}_album.parquet")) for p in ("fan", "ctl_fan", "bridge_fan")])
    by[k] = {n: g for n, g in d.groupby("ranker")}
mean = lambda k, n, m: ek.case_metrics(by[k][n])[m].mean()
best = lambda fs, m: max((n for n in by["T1"] if fam(n) in fs), key=lambda n: (mean("T1", n, m), n))
print("# S9: band co-purchase carried to albums (R0, strict)\n")
print("| metric | bridge | stronger pop | T1 | T2 | T3 | twin T1 | twin T2 | twin T3 |\n|---|---|---|---|---|---|---|---|---|")
sel = {}
for m in MET:
    b, p = best(("bridge",), m), best(("pop", "pop2"), m)
    sel[m] = (b, p)
    tw = b.replace("bridge|", "shufbridge|")
    print(f"| {m} | `{b}` | `{p}` | " + " | ".join(c(ek.paired(by[k][b], by[k][p], m)) for k in by) + " | " + " | ".join(c(ek.paired(by[k][b], by[k][tw], m)) for k in by) + " |")
# the person
d = pd.concat([pd.read_parquet(f"{D}out_s_T1/{p}_album.parquet") for p in ("person", "ctl_person", "bridge_person")])
d = d[d.tag == "pre"]
pb = {n: g for n, g in d.groupby("ranker")}
def origin_paired(a, b, m, boot=4000):
    ma, mb = ek.case_metrics(a).set_index("origin")[m], ek.case_metrics(b).set_index("origin")[m]
    x = (ma - mb.reindex(ma.index)).values
    r = np.random.default_rng(0); B = [x[r.integers(0, len(x), len(x))].mean() for _ in range(boot)]
    return x.mean(), np.quantile(B, .025), np.quantile(B, .975)
print("\nPerson, album pre-ship, origin-level:\n")
for m, (b, p) in sel.items():
    print(f"- {m}: `{b}` {100 * ek.case_metrics(pb[b])[m].mean():.2f} vs `{p}` {100 * ek.case_metrics(pb[p])[m].mean():.2f}: {c(origin_paired(pb[b], pb[p], m))}")
