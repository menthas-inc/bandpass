"""The person's scenes, named, and a fan's collection re-sorted by them -> data/scenes/report.md (names stay on the laptop).
Run after scenes.py person and names.py: ml/bin/py research/lead/scenes/report.py [fan_id ...]"""
import glob, json, os, sys
from collections import Counter
import numpy as np, pandas as pd

DATA = "/work/data"; OUT = f"{DATA}/scenes"
names = json.load(open(f"{OUT}/names.json"))
A = {int(k): v for k, v in names["albums"].items()}; B = {int(k): v for k, v in names["bands"].items()}; Lb = {int(k): v for k, v in names["labels"].items()}
P = json.load(open(f"{OUT}/person.json")); lv = np.load(f"{OUT}/levels.npz"); items = lv["items"]; col = pd.Index(items)
scores = np.load(f"{OUT}/person_scores.npy")
R = max((d for d in glob.glob(f"{DATA}/dataset/v*") if os.path.basename(d)[1:].isdigit()), key=lambda d: int(os.path.basename(d)[1:]))
C = pd.read_parquet(f"{R}/tables/collection.parquet", columns=["fan_id", "album", "band_id", "label_id", "sale_item_type"])
meta = C.drop_duplicates("album").set_index("album")[["band_id", "label_id"]]


def item_name(e):
    e = int(e)
    if e < 0: return f"{B.get(-e, f'band {-e}')} (subscription series)"
    t, band = A.get(e, ["", ""]); return f"{t or e} by {band or '?'}"


def describe(level, c):
    """A community's tell: its most common labels and bands among its members."""
    members = items[lv[level] == c]
    m = meta.reindex([x for x in members if x > 0])
    labels = Counter(Lb.get(int(x), "") for x in m.label_id.dropna()).most_common(3)
    bands = Counter(B.get(int(x), "") for x in m.band_id.dropna()).most_common(3)
    return ", ".join(n for n, _ in labels if n) or "no labels known", ", ".join(n for n, _ in bands if n)


out = [f"# Your scenes ({P['albums_in_graph']} of your albums are in the graph)", ""]
for level in ("broad", "mid", "niche"):
    out += [f"## {level.capitalize()}", "", "| Your albums | Share | Lift over everyone | Size | Labels | Bands | Examples |", "| --- | --- | --- | --- | --- | --- | --- |"]
    for r in P["profile"][level][:10]:
        labels, bands = describe(level, r["community"])
        ex = "; ".join(item_name(x) for x in r["members"][:3])
        out.append(f"| {r['yours']} | {r['share']:.1%} | {r['lift']}x | {r['size']:,} | {labels} | {bands} | {ex} |")
    out.append("")

for fan in [int(x) for x in sys.argv[1:]] or [1124982]:
    mine = set(C[C.fan_id == P["fan"]].album.dropna().astype(int))
    theirs = C[(C.fan_id == fan)]
    ents = np.where(theirs.sale_item_type.isin(["s", "i"]), -theirs.band_id.fillna(0).astype("int64"), theirs.album.fillna(0).astype("int64"))
    ents = [e for e in dict.fromkeys(ents) if e and e not in mine]
    j = col.get_indexer(ents)
    ranked = sorted(((scores[k] if k >= 0 else 0.0, e) for k, e in zip(j, ents)), reverse=True)
    out += [f"## Fan {fan}'s collection, sorted by your scenes", "", f"{len(ents)} albums you don't own, {int((j >= 0).sum())} of them in the graph.", "",
            "| Rank | Album | Your niche | Score |", "| --- | --- | --- | --- |"]
    for i, (s, e) in enumerate(ranked[:20], 1):
        k = col.get_loc(e) if e in col else None
        niche = describe("niche", lv["niche"][k])[0] if k is not None else "not in the graph"
        out.append(f"| {i} | {item_name(e)} | {niche} | {s:.2e} |")
    out += ["", f"Bottom of their list: " + "; ".join(item_name(e) for _, e in ranked[-5:]), ""]

open(f"{OUT}/report.md", "w").write("\n".join(out))
print(f"wrote {OUT}/report.md")
