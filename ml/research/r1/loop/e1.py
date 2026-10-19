"""E1 and E2 (prereg.md): post-ship purchases exposed in Bandpass first; exposure against freshness for the ceiling."""
import json, sys, collections, pickle, os
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
import lib.evalkit as ek
import lib.baselines as bl

SNAP = "/work/data/snapshots/crawl-20261017T184704.db"
OUT = os.path.dirname(os.path.abspath(__file__))
cache = os.path.join(OUT, "world.pkl")
if os.path.exists(cache):
    W = pickle.load(open(cache, "rb"))
else:
    W = ek.load_world(SNAP); pickle.dump(W, open(cache, "wb"))
from lib.bpdata import load_export
x = load_export()
st = x.raw["storage"]
alb = ek.unit_of(W, "album")
seen = st[f"seen:{W.person}"]["keys"]
cnt = collections.Counter(seen.values())
L = x.listens
post = sorted((t, k) for k, t in W.owned.items() if t >= ek.SHIP)
print("post-ship purchases", len(post), "albums", len({alb(k) for _, k in post}))

# per album fold: earliest play, earliest seen (play mark / bulk)
play_at = collections.defaultdict(lambda: np.inf)
for r in L.itertuples():
    for e in {r.key, alb(r.key)}:
        play_at[e] = min(play_at[e], r.at)
seenp, seenb = collections.defaultdict(lambda: np.inf), collections.defaultdict(lambda: np.inf)
for k, s in seen.items():
    d = seenb if cnt[s] >= 20 else seenp
    for e in {k, alb(k)}:
        d[e] = min(d[e], s * 1000)
# followed fans' page items before the purchase
fol = set(W.follows)
e = W.edges
fe = e[(e.src == "p100") & e.fan.isin(fol)]
fol_at = collections.defaultdict(lambda: np.inf)
for k, t in zip(fe.key, fe.t):
    for z in {k, alb(k)}:
        fol_at[z] = min(fol_at[z], t)
# any graph fan's page before the purchase (the universe in loose form)
rows = []
for t, k in post:
    a = alb(k)
    f = lambda d: min(d[k], d[a]) < t
    rows.append(dict(key=k, album=a, t=t, played=f(play_at), seen_play=f(seenp), seen_bulk=f(seenb), followed_fan=f(fol_at),
                     played_after=min(play_at[k], play_at[a]) >= t and np.isfinite(min(play_at[k], play_at[a])),
                     first_play_h=(t - min(play_at[k], play_at[a])) / 3.6e6 if f(play_at) else np.nan))
P = pd.DataFrame(rows)
P["exposed"] = P.played | P.seen_play
P["any"] = P.exposed | P.seen_bulk
print("follows known:", len(fol), "followed fans with a page:", fe.fan.nunique())
print("purchase level (43):", P[["played", "seen_play", "seen_bulk", "exposed", "any", "followed_fan", "played_after"]].sum().to_dict())
A = P.groupby("album")[["played", "seen_play", "seen_bulk", "exposed", "any", "followed_fan"]].any()
print("album level (%d):" % len(A), A.sum().to_dict())
print("hours from first play to purchase (exposed):", P.first_play_h.describe().round(1).to_dict())
# listen rows: followed outcome for purchases
Lp = L[L.key.isin(set(P.key)) | L.key.map(alb).isin(set(P.album))]
print("listen rows of purchased albums:", len(Lp), "outcomes", Lp.outcome.value_counts().to_dict(), "origin", Lp.origin.value_counts(dropna=False).to_dict())
print("seconds of plays of purchased albums before purchase: median", Lp.seconds.median(), "share >=30s", round((Lp.seconds >= 30).mean(), 2))
print("all plays: share >=30s", round((L.seconds >= 30).mean(), 3))
P.to_csv(os.path.join(OUT, "e1_purchases.csv"), index=False)

# ---------------- E2: ceilings
res = {}
for strict in (False, True):
    pcs = ek.person_cases(W, "album", strict=strict)
    out = []
    for G, c in pcs:
        H = G.hist([c.history])
        r = ek.evaluate(G, [c], bl.popularity(G, H, [-1]), "pop")
        out.append(r)
    R = pd.concat(out)
    R["date"] = pd.to_datetime(R.origin, unit="ms").dt.strftime("%Y-%m-%d")
    by = R.groupby("date").in_universe.agg(["mean", "size"])
    print("strict" if strict else "non-strict", "ceiling by origin:\n", (by.assign(mean=lambda d: (100 * d["mean"]).round(1))).to_string())
    po = R[R.tag == "post"].copy()
    po["exposed"] = po.target.map(A.exposed).fillna(False).astype(bool)
    po["any"] = po.target.map(A["any"]).fillna(False).astype(bool)
    po["followed_fan"] = po.target.map(A.followed_fan).fillna(False).astype(bool)
    rnd = np.random.default_rng(0)
    for col in ("exposed", "any", "followed_fan"):
        a, b = po[po[col]].in_universe.values.astype(float), po[~po[col]].in_universe.values.astype(float)
        boots = [rnd.choice(a, len(a)).mean() - rnd.choice(b, len(b)).mean() for _ in range(4000)] if len(a) and len(b) else [np.nan]
        print(f"  post-ship by {col}: yes {100*a.mean():.1f} (n={len(a)}), no {100*b.mean() if len(b) else np.nan:.1f} (n={len(b)}), diff {100*(a.mean()-b.mean()):.1f} [{100*np.nanquantile(boots,.025):.1f}, {100*np.nanquantile(boots,.975):.1f}]")
    pre = by.iloc[:-1] if R[R.tag=="post"].shape[0] else by
    from scipy.stats import spearmanr
    print("  spearman(origin date, pre-ship ceiling):", round(spearmanr(range(len(pre)), pre["mean"]).statistic, 2))
    res[strict] = (R, po)
pickle.dump(res, open(os.path.join(OUT, "e2_rows.pkl"), "wb"))

# fan-task ceiling at 2026-07-01 and SHIP (val fans with exact pages; freshness without exposure)
for T in (ek.ms("2026-04-01"), ek.ms("2026-07-01"), ek.SHIP):
    G = ek.as_of(W, T, "album")
    cs = ek.fan_cases(W, G)
    if not cs:
        print("no fan cases at", T); continue
    H = G.hist([c.history for c in cs])
    r = ek.evaluate(G, cs, bl.popularity(G, H, [c.self_row for c in cs]), "pop")
    s = ek.summary(r, boot=300)
    print("fan task T", pd.Timestamp(T, unit="ms").date(), "cases", s["cases"], "ceiling", [round(100 * v, 1) for v in s["ceiling"]])
