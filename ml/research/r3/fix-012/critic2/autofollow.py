"""Critic 2: is 'followed before the cart' just Bandcamp's follow-on-purchase? 0 calls.
For the probe fans' known-band TC targets, gap between the band's follow date and the fan's first purchase of that band."""
import glob, sqlite3, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib.bpdata import responses
from lib.evalkit import ms
D = "/work/research/r3/fix-012/out/"
F = pd.read_csv(D + "follows_probe.csv")
F["t"] = pd.to_datetime(F.date_followed, format="%d %b %Y %H:%M:%S GMT", utc=True, errors="coerce").dt.as_unit("ms").astype("int64")  # critic 2: pandas 3 parses to us, so // 1e6 gave seconds
fans = set(F.fan)
K = pd.concat([pd.read_parquet(p) for p in glob.glob(D + "r4kind_tc_*.parquet")])
K = K[(K.kind == "known") & K.fan.isin(fans)]
conn = sqlite3.connect("file:/work/data/snapshots/crawl-20261018T183556.db?mode=ro", uri=True)
first = {}
for p, b, _ in responses(conn, "collection_items"):
    for it in b.get("items", []):
        f = int(it["fan_id"])
        if f in fans and it.get("purchased") not in (None, "None") and it.get("band_id") not in (None, "None"):
            k = (f, f"b{it['band_id']}"); t = ms(it["purchased"])
            first[k] = min(first.get(k, t), t)
fol = {(f, b): t for f, b, t in zip(F.fan, F.band, F.t)}
rows = []
for f, o, b in zip(K.fan, K.origin, K.band):
    tf, tp = fol.get((f, b)), first.get((f, b))
    rows.append((f, b, o, tf, tp))
R = pd.DataFrame(rows, columns=["fan", "band", "origin", "tfol", "tfirst"])
print("known-band TC targets of probe fans:", len(R), "fans", R.fan.nunique())
print("with follow date:", R.tfol.notna().sum(), " with first-purchase date:", R.tfirst.notna().sum())
B = R.dropna().drop_duplicates(["fan", "band"])
g = (B.tfol - B.tfirst) / 86400000
print("(fan, band) pairs with both:", len(B))
print("follow minus first purchase, days: quantiles", np.round(np.quantile(g, [0.05, 0.25, 0.5, 0.75, 0.95]), 3).tolist())
for lo, hi in ((-1e9, -1), (-1, 1), (1, 1e9)):
    print(f"  in [{lo}, {hi}) days:", int(((g >= lo) & (g < hi)).sum()))
# all follows of probe fans against their purchases of the same band (not only targets)
A = [(f, b, t, first[(f, b)]) for f, b, t in zip(F.fan, F.band, F.t) if (f, b) in first and t == t]
A = pd.DataFrame(A, columns=["fan", "band", "tfol", "tfirst"]); ga = (A.tfol - A.tfirst) / 86400000
print("all probe (fan, followed band) pairs with a purchase of that band:", len(A), "| within 1 day of first purchase:", int((ga.abs() < 1).sum()), f"({(ga.abs() < 1).mean():.0%})", "| follow > 1 day before first purchase:", int((ga < -1).sum()))
# bands bought by probe fans (non-truncated lists) that are not followed at all
tr = set(F[F.more_available == 1].fan)
bought = {k for k in first if k[0] in fans and k[0] not in tr}
nf = [k for k in bought if k not in fol]
print("non-truncated probe fans: bought bands", len(bought), "| of them not followed:", len(nf), f"({len(nf) / max(len(bought), 1):.0%})")
# the A4 follow state with the unit fixed
tr = set(F[F.more_available == 1].fan)
def st(f, o, b):
    t = fol.get((f, b))
    if t is not None and t == t:
        return "followed before" if t < o else "followed after"
    return "unknown" if f in tr else "not followed"
R["fs"] = [st(f, o, b) for f, o, b in zip(R.fan, R.origin, R.band)]
print("A4 follow state, unit fixed:", R.fs.value_counts().to_dict())
fb = R[R.fs == "followed before"].dropna()
print("followed-before targets with a first-purchase date: follow within 1 day of first purchase of the band:",
      int((((fb.tfol - fb.tfirst) / 86400000).abs() < 1).sum()), "of", len(fb))
R.to_parquet("/work/research/r3/fix-012/critic2/follow_state.parquet")
