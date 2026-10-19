"""Value of one page call, by how the fan was found: does a fan's overlap with the person predict that their page holds the person's
future purchases? Groups: world fans (round0-pages100: a hash-random 1,000 of the overlap crawl's 5,000), off-world buyers (uniform over
the person's list buyers the crawl never fetched), out-of-ego fans (random buyers of random discover releases). All 100-item pages.

Per page and per origin T: hits = the person's targets in (T, T+90d] that sit on the page with a purchase month before T's month.
ml/bin/py research/r0/replay/pagevalue.py   (SNAP=<snapshot path> optional)
"""
from __future__ import annotations
import csv, os, sys
sys.path.insert(0, "/work"); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd
import sim, snapworld, run
from lib.bpdata import snapshot, load_export

OUT = run.OUT
rng = np.random.default_rng(0)


def main():
    conn = snapshot(os.environ.get("SNAP"))
    x = load_export()
    W = snapworld.world_from_snapshot(os.environ.get("SNAP"), 100, x)
    mine = snapworld.first_pages(conn, "r0-replay")
    design = {}
    for name in ("offworld-design.csv", "ego-out-design.csv"):
        p = os.path.join(OUT, name)
        if os.path.exists(p):
            for r in csv.DictReader(open(p)):
                design[int(r["fan_id"])] = ("offworld-s" + ("1" if int(r["shared"]) == 1 else "2" if int(r["shared"]) == 2 else "3+")) if "shared" in r else "out-of-ego"
    pages = {f: ("world", p) for f, p in W.pages.items()}
    for f, its in mine.items():
        if f in design and f not in pages:
            pages[f] = (design[f], [(f"{i['tralbum_type']}{i['tralbum_id']}", sim.month_of(snapworld.ts(i["purchased"])) if i.get("purchased") else 0) for i in its])
    cases = sim.person_cases(W, run.origins(), ship_ms=run.SHIP_MS, min_targets=5)
    owned = {W.fold(k) for k, _ in W.owned}
    # shared lists counted as of the earliest origin only (a list of a later purchase would leak the target into the predictor)
    t0 = min(T for T, _, _ in cases)
    bought = dict(W.owned)
    shared = {}
    for key, lst in W.lists.items():
        if bought.get(key, 1e18) < t0:
            for f, mod in lst:
                if mod is None or mod < t0:
                    shared[f] = shared.get(f, 0) + 1
    rows = []
    for f, (grp, p) in pages.items():
        ents = [(W.fold(k), m) for k, m in p]
        row = {"fan_id": f, "group": grp, "items": len(ents), "shared_lists": shared.get(f, 0),
               "own_share": sum(e in owned for e, _ in ents) / max(1, len(ents))}
        hits = post = 0
        for T, _, c in cases:
            mT, tg = sim.month_of(T), set(c.targets)
            n = len({e for e, m in ents if m < mT and e in tg})
            if T >= run.SHIP_MS:
                post += n
            else:
                hits += n
        row["hits_pre"], row["hits_post"] = hits, post
        rows.append(row)
    d = pd.DataFrame(rows)
    d.to_csv(os.path.join(OUT, "pagevalue.csv"), index=False)
    n_pre = sum(len(c.targets) for T, _, c in cases if T < run.SHIP_MS)
    n_post = sum(len(c.targets) for T, _, c in cases if T >= run.SHIP_MS)
    print(f"targets: pre-ship {n_pre} over {sum(T < run.SHIP_MS for T, _, _ in cases)} origins, post-ship {n_post}")
    print("| group | pages | median shared lists | own items on page | pre-ship hits per 100 pages | post-ship hits per 100 pages | pages with any hit |")
    print("|---|---|---|---|---|---|---|")
    for g, x in d.groupby("group"):
        cell = []
        for m in ("hits_pre", "hits_post"):
            v = x[m].to_numpy()
            bs = [v[rng.integers(0, len(v), len(v))].mean() for _ in range(2000)]
            cell.append(f"{v.mean()*100:.1f} [{np.percentile(bs, 2.5)*100:.1f}, {np.percentile(bs, 97.5)*100:.1f}]")
        print(f"| {g} | {len(x)} | {x.shared_lists.median():.0f} | {x.own_share.mean()*100:.1f}% | {cell[0]} | {cell[1]} | {((x.hits_pre + x.hits_post) > 0).mean()*100:.1f}% |")
    w = d[d.group == "world"]
    if len(w) > 20:
        from scipy.stats import spearmanr
        print("world fans: Spearman(shared lists, hits pre+post) =", round(spearmanr(w.shared_lists, w.hits_pre + w.hits_post).statistic, 3))
        w = w.assign(q=pd.qcut(w.shared_lists.rank(method="first"), 4, labels=["q1", "q2", "q3", "q4"]))
        print(w.groupby("q").agg(shared=("shared_lists", "median"), hits=("hits_pre", "mean"), post=("hits_post", "mean"), n=("fan_id", "size")).to_string())


if __name__ == "__main__" and not os.environ.get("DOSE"):
    main()


def dose_response():
    """Leak-free: per (fan, origin T), the fan's overlap counted only from lists of items the person bought before T with
    memberships dated before T, against the person's targets of that origin on the fan's page before T. Pooled over the
    world's 1,000 pages and the 200 off-world pages (both 100 items)."""
    conn = snapshot(os.environ.get("SNAP"))
    x = load_export()
    W = snapworld.world_from_snapshot(os.environ.get("SNAP"), 100, x)
    mine = snapworld.first_pages(conn, "r0-replay")
    off = {int(r["fan_id"]) for r in csv.DictReader(open(os.path.join(OUT, "offworld-design.csv")))}
    pages = dict(W.pages)
    for f, its in mine.items():
        if f in off:
            pages[f] = [(f"{i['tralbum_type']}{i['tralbum_id']}", sim.month_of(snapworld.ts(i["purchased"])) if i.get("purchased") else 0) for i in its]
    bought = dict(W.owned)
    cases = sim.person_cases(W, run.origins(), ship_ms=run.SHIP_MS, min_targets=5)
    rows = []
    for T, _, c in cases:
        mT, tg = sim.month_of(T), set(c.targets)
        s = {}
        for key, lst in W.lists.items():
            if bought.get(key, 1e18) < T:
                for f, mod in lst:
                    if f in pages and (mod is None or mod < T):
                        s[f] = s.get(f, 0) + 1
        for f, p in pages.items():
            ents = {W.fold(k) for k, m in p if m < mT}
            rows.append({"fan_id": f, "T": T, "post": T >= run.SHIP_MS, "world": f not in off, "s_T": s.get(f, 0), "hits": len(ents & tg), "n_targets": len(tg), "items_before": len(ents)})
    d = pd.DataFrame(rows)
    d.to_csv(os.path.join(OUT, "pagevalue-dose.csv.gz"), index=False)
    d["band"] = pd.cut(d.s_T, [-1, 0, 1, 2, 4, 9, 1000], labels=["0", "1", "2", "3-4", "5-9", "10+"])
    print("\nAs-of overlap s_T vs the person's targets of origin T on the page before T (per 100 fan-origins, 95% bootstrap over fans)")
    print("| s_T | fan-origins | world share | items before T (mean) | hits per 100 | hits per 1,000 items before T |")
    print("|---|---|---|---|---|---|")
    for b, g in d.groupby("band", observed=True):
        fans = g.fan_id.unique()
        per = g.groupby("fan_id").hits.sum()
        bs = []
        for _ in range(1000):
            pick = rng.choice(fans, len(fans))
            sub = g.set_index("fan_id").loc[pick]
            bs.append(sub.hits.mean())
        print(f"| {b} | {len(g)} | {g.world.mean()*100:.0f}% | {g.items_before.mean():.1f} | {g.hits.mean()*100:.1f} [{np.percentile(bs,2.5)*100:.1f}, {np.percentile(bs,97.5)*100:.1f}] | {g.hits.sum()/max(1,g.items_before.sum())*1000:.2f} |")


if __name__ == "__main__" and os.environ.get("DOSE"):
    dose_response()
