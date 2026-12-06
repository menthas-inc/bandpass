"""The round's data, built once (task 4) on a tiny made-up release. Run:
uv run --no-project --python 3.12 --with numpy==2.5.4 --with scipy==1.18.1 --with pandas --with pyarrow python ml/research/scenes2/test_data.py"""
import json, os, sys, tempfile
import numpy as np, pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import data as S                 # noqa: E402  scenes2/data.py
D = S.cg()                       # the candidate model's own loaders (ml/cg/data.py)

DAY = 86_400_000
rng = np.random.default_rng(0)
train = [f for f in range(1, 400) if S.bucket(f) == "train"][:60]
val = [f for f in range(1, 400) if S.bucket(f) == "val"][:30]
PERSON = 999_999
rows = []
T_END = 100 * DAY
for f in train:                  # train fans buy in two blocks of albums: 1..20 or 21..40, early and late
    block = np.arange(1, 21) if f % 2 else np.arange(21, 41)
    for a in rng.choice(block, 10, replace=False): rows.append((f, int(a), int(rng.integers(0, T_END))))
for f in val:                    # val fans: 8 before the cutoff, 2 in the 30 days after, all in one block; plus albums 41, 42 bought together by val fans only
    block = np.arange(1, 21) if f % 2 else np.arange(21, 41)
    a = rng.choice(block, 10, replace=False)
    for x in a[:8]: rows.append((f, int(x), int(rng.integers(0, 60 * DAY))))
    for x in a[8:]: rows.append((f, int(x), int(rng.integers(75 * DAY, T_END))))
    for x in (41, 42): rows.append((f, x, 10 * DAY))
for a in (1, 2, 3, 21): rows.append((PERSON, a, 5 * DAY))
P = pd.DataFrame(rows, columns=["fan_id", "album", "purchased"])
P["item_type"] = "a"; P["item_id"] = P.album; P["band_id"] = (P.album + 1) // 2; P["label_id"] = np.nan; P["genre_id"] = 1.0
P["is_person"] = P.fan_id == PERSON
P["album"] = P.album.astype(float)

d = tempfile.mkdtemp(); rel = os.path.join(d, "v9"); os.makedirs(os.path.join(rel, "tables"))
P.to_parquet(os.path.join(rel, "tables", "collection.parquet"))
C = D.purchases(P)


def model(name, T, drop=()):     # a model folder: its catalogue, and near.bin with each album's k nearest (here: its block)
    m = os.path.join(d, name); os.makedirs(m)
    cat = D.Catalog(C[~C.album.isin(drop)], T); cat.save(os.path.join(m, "catalog.npz"))
    keys = cat.albums[cat.ids - 1]; k = 100
    rows = np.zeros((len(keys), k + 1), "<i8"); rows[:, 0] = keys
    for i, a in enumerate(keys):
        same = [b for b in keys if b != a and (b <= 20) == (a <= 20) and b <= 40][:k]; rows[i, 1:1 + len(same)] = same
    rows.tofile(os.path.join(m, "near.bin"))
    return m


ma = model("t-a", 90 * DAY, drop=(40,)); mb = model("t-b", T_END + 1)
out = os.path.join(d, "out")
cfg = {"k_co": 5, "days": 30, "fans": 1000, "min_hist": 5}
r1 = S.build(rel, ma, mb, out, **cfg)
man = json.load(open(os.path.join(out, "manifest.json")))
cat = D.Catalog.load(os.path.join(mb, "catalog.npz")); U = cat.albums[cat.ids - 1]

# 1. Albums are the newer model's albums with an id of their own, with band and buyers.
al = np.load(os.path.join(out, "albums.npz"))
assert list(al["id"]) == list(U) and len(al["band"]) == len(U) and al["buyers"].min() >= 5, al["id"]
# 2. near-a maps the older model's nearest onto these rows; an album it did not know (40) has no row of neighbours.
na = np.load(os.path.join(out, "graph-near-a.npz")); i40 = list(U).index(40)
assert (na["nbr"][i40] == -1).all() and (na["nbr"][0] >= 0).sum() > 0
assert set(U[na["nbr"][0][na["nbr"][0] >= 0]]) <= set(range(1, 21)), U[na["nbr"][0]]
# 3. Co-purchase reads training fans only: 41 and 42 are bought together by validation fans alone, so no edge joins them.
co = np.load(os.path.join(out, "graph-co.npz")); i41 = list(U).index(41)
assert list(U).index(42) not in set(co["nbr"][i41]), co["nbr"][i41]
assert set(U[co["nbr"][0][co["nbr"][0] >= 0]]) <= set(range(1, 21))
# 4. Fans: validation fans only, history before the cutoff, future in the days after it, two disjoint samples; the person apart.
fa, fb = np.load(os.path.join(out, "fans-a.npz")), np.load(os.path.join(out, "fans-b.npz"))
assert set(fa["fan"]) | set(fb["fan"]) <= set(val) and not set(fa["fan"]) & set(fb["fan"]) and len(fa["fan"]) + len(fb["fan"]) == len(val)
assert all(np.diff(fa["hist_ptr"]) >= 5) and all(np.diff(fa["fut_ptr"]) >= 1)
assert sorted(U[fa["person"]]) == [1, 2, 3, 21]
assert man["cutoff"] == man["T"] - 30 * DAY and man["pieces"]["fans-a"]["sha256"]
# 5. Built again: nothing is built and the manifest is the same; a piece removed is the only one built again.
r2 = S.build(rel, ma, mb, out, **cfg)
assert r2["built"] == [] and json.load(open(os.path.join(out, "manifest.json")))["pieces"] == man["pieces"], r2
os.remove(os.path.join(out, "graph-both.npz"))
r3 = S.build(rel, ma, mb, out, **cfg)
assert r3["built"] == ["graph-both"] and json.load(open(os.path.join(out, "manifest.json")))["pieces"] == man["pieces"], r3
# 6. "both": a thin album takes its near-a row, but one the older model did not know (40) keeps its co-purchase row.
out2 = os.path.join(d, "out2"); S.build(rel, ma, mb, out2, **{**cfg, "both_under": 10**6})
b2, c2 = np.load(os.path.join(out2, "graph-both.npz")), np.load(os.path.join(out2, "graph-co.npz"))
assert (b2["nbr"][i40] == c2["nbr"][i40]).all() and (b2["nbr"][i40] >= 0).any(), b2["nbr"][i40]
assert (b2["nbr"][0][:5] == na["nbr"][0][:5]).all()
# 7. The two for stability: both-b takes the newer model's row (it knew 40); both-30a keeps co-30's row where near-a has none.
bb, b30 = np.load(os.path.join(out2, "graph-both-b.npz")), np.load(os.path.join(out2, "graph-both-30a.npz"))
nb, c30 = np.load(os.path.join(out2, "graph-near-b.npz")), np.load(os.path.join(out2, "graph-co-30.npz"))
assert (bb["nbr"][i40] == nb["nbr"][i40][:5]).all() and (nb["nbr"][i40] >= 0).any(), bb["nbr"][i40]
assert (b30["nbr"][i40] == c30["nbr"][i40]).all() and (b30["nbr"][0][:5] == na["nbr"][0][:5]).all(), b30["nbr"][i40]
print("data: all passed")
