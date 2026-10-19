"""H12 (amendment 7): H9's list ordered by in-sample band popularity (mean pop|w=365 of the band's albums in G at t). Derived from critic1_h9.py.
Original docstring: Critic 1: H9 exactly as pre-registered (amendment 4), on the exploration snapshot that holds synthesis-r0's 1,005 band_details.
The world and pop|w=60 rows stay the pinned snapshot's (out/world.pkl, out/rows_person.parquet). usage: critic1_h9.py <snapshot>"""
import sys, json, pickle, sqlite3
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
W = pickle.load(open("/work/research/r1/content/out/world.pkl", "rb"))
to = ek.unit_of(W, "album"); BAND = W.meta.band.to_dict()
conn = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
disc = {}
for p, b in conn.execute("select r.params, r.body from responses r join jobs j on j.response_id = r.id where r.endpoint='band_details' and r.outcome='ok' and j.requester='synthesis-r0'"):
    p, b = json.loads(p), json.loads(b)
    disc[f"b{p['band_id']}"] = [(to(("a" if d.get("item_type") == "album" else "t") + str(d["item_id"])), ek.ms(d["release_date"])) for d in b.get("discography", []) if d.get("release_date") and d.get("item_id")]
print(len(disc), "discographies,", sum(map(len, disc.values())), "dated releases")
D = 90 * ek.DAY
rng = np.random.default_rng(0)
R = pd.read_parquet("/work/research/r1/content/out/rows_person.parquet")
P = R[(R.ranker == "pop|w=60") & (R.scope == "all") & (R.tag == "pre")]
pop = P.assign(h=P["rank"] < 100).groupby("origin").h.mean()
out = []
for G, c in ek.person_cases(W, "album"):
    if c.tag != "pre": continue
    hist = set(c.history)
    cnt = pd.Series([BAND.get(h) for h in c.history if BAND.get(h)]).value_counts()
    from lib.baselines import popularity
    p365 = np.asarray(popularity(G, np.zeros((1, 1)), [0], 365)[0], float)
    bp = pd.Series(p365).groupby(G.attrs.band.values).mean().to_dict()
    cand = {}
    for b, n in cnt.items():
        for e, r in disc.get(b, []):
            if c.origin - D <= r < c.origin and e not in hist:
                cand[e] = max(cand.get(e, (0, 0, 0)), (bp.get(b, 0.0), r, rng.random()))
    lst = [e for e, _ in sorted(cand.items(), key=lambda kv: kv[1], reverse=True)]
    top = set(lst[:100]); tg = set(c.targets)
    feed = {e for b in cnt.index for e, r in disc.get(b, []) if c.origin - D <= r < c.origin + D and e not in hist}
    out.append(dict(origin=c.origin, n=len(tg), size=len(lst), owned_bands=len(cnt), covered=sum(b in disc for b in cnt.index),
                    hits=len(top & tg), reach=len(set(lst) & tg), feed_reach=len(feed & tg), h9=len(top & tg) / len(tg), pop=pop.get(c.origin, np.nan)))
X = pd.DataFrame(out); X["d"] = X.h9 - X["pop"]
X["date"] = pd.to_datetime(X.origin, unit="ms").dt.date
print(X[["date", "n", "owned_bands", "covered", "size", "reach", "hits", "feed_reach", "h9", "pop", "d"]].to_string(index=False))
bs = rng.choice(X.d.values, (10000, len(X))).mean(1)
print(f"H12 hits@100 {100 * X.h9.mean():.2f}, pop|w=60 R@100 {100 * X['pop'].mean():.2f}; difference {100 * X.d.mean():.2f} [{100 * np.quantile(bs, .025):.2f}, {100 * np.quantile(bs, .975):.2f}] (origin-level, 10,000 draws)")
print(f"H9 reach (whole list) {100 * (X.reach / X.n).mean():.2f}; ±90 d feed reach {100 * (X.feed_reach / X.n).mean():.2f}")

