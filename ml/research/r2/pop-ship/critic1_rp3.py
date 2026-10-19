"""Critic 1: (a) tuned RP3beta against pop60m on R0 fans (evidence standard 4: beat the best baseline); tuned on T1 with
the same 4-config budget pop got, applied to T2/T3. (b) pop60m vs 012s vs RP3 split by whether the target is a new
release (first edge anywhere in the world within 60 days before T) or catalog. 0 calls.

    ml/bin/py research/r2/pop-ship/critic1_rp3.py"""
import pickle, sqlite3, sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/pop-ship")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
import pops
PIN = "/work/data/snapshots/crawl-20261017T222218.db"
D = "/work/research/r2/pop-ship/out/"
W = pickle.load(open("/work/research/r2/pop-ship/world.pkl", "rb"))
con = sqlite3.connect(f"file:{PIN}?mode=ro", uri=True)
R0 = {int(f) for (f,) in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-pages100' and r.outcome = 'ok' and r.endpoint='collection_items'")}
c = lambda t: f"{100*t[0]:+.2f} [{100*t[1]:+.2f}, {100*t[2]:+.2f}]"
to = ek.unit_of(W, "album")
first = W.edges.assign(ent=W.edges.key.map(to)).groupby("ent").t.min()
GRID = [(1.0, 0.0), (1.0, 0.5), (0.5, 0.25), (1.0, 1.0)]
best = None
for tag, day in (("T1", "2026-07-01"), ("T2", "2026-04-01"), ("T3", "2026-01-01")):
    T = ek.ms(day)
    G = ek.as_of(W, T, "album", strict=True)
    cases = [x for x in ek.fan_cases(W, G) if x.fan in R0]
    H = G.hist([x.history for x in cases]); selves = [x.self_row for x in cases]
    rows = {"pop60m": ek.evaluate(G, cases, pops.scores("pop60m", W, G, H, selves), "pop60m")}
    configs = GRID if tag == "T1" else [best]
    for a, b in configs:
        rows[f"rp3_{a}_{b}"] = ek.evaluate(G, cases, bl.rp3beta(G, H, selves, a, b), f"rp3_{a}_{b}")
    if tag == "T1":
        best = max(GRID, key=lambda ab: ek.summary(rows[f"rp3_{ab[0]}_{ab[1]}"], boot=50)["recall@100"][0])
        print("rp3 tuned on T1:", best, {k: round(100 * ek.summary(v, boot=50)["recall@100"][0], 2) for k, v in rows.items()})
    old = pd.read_parquet(D + f"fan_album_{tag}.parquet")
    rows["012s"] = old[old.ranker == "012s"]
    rp = rows[f"rp3_{best[0]}_{best[1]}"]
    print(tag, len(cases), "cases; pop60m - rp3*", c(ek.paired(rows["pop60m"], rp, "recall@100", boot=2000)),
          "R@100 pop60m", round(100 * ek.summary(rows["pop60m"], boot=50)["recall@100"][0], 2), "rp3*", round(100 * ek.summary(rp, boot=50)["recall@100"][0], 2))
    # new vs catalog targets, micro hits@100
    for n in ("pop60m", "012s", f"rp3_{best[0]}_{best[1]}"):
        r = rows[n].copy()
        r["new"] = r.target.map(first).values >= T - 60 * ek.DAY
        h = r["rank"].astype(float).fillna(np.inf) < 100
        print(f"  {n:14s} new: {h[r.new].sum()}/{r.new.sum()}  catalog: {h[~r.new].sum()}/{(~r.new).sum()}")
    pd.concat(rows.values()).to_parquet(D + f"critic1_fan_{tag}.parquet")
