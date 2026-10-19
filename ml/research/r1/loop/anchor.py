"""A5 (prereg amendment 1, exploratory): replayed team-draft interleaving of the candidate arms as of SHIP, clicks from the
listen log (albums with a >= 30 s play) and from the 37 post-ship purchased albums. An anchor for the effect size only."""
import sys, pickle
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
import lib.evalkit as ek, lib.baselines as bl
from lib.port012 import Port012
from lib.bpdata import load_export
W = pickle.load(open("/work/research/r1/loop/world.pkl", "rb"))
alb = ek.unit_of(W, "album")
G = ek.as_of(W, ek.SHIP, "album")
hist = sorted({alb(k) for k, t in W.owned.items() if t < ek.SHIP})
H = G.hist([hist]); own = [G.ent_index[e] for e in hist if e in G.ent_index]

# pop60m, as in arms.py (page months only)
PAGE = W.edges[W.edges.src != "list"].copy()
ts = pd.to_datetime(PAGE.t, unit="ms")
PAGE["m1"] = (ts.dt.to_period("M") + 1).dt.start_time.astype("datetime64[ms]").astype("int64")
e = PAGE[(PAGE.t < G.T) & (PAGE.m1 > G.T - 60 * ek.DAY) & PAGE.fan.isin(G.fan_index)]
d = pd.DataFrame({"fan": e.fan.values, "ent": e.key.map(alb).values}).drop_duplicates()
d = d[d.ent.isin(G.ent_index)]
s_pop60m = np.bincount(d.ent.map(G.ent_index).values, minlength=len(G.ents)).astype(float)
case = ek.Case(W.person, hist, ["x"], -1, ek.SHIP, "post")
S = {"pop60m": s_pop60m, "pop60": np.asarray(bl.popularity(G, H, [-1], 60))[0].astype(float),
     "rp3": bl.rp3beta(G, H, [-1], 0.5, 0.0)[0].astype(float),
     "012": Port012(W, G, W.follows).fit(0.01, 120).scores([case])[0].astype(float)}
def order(s, k=200):
    s = s.copy(); s[own] = -np.inf; s[s <= 0] = -np.inf
    o = np.argsort(-s, kind="stable")[:k]
    return [int(i) for i in o if np.isfinite(s[i])]
O = {k: order(v) for k, v in S.items()}

L = load_export().listens
played = {alb(k) for k in L[L.seconds >= 30].key}
bought = {alb(k) for k, t in W.owned.items() if t >= ek.SHIP}
owned_pre = set(hist)
CL = {"played>=30s": sorted(played - owned_pre), "purchased post-ship": sorted(bought - owned_pre)}
rng = np.random.default_rng(0)

def team_draft(a, b, k):
    out, team, seen = [], [], set(); ia = ib = ca = cb = 0
    while len(out) < k and (ia < len(a) or ib < len(b)):
        pick_a = (ca < cb) or (ca == cb and rng.random() < 0.5)
        if pick_a and ia >= len(a): pick_a = False
        if not pick_a and ib >= len(b): pick_a = True
        src = a if pick_a else b
        i = ia if pick_a else ib
        while i < len(src) and src[i] in seen: i += 1
        if pick_a: ia = i + 1
        else: ib = i + 1
        if i < len(src):
            out.append(src[i]); team.append("A" if pick_a else "B"); seen.add(src[i])
            if pick_a: ca += 1
            else: cb += 1
    return out, team

print("top-200 overlaps:", {f"{x}&{y}": len(set(O[x]) & set(O[y])) for x in O for y in O if x < y})
for cname, clicks in CL.items():
    cidx = [G.ent_index[a] for a in clicks if a in G.ent_index]
    print(f"\n== clicks: {cname}: {len(clicks)} albums, {len(cidx)} in the SHIP universe; in each top-200:",
          {k: len(set(cidx) & set(v)) for k, v in O.items()}, "top-40:", {k: len(set(cidx) & set(v[:40])) for k, v in O.items()})
    for A, B in (("012", "rp3"), ("012", "pop60m"), ("rp3", "pop60m"), ("pop60m", "pop60")):
        for K in (200, 40):
            inl = np.zeros(len(cidx)); bt = np.zeros(len(cidx)); R = 1000
            for _ in range(R):
                out, team = team_draft(O[A], O[B], K)
                pos = dict(zip(out, team))
                for j, c in enumerate(cidx):
                    if c in pos:
                        inl[j] += 1; bt[j] += pos[c] == "B"
            if inl.sum() == 0:
                print(f"  {A} vs {B} top-{K}: no click in the list"); continue
            share = bt.sum() / inl.sum()
            boots = []
            for _ in range(2000):
                j = rng.integers(0, len(cidx), len(cidx))
                boots.append(bt[j].sum() / inl[j].sum() if inl[j].sum() else np.nan)
            lo, hi = np.nanquantile(boots, [.025, .975])
            print(f"  {A}(A) vs {B}(B) top-{K}: clicked albums in list {int((inl > 0).sum())}, credit share to B {share:.3f} [{lo:.3f}, {hi:.3f}]")
