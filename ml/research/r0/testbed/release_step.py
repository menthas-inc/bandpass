"""H7 (prereg addendum 3): a learned release step on top of band co-purchase. One logistic regression, 8 fixed features,
trained on train-bucket fans at T0 = T - 90 days, scored on the album fan task's validation fans at T, paired with the
stored album rows. Writes out_h7/fan_album_T{1,2}.parquet and person_album_T1.parquet, prints the decisive table.

    ml/bin/py research/r0/testbed/release_step.py data/snapshots/crawl-20261017T154616.db
"""
import os, sys, time
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from scipy.stats import rankdata
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from lib import evalkit as ek, baselines as bl

D = "research/r0/testbed/"
OUT = D + "out_h7"
os.makedirs(OUT, exist_ok=True)
DAY = ek.DAY
t0 = time.time()
log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, file=sys.stderr, flush=True)
W = ek.load_world(sys.argv[1])
FEATS = ["band_rp3", "band_ease", "album_rp3", "pop_all", "pop_120", "age", "own_band", "own_label"]


def pct(S):
    """Within-case percentile of positive scores (0 for unscored)."""
    out = np.zeros_like(S, dtype=np.float32)
    for i in range(S.shape[0]):
        m = S[i] > 0
        if m.any():
            out[i, m] = rankdata(S[i, m]) / m.sum()
    return out


class Side:
    """The as-of graphs at one cutoff and the per-case feature builder."""

    def __init__(self, T, album_cases, band_hist, selves_b, Ga, Gb, drop_b):
        self.Ga, self.Gb = Ga, Gb
        n = len(album_cases)
        Hb = Gb.hist(band_hist)
        self.band_rp3 = pct(bl.rp3beta(Gb, Hb, selves_b, 0.75, 0.0))
        self.band_ease = pct(bl.EASE(Gb, drop_b).scores(Hb, 300))
        Ha = Ga.hist([c.history for c in album_cases])
        self.album_rp3 = pct(bl.rp3beta(Ga, Ha, [c.self_row for c in album_cases], 0.5, 0.0))
        b2i = Gb.ent_index
        self.a2b = np.array([b2i.get(b, -1) for b in Ga.attrs["band"].values])
        self.band = Ga.attrs["band"].values
        self.label = Ga.attrs["label"].values
        first = Ga.Tm.tocsc()  # first edge time per album: column min over stored times
        mins = np.full(len(Ga.ents), np.nan)
        for j in range(len(Ga.ents)):
            col = first.data[first.indptr[j]:first.indptr[j + 1]]
            if len(col):
                mins[j] = col.min()
        self.shared = np.stack([np.log1p(Ga.pop), np.log1p(bl.popularity(Ga, Ha[:1], [0], 120)[0]),
                                np.log1p(np.nan_to_num((T - mins) / DAY, nan=1e4))], 1).astype(np.float32)
        self.Ha = Ha
        self.cases = album_cases

    def features(self, i):
        idx = self.Ha[i].indices
        ob = pd.Series(self.band[idx]).value_counts()
        ol = pd.Series(self.label[idx]).value_counts()
        own_b = np.log1p(pd.Series(self.band).map(ob).fillna(0).values)
        own_l = np.log1p(pd.Series(self.label).map(ol).fillna(0).values)
        ok = self.a2b >= 0
        br = np.where(ok, self.band_rp3[i][np.maximum(self.a2b, 0)], 0)
        be = np.where(ok, self.band_ease[i][np.maximum(self.a2b, 0)], 0)
        return np.column_stack([br, be, self.album_rp3[i], self.shared, own_b, own_l]).astype(np.float32)


def side_for_fans(T, buckets):
    Ga = ek.as_of(W, T, "album")
    Gb = ek.as_of(W, T, "band")
    cases = ek.fan_cases(W, Ga, buckets=buckets)
    to_b = ek.unit_of(W, "band")
    selves_b = [Gb.fan_index[c.fan] for c in cases]
    band_hist = [[Gb.ents[j] for j in Gb.X[r].indices] for r in selves_b]
    log("side", pd.Timestamp(T, unit="ms").date(), buckets, "cases", len(cases))
    return Side(T, cases, band_hist, selves_b, Ga, Gb, selves_b)


def train(T):
    s = side_for_fans(T - 90 * DAY, ("train",))
    rnd = np.random.default_rng(0)
    X, y = [], []
    excl = s.Ga.excluded
    for i, c in enumerate(s.cases):
        F = s.features(i)
        hist = set(s.Ha[i].indices)
        pos = [s.Ga.ent_index[t] for t in c.targets if t in s.Ga.ent_index and s.Ga.ent_index[t] not in excl]
        bad = hist | set(pos) | excl
        neg = rnd.choice(len(s.Ga.ents), 400, replace=False)
        neg = [j for j in neg if j not in bad][:300]
        X.append(F[pos]); y += [1] * len(pos)
        X.append(F[neg]); y += [0] * len(neg)
    X = np.concatenate(X)
    sc = StandardScaler().fit(X)
    m = LogisticRegression(C=1.0, max_iter=2000).fit(sc.transform(X), np.array(y))
    log("trained at", pd.Timestamp(T - 90 * DAY, unit="ms").date(), "rows", len(y), "positives", int(sum(y)),
        "weights", dict(zip(FEATS, np.round(m.coef_[0], 3))))
    return sc, m


def score(s, sc, m):
    return np.stack([m.predict_proba(sc.transform(s.features(i)))[:, 1] for i in range(len(s.cases))]).astype(np.float32) + 1e-9


c = lambda t: f"{100 * t[0]:+.2f} [{100 * t[1]:+.2f}, {100 * t[2]:+.2f}]"
res = {}
for tag, T, folder in (("T1", ek.ms("2026-07-01"), "out"), ("T2", ek.ms("2026-04-01"), "out_T2")):
    p = f"{OUT}/fan_album_{tag}.parquet"
    if not os.path.exists(p):
        sc, m = train(T)
        s = side_for_fans(T, ("val",))
        ek.evaluate(s.Ga, s.cases, score(s, sc, m), "h7").to_parquet(p)
        if tag == "T1":
            Gp, case = ek.person_cases(W, "album", origins=[T], post_ship=False)[0]
            Gbp = ek.as_of(W, T, "band")
            to_b = ek.unit_of(W, "band")
            bh = sorted({to_b(k) for k, at in W.owned.items() if at < T})
            sp_ = Side(T, [case], [bh], [-1], Gp, Gbp, [])
            ek.evaluate(Gp, [case], score(sp_, sc, m), "h7").to_parquet(f"{OUT}/person_album_T1.parquet")
        del s
    h7 = pd.read_parquet(p)
    st = pd.read_parquet(f"{D}{folder}/fan_album.parquet")
    res[tag] = (h7, st)

print("| Cutoff | Cases | H7 R@20 | H7 - pop|w=120 R@20 (decisive) | H7 - pop|w=60 R@100 | H7 - pop|w=365 AUC | H7 - rp3|a=0.5,b=0.0 R@20 |")
print("|---|---|---|---|---|---|---|")
for tag, (h7, st) in res.items():
    g = lambda n: st[st.ranker == n]
    s = ek.summary(h7, 1000)
    print(f"| {tag} | {s['cases']} | {100 * s['recall@20'][0]:.2f} | {c(ek.paired(h7, g('pop|w=120'), 'recall@20'))} | {c(ek.paired(h7, g('pop|w=60'), 'recall@100'))} | "
          f"{c(ek.paired(h7, g('pop|w=365'), 'auc'))} | {c(ek.paired(h7, g('rp3|a=0.5,b=0.0'), 'recall@20'))} |")
pp = f"{OUT}/person_album_T1.parquet"
if os.path.exists(pp):
    h = pd.read_parquet(pp)
    st = pd.read_parquet(f"{D}out/person_album.parquet")
    st = st[st.origin == ek.ms("2026-07-01")]
    g = lambda n: st[st.ranker == n]
    print(f"\nPerson, origin 2026-07-01 only ({len(h)} album targets, {int(h.in_universe.sum())} in universe): H7 R@20 {100 * (h['rank'] < 20).mean():.1f}, R@100 {100 * (h['rank'] < 100).mean():.1f}, AUC {100 * h.auc.mean():.1f}; "
          + "; ".join(f"{n} R@100 {100 * (g(n)['rank'] < 100).mean():.1f} AUC {100 * g(n).auc.mean():.1f}" for n in ("pop|w=60", "pop|w=120", "pop|w=365")))
