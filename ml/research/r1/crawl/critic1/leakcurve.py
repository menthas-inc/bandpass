"""Critic 1: is curve.py's shared-held +3.46 at N=500 a selection leak, or high-overlap composition? Arms per origin:
  shared_held   curve.py's arm: top 500 by s_T among held pages (includes substitutes bg-round0 held by current overlap)
  pop_top_held  only fans in the POPULATION's top 500 by s_T that are held (drops the substitutes)
  ws_top        the world sample's top n by s_T where n = len(pop_top_held) (shared-ws at that size)
  random        n uniform from the world sample (10 draws)
pop60 R@100, album, pinned snapshot, non-strict as in curve.py."""
import sys, hashlib
sys.path.insert(0, "/work/research/r1/crawl")
from common import *
S = setup("album"); W, cases = S["W"], S["cases"]
have = set(S["pe"].fan.unique()) - {W.person}
ws = sorted((requester_fans("/work/data/snapshots/crawl-20261017T184704.db", "round0-pages100") - {W.person}) & have)
hh = lambda f: hashlib.md5(f"r1-curve:{f}".encode()).hexdigest()
rows = []
for i, c in enumerate(cases):
    if c.tag != "pre": continue
    had = {k for k, t in W.owned.items() if t < c.origin}
    m = S["lists_e"][S["lists_e"].key.isin(had) & (S["lists_e"].t < c.origin)]
    sT = m.fan.value_counts()
    held = sorted([f for f in sT.index if f in have], key=lambda f: (-sT[f], hh(f)))
    top = set(sT.sort_values(ascending=False).index[:500])
    pth = [f for f in held if f in top]; n = len(pth)
    wsa = [f for f in ws if f in sT.index]
    arms = {"shared_held": [held[:500]], "pop_top_held": [pth], "ws_top": [sorted(wsa, key=lambda f: (-sT[f], hh(f)))[:n]]}
    rng = np.random.default_rng(i)
    arms["random"] = [list(rng.choice(wsa, min(n, len(wsa)), replace=False)) for _ in range(10)]
    for a, picks in arms.items():
        for pick in picks:
            G = graph(S, i, pick, list(had))
            rr = rank_rows(G, c, ("pop60",))["pop60"]
            rows.append((i, a, len(pick), float((rr["rank"].astype(float) < 100).mean()), float(rr.in_universe.mean()), float(np.mean([sT[f] for f in pick]))))
    print("origin", i, "n", n, "ws admissible", len(wsa), flush=True)
d = pd.DataFrame(rows, columns=["i", "arm", "n", "r100", "ceil", "sT"])
g = d.groupby(["i", "arm"])[["r100", "ceil", "sT", "n"]].mean().unstack("arm")
for a in ("shared_held", "pop_top_held", "ws_top"):
    print(f"{a} - random: R@100 {fmt(*origin_boot(g['r100'][a] - g['r100']['random']))}, ceiling {fmt(*origin_boot(g['ceil'][a] - g['ceil']['random']))}, mean sT {g['sT'][a].mean():.1f} vs {g['sT']['random'].mean():.1f}, n {g['n'][a].mean():.0f}")
print(f"shared_held - pop_top_held: {fmt(*origin_boot(g['r100']['shared_held'] - g['r100']['pop_top_held']))}")
d.to_csv("/work/research/r1/crawl/critic1/leakcurve.csv", index=False)
