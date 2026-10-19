"""Tables for H21 and H22 from out/breadth2-rows.csv (no world load)."""
import os, sys
import numpy as np, pandas as pd
OUT = "/work/research/r1/crawl/out" if os.path.exists("/work") else os.path.join(os.path.dirname(__file__), "..", "out")
d = pd.read_csv(os.path.join(OUT, "breadth2-rows.csv"))
d["r"] = d.hits / d.targets
B = 10000
rng = np.random.default_rng(0)
f = lambda p, lo, hi: f"{p * 100:+.2f} [{lo * 100:+.2f}, {hi * 100:+.2f}]"
L = ["## H21: breadth with 20 hash subsets per N, strict, pre-ship, album\n",
     "R@100 level per N (mean over subsets; spread = SD over subsets of the origin mean):\n",
     "| ranker | 1,000 | 2,000 | 3,500 | 5,001 (all) |", "|---|---|---|---|---|"]
full = d[d.set == "full"]
gains = {}
for k in ("pop60", "rp3", "ease"):
    cells = []
    for N in (1000, 2000, 3500):
        A = d[(d.N == N) & (d.ranker == k) & d.set.str.startswith("hash")].pivot_table(index="set", columns="i", values="r")
        cells.append(f"{A.values.mean() * 100:.2f} (SD {A.mean(1).std() * 100:.2f}, n {len(A)})")
    F = full[full.ranker == k].set_index("i").r
    cells.append(f"{F.mean() * 100:.2f}")
    L.append(f"| {k} | " + " | ".join(cells) + " |")
L += ["\nGain from N to all 5,001 fans. Two-level bootstrap: origins and subsets resampled (10,000 draws). LOO = leave one origin out (min and max of the 9 means). Micro = targets pooled over origins, origin-cluster bootstrap.\n",
      "| ranker | from N | gain, two-level 95% | 97.5% | LOO min / max | micro gain (hits) [95%] |", "|---|---|---|---|---|---|"]
for k in ("pop60", "rp3", "ease"):
    F = full[full.ranker == k].set_index("i").sort_index()
    for N in (1000, 2000, 3500):
        sub = d[(d.N == N) & (d.ranker == k) & d.set.str.startswith("hash")]
        A = sub.pivot_table(index="set", columns="i", values="r").sort_index(axis=1)
        Hh = sub.pivot_table(index="set", columns="i", values="hits").sort_index(axis=1).values
        Tt = F.targets.values
        fr, fh = F.r.values, F.hits.values
        K, n = A.shape
        oi = rng.integers(0, n, (B, n)); si = rng.integers(0, K, (B, K))
        Am = A.values
        g = np.array([(fr[o] - Am[s][:, o].mean(0)).mean() for o, s in zip(oi, si)])
        point = (fr - Am.mean(0)).mean()
        loo = [np.delete(fr - Am.mean(0), j).mean() for j in range(n)]
        mic = np.array([(fh[o].sum() - Hh[s][:, o].mean(0).sum()) / Tt[o].sum() for o, s in zip(oi, si)])
        mp = (fh.sum() - Hh.mean(0).sum()) / Tt.sum()
        gains[(k, N)] = (point, g)
        L.append(f"| {k} | {N} | {f(point, *np.quantile(g, [.025, .975]))} | [{np.quantile(g, .0125) * 100:+.2f}, {np.quantile(g, .9875) * 100:+.2f}] | "
                 f"{min(loo) * 100:+.2f} / {max(loo) * 100:+.2f} | {f(mp, *np.quantile(mic, [.025, .975]))} ({fh.sum()} vs {Hh.mean(0).sum():.1f} of {Tt.sum()}) |")
L += ["\nPer origin, 5,001 minus mean over 20 subsets at 1,000 (R@100 points; targets):\n", "| ranker | " + " | ".join(f"o{i}" for i in sorted(full.i.unique())) + " |", "|---|" + "---|" * full.i.nunique()]
for k in ("pop60", "rp3", "ease"):
    F = full[full.ranker == k].set_index("i").sort_index()
    A = d[(d.N == 1000) & (d.ranker == k) & d.set.str.startswith("hash")].pivot_table(index="set", columns="i", values="r").sort_index(axis=1)
    L.append(f"| {k} | " + " | ".join(f"{(F.r[i] - A[i].mean()) * 100:+.1f}" for i in F.index) + " |")
L.append("| targets | " + " | ".join(str(t) for t in full[full.ranker == 'pop60'].sort_values('i').targets) + " |")
# H22 depth
L += ["\n## H22: depth, the world sample's fans, 100-item minus 20-item pages, paired origin-level 95%\n",
      "| admissibility | ranker | 100-item | 20-item | difference [95%] | [97.5%] | ceiling 100 / 20 |", "|---|---|---|---|---|---|---|"]
for strict in (True, False):
    for k in ("pop60", "rp3", "ease"):
        a = d[(d.set == "ws100") & (d.strict == strict) & (d.ranker == k)].set_index("i").sort_index()
        b = d[(d.set == "ws20") & (d.strict == strict) & (d.ranker == k)].set_index("i").sort_index()
        if a.empty or b.empty:
            continue
        x = (a.r - b.r).values
        bb = x[rng.integers(0, len(x), (B, len(x)))].mean(1)
        L.append(f"| {'strict' if strict else 'non-strict'} | {k} | {a.r.mean() * 100:.2f} | {b.r.mean() * 100:.2f} | {f(x.mean(), *np.quantile(bb, [.025, .975]))} | "
                 f"[{np.quantile(bb, .0125) * 100:+.2f}, {np.quantile(bb, .9875) * 100:+.2f}] | {a.ceil.mean() * 100:.1f} / {b.ceil.mean() * 100:.1f} |")
txt = "\n".join(L); print(txt); open(os.path.join(OUT, "breadth2.md"), "w").write(txt + "\n")
