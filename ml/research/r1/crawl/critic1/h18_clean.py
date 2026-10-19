"""Critic 1: H18 with a design-consistent shared arm. The 800 off-world pages were stratified by CURRENT overlap (which
counts the person's later purchases), so among fans with the same as-of s_T, those from the 5+ stratum (pi 0.030) are
2.7x over-sampled against the 2-4 stratum (pi 0.011), and they are there because they bought something the person
bought later. H18's shared arm breaks s_T ties by md5 hash, i.e. over the sample as drawn. Here ties within an s_T
level are broken by a 1/pi-weighted draw (Efraimidis-Spirakis), 20 draws, so the arm is the population's top N by
s_T, not the sample's. Also reports the share of each shared arm that is 'future-boosted' (s_T < 5 but stratum 5+)."""
import sys, csv, hashlib
sys.path.insert(0, "/work/research/r1/crawl")
from common import *
S = setup("album")
W, cases = S["W"], S["cases"]
design = [r for r in csv.DictReader(open("/work/research/r0/synthesis/design-r0.csv")) if r["stratum"].startswith("offworld-")]
pi = {int(r["id"]): float(r["pi"]) for r in design}
st = {int(r["id"]): r["stratum"] for r in design}
have = set(S["pe"].fan.unique())
fans = sorted(f for f in pi if f in have); print("design fans with a page", len(fans), "snap", SNAP, flush=True)
hh = lambda f: hashlib.md5(f"r1-h18:{f}".encode()).hexdigest()
rows = []
for i, c in enumerate(cases):
    if c.tag != "pre": continue
    had = {k for k, t in W.owned.items() if t < c.origin}
    m = S["lists_e"][S["lists_e"].key.isin(had) & (S["lists_e"].t < c.origin)]
    sT = m.fan.value_counts()
    adm = [f for f in fans if f in sT.index]
    if len(adm) < 40: continue
    for N in (100, 200):
        n = min(N, len(adm) // 2)
        arms = {"shared_hash": [sorted(adm, key=lambda f: (-sT[f], hh(f)))[:n]]}
        rng = np.random.default_rng(7000 + 10 * i + N)
        arms["shared_pi"] = []
        w = np.array([1 / pi[f] for f in adm]); p = w / w.sum()
        arms["random"] = []
        for k in range(20):
            u = rng.random(len(adm)); key = u ** (1 / w)   # larger key first: weighted order with weights 1/pi
            arms["shared_pi"].append([adm[j] for j in sorted(range(len(adm)), key=lambda j: (-sT[adm[j]], -key[j]))[:n]])
            arms["random"].append(list(rng.choice(adm, n, replace=False, p=p)))
        for name, picks in arms.items():
            for pick in picks:
                G = graph(S, i, pick, list(had))
                rr = rank_rows(G, c, ("pop60",))["pop60"]
                boosted = np.mean([sT[f] < 5 and st[f] == "offworld-overlap-5+" for f in pick])
                rows.append((i, N, name, (rr["rank"].astype(float) < 100).mean(), rr.in_universe.mean(), boosted, np.mean([sT[f] for f in pick])))
    print("origin", i, flush=True)
d = pd.DataFrame(rows, columns=["i", "N", "arm", "r100", "ceil", "boosted", "sT"])
for k in ("r100", "ceil", "boosted", "sT"): d[k] = d[k].astype(float)
d.to_csv("/work/research/r1/crawl/critic1/h18_clean.csv", index=False)
g = d.groupby(["i", "N", "arm"]).mean().reset_index()
for N in (100, 200):
    s = g[g.N == N].pivot_table(index="i", columns="arm", values=["r100", "ceil", "boosted", "sT"])
    for a in ("shared_hash", "shared_pi"):
        print(f"N {N} {a} - random R@100 {fmt(*origin_boot(s['r100'][a] - s['r100']['random']))} ceiling {fmt(*origin_boot(s['ceil'][a] - s['ceil']['random']))} "
              f"boosted share {s['boosted'][a].mean():.2f} (random {s['boosted']['random'].mean():.2f}) mean sT {s['sT'][a].mean():.2f}")
d.to_csv("/work/research/r1/crawl/critic1/h18_clean.csv", index=False)
