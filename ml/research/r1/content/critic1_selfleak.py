"""Critic 1 check: is C(T) populated by the case's own future purchases? Own band (ctl|own) cold R@100 with and without
candidates known in the snapshot only through the case itself, with evalkit's index tie-break and with a random one."""
import sys, pickle
sys.path.insert(0, "/work")
import numpy as np, pandas as pd, scipy.sparse as sp
from collections import defaultdict
from lib import evalkit as ek

OUT = "/work/research/r1/content/out"
W = pickle.load(open(f"{OUT}/world.pkl", "rb"))
src = pd.read_parquet(f"{OUT}/page_sources.parquet")
R0 = set(src[src.requester == "round0-pages100"].fan.astype(int))
OOE = set(src[src.requester == "r0-replay"].fan.astype(int)) - set(src[src.requester != "r0-replay"].fan.astype(int)) - set(W.edges.fan[(W.edges.src == "list") & W.edges.key.isin(set(W.owned) | set(W.wished))])
to = ek.unit_of(W, "album")
BAND = W.meta.band.to_dict()
ALL = sorted({to(k) for k in W.meta.index})
E = W.edges.copy(); E["ent"] = E.key.map(to)
knowers = E.groupby("ent").fan.agg(lambda s: frozenset(s))          # every fan who has the album anywhere in the snapshot
person_ents = {to(k) for k in set(W.owned) | set(W.wished)}

def extend(G):
    gb = set(G.attrs.band)
    cold = [a for a in ALL if a not in G.ent_index and BAND.get(a, "?") in gb]
    return G.ents + cold, len(G.ents)

def ranks(s, js, tie_rand):
    out = []
    for j in js:
        if not np.isfinite(s[j]) or s[j] <= 0: out.append(np.inf); continue
        out.append((s > s[j]).sum() + ((s[:j] == s[j]).sum() if tie_rand is None else ((s == s[j]) & (tie_rand > tie_rand[j])).sum()))
    return out

def run(label, cases, ents, n0, is_person=False):
    idx = {e: i for i, e in enumerate(ents)}
    n = len(ents)
    bands = np.array([BAND.get(e, "") for e in ents])
    rng = np.random.default_rng(0)
    res = defaultdict(list)
    for c in cases:
        hist = set(c.history)
        hb = pd.Series([BAND.get(h, "") for h in c.history]).value_counts()
        own = np.array([hb.get(b, 0) for b in bands], float)
        cand = np.zeros(n, bool); cand[n0:] = True
        for h in hist:
            if h in idx: cand[idx[h]] = False
        me = W.person if is_person else c.fan
        # known only through the case: no other fan has it; for the person, not on any fan's page or list
        selfonly = np.zeros(n, bool)
        for i in range(n0, n):
            k = knowers.get(ents[i], frozenset())
            selfonly[i] = (k <= {me}) if not is_person else (len(k) == 0)
        ct = [t for t in c.targets if t in idx and idx[t] >= n0 and t not in hist]
        if not ct: continue
        tr = rng.random(n)
        for leak_free in (False, True):
            ok = cand & ~selfonly if leak_free else cand
            s = np.where(ok, own + 1e-6, -np.inf)
            js = [idx[t] for t in ct]
            for tie in ("index", "random"):
                r = ranks(s, js, None if tie == "index" else tr)
                for t, rr in zip(ct, r):
                    res[(leak_free, tie)].append((c.fan, c.origin, rr < 100, selfonly[idx[t]], own[idx[t]] > 0, int(ok.sum()), int((ok & (own > 0)).sum())))
    print(f"\n## {label}")
    for (lf, tie), v in res.items():
        D = pd.DataFrame(v, columns=["fan", "origin", "hit", "selfonly", "ownband", "ncand", "nown"])
        print(f"self-excluded={lf} tie={tie}: cold targets {len(D)}, self-only {D.selfonly.mean():.1%}, own-band {D.ownband.mean():.1%},"
              f" own-band & self-only {(D.ownband & D.selfonly).sum()}/{D.ownband.sum()}; ctl|own R@100 {100 * D.hit.mean():.2f};"
              f" median candidates {D.ncand.median():.0f}, median own-band candidates {D.nown.median():.0f}")
        if lf: globals().setdefault("LAST", {})[(label, tie)] = D

for Tn, T in (("T1", "2026-07-01"), ("T2", "2026-04-01")):
    T = ek.ms(T)
    G = ek.as_of(W, T, "album")
    ents, n0 = extend(G)
    cs = [c for c in ek.fan_cases(W, G) if c.fan in R0]
    run(f"in ego r0 val {Tn}", cs, ents, n0)
    oo = []
    for f, g in E[(E.src == "p100") & E.fan.isin(OOE)].groupby("fan"):
        h = sorted(set(g.ent[g.t < T])); tg = sorted(set(g.ent[(g.t >= T) & (g.t < T + ek.HORIZON)]) - set(h))
        if len(h) >= 3 and tg: oo.append(ek.Case(int(f), h, tg, -1, T, "ooe"))
    run(f"out of ego {Tn}", oo, ents, n0)
pc = []
for G, c in ek.person_cases(W, "album"):
    if c.tag != "pre": continue
    ents, n0 = extend(G)
    run(f"person {pd.Timestamp(c.origin, unit='ms').date()}", [c], ents, n0, is_person=True)
