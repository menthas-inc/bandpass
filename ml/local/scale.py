"""Does more crawl still pay? (the person's question, 2026-10-20) The clean ranker (no scenes) trained on an older
release and on a newer one, both scored on the same val fans at the gate against the newer release's labels. Each
release supplies its own graph, histories and training labels; training cases stay FANS_PER_CUTOFF a cutoff, so the
difference is the graph. Writes data/recs/scale-<old>-<new>.json.

    ml/bin/py --heavy local/scale.py v4 v5
"""
import json, os, sys
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from recs import (DAY, FANS_PER_CUTOFF, FEATURES, HORIZON, OUT, Graph, bucket, cases, labels, load, log, recall_at, sample_fans)

CUTOFFS = ["2026-04-01", "2026-05-01", "2026-06-01", "2026-07-01", "2026-08-01", "2026-09-15"]   # the last one is the gate's (recs.py moved its own on 2026-11-24)
ts = lambda d: int(pd.Timestamp(d, tz="UTC").value // 10**6)


def fit_and_score(rel, gate_fans, Clab):
    import lightgbm as lgb
    C, A, person, _ = load(rel)
    parts = []
    for i, d in enumerate(CUTOFFS[:-1]):
        T = ts(d); fans = sorted(set(sample_fans(C, T, person, ("train",), FANS_PER_CUTOFF, i)) | {person})
        F = cases(Graph(C, T), C, fans, A); F["y"], _ = labels(F, C, T); parts.append(F)
        log(f"{rel} {d}: {len(F):,} rows")
    tr = pd.concat(parts, ignore_index=True).sort_values(["T", "fan"]); del parts
    m = lgb.LGBMRanker(objective="lambdarank", n_estimators=400, learning_rate=0.05, num_leaves=63, min_child_samples=50,
                       subsample=0.8, subsample_freq=1, colsample_bytree=0.8, lambdarank_truncation_level=100, verbose=-1)
    m.fit(tr[FEATURES], tr.y, group=tr.groupby(["T", "fan"], sort=False).size().to_numpy()); del tr
    T = ts(CUTOFFS[-1]); g = Graph(C, T)
    F = cases(g, C, gate_fans, A); F["y"], den = labels(F, Clab, T)
    out = {"model": recall_at(F, m.predict(F[FEATURES]), den), "blend": recall_at(F, F.blend, den), "rp3": recall_at(F, F.rp3_b02, den)}
    return out, {"paged_fans": int(C.fan_id.nunique()), "graph_fans": int(len(g.fans)), "graph_albums": int(len(g.ents)),
                 "ceiling": round(float(F.groupby("fan").y.sum().sum() / den.sum()), 4)}


def main(old, new):
    Cn, _, person, _ = load(new); Co, _, _, _ = load(old)
    T = ts(CUTOFFS[-1])
    before = Co[Co.t < T].groupby("fan_id").size(); after = set(Cn[(Cn.t >= T) & (Cn.t < T + HORIZON * DAY)].fan_id)
    ok = [f for f in before.index[before >= 5] if f in after and bucket(f) == "val" and f != person]
    gate_fans = sorted(np.random.default_rng(99).choice(ok, min(3_000, len(ok)), replace=False).tolist())
    Clab = Cn[["fan_id", "album", "t"]]; del Co, Cn
    log(f"{len(gate_fans)} gate fans: val, 5+ purchases before {CUTOFFS[-1]} in {old}, a purchase in the 30 days after in {new}")
    res, info = {}, {}
    for rel in (old, new):
        res[rel], info[rel] = fit_and_score(rel, gate_fans, Clab)
        log(rel, {k: round(float(v.mean()) * 100, 2) for k, v in res[rel].items()}, info[rel])
    rng = np.random.default_rng(0)
    def ci(k):
        a, b = res[new][k].align(res[old][k], join="inner"); d = (a - b).to_numpy()
        bt = [d[rng.integers(0, len(d), len(d))].mean() for _ in range(2000)]
        return [round(float(x) * 100, 2) for x in (d.mean(), np.percentile(bt, 2.5), np.percentile(bt, 97.5))]
    ev = {"gate": CUTOFFS[-1], "fans": len(gate_fans), "info": info,
          "recall100": {r: {k: round(float(v.mean()) * 100, 2) for k, v in res[r].items()} for r in res},
          "new_minus_old": {k: ci(k) for k in ("model", "blend", "rp3")}}
    json.dump(ev, open(os.path.join(OUT, f"scale-{old}-{new}.json"), "w"), indent=1)
    log("scale", json.dumps(ev["recall100"]), json.dumps(ev["new_minus_old"]))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
