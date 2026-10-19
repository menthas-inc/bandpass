"""The three arms' served lists at the moment 012.1 was last served (recommend:result, generatedAt T), on two universes:
  ext: the extension's own graph (the export: its fan pages with their months, its buyer lists undated); what the trial
       would actually compute. An edge exists from its fan's fetch time.
  pin: evalkit's world on the round-2 pin as of T (critic2_real.py's universe, re-pinned).
012.1 is the served list itself. rp3 = rp3beta(a=0.5, b=0); pop60m = fans with a page edge whose month overlaps [T-60d, T).
Also the click sets (albums played >= 30 s, not owned at T) and sessions (6 h gaps). Writes lists.pkl. Descriptive only.

    ml/bin/py research/r2/trial/lists.py
"""
import sys, os, pickle
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
import lib.evalkit as ek, lib.baselines as bl
from lib.bpdata import load_export
D = "/work/research/r2/trial/"
PIN = "data/snapshots/crawl-20261017T222218.db"
if os.path.exists(D + "world.pkl"):
    W = pickle.load(open(D + "world.pkl", "rb"))
else:
    W = ek.load_world(PIN); pickle.dump(W, open(D + "world.pkl", "wb"))
alb = ek.unit_of(W, "album")
x = load_export(); st = x.raw["storage"]
res = st[f"recommend:result:{W.person}"]; T = int(res["generatedAt"])
owned_T = {alb(k) for k, t in W.owned.items() if t < T}
served = [a for a in dict.fromkeys(alb(r["key"]) for r in res["releases"]) if a not in owned_T]

def month_start_next(m):  # page month yyyymm -> ms at the start of the next month
    y, mo = divmod(int(m), 100); return ek.ms(pd.Timestamp(year=y, month=mo, day=1) + pd.offsets.MonthBegin(1))

def arms(W_, T):
    G = ek.as_of(W_, T, "album")
    hist = sorted({alb(k) for k, t in W_.owned.items() if t < T})
    H = G.hist([hist]); own = [G.ent_index[e] for e in hist if e in G.ent_index]
    e = W_.edges[(W_.edges.src != "list") & (W_.edges.t < T) & W_.edges.fan.isin(G.fan_index)]
    e = e[e.m1 > T - 60 * ek.DAY]
    d = pd.DataFrame({"fan": e.fan.values, "ent": e.key.map(alb).values}).drop_duplicates(); d = d[d.ent.isin(G.ent_index)]
    S = {"pop60m": np.bincount(d.ent.map(G.ent_index).values, minlength=len(G.ents)).astype(float),
         "rp3": bl.rp3beta(G, H, [-1], 0.5, 0.0)[0].astype(float)}
    def top(s, k=200):
        s = s.copy(); s[own] = -np.inf; s[s <= 0] = -np.inf
        return [G.ents[i] for i in np.argsort(-s, kind="stable")[:k] if np.isfinite(s[i])]
    return {k: top(v) for k, v in S.items()}, G

# pin universe: m1 = start of the month after the edge's month (page edges are day-precise on 100-item pages)
E = W.edges.copy()
E["m1"] = (pd.to_datetime(E.t, unit="ms").dt.to_period("M") + 1).dt.start_time.astype("datetime64[ms]").astype("int64")
W.edges = E
O_pin, G_pin = arms(W, T)
# ext universe: the export's pages (month, fetch time) and its undated buyer lists of the person's items
fe = dict(zip(x.fans.fan_id, x.fans.fetched_at))
pe = x.edges[(x.edges.fan_id != W.person) & x.edges.month.notna()].copy()
pe["t"] = pe.fan_id.map(fe).fillna(0).astype("int64"); pe["m1"] = pe.month.map(month_start_next)
pe = pe.rename(columns={"fan_id": "fan"})[["fan", "key", "t", "m1"]]; pe["src"] = "p20"
li = x.buyers.rename(columns={"fan_id": "fan"}).copy(); li["t"] = 0; li["m1"] = 0; li["src"] = "list"
W2 = ek.World(W.person, W.owned, W.wished, pd.concat([pe, li], ignore_index=True), W.meta, set(), W.follows, "ext", W.min_shared)
O_ext, G_ext = arms(W2, T)

L = x.listens.sort_values("at").reset_index(drop=True)
L["album"] = L.key.map(alb)
L["session"] = (L["at"].diff().fillna(1e18) > 6 * 3.6e6).cumsum()
clicks = {"all": set(L[L.seconds >= 30].album) - owned_T, "pre1014": set(L[(L.seconds >= 30) & (L["at"] < ek.ms("2026-10-14"))].album) - owned_T}
eng = st[f"recommend:pass:{W.person}"]["engaged"]
engA = {alb(k if isinstance(k, str) else k.get("key", "")) for k in eng}
sizes = L[L.seconds >= 30].groupby("session").album.nunique()
out = dict(T=T, served=served, pin=O_pin, ext=O_ext, clicks=clicks, engaged=engA, sizes=sizes.tolist(),
           session_start=L.groupby("session")["at"].min().tolist(), calendar_days=(L["at"].max() - L["at"].min()) / ek.DAY)
pickle.dump(out, open(D + "lists.pkl", "wb"))
print("T", pd.Timestamp(T, unit="ms"), "served (unowned)", len(served), "credited albums per 6 h session", out["sizes"], "span days", round(out["calendar_days"], 1))
for U, O in (("pin", O_pin), ("ext", O_ext)):
    O = {"012.1": served, **O}; n = list(O)
    print(f"[{U}] lengths", {k: len(v) for k, v in O.items()}, "top-200 overlaps", {f"{a}&{b}": len(set(O[a][:200]) & set(O[b][:200])) for i, a in enumerate(n) for b in n[i+1:]})
    for cn, c in clicks.items():
        for tag, cc in (("", c), (" no-engaged", c - engA)):
            print(f"   clicks {cn}{tag} ({len(cc)}): top200", {k: len(cc & set(v[:200])) for k, v in O.items()}, "top60", {k: len(cc & set(v[:60])) for k, v in O.items()}, "top20", {k: len(cc & set(v[:20])) for k, v in O.items()})
pos = sorted(served.index(a) for a in clicks["all"] - clicks["pre1014"] if a in served)
print("positions in the served list of albums first played from 10-14 on:", pos)
print("origin rows:", L[L.origin.notna()][["at", "origin", "seconds"]].assign(pos=lambda d: d.key.map(alb).map(lambda a: served.index(a) if a in served else None) if False else None).to_dict("records"))
o = L[L.origin.notna()]; print("served positions of origin-tagged plays:", [served.index(a) if a in served else None for a in o.album])
