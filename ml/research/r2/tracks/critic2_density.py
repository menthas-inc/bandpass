"""Critic 2 density sensitivity (light level fanCap 1,000 ~ 20% of the graph fans; 50%): buyers from a hash subsample of
the strict as-of graph's fans. Otherwise critic2_holdout.py.

Critic 2: prereg addendum 1's confirmatory P1 on the uniform holdout (holdout-2026-10-18.csv), 0 calls.

W rebuilt from crawl-20261018T004154 (the first snapshot with all 1,924 holdout jobs done). Holdout fans in the
train and val buckets; history = their own page items before T, targets = single-track page items in [T, T + 90 d),
the person's items excluded (evalkit's convention, as in R0). In-sample buyers from the strict as-of track graph.
Within-album candidates, sizes, featured ids and the rankers are tracks.py's within(), copied. Known-size albums,
n >= 2, 72 h carts, fan-clustered bootstrap, weights 1 / pi (constant in the csv, so equal).

    ml/bin/py research/r2/tracks/critic2_holdout.py
"""
import sys, sqlite3, zlib, time
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
from lib.bpdata import responses, load_export

PIN = "data/snapshots/crawl-20261018T004154.db"
D = "research/r2/tracks/"
t0 = time.time()
log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)
W = ek.load_world(snapshot=PIN)
log("world", len(W.edges), "edges")
ALB = W.meta["album"].to_dict()
conn = sqlite3.connect(f"file:{PIN}?mode=ro", uri=True)
H = pd.read_csv("data/holdout/holdout-2026-10-18.csv")
PI = dict(zip(H.fan_id.astype(int), H.pi))

TL, FEAT, POS, NST = {}, {}, {}, {}
for p, b, _ in responses(conn, "tralbum_details"):
    if p["tralbum_type"] == "a":
        a = f"a{p['tralbum_id']}"
        TL.setdefault(a, {f"t{t['track_id']}": t.get("track_num") for t in b.get("tracks") or []})
        if b.get("featured_track_id") not in (None, "None"):
            FEAT.setdefault(a, f"t{b['featured_track_id']}")
for k, v in load_export().raw["storage"].items():
    if k.startswith("release:") and v["release"].get("type") == "a":
        r = v["release"]
        TL.setdefault(f"a{r['id']}", {f"t{t['id']}": t.get("num") for t in r.get("tracks", [])})
for p, b, _ in responses(conn, "collection_items"):
    for it in b.get("items", []):
        k = f"{it['tralbum_type']}{it['tralbum_id']}"
        if it["tralbum_type"] == "a":
            if it.get("featured_track") and not it.get("featured_track_is_custom") and int(it["fan_id"]) != W.person:
                FEAT.setdefault(k, f"t{it['featured_track']}")
            if it.get("num_streamable_tracks"):
                NST.setdefault(k, int(it["num_streamable_tracks"]))
        elif it.get("featured_track_number"):
            POS.setdefault(k, int(it["featured_track_number"]))
KNOWN = {}
for k, a in ALB.items():
    if k[0] == "t" and a != k and k in POS:
        KNOWN.setdefault(a, {})[k] = POS[k]
for a, tl in TL.items():
    KNOWN.setdefault(a, {}).update({k: p for k, p in tl.items() if p})
log("tracklists", len(TL), "featured", len(FEAT), "positions", len(POS), "sizes", len(NST))


def size(a):
    if a[0] == "t":
        return 1
    if a in TL:
        return len(TL[a])
    kn = KNOWN.get(a, {})
    return max([NST.get(a, 0), len(kn)] + list(kn.values()))


RANKERS = ("rstar", "feat", "pos", "buyers")


def within(a, owned, buyers, targets):   # tracks.py within(), the thresholded rankers left out
    if a[0] == "t":
        return 1, {t: {r: 0 for r in RANKERS} for t in targets}, "single"
    kn = dict(KNOWN.get(a, {}))
    f = FEAT.get(a)
    if f and f not in kn:
        kn[f] = POS.get(f)
    for t in targets:
        if t not in kn and a not in TL:
            kn[t] = POS.get(t)
    n = size(a)
    src = "tl" if a in TL else "nst" if a in NST else "unknown"
    used = {p for p in kn.values() if p}
    free = [p for p in range(1, n + 1) if p not in used][: max(0, n - len(kn))]
    cand = [(k, p) for k, p in kn.items() if k not in owned] + [(None, p) for p in free]
    rnd = lambda k, p: zlib.crc32(f"{a}:{k}:{p}".encode())
    feats = [(k, p or 10**6, buyers(k) if k else 0, int(k is not None and k == f), rnd(k, p)) for k, p in cand]
    keyf = {"rstar": lambda x: (-x[2], -x[3], x[1], x[4]), "feat": lambda x: (-x[3], x[1], x[4]),
            "pos": lambda x: (x[1], x[4]), "buyers": lambda x: (-x[2], x[4])}
    out = {t: {} for t in targets}
    for r, kf in keyf.items():
        order = [x[0] for x in sorted(feats, key=kf)]
        for t in targets:
            out[t][r] = order.index(t) if t in order else None
    return len(cand), out, src


hf = {f for f in PI if ek.bucket(f) in ("train", "val")}
E = W.edges[(W.edges.src == "p100") & W.edges.fan.isin(hf)]
log("holdout fans train/val", len(hf), "with pages", E.fan.nunique())
mine = set(W.owned)
rows = []

def _cut(name, T, buyers, FR):
        nf = 0
        for f, g in E.groupby("fan"):
            hist = set(g.key[g.t < T])
            fut = g[(g.t >= T) & (g.t < T + ek.HORIZON) & (g.key.str[0] == "t")]
            fut = fut[~fut.key.isin(hist | mine)].sort_values("t").drop_duplicates("key")
            if fut.empty:
                continue
            nf += 1
            by_alb = {}
            for t in fut.key:
                by_alb.setdefault(ALB.get(t, t), []).append(t)
            tt = dict(zip(fut.key, fut.t))
            for a, ts in by_alb.items():
                n, wr, src = within(a, hist, buyers, ts)
                for t in ts:
                    rows.append(dict(fr=FR, fan=int(f), tag=name, target=t, album=a, n=n, n_src=src, tt=tt[t], nhist=len(hist),
                                     ingraph=int(f) in Gt.fan_index, buyers_t=buyers(t), w=1 / PI[int(f)],
                                     **{f"w_{r}": wr[t][r] for r in RANKERS}))
        log(name, FR, nf, 'fans', len(rows), 'rows')


for name, T in (("T1", "2026-07-01"), ("T2", "2026-04-01"), ("T3", "2026-01-01")):
    T = ek.ms(T)
    Gt = ek.as_of(W, T, "track", strict=True)
    for FR in (0.2, 0.5):
        keep = np.array([zlib.crc32(str(f).encode()) % 1000 < FR * 1000 for f in Gt.fans])
        POP = np.asarray(Gt.X[keep].sum(0)).ravel()
        buyers = lambda k, P=POP: float(P[Gt.ent_index[k]]) if k in Gt.ent_index else 0.0
        _cut(name, T, buyers, FR)
    continue
R = pd.DataFrame(rows)
R.to_parquet(D + "critic2_rows_density.parquet")
log("done")
