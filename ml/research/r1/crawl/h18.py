"""H18 (prereg amendment 1): who is counted moves the person's popularity ranking. Fresh fans: synthesis-r0's 800
off-world design pages. Per pre-ship origin, among those admissible at T: top N by as-of shared count (and by newest
as-of membership) against N drawn with probability proportional to 1/pi (20 draws). pop60 R@100, album.

    SNAP=<exploration snapshot> ml/bin/py research/r1/crawl/h18.py
"""
import sys, csv, hashlib
sys.path.insert(0, "/work/research/r1/crawl")
from common import *

S = setup("album")
W, cases = S["W"], S["cases"]
design = [r for r in csv.DictReader(open("/work/research/r0/synthesis/design-r0.csv")) if r["stratum"].startswith("offworld-")]
pi = {int(r["id"]): float(r["pi"]) for r in design}
have = set(S["pe"].fan.unique())
fans = sorted(f for f in pi if f in have)
print(f"design fans with a page: {len(fans)} of {len(pi)}", flush=True)
hh = lambda f: hashlib.md5(f"r1-h18:{f}".encode()).hexdigest()
rows = []
for i, c in enumerate(cases):
    if c.tag != "pre":
        continue
    had = {k for k, t in W.owned.items() if t < c.origin}
    m = S["lists_e"][S["lists_e"].key.isin(had) & (S["lists_e"].t < c.origin)]
    sT = m.fan.value_counts()
    rec = m.groupby("fan").t.max()
    adm = [f for f in fans if f in sT.index]
    if len(adm) < 40:
        print("origin", i, "admissible", len(adm), "skipped"); continue
    for N in (100, 200):
        n = min(N, len(adm) // 2)
        arms = {"shared": sorted(adm, key=lambda f: (-sT[f], hh(f)))[:n], "recent": sorted(adm, key=lambda f: (-rec[f], hh(f)))[:n]}
        w = np.array([1 / pi[f] for f in adm]); w /= w.sum()
        rng = np.random.default_rng(1000 * i + N)
        for k in range(20):
            arms[f"random{k}"] = list(rng.choice(adm, n, replace=False, p=w))
        for name, pick in arms.items():
            G = graph(S, i, pick, list(had))
            rr = rank_rows(G, c, ("pop60",))["pop60"]
            rows.append((i, N, n, len(adm), name, int((rr["rank"].astype(float) < 100).sum()), int(rr.in_universe.sum()), len(c.targets),
                         float(np.mean([sT[f] for f in pick]))))
    print("origin", i, "admissible", len(adm), flush=True)
d = pd.DataFrame(rows, columns=["i", "N", "n", "adm", "arm", "hits100", "ceil", "ntg", "mean_sT"])
d.to_csv(os.path.join(OUT, "h18-rows.csv"), index=False)
d["r100"] = d.hits100 / d.ntg; d["c"] = d.ceil / d.ntg
d["kind"] = d.arm.where(~d.arm.str.startswith("random"), "random")
g = d.groupby(["i", "N", "kind"])[["r100", "c", "mean_sT"]].mean().reset_index()
L = [f"## H18 on {len(fans)} fresh off-world design pages ({os.path.basename(SNAP)}), pop60 R@100, album, pre-ship\n",
     "| N | arm | arm - random R@100 (origin-level 95%) | ceiling diff | random R@100 / ceiling | mean s_T arm / random | origins |", "|---|---|---|---|---|---|---|"]
for N in (100, 200):
    for a in ("shared", "recent"):
        s = g[g.N == N].pivot_table(index="i", columns="kind", values=["r100", "c", "mean_sT"])
        L.append(f"| {N} | {a} | {fmt(*origin_boot(s['r100'][a] - s['r100']['random']))} | {fmt(*origin_boot(s['c'][a] - s['c']['random']))} | "
                 f"{s['r100']['random'].mean() * 100:.2f} / {s['c']['random'].mean() * 100:.1f} | {s['mean_sT'][a].mean():.1f} / {s['mean_sT']['random'].mean():.1f} | {len(s)} |")
txt = "\n".join(L); print(txt); open(os.path.join(OUT, "h18.md"), "w").write(txt + "\n")
