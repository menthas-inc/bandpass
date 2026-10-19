"""H4's population (prereg addendum 3): holdout strata and each fan's carts (page purchases, gaps <= 72 h) as evalkit cases."""
import csv, sqlite3, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
R = "/work/research/r0/replay/out/"
MONTHS = [ek.ms(t) for t in pd.date_range("2025-10-01", "2026-09-01", freq="MS", tz="UTC")]
TRAIN_T = [ek.ms(t) for t in ("2025-10-01", "2026-01-01", "2026-04-01", "2026-07-01")]
GAP, WIN = 72 * 3_600_000, 30 * ek.DAY


def strata(W, snap, which=("R0", "ooe", "offw")):
    """fan -> [(stratum, pi)], fans with an exact page only (a fan can sit in several strata)."""
    con = sqlite3.connect(f"file:{snap}?mode=ro", uri=True)
    S = {}
    if "R0" in which:
        S["R0"] = {int(f): 0.2 for (f,) in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-pages100' and r.outcome = 'ok' and r.endpoint = 'collection_items'")}
    rd = lambda p, k: {int(r[k]): float(r["pi"]) for r in csv.DictReader(open(p))}
    if "ooe" in which:
        S["ooe"] = rd(R + "ego-out-design.csv", "fan_id")
    if "offw" in which:
        S["offw"] = rd(R + "offworld-design.csv", "fan_id")
    if "uniform" in which:
        S["uniform"] = rd("/work/data/holdout/holdout-2026-10-18.csv", "fan_id")
    out = {}
    for s, d in S.items():
        for f, pi in d.items():
            if f in W.pages100 and f != W.person:
                out.setdefault(f, []).append((s, pi))
    return out


def fan_carts(W, fans):
    """fan -> list of (start ms, [keys]) from their exact page."""
    e = W.edges[(W.edges.src == "p100") & W.edges.fan.isin(fans)].sort_values(["fan", "t"])
    out = {}
    for f, g in e.groupby("fan"):
        t, k = g.t.values, g.key.values
        cut = np.r_[0, np.flatnonzero(np.diff(t) > GAP) + 1, len(t)]
        out[int(f)] = [(int(t[a]), list(k[a:b])) for a, b in zip(cut[:-1], cut[1:])]
    return out


def cases_at(W, G, fans, carts, to, mine):
    """Carts starting in [T, T + 30 d): history = the fan's page entities before the cart (>= 3 in G), targets = the cart's
    entities minus history minus the person's."""
    T, out = G.T, []
    P = W.edges[(W.edges.src == "p100") & W.edges.fan.isin(fans)]
    hist_all = {int(f): (g.t.values, g.key.map(to).values) for f, g in P.groupby("fan")}
    for f in sorted(fans):
        for start, keys in carts.get(f, []):
            if not (T <= start < T + WIN):
                continue
            ts, es = hist_all[f]
            hist = sorted(set(es[ts < start]))
            if sum(e in G.ent_index for e in hist) < 3:
                continue
            tg = sorted({to(k) for k in keys} - set(hist) - mine)
            if tg:
                out.append(ek.Case(f, hist, tg, G.fan_index.get(f, -1), start, ""))
    return out
