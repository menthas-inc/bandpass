"""E7: the two limits on synthesis-r1's data, read on an exploration snapshot. 0 calls.

    ml/bin/py research/r2/crawl-clean/e7_limits.py depth --snap=crawl-....db
    ml/bin/py research/r2/crawl-clean/e7_limits.py lists --snap=crawl-....db
"""
import os, sys, csv, json, sqlite3
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from clean import *
from world import OUT, EXPLORE
import multiprocessing as mp
from concurrent.futures import ProcessPoolExecutor

SNAP = f"/work/data/snapshots/{EXPLORE}"
X = ctx(); W = X["W"]
NAMED = open(os.path.join(OUT, "e3-named.txt")).read().strip()
RK = list(dict.fromkeys([NAMED, "popall", "rp3|a=0.5,b=0.0"]))


def page2_keys():
    db = sqlite3.connect(f"file:{SNAP}?mode=ro", uri=True)
    ids = {int(r["id"]) for r in csv.DictReader(open("/work/research/r1/synthesis/design-r1.csv")) if r["part"] == "world-page2"}
    out = {}
    q = ("select r.params, r.body from jobs j join responses r on r.id = j.response_id where j.requester = 'synthesis-r1' "
         "and r.endpoint = 'collection_items' and r.outcome = 'ok'")
    for p, b in db.execute(q):
        p = json.loads(p)
        if "older_than_token" in p and int(p["fan_id"]) in ids:
            out.setdefault(int(p["fan_id"]), set()).update(f"{it['tralbum_type']}{it['tralbum_id']}" for it in json.loads(b).get("items") or [])
    return out


P2 = page2_keys() if "depth" in sys.argv else {}


def depth_job(a):
    kind, ci = a
    c = X[kind][ci]
    s = s_T(c.origin)
    fans = admissible_fans(c.origin, X["S"], s)
    rows = []
    for arm in ("p1", "p12"):
        parts = []
        for f in fans:
            if f in X["pe_by"]:
                g = X["pe_by"][f]
                if arm == "p1" and f in P2:
                    g = g[~g.key.isin(P2[f])]
                parts.append(g)
            if f in X["le_by"]:
                parts.append(X["le_by"][f])
        G = ek.as_of(W, c.origin, "album", pd.concat(parts))
        n2 = sum(1 for f in fans if f in P2)
        for nm, rr in score(G, [c], RK).items():
            rows.append((kind, ci, c.tag, arm, nm, int((rr["rank"].astype(float) < 100).sum()), len(rr), float(rr.in_universe.mean()), n2, len(fans)))
    return rows


def depth():
    print("page-2 fans", len(P2), "items", sum(map(len, P2.values())), flush=True)
    jobs = [(k, i) for k in ("cart", "quarter") for i in range(len(X[k]))]
    rows = []
    with ProcessPoolExecutor(3, mp_context=mp.get_context("fork")) as ex:
        for r in ex.map(depth_job, jobs):
            rows += r
    pd.DataFrame(rows, columns=["kind", "ci", "tag", "arm", "ranker", "hits", "targets", "ceil", "n_p2", "fans"]).to_csv(os.path.join(OUT, "e7-depth.csv"), index=False)


def lists():
    """The 73 capped lists read to the end: buyers past 1,000, and the census entrants (current shared crossing 5) they
    make, per extra list call."""
    db = sqlite3.connect(f"file:{SNAP}?mode=ro", uri=True)
    ids = [r["id"] for r in csv.DictReader(open("/work/research/r1/synthesis/design-r1.csv")) if r["part"] == "list-whole"]
    mine = {int(k[1:]) for k in W.owned} | {int(k[1:]) for k in W.wished}
    pairs_all, pairs_cap, calls, extra_by_list = set(), set(), 0, {}
    q = "select params, body, fetched_at from responses where endpoint='collectors' and outcome='ok'"
    per_list = {}
    for p, b, at in db.execute(q):
        p = json.loads(p)
        if p["tralbum_id"] not in mine:
            continue
        body = json.loads(b)
        th = body.get("thumbs") or body.get("results") or []
        key = (p["tralbum_type"], p["tralbum_id"])
        per_list.setdefault(key, {})[p.get("token") or ""] = [int(t["fan_id"]) for t in th if t.get("fan_id")]
    whole = {k for k in per_list if f"{k[0]}{k[1]}" in set(ids) or str(k[1]) in set(ids)}
    first = {}
    for k, pages in per_list.items():
        allf = [f for v in pages.values() for f in v]
        for f in set(allf):
            pairs_all.add((f, k))
        if k in whole:
            # the newest 1,000: the two first pages (no token, then the first token page as round0 fetched them)
            ordered = sorted(pages.items(), key=lambda kv: (kv[0] != "", -int(kv[0].split(":")[1]) if kv[0] else 0))   # newest page first: a token carries its page's cursor time
            cap = [f for _, v in ordered[:2] for f in v]
            extra_by_list[k] = (len(set(allf) - set(cap)), max(0, len(pages) - 2))
            for f in set(cap):
                pairs_cap.add((f, k))
        else:
            for f in set(allf):
                pairs_cap.add((f, k))
    sh = lambda P: pd.Series([f for f, _ in P]).value_counts()
    sa, sc = sh(pairs_all), sh(pairs_cap)
    sc = sc.reindex(sa.index, fill_value=0)
    newfans = int((sc == 0).sum()); entrants = int(((sa >= 5) & (sc < 5)).sum())
    ncalls = sum(c for _, c in extra_by_list.values())
    L = [f"whole lists read: {len(extra_by_list)} of {len(ids)}; extra list calls {ncalls}; buyers past the cap {sum(n for n, _ in extra_by_list.values())}",
         f"new buyers (on no other list) {newfans}; census entrants (shared crosses 5) {entrants}; per extra call {entrants / max(1, ncalls):.2f}",
         f"shared up for {int((sa > sc).sum())} fans; of them already in the census {int(((sa > sc) & (sc >= 5)).sum())}"]
    print("\n".join(L))
    open(os.path.join(OUT, "e7-lists.md"), "w").write("\n".join(L) + "\n")


if __name__ == "__main__":
    {"depth": depth, "lists": lists}[sys.argv[1]]()
