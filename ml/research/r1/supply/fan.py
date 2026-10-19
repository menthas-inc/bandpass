"""Fan analogue (prereg): validation fans of round0-pages100 at T = 2026-07-01, album unit, no calls.
(a) the share of next-90-day targets whose band (or real label) is in the fan's history, and how many of those are in G;
(b) S_graph: S on G's own entities, restricted to the fan's history bands and labels, release date proxied by the
entity's first in-graph edge before T; the 16-config grid against pop|w=60.

    ml/bin/py research/r1/supply/fan.py
"""
import sys, sqlite3, json; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np, pandas as pd
from collections import defaultdict
from lib import evalkit as ek, baselines as bl
from supply import world, PIN, GRID, PRIMARY, cfg_name, D

W = world()
conn = sqlite3.connect(f"file:{PIN}?mode=ro", uri=True)
r0 = {int(json.loads(p)["fan_id"]) for (p,) in conn.execute("select r.params from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-pages100' and r.outcome = 'ok'")}
T = ek.ms("2026-07-01")
G = ek.as_of(W, T, "album")
cases = [c for c in ek.fan_cases(W, G) if c.fan in r0]
H = G.hist([c.history for c in cases])
band = G.attrs["band"].values
label = G.attrs["label"].values
real = np.array([l.startswith("l") for l in label])
Tm = G.Tm.tocsc()
first = np.array([Tm.data[Tm.indptr[j]:Tm.indptr[j + 1]].min() if Tm.indptr[j + 1] > Tm.indptr[j] else T for j in range(len(G.ents))])
# cadence: entities of the band (label) first seen within 365 days before T
recent = (T - first) <= 365 * ek.DAY
nb = pd.Series(band[recent]).value_counts().to_dict()
nl = pd.Series(label[recent & real]).value_counts().to_dict()
nb_e = np.array([nb.get(b, 0) for b in band], float)
nl_e = np.array([nl.get(l, 0) for l in label], float)
print("cases", len(cases), "targets", sum(len(c.targets) for c in cases), "ents", len(G.ents), flush=True)

# (a) repeat-band shares
to_band = dict(zip(G.ents, band))
mb = W.meta.groupby("album")["band"].first().to_dict()
rep = inG = n = 0
for i, c in enumerate(cases):
    hb = set(band[H[i].indices])
    for t in c.targets:
        b = to_band.get(t) or mb.get(t, "?")
        n += 1; r = b in hb; rep += r; inG += r and t in G.ent_index
print(f"(a) targets from a history band: {100 * rep / n:.1f}% of {n}; of those in G: {100 * inG / max(rep, 1):.1f}%", flush=True)

def S_graph(h, g, lam):
    out = np.zeros((len(cases), len(G.ents)), np.float32)
    rec = np.ones(len(G.ents)) if h is None else 2 ** (-(T - first) / (h * ek.DAY))
    for i in range(len(cases)):
        idx = H[i].indices
        Ab = pd.Series(band[idx]).value_counts().to_dict()
        Al = pd.Series(label[idx][real[idx]]).value_counts().to_dict()
        ab = np.array([Ab.get(b, 0) for b in band], float)
        al = np.array([Al.get(l, 0) if r else 0 for l, r in zip(label, real)], float)
        a = ab + lam * al
        n = np.where(ab > 0, nb_e, nl_e)
        out[i] = np.where(a > 0, a * rec / (1 + n) ** g + 1e-12, 0)
    return out

rows = {}
for h, g, l in GRID:
    rows[cfg_name(h, g, l)] = ek.evaluate(G, cases, S_graph(h, g, l), cfg_name(h, g, l))
rows["pop|w=60"] = ek.evaluate(G, cases, bl.popularity(G, H, [c.self_row for c in cases], 60), "pop|w=60")
rows["ctl|own"] = ek.evaluate(G, cases, bl.own_items(G, H, [c.self_row for c in cases]), "ctl|own")
pd.concat(rows.values()).to_parquet(D + "rows_fan.parquet")
for n_, r in rows.items():
    s = ek.summary(r, 300)
    print(f"{n_:28s} R@20 {100*s['recall@20'][0]:.2f} R@100 {100*s['recall@100'][0]:.2f} [{100*s['recall@100'][1]:.2f}, {100*s['recall@100'][2]:.2f}] AUC {100*s['auc'][0]:.1f} ceiling {100*s['ceiling'][0]:.1f}", flush=True)
f = lambda t: f"{100*t[0]:+.2f} [{100*t[1]:+.2f}, {100*t[2]:+.2f}]"
P = cfg_name(*PRIMARY)
for b in ("pop|w=60", "ctl|own"):
    print(f"{P} - {b}: R@100 {f(ek.paired(rows[P], rows[b], 'recall@100'))}")

# within-supply ordering: recall@100 on targets from a history band only (micro, the ranker's full list)
hbs = {c.fan: set(band[H[i].indices]) for i, c in enumerate(cases)}
for n_ in (P, cfg_name(None, 0.0, 0.0), cfg_name(90, 0.5, 0.5), "pop|w=60", "ctl|own"):
    r = rows[n_]
    m = np.array([(to_band.get(t) or mb.get(t, "?")) in hbs[fn] for t, fn in zip(r.target, r.fan)])
    k = r["rank"].astype(float).fillna(np.inf).values
    print(f"repeat-band targets ({m.sum()}): {n_:28s} R@100 {100 * (k[m] < 100).mean():.1f}%  R@20 {100 * (k[m] < 20).mean():.1f}%")
