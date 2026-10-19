"""Post hoc diagnostic (after H6 fan rows): learned.ts appends the training targets its 400-row cut missed (rowsFor `extra`).
Are those appended positives what teaches the negative walk weight? 012s refit with no appended targets (positives only
where the cut reached them). R0 T1 val 90-day fan task, 0 calls."""
import pickle, sqlite3, sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/pop-ship")
import numpy as np, pandas as pd
from lib import evalkit as ek
from lib.port012 import Port012, TRAIN_CANDIDATES
import pops
W = pickle.load(open("/work/research/r2/pop-ship/world.pkl", "rb"))
con = sqlite3.connect("file:/work/data/snapshots/crawl-20261017T222218.db?mode=ro", uri=True)
R0 = {int(f) for (f,) in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-pages100' and r.outcome = 'ok' and r.endpoint='collection_items'")}
G = ek.as_of(W, ek.ms("2026-07-01"), "album", strict=True)
cs = [c for c in ek.fan_cases(W, G) if c.fan in R0]
H = G.hist([c.history for c in cs]); sv = [c.self_row for c in cs]
m = Port012(W, G, W.follows, served=True, split="bucket")
# how many training positives sit outside the cut, and their walk feature against the cut's rows
n_in = n_out = 0; wk_out, wk_in, wk_neg = [], [], []
for (E, R), tgt, _ in m.train_rows:
    k = len(E) - len([t for t in tgt if t not in set(E[:TRAIN_CANDIDATES].tolist())])
    for i, e in enumerate(E):
        if e in tgt:
            (wk_out if i >= k else wk_in).append(R[i, 0])
        elif len(wk_neg) < 200000:
            wk_neg.append(R[i, 0])
    n_out += len(E) - k; n_in += sum(e in tgt for e in E[:k])
print(f"positives in the cut {n_in}, appended {n_out} ({100 * n_out / max(n_in + n_out, 1):.0f}%); walk feature mean: appended {np.mean(wk_out):.2f}, in-cut positives {np.mean(wk_in):.2f}, negatives {np.mean(wk_neg):.2f}")
m.fit(0.01, 120); print("012s w", dict(zip(m.names, np.round(m.w, 2))))
a = ek.evaluate(G, cs, m.scores(cs, {}), "012s")
m.train_rows = [(m._rows(f, h, w, TRAIN_CANDIDATES, [], None), tgt, wt) for f, h, w, tgt, wt in m.cases]
m.fit(0.01, 120); print("012s-nofill w", dict(zip(m.names, np.round(m.w, 2))))
b = ek.evaluate(G, cs, m.scores(cs, {}), "012s-nofill")
p = ek.evaluate(G, cs, pops.scores("pop60m", W, G, H, sv), "pop60m")
c = lambda t: f"{100*t[0]:+.2f} [{100*t[1]:+.2f}, {100*t[2]:+.2f}]"
for n, r in (("012s", a), ("012s-nofill", b)):
    s = ek.summary(r, boot=200)
    print(n, "R@20", round(100 * s["recall@20"][0], 2), "R@100", round(100 * s["recall@100"][0], 2), "pop60m minus", c(ek.paired(p, r, "recall@100")))
pd.concat([a, b, p]).to_parquet("/work/research/r2/pop-ship/out/nofill_fan.parquet")
