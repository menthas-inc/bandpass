"""The fan graph's Scenes layer (the person's ask, 2026-10-19): each fan's main broad scene and, inside it, their main
niche, from ml/research/lead/scenes (levels.npz). Adds nodes.sb (legend index of the broad scene, -1 for one outside
the legend), nodes.sn (a shade step 0-4 for the niche inside it) and scenes.broad (the legend: names from labels).
Rewrites data/graph/graph.json atomically. Run after build.py and scenes.py person: ml/bin/py graph/scenes_layer.py"""
import glob, json, os
from collections import Counter
import numpy as np, pandas as pd

DATA = "/work/data"; G = f"{DATA}/graph/graph.json"; LEGEND = 12; SHADES = 5
D = json.load(open(G)); N = D["nodes"]; n = len(N["x"])

fans = N.get("f")
if fans is None:
    # Graphs built before the fan ids were kept: the build's own order from its extract, checked against the stored names.
    O = pd.read_csv(f"{DATA}/graph/extract/owned.tsv", sep="\t", usecols=["fan", "album"]).drop_duplicates()
    held = O.album.value_counts(); counted = O[O.album.isin(held.index[held >= 3])].groupby("fan").size()
    me = json.load(open(f"{DATA}/scenes/person.json"))["fan"]
    fans = sorted(set(counted.index[counted >= 5]) | ({me} if me in set(O.fan) else set()))
    U = pd.read_csv(f"{DATA}/graph/extract/urls.tsv", sep="\t", keep_default_na=False).set_index("fan").path
    bad = sum(1 for f, u in zip(fans, N["u"]) if U.get(f, "") != u)
    assert len(fans) == n and bad == 0, f"fan order does not match the graph ({len(fans)} vs {n}, {bad} names differ): rebuild the graph"
    N["f"] = [int(f) for f in fans]

lv = np.load(f"{DATA}/scenes/levels.npz"); col = pd.Index(lv["items"]); broad, niche = lv["broad"], lv["niche"]
R = max((d for d in glob.glob(f"{DATA}/dataset/v*") if os.path.basename(d)[1:].isdigit()), key=lambda d: int(os.path.basename(d)[1:]))
C = pd.read_parquet(f"{R}/tables/collection.parquet", columns=["fan_id", "album", "band_id", "label_id", "sale_item_type"]).dropna(subset=["album"])
C["ent"] = np.where(C.sale_item_type.isin(["s", "i"]) & C.band_id.notna(), -C.band_id.fillna(0).astype("int64"), C.album.astype("int64"))
C["j"] = col.get_indexer(C.ent.to_numpy()); C = C[C.j >= 0]
C["b"] = broad[C.j]; C["m"] = niche[C.j]
by = C.groupby("fan_id")
main_b = by.b.agg(lambda s: s.value_counts().idxmax())
main_n = C.assign(mb=C.fan_id.map(main_b)).query("b == mb").groupby("fan_id").m.agg(lambda s: s.value_counts().idxmax())

fb = pd.Series(fans).map(main_b); legend_ids = fb.value_counts().index[:LEGEND].tolist()
names = json.load(open(f"{DATA}/scenes/names.json")); Lb = {int(k): v for k, v in names["labels"].items()}
meta = C.drop_duplicates("album").set_index("album")
def name_of(b):
    members = [x for x in lv["items"][broad == b] if x > 0]
    labels = Counter(Lb.get(int(x), "") for x in meta.label_id.reindex(members).dropna()).most_common(3)
    return " / ".join(l for l, _ in labels if l)[:60] or f"scene {b}"
legend = [{"id": int(b), "name": name_of(b), "fans": int((fb == b).sum())} for b in legend_ids]
idx = {b: i for i, b in enumerate(legend_ids)}
# A niche's shade: its rank among the niches that lead some fan inside that broad scene, cycled over the steps.
fn = pd.Series(fans).map(main_n)
rank = {}
for b in legend_ids:
    for r, m in enumerate(fn[fb == b].value_counts().index): rank[m] = r % SHADES
N["sb"] = [idx.get(b, -1) if b == b else -1 for b in fb]
N["sn"] = [int(rank.get(m, 0)) if m == m else 0 for m in fn]
D["scenes"] = {"broad": legend, "built_at": int(pd.Timestamp.now().value // 10**6)}
json.dump(D, open(G + ".tmp", "w"), separators=(",", ":")); os.replace(G + ".tmp", G)
print(f"{n:,} fans; {sum(1 for s in N['sb'] if s >= 0):,} in the {len(legend)} legend scenes:", ", ".join(f"{l['name']} ({l['fans']})" for l in legend))
