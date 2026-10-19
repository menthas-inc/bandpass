"""D: the served 012.1 list (recommend:result) against pop2, pop|w=60, pop60m and rp3 on the person's plays before it
was generated, engaged items removed; secondary also minus albums in Bandcamp feed stories before T. Bootstrap over
click albums. E: the post-ship cart (2026-10-08) with logged feed exposure."""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/attack-pop")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
from lib.bpdata import load_export
from lib.port012 import Port012
from world import load
from exposure import Exposure
from run_lib import pop2
W, fb, rel, prov = load()
alb = ek.unit_of(W, "album")
x = load_export(); st = x.raw["storage"]; L = x.listens
res = st[f"recommend:result:{W.person}"]; T = int(res["generatedAt"])
served = list(dict.fromkeys(alb(r["key"]) for r in res["releases"]))
K = len(served)
G = ek.as_of(W, T, "album")
owned_T = {alb(k) for k, t in W.owned.items() if t < T}
H = G.hist([sorted(owned_T)]); own = [G.ent_index[e] for e in owned_T if e in G.ent_index]
PAGE = W.edges[W.edges.src != "list"].copy()
PAGE["m1"] = (pd.to_datetime(PAGE.t, unit="ms").dt.to_period("M") + 1).dt.start_time.astype("datetime64[ms]").astype("int64")
e = PAGE[(PAGE.t < T) & (PAGE.m1 > T - 60 * ek.DAY) & PAGE.fan.isin(G.fan_index)]
d = pd.DataFrame({"fan": e.fan.values, "ent": e.key.map(alb).values}).drop_duplicates(); d = d[d.ent.isin(G.ent_index)]
S = {"pop2": pop2(G)[0].astype(float), "pop|w=60": np.asarray(bl.popularity(G, H, [-1], 60))[0].astype(float),
     "pop60m": np.bincount(d.ent.map(G.ent_index).values, minlength=len(G.ents)).astype(float),
     "rp3": bl.rp3beta(G, H, [-1], 0.5, 0.0)[0].astype(float)}
def top(s, k):
    s = s.copy(); s[own] = -np.inf; s[s <= 0] = -np.inf
    return [G.ents[i] for i in np.argsort(-s, kind="stable")[:k] if np.isfinite(s[i])]
O = {n: top(v, K) for n, v in S.items()}; O["012.1 served"] = served
eng = st[f"recommend:pass:{W.person}"]["engaged"]
engA = {alb(k if isinstance(k, str) else k.get("key", "")) for k in eng}
stories = pd.DataFrame(st[f"walk:{W.person}"]["stories"])
storyA = {alb(k) for k, t in zip(stories.key, stories.storyDate) if t * 1000 < T}
c_all = {alb(k) for k in L[(L["at"] < T) & (L.seconds >= 30)].key} - owned_T
sets = {"clicks": c_all, "minus engaged": c_all - engA, "minus engaged and feed stories": c_all - engA - storyA}
print("T", pd.Timestamp(T, unit="ms"), "served", K, "universe", len(G.ents), "fans", len(G.fans), "engaged", len(engA), "story albums", len(storyA))
rng = np.random.default_rng(0)
for name, c in sets.items():
    cl = sorted(c); print(f"\n{name}: {len(cl)} albums, in as-of universe {len(c & set(G.ents))}")
    for k in (40, 100, K):
        M = {n: np.array([a in set(v[:k]) for a in cl], float) for n, v in O.items()}
        print(f"  top {k}: " + ", ".join(f"{n} {int(m.sum())}" for n, m in M.items()))
        for b in ("pop2", "rp3", "pop60m"):
            dd = M["012.1 served"] - M[b]; B = dd[rng.integers(0, len(dd), (4000, len(dd)))].sum(1)
            print(f"     served - {b}: {dd.sum():+.0f} [{np.percentile(B, 2.5):+.0f}, {np.percentile(B, 97.5):+.0f}]  (served-only {int((dd > 0).sum())}, {b}-only {int((dd < 0).sum())})")
print("overlap of top", K, {f"served&{n}": len(set(served) & set(v)) for n, v in O.items() if n != "012.1 served"})

# ---- E: the post-ship cart with logged feed exposure
print("\n==== E: post-ship cart")
tc = [o for o in ek.cart_origins(W, since="2026-09-11")][0]
X = Exposure(W, fb, rel)
hist = sorted({alb(k) for k, t in W.owned.items() if t < tc}); hs = set(hist)
tg = sorted({alb(k) for k, t in W.owned.items() if t >= tc} - hs)
Gc = ek.as_of(W, tc, "album", strict=True); c = ek.Case(W.person, hist, tg, -1, tc, "post")
fl = X.flags(tc, tg)
st_ = {alb(k): t * 1000 for k, t in zip(stories.key, stories.storyDate)}
stype = {}
for k, t, ty in zip(stories.key, stories.storyDate, stories.storyType):
    if t * 1000 < tc: stype.setdefault(alb(k), set()).add(ty)
fl["obs"] = [a in stype for a in fl.target]; fl["obs_type"] = [",".join(sorted(stype.get(a, []))) for a in fl.target]
print("cart", pd.Timestamp(tc, unit="ms"), "targets", len(tg), "in universe", sum(t in Gc.ent_index for t in tg))
print("proxy E vs observed story exposure:\n", pd.crosstab(fl.E, fl.obs), "\n story types:", fl.obs_type.value_counts().to_dict())
print(" proxy F90 vs observed fp:", pd.crosstab(fl.F90, fl.obs_type.str.contains("fp")).values.tolist(), " Bnew vs nr/np:", pd.crosstab(fl.Bnew, fl.obs_type.str.contains("n")).values.tolist())
Hc = Gc.hist([hist]); SC = {"pop2": pop2(Gc), "rp3": bl.rp3beta(Gc, Hc, [-1], 0.5, 0.0), "ease": bl.EASE(Gc).scores(Hc, 3000),
                            "012": Port012(W, Gc, W.follows).fit(0.01, 120).scores([c]), "own": bl.own_items(Gc, Hc, [-1])}
R = {n: ek.evaluate(Gc, [c], np.asarray(s), n, tie_seed=0).merge(fl, on="target") for n, s in SC.items()}
for sub, m in (("all", lambda r: r.target == r.target), ("story-exposed", lambda r: r.obs), ("story-unexposed", lambda r: ~r.obs)):
    hit = {n: (r[m(r)]["rank"].fillna(1e9) < 100).values.astype(float) for n, r in R.items()}
    n_ = len(next(iter(hit.values())))
    line = f" {sub:16s} n={n_}: " + ", ".join(f"{k} {int(v.sum())}" for k, v in hit.items())
    for b in ("rp3", "ease", "012", "own"):
        dd = hit["pop2"] - hit[b]
        if n_:
            B = dd[rng.integers(0, n_, (4000, n_))].mean(1) * 100
            line += f" | pop2-{b} {dd.mean()*100:+.1f} [{np.percentile(B,2.5):+.1f},{np.percentile(B,97.5):+.1f}]"
    print(line)
