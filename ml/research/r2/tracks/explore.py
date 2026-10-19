"""r2-tracks exploration: the person's single-track targets on carts since 2024, their albums, and what we know of the
albums' tracklists (tralbum_details tracks[], export release:, collection answers' featured_track). 0 calls."""
import sys, json, sqlite3, pickle, time
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
from lib.bpdata import responses, load_export
PIN = "data/snapshots/crawl-20261017T222218.db"
t0 = time.time()
W = ek.load_world(PIN)
print("world", time.time() - t0, flush=True)
pickle.dump(W, open("research/r2/tracks/W.pkl", "wb"))
conn = sqlite3.connect(f"file:{PIN}?mode=ro", uri=True)
# tracklists: album key -> list of (track key, num), featured
TL, FEAT = {}, {}
for p, b, _ in responses(conn, "tralbum_details"):
    k = f"{p['tralbum_type']}{p['tralbum_id']}"
    a = f"a{b['album_id']}" if b.get("album_id") not in (None, "None") else k
    tr = [(f"t{t['track_id']}", t.get("track_num")) for t in b.get("tracks") or []]
    if p["tralbum_type"] == "a":
        TL.setdefault(a, tr)
        if b.get("featured_track_id"):
            FEAT.setdefault(a, f"t{b['featured_track_id']}")
x = load_export()
for k, v in x.raw["storage"].items():
    if k.startswith("release:"):
        r = v["release"]
        if r.get("type") == "a":
            TL.setdefault(f"a{r['id']}", [(f"t{t['id']}", t.get("num")) for t in r.get("tracks", [])])
# featured track and position from every collection answer
POS, NSTREAM = {}, {}
for p, b, _ in responses(conn, "collection_items"):
    for it in b.get("items", []):
        k = f"{it['tralbum_type']}{it['tralbum_id']}"
        if it["tralbum_type"] == "a":
            if it.get("featured_track"):
                FEAT.setdefault(k, f"t{it['featured_track']}")
            if it.get("num_streamable_tracks"):
                NSTREAM.setdefault(k, it["num_streamable_tracks"])
        elif it.get("featured_track_number"):
            POS.setdefault(k, it["featured_track_number"])
pickle.dump(dict(TL=TL, FEAT=FEAT, POS=POS, NSTREAM=NSTREAM), open("research/r2/tracks/meta.pkl", "wb"))
print("tracklists", len(TL), "featured", len(FEAT), "track positions", len(POS), "nstream", len(NSTREAM))

origins = ek.cart_origins(W, "2024-01-01", 72)
alb = W.meta["album"].to_dict()
ts = sorted(W.owned.values())
rows = []
for i, o in enumerate(origins):
    end = min(origins[i + 1], ek.SHIP) if i + 1 < len(origins) else ek.SHIP
    tag = "pre"
    if o >= ek.SHIP:
        tag, end = "post", max(ts) + 1
    hist = {k for k, at in W.owned.items() if at < o}
    hist_alb = {alb.get(k, k) for k in hist}
    for k, at in W.owned.items():
        if o <= at < end and k not in hist:
            a = alb.get(k, k)
            tl = TL.get(a)
            rows.append(dict(origin=o, tag=tag, key=k, kind=k[0], album=a, folded=a != k, tl=tl is not None, n_tl=len(tl) if tl else np.nan,
                             in_tl=bool(tl) and k in {t for t, _ in tl}, feat=FEAT.get(a), is_feat=FEAT.get(a) == k, pos=POS.get(k),
                             nstream=NSTREAM.get(a), alb_owned_before=a in hist_alb))
D = pd.DataFrame(rows)
D.to_parquet("research/r2/tracks/targets.parquet")
print(D.groupby("tag").size())
t = D[D.kind == "t"]
print("track targets", len(t), "carts", t.origin.nunique())
print("folded into an album", t.folded.mean().round(3))
print("album tracklist known", t.tl.mean().round(3), "target in tracklist", t.in_tl.mean().round(3))
print("featured known", t.feat.notna().mean().round(3), "is featured", t.is_feat.mean().round(3), "among featured known", t[t.feat.notna()].is_feat.mean().round(3))
print("position known", t.pos.notna().mean().round(3)); print(t.pos.value_counts().sort_index().head(12))
print("tracklist size", t.n_tl.describe())
print("album partly owned before T", t.alb_owned_before.mean().round(3))
print("targets per album within a cart", t.groupby(["origin", "album"]).size().value_counts().sort_index())
