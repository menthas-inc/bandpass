"""H17 (c), zero-call preview on the export's 300 cached discographies (band:<id>, newest 20 releases each): album targets
reachable per band_details call, and the person's R@100 of a minimal own-band ranker, against pages per call. The
synthesis-r0 band_details answers (901 owned bands, full discographies) replace this when they land.

    ml/bin/py research/r1/crawl/bandvoi.py
"""
import sys, glob, json
sys.path.insert(0, "/work/research/r1/crawl")
from common import *

W = ek.load_world(SNAP)
x = json.load(open(max(glob.glob("/work/data/exports/bandpass-export-*.json"), key=os.path.getmtime)))
disc = {int(k.split(":")[1]): v.get("releases", []) for k, v in x["storage"].items() if k.startswith("band:")}
to = ek.unit_of(W, "album")
tob = ek.unit_of(W, "band")
cases = [c for _, c in ek.person_cases(W, "album", edges=W.edges[W.edges.src == "list"].head(1))]


def rel_key(r):
    k = f"{r['type']}{r['itemId']}"
    return to(k) if r["type"] == "t" else k


L = ["## band_details per call (export's 300 cached discographies, newest 20 each), album, person\n",
     "| origin | targets | owned bands with a cached discography (calls) | targets in them, released before T | released before purchase | R@100 own-band ranker (before T) |",
     "|---|---|---|---|---|---|"]
per = []
for c in cases:
    T = c.origin
    own_b = pd.Series([tob(k) for k, t in W.owned.items() if t < T]).value_counts()   # band -> owned items before T
    calls = [b for b in disc if f"b{b}" in own_b.index]
    tg = set(c.targets)
    buy = {}
    for k, t in W.owned.items():
        if T <= t:
            buy.setdefault(to(k), t)
    cand, hit_T, hit_p = {}, set(), set()
    for b in calls:
        for r in disc[b]:
            e = rel_key(r)
            if e in c.history:
                continue
            if r.get("releasedAt") and r["releasedAt"] < T:
                cand[e] = (own_b[f"b{b}"], r["releasedAt"])   # minimal ranker: band affinity, then newest
                if e in tg:
                    hit_T.add(e)
            if e in tg and r.get("releasedAt") and r["releasedAt"] < buy.get(e, 0):
                hit_p.add(e)
    ranked = sorted(cand, key=lambda e: (-cand[e][0], -cand[e][1]))[:100]
    r100 = len(tg & set(ranked)) / len(tg)
    per.append((c.tag, len(calls), len(hit_T), len(hit_p), len(tg), r100))
    L.append(f"| {pd.Timestamp(T, unit='ms').date()} {c.tag} | {len(tg)} | {len(calls)} | {len(hit_T)} | {len(hit_p)} | {r100 * 100:.1f} |")
d = pd.DataFrame(per, columns=["tag", "calls", "hitT", "hitP", "ntg", "r100"])
pre = d[d.tag == "pre"]
v = (pre.hitT / pre.calls * 100).values
m = v[np.random.default_rng(0).integers(0, len(v), (10000, len(v)))].mean(1)
L.append(f"\nPre-ship: targets per 100 band_details calls (released before T) {v.mean():.2f} [{np.quantile(m, .025):.2f}, {np.quantile(m, .975):.2f}] "
         f"(origin-level); released before purchase {(pre.hitP / pre.calls * 100).mean():.2f}; reach ceiling {(pre.hitT / pre.ntg).mean() * 100:.1f}% "
         f"(before purchase {(pre.hitP / pre.ntg).mean() * 100:.1f}%); own-band ranker R@100 {pre.r100.mean() * 100:.2f}.")
L.append("Pages, for scale (order test, world sample, all admissible): 3.80 album targets per 100 pages.")
txt = "\n".join(L); print(txt); open(os.path.join(OUT, "bandvoi-export.md"), "w").write(txt + "\n")
