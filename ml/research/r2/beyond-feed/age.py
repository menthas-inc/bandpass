"""Test A (prereg.md): supply amendment 3's frozen rankers rerun on the round-2 pin, with per-target release age at T,
availability and feed-delivered flags. Writes rows_A.parquet.

    ml/bin/py research/r2/beyond-feed/age.py [disc_snapshot] [follow_snapshot] [out_name]

Graph, cases and popularity always come from the pin; discographies and the follow list from the given snapshots
(default: the pin). Test B's follow-filter rerun passes the exploration snapshot as follow_snapshot.
"""
import os, pickle, sqlite3, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
from lib.bpdata import responses
import supply as SU

PIN = "/work/data/snapshots/crawl-20261017T222218.db"
D = "/work/research/r2/beyond-feed/"
DISC = sys.argv[1] if len(sys.argv) > 1 else PIN
FOLS = sys.argv[2] if len(sys.argv) > 2 else PIN
OUT = D + (sys.argv[3] if len(sys.argv) > 3 else "rows_A.parquet")
SU.PIN = PIN                      # person_meta reads the module global at call time
t0 = time.time()
log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)


def world():
    p = D + "W.pkl"
    if os.path.exists(p):
        return pickle.load(open(p, "rb"))
    W = ek.load_world(PIN); pickle.dump(W, open(p, "wb")); return W


def followed(W, path):
    """Bands and labels the person follows -> ms followed (every following_bands page in the snapshot)."""
    conn = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    out = {}
    for p, b, _ in responses(conn, "following_bands"):
        if int(p.get("fan_id", 0)) == W.person:
            for f in b.get("followeers") or []:
                out[int(f["band_id"])] = ek.ms(pd.Timestamp(f["date_followed"]))
    return out


def tralbum_dates(W, path):
    """album entity -> release ms from tralbum_details answers (release_date in seconds)."""
    to_a = ek.unit_of(W, "album")
    conn = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    out = {}
    for p, b, _ in responses(conn, "tralbum_details"):
        rd = b.get("release_date") if isinstance(b, dict) else None
        if rd:
            e = to_a(f"{p['tralbum_type']}{p['tralbum_id']}")
            out[e] = min(out.get(e, np.inf), int(rd) * 1000)
    return out


if __name__ == "__main__":
    W = world(); pb, pl = SU.person_meta(W); fol = followed(W, FOLS)
    S = SU.Supply(W, SU.discographies(DISC), pb, pl)
    tdate = tralbum_dates(W, PIN)
    log("discographies", len(S.disc), "follows", len(fol), "oldest follow", pd.Timestamp(min(fol.values()), unit="ms").date(), "tralbum dates", len(tdate))
    e = W.edges[W.edges.src == "list"].assign(ent=lambda d: d.key.map(S.to_a))
    first_buy = e.groupby("ent").t.min().to_dict()
    ffans = W.follows                              # fans the person follows -> ms (0 unknown)
    fe = e[e.fan.isin(set(ffans))]
    num = lambda s: int(s[1:]) if isinstance(s, str) and s[1:].isdigit() else None
    alabel = W.meta.groupby("album")["label"].first().to_dict()
    rows = []
    for G, c in ek.person_cases(W, "album", origins=ek.cart_origins(W, "2022-01-01", 72), post_ship=False):
        T = c.origin
        fb = {b for b, t in fol.items() if t < T}
        U = S.universe(T); UF = S.universe(T, fb)
        Gx, n0 = SU.extend(G, UF)
        N = len(Gx.ents); idx = Gx.ent_index
        Hg = G.hist([c.history]); mask = list(Gx.hist([c.history])[0].indices)
        pad = lambda s: np.concatenate([np.asarray(s, np.float32).ravel(), np.zeros(N - n0, np.float32)])
        P = pad(bl.popularity(G, Hg, [-1], 60)[0])
        sc = {"pop|w=60": P, "pop|w=120": pad(bl.popularity(G, Hg, [-1], 120)[0])}
        mix = lambda s: SU.merge([SU.order(s), SU.order(P)], mask, N)

        def newest(UU, keep=None):
            s = np.zeros(N, np.float32)
            for x, (b, l, d) in UU.items():
                if keep is None or S.ent_src[x] & keep:
                    s[idx[x]] = 1 + d / 1e13
            return s
        for name, s in (("feed", newest(U, fb)), ("feedF", newest(UF, fb)), ("rec", newest(U))):
            sc[name] = s; sc[f"{name}-mix"] = mix(s)
        # per-target flags
        win = fe[(fe.t >= T - 14 * ek.DAY) & (fe.t < T)]
        win = win[[ffans.get(f, 0) < T for f in win.fan]]      # followed before T (0 = date unknown: counted)
        fan_bought = set(win.ent)
        fl = []
        for t in c.targets:
            own_t = set(S.ent_src.get(t, set())) | {x for x in (num(S.album_band.get(t)), num(alabel.get(t))) if x}
            cold = t not in G.ent_index
            rd = S.ent[t][2] if t in S.ent else tdate.get(t, np.nan)
            age = (T - rd) / ek.DAY if rd == rd else np.nan
            young = bool(age <= 14) if age == age else None
            fol_t = bool(own_t & fb)
            fl.append((t, cold, (not cold) or first_buy.get(t, np.inf) < T, age,
                       "unknown" if young is None else "young" if young else "old", fol_t, t in fan_bought,
                       bool((young and fol_t) or (t in fan_bought))))
        fl = pd.DataFrame(fl, columns=["target", "cold", "avail", "age_d", "agecls", "followed", "fan_bought", "feed_deliv"])
        for name, s in sc.items():
            for ts in (None, 0):
                r = ek.evaluate(Gx, [c], np.asarray(s)[None, :], name, tie_seed=ts)
                r["tie"] = "idx" if ts is None else "seed0"
                rows.append(r.merge(fl, on="target"))
        log(pd.Timestamp(T, unit="ms").date(), len(c.targets), "targets; old", int((fl.agecls == "old").sum()), "young", int((fl.agecls == "young").sum()),
            "unk", int((fl.agecls == "unknown").sum()), "deliv", int(fl.feed_deliv.sum()))
    R = pd.concat(rows); R.to_parquet(OUT); log("done", len(R), OUT)
