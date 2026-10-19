"""Critic 2. (A) the person's residual target leak under protocol R: cold C_R targets known only through page edges of
fans absent from G at the origin, and whether those fans are on lists of items the person bought at or after the origin.
(B) H5c's band-level comparators on full discographies: how many bands fill the top 100, and which bands the hits come from.
usage: critic2_check.py <snapshot with synthesis-r0 band_details>"""
import sys, json, pickle, sqlite3
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
from lib.baselines import popularity
OUT = "/work/research/r1/content/out"
W = pickle.load(open(f"{OUT}/world.pkl", "rb"))
to = ek.unit_of(W, "album"); BAND = W.meta.band.to_dict()
E = W.edges.copy(); E["ent"] = E.key.map(to)
D90 = 90 * ek.DAY

# ---- (A) the person
print("## (A) the person: cold targets in C_R(T) whose every page edge is from a fan not in G at the origin")
pages = E[E.src != "list"]
lists = E[E.src == "list"]
fan_lists = lists.groupby("fan").key.agg(lambda s: [W.owned.get(k, np.inf) for k in s if k in W.owned])
tot = [0, 0, 0]
for G, c in ek.person_cases(W, "album"):
    if c.tag != "pre": continue
    gb = set(G.attrs.band)
    cold = [t for t in c.targets if t not in G.ent_index and BAND.get(t, "?") in gb]
    inR = [t for t in cold if (pages.ent == t).any()]
    ghost, future = 0, 0
    for t in inR:
        fs = set(pages.fan[pages.ent == t])
        if not (fs & set(G.fan_index)):
            ghost += 1
            if all(fan_lists.get(f) and min(fan_lists.get(f)) >= c.origin for f in fs): future += 1
    tot[0] += len(inR); tot[1] += ghost; tot[2] += future
    print(f"{pd.to_datetime(c.origin, unit='ms').date()}: cold in C_R {len(inR)}, known only via fans not in G {ghost}, of them fans on lists of only post-origin purchases {future}")
print(f"total: {tot[0]} cold C_R targets, {tot[1]} only via fans absent from G, {tot[2]} via fans selected only by post-origin purchases")

# ---- (B) H5c band comparators
d = pd.read_csv("/work/research/r0/synthesis/design-r0.csv")
own = {f"b{int(i)}" for i in d[d.stratum == "band-owned"].id}
DISC = {}
con = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
for p, b in con.execute("select r.params, r.body from responses r join jobs j on j.response_id = r.id where j.requester='synthesis-r0' and r.endpoint='band_details' and r.outcome='ok'"):
    bid = f"b{json.loads(p)['band_id']}"
    if bid not in own: continue
    for x in json.loads(b).get("discography", []):
        if x.get("release_date") and x.get("item_id"):
            DISC.setdefault(bid, []).append((to(("a" if x.get("item_type") == "album" else "t") + str(x["item_id"])), ek.ms(x["release_date"])))
print(f"\n## (B) H5c: {len(DISC)} owned bands with discographies")
for Tn, T in (("T1", "2026-07-01"), ("T2", "2026-04-01")):
    T = ek.ms(T); G = ek.as_of(W, T, "album")
    p = np.asarray(popularity(G, np.zeros((1, 1)), [0], 365)[0], float)
    bp = pd.Series(p).groupby(G.attrs.band.values).mean()
    cat = {b: len({e for e, r in DISC[b] if r < T + D90 and e not in G.ent_index}) for b in DISC}
    order = sorted((b for b in cat if cat[b]), key=lambda b: -bp.get(b, 0))
    cum, nb = 0, 0
    for b in order:
        if cum >= 100: break
        cum += cat[b]; nb += 1
    print(f"\n{Tn}: {sum(cat.values())} cold discography releases before T+90d; bandpop's top 100 is filled by {nb} bands (catalogs {[cat[b] for b in order[:nb]]})")
    D = pd.read_parquet(f"{OUT}/fix_ego_{Tn}-h5c.parquet")
    for r in ("own", "bandpop|w=365", "bandrp3"):
        X = D[(D.scope == "h5b-full") & (D.ranker == r)]
        dband = {e: b for b in DISC for e, _ in DISC[b]}
        hb = X[X.hit].target.map(lambda t: BAND.get(t) or dband.get(t))
        print(f"  {r}: {int(X.hit.sum())} hits of {len(X)} targets, from {hb.nunique()} bands; the top band gives {hb.value_counts().iloc[0] if len(hb) else 0}")
