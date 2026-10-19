"""lists150 against pages-first (and both against shipped) with every pick valued by an observed page where one exists,
and otherwise by synthesis-r0's off-world design sample (design-r0.csv: frame = list buyers outside snapshot 184704 and
bg-round0's jobs, strata by current overlap 1 / 2-4 / 5+, pi logged), post-stratified by the pick's as-of overlap band.
Picks in neither (bg-round0 queued but unfetched, or graph fans without a page yet) fall back to the world sample's as-of
band mean, and that share is reported. Album, pre-ship origins, hits per 100 calls (target-page incidences, designval's
scale). Intervals: design fans resampled within strata, and origins resampled (origin-level, primary).

    SNAP=<exploration snapshot> ml/bin/py research/r1/crawl/offval.py
"""
import sys, pickle, csv, sqlite3, json
from collections import defaultdict, Counter
sys.path.insert(0, "/work/research/r1/crawl")
from common import *

PINNED = "/work/data/snapshots/crawl-20261017T184704.db"
BANDS = [(0, 0, "0"), (1, 1, "1"), (2, 4, "2-4"), (5, 9, "5-9"), (10, 10**9, "10+")]
band = lambda s: next(n for lo, hi, n in BANDS if lo <= s <= hi)
S = setup("album")
W, cases = S["W"], S["cases"]
to = ek.unit_of(W, "album")
pre = [i for i, c in enumerate(cases) if c.tag == "pre"]
have = set(S["pe"].fan.unique())
design = [r for r in csv.DictReader(open("/work/research/r0/synthesis/design-r0.csv")) if r["stratum"].startswith("offworld-")]
dstr = {int(r["id"]): r["stratum"].replace("offworld-overlap-", "") for r in design}
world_s = requester_fans(PINNED, "round0-pages100") - {W.person}
c0 = sqlite3.connect(f"file:{PINNED}?mode=ro", uri=True)
fetched0 = {int(json.loads(p)["fan_id"]) for (p,) in c0.execute("select params from responses where endpoint='collection_items' and outcome='ok'")}
bg = {int(json.loads(p)["fan_id"]) for (p,) in c0.execute("select params from jobs where requester='bg-round0'")}
mine = set(W.owned) | set(W.wished)
le_all = W.edges[(W.edges.src == "list") & W.edges.key.isin(mine)]
cur = le_all.fan.value_counts()
cur_stratum = lambda f: "1" if cur.get(f, 0) <= 1 else "2-4" if cur.get(f, 0) <= 4 else "5+"
in_frame = lambda f: f not in fetched0 and f not in bg

# y and as-of overlap per origin
Y, ST = [], []
for c in cases:
    tg = set(c.targets)
    pe = S["pe"][S["pe"].t < c.origin]
    pe = pe.assign(e=pe.key.map(to))
    Y.append(pe[pe.e.isin(tg)].drop_duplicates(["fan", "e"]).groupby("fan").size().to_dict())
    had = {k for k, t in W.owned.items() if t < c.origin}
    m = S["lists_e"][S["lists_e"].key.isin(had) & (S["lists_e"].t < c.origin)]
    ST.append(m.fan.value_counts().to_dict())
sampled = sorted(f for f in dstr if f in have)
wsamp = sorted(world_s & have)
print(f"design fans with a page {len(sampled)} of {len(dstr)}; world sample {len(wsamp)}; pages held {len(have)}", flush=True)

res = pickle.load(open(PKL, "rb"))
BOOT = 2000
rng = np.random.default_rng(0)
# bootstrap multiplicities for the design fans (within stratum) and the world sample
grp = defaultdict(list)
for j, f in enumerate(sampled):
    grp[dstr[f]].append(j)
M = np.ones((BOOT + 1, len(sampled)))
Mw = np.ones((BOOT + 1, len(wsamp)))
for k in range(1, BOOT + 1):
    for h, js in grp.items():
        M[k, js] = np.bincount(rng.integers(0, len(js), len(js)), minlength=len(js))
    Mw[k] = np.bincount(rng.integers(0, len(wsamp), len(wsamp)), minlength=len(wsamp))


def cell_means(i):
    """(stratum, as-of band) and stratum means of y over the design sample per draw; world-sample band means per draw."""
    y = np.array([Y[i].get(f, 0) for f in sampled], float)
    yb = np.array([Y[i].get(f, 0) for f in wsamp], float)
    out = {}
    for h, js in grp.items():
        js = np.array(js)
        out[(h, None)] = (M[:, js] @ y[js]) / M[:, js].sum(1)
        bj = np.array([band(ST[i].get(sampled[j], 0)) for j in js])
        for b in set(bj):
            sel = js[bj == b]
            if len(sel) >= 3:
                out[(h, b)] = (M[:, sel] @ y[sel]) / np.maximum(M[:, sel].sum(1), 1e-9)
    bw = np.array([band(ST[i].get(f, 0)) for f in wsamp])
    for b in set(bw):
        sel = np.flatnonzero(bw == b)
        out[("world", b)] = (Mw[:, sel] @ yb[sel]) / np.maximum(Mw[:, sel].sum(1), 1e-9)
    out[("world", None)] = (Mw @ yb) / Mw.sum(1)
    return out


CM = {i: cell_means(i) for i in pre}
V = defaultdict(lambda: np.zeros(BOOT + 1))
share = defaultdict(Counter)
nseeds = Counter((r, i) for r, s, i, _ in res)
for rule, seed, i, by in res:
    if i not in pre:
        continue
    for b, (nl, P) in by.items():
        v = np.zeros(BOOT + 1)
        for f in P:
            if f in have:
                v += Y[i].get(f, 0); share[(rule, b)]["exact"] += 1
            elif in_frame(f):
                h = cur_stratum(f)
                v += CM[i].get((h, band(ST[i].get(f, 0))), CM[i][(h, None)]); share[(rule, b)]["design"] += 1
            else:
                v += CM[i].get(("world", band(ST[i].get(f, 0))), CM[i][("world", None)]); share[(rule, b)]["world-fallback"] += 1
        V[(rule, i, b)] += v / nseeds[(rule, i)]
L = ["## lists150 vs pages-first with off-world picks valued by sampled fans (album, pre-ship, hits per 100 calls)\n",
     f"Exploration snapshot {os.path.basename(SNAP)}; design fans with a page {len(sampled)} of {len(dstr)}.\n",
     "| rule | budget | hits per 100 calls (sum over pre-ship origins) | picks valued exact / design / world fallback |", "|---|---|---|---|"]
for r in ("shipped", "pages-first", "lists150"):
    for b in (500, 1000, 2000):
        t = sum(V[(r, i, b)] for i in pre) / b * 100
        sh = share[(r, b)]; n = sum(sh.values())
        L.append(f"| {r} | {b} | {t[0]:.1f} [{np.percentile(t[1:], 2.5):.1f}, {np.percentile(t[1:], 97.5):.1f}] | {sh['exact'] / n:.0%} / {sh['design'] / n:.0%} / {sh['world-fallback'] / n:.0%} |")
L += ["\n| difference | budget | estimate | 95% (design fans) | 95% (design fans and origins, primary) |", "|---|---|---|---|---|"]
oi = np.array(pre)
draws = oi[np.random.default_rng(1).integers(0, len(oi), (BOOT, len(oi)))]
for a, z in (("lists150", "pages-first"), ("lists150", "shipped"), ("pages-first", "shipped")):
    for b in (500, 1000, 2000):
        per = {i: V[(a, i, b)] - V[(z, i, b)] for i in pre}
        d = sum(per.values()) / b * 100
        d2 = np.array([sum(per[i][k + 1] for i in draws[k]) for k in range(BOOT)]) / b * 100
        L.append(f"| {a} - {z} | {b} | {d[0]:+.1f} | [{np.percentile(d[1:], 2.5):+.1f}, {np.percentile(d[1:], 97.5):+.1f}] | [{np.percentile(d2, 2.5):+.1f}, {np.percentile(d2, 97.5):+.1f}] |")
txt = "\n".join(L); print(txt); open(os.path.join(OUT, "offval.md"), "w").write(txt + "\n")
