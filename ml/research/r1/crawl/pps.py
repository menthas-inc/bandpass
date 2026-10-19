"""Exploratory: a known-probability page sample proportional to as-of overlap (PPS) against the deterministic shared
order and uniform, on the 800 fresh off-world design pages (H18's population and protocol), pop60 R@100. If PPS keeps
most of the shared order's value, the background crawler can log a real inclusion probability for every page at little
cost. 20 draws per arm.

    SNAP=<exploration snapshot> ml/bin/py research/r1/crawl/pps.py
"""
import sys, csv, hashlib
sys.path.insert(0, "/work/research/r1/crawl")
from common import *

S = setup("album"); W, cases = S["W"], S["cases"]
design = [r for r in csv.DictReader(open("/work/research/r0/synthesis/design-r0.csv")) if r["stratum"].startswith("offworld-")]
pi = {int(r["id"]): float(r["pi"]) for r in design}
have = set(S["pe"].fan.unique())
fans = sorted(f for f in pi if f in have)
hh = lambda f: hashlib.md5(f"r1-h18:{f}".encode()).hexdigest()
rows = []
for i, c in enumerate(cases):
    if c.tag != "pre":
        continue
    had = {k for k, t in W.owned.items() if t < c.origin}
    m = S["lists_e"][S["lists_e"].key.isin(had) & (S["lists_e"].t < c.origin)]
    sT = m.fan.value_counts()
    adm = [f for f in fans if f in sT.index]
    n = min(200, len(adm) // 2)
    rng = np.random.default_rng(7 + i)
    arms = {"shared": [sorted(adm, key=lambda f: (-sT[f], hh(f)))[:n]]}
    for name, w in (("random", np.array([1 / pi[f] for f in adm])), ("pps", np.array([sT[f] / pi[f] for f in adm])), ("pps2", np.array([sT[f] ** 2 / pi[f] for f in adm]))):
        arms[name] = [list(rng.choice(adm, n, replace=False, p=w / w.sum())) for _ in range(20)]
    for name, picks in arms.items():
        for pick in picks:
            G = graph(S, i, pick, list(had))
            rr = rank_rows(G, c, ("pop60",))["pop60"]
            rows.append((i, name, float((rr["rank"].astype(float) < 100).mean()), float(rr.in_universe.mean()), float(np.mean([sT[f] for f in pick]))))
    print("origin", i, flush=True)
d = pd.DataFrame(rows, columns=["i", "arm", "r100", "ceil", "mean_sT"]).groupby(["i", "arm"]).mean().reset_index()
s = d.pivot_table(index="i", columns="arm", values=["r100", "ceil", "mean_sT"])
L = ["## PPS against shared and uniform (N = 200, fresh off-world pages, pop60, album, pre-ship; exploratory)\n", "| arm | R@100 | ceiling | mean s_T | arm - random R@100 | arm - shared R@100 |", "|---|---|---|---|---|---|"]
for a in ("random", "pps", "pps2", "shared"):
    L.append(f"| {a} | {s['r100'][a].mean() * 100:.2f} | {s['ceil'][a].mean() * 100:.1f} | {s['mean_sT'][a].mean():.1f} | {fmt(*origin_boot(s['r100'][a] - s['r100']['random']))} | {fmt(*origin_boot(s['r100'][a] - s['r100']['shared']))} |")
txt = "\n".join(L); print(txt); open(os.path.join(OUT, "pps.md"), "w").write(txt + "\n")
