"""H14, H15 (replay prereg amendment 4, as adopted in prereg.md) on the exact-pick world of an exploration snapshot.

Each rule's seed-0 picks at 2025-10-01, 2026-07-01 (pre-ship) and 2026-09-11 (post-ship), 500 and 1,000 calls; the graph is
exactly what it fetched (its pages, and its fetched lists' memberships of those fans), no weights. Album (pop60) and track
(pop120) primary; EASE^R and RP3beta secondary.

    SNAP=/work/data/snapshots/<exploration>.db ml/bin/py research/r1/crawl/h14.py
"""
import sys, pickle, time, json
sys.path.insert(0, "/work/research/r1/crawl")
from common import *

RULES = ("shipped", "pages-first", "lists150")
ORIG = (7, 8, 9)
t0 = time.time()
res = pickle.load(open(PKL, "rb"))
picks = {(r, i, b): by[b] for r, s, i, by in res if s == 0 and i in ORIG for b in (500, 1000)}
ORIG_MS = {7: ek.ms("2025-10-01"), 8: ek.ms("2026-07-01"), 9: ek.SHIP}
out, rows_keep, h15 = [], {}, []
for unit, prim in (("album", "pop60"), ("track", "pop120")):
    S = setup(unit)
    W = S["W"]
    have = set(S["pe"].fan.unique())
    # every key -> the unit (pages hold album_id) for y
    to = ek.unit_of(W, unit)
    pos = {c.origin: j for j, c in enumerate(S["cases"])}
    assert all(ORIG_MS[i] in pos for i in ORIG), "an exact-pick origin has no target at this unit"
    for (r, i, b), (nl, P) in picks.items():
        j = pos[ORIG_MS[i]]
        c = S["cases"][j]
        L = fetched_lists(r, 0, S["seeds"][j], nl)
        G = graph(S, j, P, L, unit)
        rk = rank_rows(G, c, (prim, "ease", "rp3"))
        tg = set(c.targets)
        pe = S["pe"][S["pe"].fan.isin(set(P)) & (S["pe"].t < c.origin)]
        inc = pe.assign(e=pe.key.map(to))
        inc = inc[inc.e.isin(tg)].drop_duplicates(["fan", "e"])
        for k, rr in rk.items():
            rows_keep[(unit, r, i, b, k)] = rr
            out.append((unit, r, i, c.tag, b, k, int((rr["rank"].astype(float) < 100).sum()), int(rr.in_universe.sum()), len(tg),
                        len(P), sum(f in have for f in P), len(inc)))
    print(unit, "done", round(time.time() - t0), flush=True)
d = pd.DataFrame(out, columns=["unit", "rule", "i", "tag", "b", "ranker", "hits100", "ceil", "ntg", "picks", "pages_held", "incidences"])
d.to_csv(os.path.join(OUT, "h14-rows.csv"), index=False)
pickle.dump(rows_keep, open(os.path.join(OUT, "h14-evalrows.pkl"), "wb"))

# Report
L = []
P_ = L.append
P_(f"## H14: exact-pick world ({os.path.basename(SNAP)}), seed 0\n")
P_("Picks with a page in the snapshot (private or failed picks spend the call and add nothing):\n")
cov = d[d.ranker.isin(["pop60", "pop120"])].groupby(["unit", "rule", "b"])[["picks", "pages_held"]].sum()
P_(cov.to_string() + "\n")
P_("| unit | ranker | rule | budget | R@100 2025-10 / 2026-07 / post | ceiling 2025-10 / 2026-07 / post | incidences pre |\n|---|---|---|---|---|---|---|")
for (u, k, r, b), g in d.groupby(["unit", "ranker", "rule", "b"]):
    g = g.set_index("i")
    P_(f"| {u} | {k} | {r} | {b} | " + " / ".join(f"{g.hits100[i] / g.ntg[i] * 100:.1f}" for i in ORIG) + " | " + " / ".join(f"{g.ceil[i] / g.ntg[i] * 100:.1f}" for i in ORIG) + f" | {g.incidences[[7, 8]].sum()} |")
P_("\nPaired, pre-ship (2 origins). evalkit.paired (origins then targets: optimistic, amendment 4's interval) and origin-level (2 origins: cannot decide).\n")
P_("| unit | ranker | difference | budget | evalkit 95% | origin-level 95% | ceiling (evalkit) |\n|---|---|---|---|---|---|---|")
for u, rks in (("album", ("pop60", "ease", "rp3")), ("track", ("pop120", "ease", "rp3"))):
    for k in rks:
        for a in ("lists150", "pages-first"):
            for b in (500, 1000):
                ra = pd.concat([rows_keep[(u, a, i, b, k)] for i in (7, 8)])
                rb = pd.concat([rows_keep[(u, "shipped", i, b, k)] for i in (7, 8)])
                e = ek.paired(ra, rb, "recall@100", boot=4000)
                ec = ek.paired(ra, rb, "ceiling", boot=4000)
                g = d[(d.unit == u) & (d.ranker == k) & (d.b == b) & d.i.isin([7, 8])]
                va = g[g.rule == a].set_index("i"); vb = g[g.rule == "shipped"].set_index("i")
                per = (va.hits100 / va.ntg - vb.hits100 / vb.ntg).values
                o = origin_boot(per)
                P_(f"| {u} | {k} | {a} - shipped | {b} | {fmt(*e)} | {fmt(*o)} | {fmt(*ec)} |")
# H15: exact pre-ship hits per call vs designval's prereg estimate and page-level interval (album only)
keys = [tuple(k) for k in json.load(open("/work/research/r0/replay/out/designval-album-keys.json"))]
V = np.load("/work/research/r0/replay/out/designval-album-boot.npy")
idx = {k: n for n, k in enumerate(keys)}
P_("\n## H15: exact vs design-estimated pre-ship hits per 100 calls at 1,000 calls (origins 2025-10 and 2026-07, album, incidences)\n")
P_("| difference | exact (seed 0) | design estimate (seed-averaged) [page-level 95%] | inside? |\n|---|---|---|---|")
g = d[(d.unit == "album") & (d.ranker == "pop60") & (d.b == 1000) & d.i.isin([7, 8])].groupby("rule").incidences.sum()
for a in ("lists150", "pages-first"):
    ex = (g[a] - g["shipped"]) / 1000 * 100
    dv = sum(V[idx[(a, i, 1000)]] - V[idx[("shipped", i, 1000)]] for i in (7, 8)) / 1000 * 100
    lo, hi = np.percentile(dv[1:], [2.5, 97.5])
    P_(f"| {a} - shipped | {ex:+.1f} | {dv[0]:+.1f} [{lo:+.1f}, {hi:+.1f}] | {'yes' if lo <= ex <= hi else 'NO'} |")
txt = "\n".join(L)
print(txt)
open(os.path.join(OUT, "h14.md"), "w").write(txt + "\n")
