"""The true cold start: TC targets with no in-graph sale before T (outside G). How many a discography of the fan's own
bands (or, on the probe fans, followed bands) would put in reach, and how young they are by crawled release date (K4).
    ml/bin/py research/r3/age-route/reach.py     -> out/reach.md   (0 calls)"""
import glob, json, pickle, sqlite3, sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/age-route")
import numpy as np, pandas as pd
from lib import evalkit as ek
from lib.bpdata import responses
D = "/work/research/r3/age-route/out/"
W = pickle.load(open(D + "W.pkl", "rb"))
to = ek.unit_of(W, "album")
band = W.meta.band.to_dict(); label = W.meta.label.to_dict()
ent_band = {}
for k, a in W.meta.album.items():
    ent_band.setdefault(a, band.get(k))
ent_label = {}
for k, a in W.meta.album.items():
    l = label.get(k)
    if l and l.startswith("l"):
        ent_label.setdefault(a, l)
# crawled release dates (stratify only): tralbum_details and band_details discographies
con = sqlite3.connect(f"file:{W.name}?mode=ro", uri=True)
rel = {}
for q, b, _ in responses(con, "tralbum_details"):
    rd = b.get("release_date") if isinstance(b, dict) else None
    if rd and str(rd).isdigit():
        rel.setdefault(to(f"{q['tralbum_type']}{q['tralbum_id']}"), int(rd) * 1000)
for q, b, _ in responses(con, "band_details"):
    for d in (b.get("discography") or []) if isinstance(b, dict) else []:
        if d.get("release_date") and d.get("item_id"):
            try:
                rel.setdefault(to(f"{'a' if d.get('item_type') == 'album' else 't'}{d['item_id']}"), ek.ms(pd.Timestamp(d["release_date"])))
            except Exception:
                pass
fol = {}
for r in json.load(open(D + "probe_follows.json")):
    if r["date_followed"]:
        fol.setdefault(int(r["fan"]), []).append((str(r["band_id"]), ek.ms(r["date_followed"])))
R = pd.concat([pd.read_parquet(p) for p in sorted(glob.glob(D + "tc_*.parquet")) if "_pool" not in p and "_test" not in p])
R = R[R.ranker == "pop60m"]
S = pd.read_parquet(D + "strata_full.parquet"); uni = set(S[S.stratum == "uniform"].fan)
R = R[R.fan.isin(uni)]
P = W.edges[(W.edges.src == "p100") & W.edges.fan.isin(set(R.fan))]
hist = {f: (g.t.values, g.key.map(to).values) for f, g in P.groupby("fan")}
L = []
say = lambda *a: (print(*a), L.append(" ".join(map(str, a))))
out = []
for r in R.itertuples():
    ts, es = hist[r.fan]
    h = set(es[ts < r.origin])
    hb = {ent_band.get(e) for e in h} - {None}; hl = {ent_label.get(e) for e in h} - {None}
    fb = {f"b{b}" for b, at in fol.get(r.fan, []) if at < r.T} | {f"l{b}" for b, at in fol.get(r.fan, []) if at < r.T}
    tb, tl = ent_band.get(r.target), ent_label.get(r.target)
    rd = rel.get(r.target, np.nan)
    out.append((r.fan, r.T, r.target, np.isfinite(r.age), tb in hb, tl in hl if tl else False, (tb in fb or (tl in fb if tl else False)), r.fan in fol,
                (r.T - rd) / ek.DAY if rd == rd else np.nan, ek.bucket(r.fan)))
X = pd.DataFrame(out, columns=["fan", "T", "target", "inG", "ownband", "ownlabel", "followed", "probe", "rel_age_at_T", "bucket"])
X.to_parquet(D + "reach_rows.parquet")
for b in ("train", "val"):
    x = X[X.bucket == b]; o = x[~x.inG]
    say(f"\n## TC uniform {b}: {len(x)} targets, {int((~x.inG).sum())} not in G ({100 * (~x.inG).mean():.1f}%)")
    say(f"- of the not-in-G: by an owned band {100 * o.ownband.mean():.1f}%, owned label {100 * o.ownlabel.mean():.1f}%, either {100 * (o.ownband | o.ownlabel).mean():.1f}%")
    op = o[o.probe]
    if len(op):
        say(f"- probe fans ({op.fan.nunique()} fans, {len(op)} not-in-G targets): followed band or label {100 * op.followed.mean():.1f}%, owned or followed {100 * (op.followed | op.ownband | op.ownlabel).mean():.1f}%")
    ig = x[x.inG]
    say(f"- in G, for comparison: owned band {100 * ig.ownband.mean():.1f}%")
    for nm, s in (("not in G", o), ("in G", ig)):
        d = s.rel_age_at_T.dropna()
        say(f"- release date known for {len(d)} of {len(s)} {nm}: released before T {100 * (d > 0).mean():.0f}%, within 60 d before T {100 * ((d > 0) & (d <= 60)).mean():.0f}%, after T (pre-order or later) {100 * (d <= 0).mean():.0f}%; median age at T {d.median():.0f} d")
open(D + "reach.md", "w").write("\n".join(L) + "\n")
