"""H17 (c) on synthesis-r0's band_details (every owned band's full discography with release dates). Per pre-ship origin:
calls = the bands the person owned an item of before T (one call each). Candidates = their releases dated before T, not
in the history. Against the same number of calls spent on random world-sample pages (pop60 on those pages and their
as-of list memberships), paired per origin. Album unit.

    SNAP=<snapshot with band_details> ml/bin/py research/r1/crawl/bandvoi2.py
"""
import sys, json, sqlite3, hashlib, datetime as dt
sys.path.insert(0, "/work/research/r1/crawl")
from common import *

S = setup("album"); W, cases = S["W"], S["cases"]
to, tob = ek.unit_of(W, "album"), ek.unit_of(W, "band")
FMT = "%d %b %Y %H:%M:%S GMT"
tms = lambda s: int(dt.datetime.strptime(s, FMT).replace(tzinfo=dt.timezone.utc).timestamp() * 1000)
conn = sqlite3.connect(f"file:{SNAP}?mode=ro", uri=True)
disc = {}
for p, b in conn.execute("select r.params, r.body from jobs j join responses r on r.id = j.response_id where r.endpoint = 'band_details' and r.outcome = 'ok' and j.requester = 'synthesis-r0'"):
    disc[int(json.loads(p)["band_id"])] = json.loads(b).get("discography") or []
ws = sorted(requester_fans("/work/data/snapshots/crawl-20261017T184704.db", "round0-pages100") - {W.person})
hh = lambda f: hashlib.md5(f"r1-bandvoi:{f}".encode()).hexdigest()


def rkey(r):
    k = ("a" if r["item_type"] == "album" else "t") + str(r["item_id"])
    return to(k) if k[0] == "t" else k


rows = []
for i, c in enumerate(cases):
    T = c.origin
    own = pd.Series([tob(k) for k, t in W.owned.items() if t < T]).value_counts()
    calls = [b for b in disc if f"b{b}" in own.index]
    tg, hist = set(c.targets), set(c.history)
    first_buy = {}
    for k, t in W.owned.items():
        if t >= T:
            first_buy.setdefault(to(k), t)
    cand, hp = {}, set()
    for b in calls:
        for r in disc[b]:
            if not r.get("release_date"):
                continue
            e, rd = rkey(r), tms(r["release_date"])
            if e in hist:
                continue
            if rd < T:
                cand[e] = (own[f"b{b}"], rd)
            if e in tg and rd < first_buy.get(e, 0):
                hp.add(e)
    ranked = sorted(cand, key=lambda e: (-cand[e][0], -cand[e][1]))
    band_r100 = len(tg & set(ranked[:100])) / len(tg)
    band_reach = len(tg & set(cand)) / len(tg)
    # the same calls on random world-sample pages
    had = {k for k, t in W.owned.items() if t < T}
    adm = sorted([f for f in ws if f in ek.admissible(W, T)], key=hh)
    pick = adm[:len(calls)]
    G = graph(S, i, pick, list(had))
    rr = rank_rows(G, c, ("pop60",))["pop60"]
    rows.append((i, c.tag, len(tg), len(calls), len(cand), band_reach, band_r100, len(hp) / len(tg), len(pick), float(rr.in_universe.mean()), float((rr["rank"].astype(float) < 100).mean())))
    print(i, rows[-1][1:], flush=True)
d = pd.DataFrame(rows, columns=["i", "tag", "ntg", "calls", "cands", "band_reach", "band_r100", "band_reach_refresh", "pages", "page_reach", "page_r100"])
d.to_csv(os.path.join(OUT, "bandvoi2.csv"), index=False)
pre = d[d.tag == "pre"]
L = [f"## band_details of owned bands vs the same calls on random pages ({os.path.basename(SNAP)}), album, person\n",
     "| origin | targets | calls | candidates | band reach | band R@100 | band reach if refreshed before purchase | page reach | page pop60 R@100 |", "|---|---|---|---|---|---|---|---|---|"]
for r in d.itertuples():
    L.append(f"| {pd.Timestamp(cases[r.i].origin, unit='ms').date()} {r.tag} | {r.ntg} | {r.calls} | {r.cands} | {r.band_reach * 100:.1f} | {r.band_r100 * 100:.1f} | {r.band_reach_refresh * 100:.1f} | {r.page_reach * 100:.1f} | {r.page_r100 * 100:.1f} |")
L.append(f"\nPre-ship, paired per origin, origin-level 95%: band - pages reach {fmt(*origin_boot(pre.band_reach - pre.page_reach))}; "
         f"R@100 (own-band ranker vs pop60 on pages) {fmt(*origin_boot(pre.band_r100 - pre.page_r100))}. Mean calls {pre.calls.mean():.0f}.")
txt = "\n".join(L); print(txt); open(os.path.join(OUT, "bandvoi2.md"), "w").write(txt + "\n")
