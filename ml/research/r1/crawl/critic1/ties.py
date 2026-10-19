"""Critic 1: how many breadth hits at N=5,000 (strict) are ties broken by entity index? For each hit: its pop60 count,
how many candidates score strictly higher, how many tie with it, and the hit probability under a random tie-break."""
import sys
sys.path.insert(0, "/work/research/r1/crawl")
from common import *
from lib.bpdata import load_export
S = setup("album"); W = S["W"]
print("min_shared", W.min_shared)
x = load_export()
graph_fans = sorted(set(x.edges.fan_id.astype(int)) - {W.person})
ws = requester_fans("/work/data/snapshots/crawl-20261017T184704.db", "round0-pages100") - {W.person}
p20 = x.edges[~x.edges.fan_id.isin(ws)]
p20 = pd.DataFrame({"fan": p20.fan_id.astype(int).values, "key": p20.key.values, "t": [ek._month_end(m) if m == m and m else 0 for m in p20.month], "src": "p20"})
pages = pd.concat([S["pe"][S["pe"].fan.isin(ws)], p20])
le = S["lists_e"]
NS = (1000, 5000)
res = []
for seed in range(3):
    order = sorted(graph_fans, key=lambda f: __import__("hashlib").md5(f"r1-breadth{seed}:{f}".encode()).hexdigest())
    for N in NS:
        pick = set(order[:N])
        e = pd.concat([pages[pages.fan.isin(pick)], le[le.fan.isin(pick)]])
        for i, c in enumerate(S["cases"]):
            if c.tag != "pre": continue
            G = ek.as_of(W, c.origin, "album", e, strict=True)
            if not G.ents: res.append((seed, N, i, 0.0, 0.0, 0)); continue
            H = G.hist([c.history])
            s = np.asarray(RANKERS["pop60"](G, H)[0], float).copy(); s[H[0].indices] = -np.inf
            exp_hits, idx_hits = 0.0, 0
            for t in c.targets:
                j = G.ent_index.get(t)
                if j is None or not np.isfinite(s[j]) or s[j] <= 0: continue
                above = int((s > s[j]).sum()); tie = int((s == s[j]).sum())
                # P(rank < 100) under a uniform tie-break among the `tie` equal scores
                slots = max(0, min(tie, 100 - above)); exp_hits += slots / tie
                idx_hits += above + int((s[:j] == s[j]).sum()) < 100
                if N == 5000 and seed == 0: print(f"origin {i} target {t} pop60 {s[j]:.0f} above {above} tie {tie} p_hit {slots / tie:.2f}")
            n = len(c.targets)
            res.append((seed, N, i, idx_hits / n, exp_hits / n, (s > 0).sum()))
d = pd.DataFrame(res, columns=["seed", "N", "i", "r100_index_ties", "r100_random_ties", "scored"])
m = d.groupby(["N", "i"]).mean(numeric_only=True)
print(m.round(4).to_string())
a, b = m.xs(1000), m.xs(5000)
for col in ("r100_index_ties", "r100_random_ties"):
    print(col, "1k", fmt(*origin_boot(a[col].values)), "5k", fmt(*origin_boot(b[col].values)), "5k-1k", fmt(*origin_boot((b[col] - a[col]).values)))
