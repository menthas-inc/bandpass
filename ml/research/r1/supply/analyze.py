"""Tables for prereg S1-S3 and transfer, from supply.py's rows.  ml/bin/py research/r1/supply/analyze.py [dir]"""
import sys, json; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np, pandas as pd
from lib import evalkit as ek
from supply import origin_level, GRID, PRIMARY, cfg_name, D

d = sys.argv[1] if len(sys.argv) > 1 else D
R = pd.read_parquet(d + "rows_album.parquet")
C = pd.DataFrame(json.load(open(d + "ceilings.json")))
pre = R[R.tag == "pre"]
g = lambda n, r=pre: r[r.ranker == n]
f = lambda t: f"{100*t[0]:+.2f} [{100*t[1]:+.2f}, {100*t[2]:+.2f}]"

print("## S1 ceiling (album, macro over origins)\n")
print(C.to_string(index=False))
cp = C[C.tag == "pre"]
print(f"\npre-ship: in G {100*cp.inG.mean():.1f}, in G' {100*cp.inGx.mean():.1f}, gain {100*(cp.inGx - cp.inG).mean():+.1f} points; "
      f"in D_T {100*cp.inD.mean():.1f}; refresh (released in the window) {100*cp.refresh.mean():.1f}")
# origin-level interval of the ceiling gain
gain = (cp.inGx - cp.inG).values
b = np.random.default_rng(0).integers(0, len(gain), (10000, len(gain)))
if "inGF" in cp:
    gf = (cp.inGF - cp.inGx).values
    print(f"F1: with followed bands in G'' {100*cp.inGF.mean():.1f}, over G' {100*gf.mean():+.1f} [{100*np.quantile(gf[np.random.default_rng(1).integers(0, len(gf), (10000, len(gf)))].mean(1), .025):+.1f}, {100*np.quantile(gf[np.random.default_rng(1).integers(0, len(gf), (10000, len(gf)))].mean(1), .975):+.1f}]")
print(f"ceiling gain origin-level 95%: [{100*np.quantile(gain[b].mean(1), .025):+.1f}, {100*np.quantile(gain[b].mean(1), .975):+.1f}]")

print("\n## Rankers, pre-ship album (9 origins)\n")
names = ["S-mix", "S-first", cfg_name(*PRIMARY), "S-graph", "S-graph-mix"] + (["S+F", "S+F-mix"] if "S+F" in set(R.ranker) else []) + [ "pop|w=60", "pop|w=120", "pop|w=365", "ctl|own", "ctl|own-ext", "rp3|a=0.5,b=0.0", "ctl|S-shuffled"]
print("| ranker | R@20 | R@100 | AUC | ceiling |\n|---|---|---|---|---|")
for n in names:
    s = ek.summary(g(n), 1000)
    print(f"| {n} | {100*s['recall@20'][0]:.2f} | {100*s['recall@100'][0]:.2f} [{100*s['recall@100'][1]:.2f}, {100*s['recall@100'][2]:.2f}] | {100*s['auc'][0]:.1f} | {100*s['ceiling'][0]:.1f} |")

print("\n## S2 decision: R@100 differences (origin-level primary; evalkit paired beside)\n")
for a in ("S-mix", "S-first", cfg_name(*PRIMARY)):
    for bb in ("pop|w=60", "ctl|own", "ctl|own-ext", "rp3|a=0.5,b=0.0", "S-graph-mix"):
        print(f"- {a} - {bb}: {f(origin_level(g(a), g(bb)))}   evalkit {f(ek.paired(g(a), g(bb), 'recall@100'))}")
if "S+F-mix" in set(pre.ranker):
    for a, bb in (("S+F-mix", "S-mix"), ("S+F-mix", "pop|w=60"), ("S+F", cfg_name(*PRIMARY))):
        print(f"- {a} - {bb}: {f(origin_level(g(a), g(bb)))}   evalkit {f(ek.paired(g(a), g(bb), 'recall@100'))}")
print(f"- S-mix - pop|w=60, R@20: {f(origin_level(g('S-mix'), g('pop|w=60'), 'recall@20'))}")
print(f"- chance: {cfg_name(*PRIMARY)} - ctl|S-shuffled: {f(origin_level(g(cfg_name(*PRIMARY)), g('ctl|S-shuffled')))}")

print("\n## S3 splits (micro over pre-ship targets: R@100 within the full list)\n")
for lab, m in (("cold at T", pre.cold), ("in G at T", ~pre.cold), ("owned band", pre.own_band), ("new band", ~pre.own_band)):
    sub = pre[m]
    line = []
    for n in ("S-mix", "S-first", cfg_name(*PRIMARY), "S-graph", "S-graph-mix", "pop|w=60", "ctl|own-ext"):
        k = sub[sub.ranker == n]["rank"].astype(float).fillna(np.inf).values
        line.append(f"{n} {100*(k < 100).mean():.1f}")
    s0 = sub[sub.ranker == "S-mix"]
    print(f"- {lab}: {len(s0)} targets ({100*len(s0)/len(g('S-mix')):.0f}%), in D_T {100*s0.in_D.mean():.0f}%, in G' {100*s0.in_universe.mean():.0f}% | " + ", ".join(line))

print("\n## Post-ship (one origin)\n")
post = R[R.tag == "post"]
for n in names:
    s = ek.summary(g(n, post), 200)
    print(f"- {n}: R@100 {100*s['recall@100'][0]:.2f}, ceiling {100*s['ceiling'][0]:.1f}")

print("\n## Grid (pure S, person pre-ship R@100) and transfer to the fan analogue\n")
grid = {cfg_name(*c): g(cfg_name(*c)) for c in GRID}
for n, r in grid.items():
    print(f"- {n}: {100*ek.summary(r, 200)['recall@100'][0]:.2f}")
try:
    F = pd.read_parquet(D + "rows_fan.parquet")
    fan = {n: F[F.ranker == n] for n in grid}
    print("Kendall tau (R@100), fan analogue vs person:", f(ek.kendall_boot(fan, grid, "recall@100", 300)))
except FileNotFoundError:
    print("no fan rows")
