"""Critic 1: H9 exactly as pre-registered (amendment 4), on the exploration snapshot that holds synthesis-r0's 1,005 band_details.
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
    cand = {}
    for b, n in cnt.items():
        for e, r in disc.get(b, []):
            if c.origin - D <= r < c.origin and e not in hist:
                cand[e] = max(cand.get(e, (0, 0, 0)), (n, r, rng.random()))
    lst = [e for e, _ in sorted(cand.items(), key=lambda kv: kv[1], reverse=True)]
    top = set(lst[:100]); tg = set(c.targets)
    feed = {e for b in cnt.index for e, r in disc.get(b, []) if c.origin - D <= r < c.origin + D and e not in hist}
    out.append(dict(origin=c.origin, n=len(tg), size=len(lst), owned_bands=len(cnt), covered=sum(b in disc for b in cnt.index),
                    hits=len(top & tg), reach=len(set(lst) & tg), feed_reach=len(feed & tg), h9=len(top & tg) / len(tg), pop=pop.get(c.origin, np.nan)))
X = pd.DataFrame(out); X["d"] = X.h9 - X["pop"]
X["date"] = pd.to_datetime(X.origin, unit="ms").dt.date
print(X[["date", "n", "owned_bands", "covered", "size", "reach", "hits", "feed_reach", "h9", "pop", "d"]].to_string(index=False))
bs = rng.choice(X.d.values, (10000, len(X))).mean(1)
print(f"H9 hits@100 {100 * X.h9.mean():.2f}, pop|w=60 R@100 {100 * X['pop'].mean():.2f}; difference {100 * X.d.mean():.2f} [{100 * np.quantile(bs, .025):.2f}, {100 * np.quantile(bs, .975):.2f}] (origin-level, 10,000 draws)")
print(f"H9 reach (whole list) {100 * (X.reach / X.n).mean():.2f}; ±90 d feed reach {100 * (X.feed_reach / X.n).mean():.2f}")

# Exploratory, not pre-registered: other orders of the same origin list, and the registered daily-feed variant.
ptime = {}
for k, t in W.owned.items():
    e = to(k); ptime.setdefault(e, []).append(t)
alt = {"newest first": lambda n, r, z: (r, z), "random": lambda n, r, z: (z,), "owned count, oldest first": lambda n, r, z: (n, -r, z)}
for name, key in alt.items():
    v = []
    for G, c in ek.person_cases(W, "album"):
        if c.tag != "pre": continue
        hist = set(c.history); cnt = pd.Series([BAND.get(h) for h in c.history if BAND.get(h)]).value_counts()
        cand = {}
        for b, n in cnt.items():
            for e, r in disc.get(b, []):
                if c.origin - D <= r < c.origin and e not in hist: cand[e] = max(cand.get(e, ()), key(n, r, rng.random()))
        top = {e for e, _ in sorted(cand.items(), key=lambda kv: kv[1], reverse=True)[:100]}
        v.append(len(top & set(c.targets)) / len(c.targets) - pop.get(c.origin))
    v = np.array(v); bs = rng.choice(v, (10000, len(v))).mean(1)
    print(f"{name}: minus pop {100 * v.mean():.2f} [{100 * np.quantile(bs, .025):.2f}, {100 * np.quantile(bs, .975):.2f}]")
v = []
for G, c in ek.person_cases(W, "album"):
    if c.tag != "pre": continue
    hits = 0
    for e in c.targets:
        d = min(t for t in ptime.get(e, [c.origin]) if t >= c.origin) if any(t >= c.origin for t in ptime.get(e, [])) else c.origin
        before = {to(k) for k, t in W.owned.items() if t < d}
        cnt = pd.Series([BAND.get(h) for h in before if BAND.get(h)]).value_counts()
        cand = {}
        for b, n in cnt.items():
            for x, r in disc.get(b, []):
                if d - D <= r < d and x not in before: cand[x] = max(cand.get(x, (0, 0, 0)), (n, r, rng.random()))
        hits += e in {x for x, _ in sorted(cand.items(), key=lambda kv: kv[1], reverse=True)[:100]}
    v.append(hits / len(c.targets) - pop.get(c.origin))
v = np.array(v); bs = rng.choice(v, (10000, len(v))).mean(1)
print(f"daily feed (as of each purchase day): minus origin-frozen pop {100 * v.mean():.2f} [{100 * np.quantile(bs, .025):.2f}, {100 * np.quantile(bs, .975):.2f}]")
