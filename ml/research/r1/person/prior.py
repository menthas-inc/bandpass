"""P3: popularity over the round0-pages100 fans, each weighted by behavioural similarity (how they buy, not what) to the
case: the person on cart origins (P3a fixed tau, P3b tau by forward chaining) and validation fans at T = 2026-07-01
(P3-fan). Writes evaluate() rows per arm.

    ml/bin/py research/r1/person/prior.py [snapshot]
"""
import os, sys, json, sqlite3, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/person")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
from lib.bpdata import responses
from carts import cart_origins

SNAP = sys.argv[1] if len(sys.argv) > 1 else "data/snapshots/crawl-20261017T184704.db"
OUT = "research/r1/person/out/prior"
os.makedirs(OUT, exist_ok=True)
t0 = time.time()
log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)
EUR = {"EUR": 1, "USD": .92, "GBP": 1.17, "AUD": .61, "CAD": .68, "JPY": .0062, "CHF": 1.05, "SEK": .088, "NOK": .087,
       "DKK": .134, "NZD": .56, "PLN": .23, "CZK": .04, "MXN": .05, "BRL": .17, "HUF": .0025, "ILS": .25, "SGD": .69}
WIN = {"track": 120, "album": 60}
TAUS = (0.5, 1.0, 2.0, np.inf)
FEATS = ["track_share", "log_price", "bands_per_item", "label_share", "log_days_since", "log_rate365"]

W = ek.load_world(SNAP)
conn = sqlite3.connect(f"file:{SNAP}?mode=ro", uri=True)
R0 = {int(r[0]) for r in conn.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id "
                                       "where j.requester = 'round0-pages100' and r.outcome = 'ok'")}
rows = []
for p, b, _ in responses(conn, "collection_items"):
    f = int(p.get("fan_id", 0))
    if f not in R0 and f != W.person:
        continue
    for it in b.get("items", []):
        if it.get("purchased") in (None, "None"):
            continue
        pr, cur = it.get("price"), it.get("currency")
        rows.append((f, f"{it['tralbum_type']}{it['tralbum_id']}", it["tralbum_type"] == "t", it.get("band_id"),
                     it.get("label_id") not in (None, "None", 0), pr * EUR[cur] if pr is not None and cur in EUR else np.nan,
                     ek.ms(it["purchased"])))
items = pd.DataFrame(rows, columns=["fan", "key", "track", "band", "has_label", "eur", "t"]).drop_duplicates(["fan", "key"])
# The person: their own pages give price, label and type; the export's purchase times are the clock.
me = items[items.fan == W.person].set_index("key")
pk = pd.DataFrame({"key": list(W.owned), "t": list(W.owned.values())})
pk["track"] = pk.key.str[0] == "t"
for c in ("band", "has_label", "eur"):
    pk[c] = pk.key.map(me[c]) if len(me) else np.nan
pk["band"] = pk.band.fillna(pk.key.map(W.meta["band"]))
pk["fan"] = W.person
items = pd.concat([items[items.fan != W.person], pk[items.columns]], ignore_index=True)
log("fans with pages", items.fan.nunique() - 1, "person items", len(pk), "person price coverage", round(pk.eur.notna().mean(), 3))


def features(T):
    d = items[items.t < T]
    g = d.groupby("fan")
    F = pd.DataFrame({
        "track_share": g.track.mean(),
        "log_price": np.log1p(g.eur.median()),
        "bands_per_item": g.band.nunique() / g.size(),
        "label_share": g.has_label.mean(),
        "log_days_since": np.log1p((T - g.t.max()) / ek.DAY),
        "log_rate365": np.log1p(d[d.t >= T - 365 * ek.DAY].groupby("fan").size().reindex(g.size().index).fillna(0)),
    })
    return F.astype(float)


def weights(F, case, pool, tau):
    P = F.reindex(pool).dropna(how="all")
    mu, sd = P.mean(), P.std().replace(0, 1)
    Z = ((P - mu) / sd).fillna(0)
    z = ((F.loc[case] - mu) / sd).fillna(0)
    d2 = ((Z - z) ** 2).sum(1)
    w = np.ones(len(Z)) if np.isinf(tau) else np.exp(-d2 / (2 * tau ** 2))
    return pd.Series(w, index=Z.index)


def wpop(G, w: pd.Series, window):
    rows = [G.fan_index[f] for f in w.index if f in G.fan_index]
    ww = np.array([w[f] for f in w.index if f in G.fan_index])
    Tm = G.Tm[rows].tocoo()
    m = Tm.data >= G.T - window * ek.DAY
    return np.bincount(Tm.col[m], weights=ww[Tm.row[m]], minlength=len(G.ents))[None, :].astype(np.float32), len(rows)


# ---- the person on cart origins
origins = cart_origins(W.owned, "2024-01-01", 72)
for unit in ("track", "album"):
    if os.path.exists(f"{OUT}/person_{unit}.parquet"):
        continue
    out, info = [], []
    for G, c in ek.person_cases(W, unit, origins=origins):
        F = features(c.origin)
        pool = [f for f in F.index if f != W.person and f in G.fan_index]
        H = G.hist([c.history])
        for tau in TAUS:
            w = weights(F, W.person, pool, tau)
            S, n = wpop(G, w, WIN[unit])
            out.append(ek.evaluate(G, [c], S + 1e-9 * (S > 0), f"bpop|tau={tau}"))
            info.append((c.origin, tau, n, float((w / w.sum()).pow(2).sum() ** -1)))
        out.append(ek.evaluate(G, [c], bl.popularity(G, H, [-1], WIN[unit]), f"pop|w={WIN[unit]}"))
        log(unit, pd.Timestamp(c.origin, unit="ms").date(), "pool", len(pool), "ess(tau=1)", round([x for x in info if x[0] == c.origin and x[1] == 1.0][0][3], 1))
    pd.concat(out).assign(unit=unit).to_parquet(f"{OUT}/person_{unit}.parquet")
    pd.DataFrame(info, columns=["origin", "tau", "fans", "ess"]).to_csv(f"{OUT}/person_{unit}_ess.csv", index=False)

# ---- P3-fan: validation fans of the random 1,000 at T = 2026-07-01
T = ek.ms("2026-07-01")
F = features(T)
for unit in ("track", "album"):
    if os.path.exists(f"{OUT}/fan_{unit}.parquet"):
        continue
    G = ek.as_of(W, T, unit)
    cases = [c for c in ek.fan_cases(W, G) if c.fan in R0 and c.fan in F.index]
    pool = [f for f in F.index if f != W.person and f in G.fan_index]
    out = {}
    for tau in (1.0, np.inf):
        Ss = []
        for c in cases:
            w = weights(F, c.fan, [f for f in pool if f != c.fan], tau)
            Ss.append(wpop(G, w, WIN[unit])[0][0])
        S = np.stack(Ss)
        out[tau] = ek.evaluate(G, cases, S + 1e-9 * (S > 0), f"bpop|tau={tau}")
    H = G.hist([c.history for c in cases])
    pd.concat(list(out.values()) + [ek.evaluate(G, cases, bl.popularity(G, H, [c.self_row for c in cases], WIN[unit]), f"pop|w={WIN[unit]}")]).assign(unit=unit).to_parquet(f"{OUT}/fan_{unit}.parquet")
    log(unit, "fan cases", len(cases), "pool", len(pool))
F.to_csv(f"{OUT}/features_T2026-07.csv")
log("done")
