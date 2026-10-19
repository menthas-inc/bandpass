"""Tables for r3-embed: per stratum and bucket, every ranker's level, the paired delta against the best baseline (chosen
on val, pooled strata, R@100), the history-bin elasticity and H3's difference-in-differences. 0 calls.
    ml/bin/py research/r3/embed/analyse.py <mode> [k]  -> out/tables_<mode>.md
"""
import glob, os, pickle, sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/embed")
import numpy as np, pandas as pd
from lib import evalkit as ek
O = "/work/research/r3/embed/out/"
mode = sys.argv[1]; k = int(sys.argv[2]) if len(sys.argv) > 2 else 10
BASE = ("pop60m", "rp3_b0.0", "rp3_b0.25", "rp3_b0.5", "ease1000", "ease3000", "ease10000")
rows = {}
acc = {}
for p in [O + f"{mode}_base.parquet"] + sorted(glob.glob(O + f"{mode}_ease*.parquet")) + sorted(glob.glob(O + f"{mode}_k*_*.parquet")) + sorted(glob.glob(O + f"{mode}_ppr_*.parquet")):
    R = pd.read_parquet(p)
    for n, g in R.groupby("ranker"):
        tag = n if "base" in p or "ppr" in p or "_ease" in p else f"{n}@{os.path.basename(p).split('_')[1]}"
        acc.setdefault(tag, []).append(g)
rows = {n: pd.concat(v).drop_duplicates(["fan", "origin", "target"]).reset_index(drop=True) for n, v in acc.items()}
S = pickle.load(open(O + f"split_{mode}.pkl", "rb")); G, cs = S["G"], S["cases"]; ST = S["strata"]
import models as M
ci, _ = M.core_items(G.X, k); inc = np.zeros(len(G.ents), bool); inc[ci] = True
hlen = {c.fan: int(sum(inc[G.ent_index[e]] for e in c.history if e in G.ent_index)) for c in cs}
bucket = {c.fan: c.tag for c in cs}
CM = {n: ek.case_metrics(r).set_index("fan") for n, r in rows.items()}
fans = CM["pop60m"].index
out = [f"# r3-embed tables, {mode}\n", f"Cases: {len(fans)}. Core k{k} albums {len(ci)}. Rankers: {', '.join(rows)}\n"]


def pick(stratum, b):
    return np.array([f for f in fans if bucket[f] == b and (stratum == "all" or any(s == stratum for s, _ in ST.get(f, [])))])


def boot(v, n=2000, seed=0):
    rnd = np.random.default_rng(seed); i = rnd.integers(0, len(v), (n, len(v)))
    return np.nanmean(v[i], 1)


def ci_(v):
    b = boot(v); return f"{100 * np.nanmean(v):+.2f} [{100 * np.quantile(b, .025):+.2f}, {100 * np.quantile(b, .975):+.2f}]"


val_all = pick("all", "val")
best = max(BASE, key=lambda n: CM[n].loc[val_all, "recall@100"].mean()) if all(n in CM for n in BASE) else max([n for n in BASE if n in CM], key=lambda n: CM[n].loc[val_all, "recall@100"].mean())
learned = [n for n in rows if n not in BASE]
learned = [n for n in learned if set(val_all) <= set(CM[n].index) and not n.startswith("blend")]
best_l = max(learned, key=lambda n: CM[n].loc[val_all, "recall@100"].mean()) if learned else None
out.append(f"Best baseline on val (pooled, R@100): **{best}**. Best learned on val: **{best_l}**.\n")
for b in ("val", "train"):
    for st in ("uniform", "R0", "ooe"):
        F = pick(st, b)
        if len(F) < 10:
            continue
        out.append(f"\n## {b}, {st} ({len(F)} fans)\n\n| Ranker | R@100 | R@20 | nDCG@20 | ceiling | R@100 - {best} | R@20 - {best} |\n| --- | --- | --- | --- | --- | --- | --- |")
        for n in rows:
            if not set(F) <= set(CM[n].index):
                continue
            m = CM[n].loc[F]
            d100 = (m["recall@100"] - CM[best].loc[F, "recall@100"]).values
            d20 = (m["recall@20"] - CM[best].loc[F, "recall@20"]).values
            out.append(f"| {n} | {100 * m['recall@100'].mean():.2f} | {100 * m['recall@20'].mean():.2f} | {100 * m['ndcg@20'].mean():.2f} | {100 * m['ceiling'].mean():.1f} | {ci_(d100) if n != best else ''} | {ci_(d20) if n != best else ''} |")
# elasticity: history bins on uniform (val + train)
if best_l:
    F = np.concatenate([pick("uniform", "val"), pick("uniform", "train")])
    bins = [(3, 19), (20, 49), (50, 99), (100, 10**9)]
    out.append(f"\n## Elasticity per visible history (core-k{k} albums), uniform val+train: {best_l} - {best}, R@100\n\n| Bin | Fans | {best} | {best_l} | Delta |\n| --- | --- | --- | --- | --- |")
    d = (CM[best_l].loc[F, "recall@100"] - CM[best].loc[F, "recall@100"]).values
    h = np.array([hlen[f] for f in F])
    for lo, hi in bins:
        m = (h >= lo) & (h <= hi)
        if m.sum() > 5:
            out.append(f"| {lo}-{hi if hi < 10**8 else '+'} | {m.sum()} | {100 * CM[best].loc[F[m], 'recall@100'].mean():.2f} | {100 * CM[best_l].loc[F[m], 'recall@100'].mean():.2f} | {ci_(d[m])} |")
    lo_m, hi_m = (h <= 19), (h >= 100)
    rnd = np.random.default_rng(1)
    did = [np.mean(d[hi_m][rnd.integers(0, hi_m.sum(), hi_m.sum())]) - np.mean(d[lo_m][rnd.integers(0, lo_m.sum(), lo_m.sum())]) for _ in range(2000)]
    out.append(f"\nH3 DiD (100+ minus 3-19): {100 * (d[hi_m].mean() - d[lo_m].mean()):+.2f} [{100 * np.quantile(did, .025):+.2f}, {100 * np.quantile(did, .975):+.2f}]")
    # like-for-like: targets inside the core only
    out.append(f"\n## Like-for-like: R@100 over targets inside the k{k} core only (uniform val+train)\n\n| Ranker | R@100 (core targets) |\n| --- | --- |")
    core_names = {G.ents[j] for j in ci}
    for n in rows:
        r = rows[n][rows[n].fan.isin(F) & rows[n].target.isin(core_names)]
        out.append(f"| {n} | {100 * ek.summary(r, boot=1)['recall@100'][0]:.2f} |")
open(O + f"tables_{mode}.md", "w").write("\n".join(out) + "\n")
print("\n".join(out))
