"""D1 (prereg.md): the purchase channel. How much one cart (the 43 post-ship purchases) moves the overlap-ranked fan selection.
Plus an exploratory trend fit of the person's ceiling on origin date (E2 follow-up, not pre-registered)."""
import sys, pickle, json, sqlite3
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
import lib.evalkit as ek
from lib.bpdata import load_export
W = pickle.load(open("/work/research/r1/loop/world.pkl", "rb"))
x = load_export()
mine = set(W.owned) | set(W.wished)
post = {k for k, t in W.owned.items() if t >= ek.SHIP}
e = W.edges[(W.edges.src == "list") & W.edges.key.isin(mine)]
print("dated lists of the person's items:", e.key.nunique(), "of", len(mine), "; post-ship items with a list:", len(post & set(e.key)))
full = e.groupby("fan").key.nunique()
pre = e[~e.key.isin(post)].groupby("fan").key.nunique().reindex(full.index, fill_value=0)
graph = set(x.fans.fan_id.astype(int))
def top(s, n=5000):
    return set(s.sort_values(ascending=False, kind="stable").index[:n]) if True else None
order = lambda s: s.to_frame("n").assign(f=s.index).sort_values(["n", "f"], ascending=[False, True]).index
for n in (1000, 5000, 15000):
    a, b = set(order(full)[:n]), set(order(pre)[:n])
    print(f"top {n}: replaced by the cart {len(a - b)} ({100 * len(a - b) / n:.1f}%), 1-Jaccard {1 - len(a & b) / len(a | b):.3f}")
gain = full - pre
print("fans on a post-ship list:", int((gain > 0).sum()), "; with 2+ post-ship items:", int((gain >= 2).sum()))
new5 = full[(full >= 5) & ~full.index.isin(graph)]
only = new5[pre.reindex(new5.index) < 5]
print("bg-round0-style new candidates (5+ shared, not in graph):", len(new5), "; qualify only through the cart:", len(only))
# bg_round0's actual order: max(mod_date) as a raw string 'dd Mon yyyy ...' (lexicographic)
conn = sqlite3.connect("file:/work/data/snapshots/crawl-20261017T184704.db?mode=ro", uri=True)
q = "select json_extract(params,'$.fan_id'), j.id from jobs j where requester='bg-round0' order by j.id"
bg = pd.DataFrame(conn.execute(q).fetchall(), columns=["fan", "jid"])
first_n = len(graph) - 1
newpart = bg.iloc[first_n:].reset_index(drop=True)
newpart["rank"] = range(len(newpart))
newpart["cart_only"] = newpart.fan.isin(only.index)
newpart["on_cart_list"] = newpart.fan.isin(gain[gain > 0].index)
newpart["shared"] = newpart.fan.map(full)
# true newest membership and the day-of-month the lexicographic order sorts by
last = e.groupby("fan").t.max()
newpart["newest"] = pd.to_datetime(newpart.fan.map(last), unit="ms")
from scipy.stats import spearmanr
print("bg-round0 new part:", len(newpart), "; spearman(rank, true newest):", round(spearmanr(newpart["rank"], -newpart.newest.astype("int64")).statistic, 3),
      "; spearman(rank, -shared):", round(spearmanr(newpart["rank"], -newpart.shared).statistic, 3))
for k in (500, 1000, 2000, 6000):
    h = newpart.iloc[:k]
    print(f"  first {k}: share on a post-ship list {h.on_cart_list.mean():.3f}, cart-only {h.cart_only.mean():.3f}, median shared {h.shared.median()}")
print("  overall share of the 5+ pool on a post-ship list:", round(new5.index.isin(gain[gain > 0].index).mean(), 3))
# fetched so far by bg-round0 in the pinned snapshot
done = set(int(f) for (f,) in conn.execute("select json_extract(params,'$.fan_id') from jobs where requester='bg-round0' and state='done'"))
print("bg-round0 done in snapshot:", len(done), "; of the new part done:", int(newpart.fan.isin(done).sum()))

# ---- exploratory: the person's ceiling trend on origin date (E2 follow-up)
R, po = pickle.load(open("/work/research/r1/loop/e2_rows.pkl", "rb"))[False]
pre_r = R[R.tag == "pre"]
from sklearn.linear_model import LogisticRegression
def fit_pred(df):
    X = ((df.origin.values - ek.SHIP) / (365 * ek.DAY)).reshape(-1, 1)
    m = LogisticRegression(C=1e6).fit(X, df.in_universe.astype(int))
    return m.predict_proba([[0.0]])[0, 1]
rnd = np.random.default_rng(0)
orgs = pre_r.origin.unique()
bs = []
for _ in range(1000):
    pick = rnd.choice(orgs, len(orgs))
    d = pd.concat([pre_r[pre_r.origin == o].sample(frac=1, replace=True, random_state=int(rnd.integers(1 << 30))) for o in pick])
    bs.append(fit_pred(d))
print(f"trend-predicted ceiling at SHIP from pre-ship origins: {100 * fit_pred(pre_r):.1f} [{100 * np.quantile(bs, .025):.1f}, {100 * np.quantile(bs, .975):.1f}] ; observed post-ship {100 * po.in_universe.mean():.1f}")
print("pooled pre-ship ceiling:", round(100 * pre_r.in_universe.mean(), 1), "; mean over origins:", round(100 * pre_r.groupby('origin').in_universe.mean().mean(), 1))
