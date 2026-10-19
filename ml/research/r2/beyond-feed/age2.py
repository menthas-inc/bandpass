"""C1 (prereg addendum 2): age.py's cases and rankers plus rp3, EASE, 012 and bcnew-mix, and per-target fields for the
window sensitivity (days since the newest followed-fan buy before T) and the discography ceiling. Pin, 0 calls.
    ml/bin/py research/r2/beyond-feed/age2.py      -> rows_C1.parquet"""
import sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply"); sys.path.insert(0, "/work/research/r2/beyond-feed")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
from lib.port012 import Port012
import supply as SU
from age import world, followed, tralbum_dates, PIN, D
SU.PIN = PIN
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)

W = world(); pb, pl = SU.person_meta(W); fol = followed(W, PIN)
S = SU.Supply(W, SU.discographies(PIN), pb, pl)
tdate = tralbum_dates(W, PIN)
e = W.edges[W.edges.src == "list"].assign(ent=lambda d: d.key.map(S.to_a))
first_buy = e.groupby("ent").t.min().to_dict()
ffans = W.follows
fe = e[e.fan.isin(set(ffans))]
num = lambda s: int(s[1:]) if isinstance(s, str) and s[1:].isdigit() else None
alabel = W.meta.groupby("album")["label"].first().to_dict()
import os, glob
PD = D + "C1parts/"; os.makedirs(PD, exist_ok=True)
done = {int(os.path.basename(p)[:-8]) for p in glob.glob(PD + "*.parquet")}
class EASE(bl.EASE):
    """lib's EASE with diag(P) summed in row chunks: the last cart's core is too big for a second dense copy of V."""
    def scores(self, H, lam):
        assert self.dual
        x = H[:, self.core].toarray(); d = 1 / (lam + self.s)
        num = x - ((x @ self.V) * d) @ self.V.T
        den = 1 - np.concatenate([(self.V[i:i + 4096] ** 2) @ d for i in range(0, len(self.V), 4096)])
        s = x - num / den; s = s - s.min(1, keepdims=True) + 1e-6
        out = np.zeros((H.shape[0], self.n), np.float32); out[:, self.core] = s
        return out


ORG = ek.cart_origins(W, "2022-01-01", 72)


def cases():
    """One (G, Case) at a time (person_cases builds every graph at once: memory); each window still ends at the next origin."""
    for i in (reversed(range(len(ORG))) if "rev" in sys.argv else range(len(ORG))):
        t = ORG[i]
        if t not in done and not os.path.exists(f"{PD}{t}.parquet"):
            yield from [x for x in ek.person_cases(W, "album", origins=ORG[i:i + 2], post_ship=False) if x[1].origin == t]


for G, c in cases():
    T = c.origin
    rows = []
    fb = {b for b, t in fol.items() if t < T}
    U = S.universe(T); UF = S.universe(T, fb)
    Gx, n0 = SU.extend(G, UF)
    N = len(Gx.ents); idx = Gx.ent_index
    Hg = G.hist([c.history]); mask = list(Gx.hist([c.history])[0].indices)
    pad = lambda s: np.concatenate([np.asarray(s, np.float32).ravel(), np.zeros(N - n0, np.float32)])
    P = pad(bl.popularity(G, Hg, [-1], 60)[0])
    mix = lambda s: SU.merge([SU.order(s), SU.order(P)], mask, N)
    import resource; mem = lambda: f"{resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1e6:.2f} GB"
    log("graph", len(G.fans), "fans", n0, "ents", N, "with discographies", mem())
    sc = {"pop|w=60": P, "pop|w=120": pad(bl.popularity(G, Hg, [-1], 120)[0]),
          "rp3": pad(bl.rp3beta(G, Hg, [-1], 0.5, 0.0)[0])}
    log("rp3", mem())
    sc["ease"] = pad((EASE(G) if len(G.fans) > 6000 else bl.EASE(G)).scores(Hg, 3000)[0]); log("ease", mem())
    sc["012"] = pad(Port012(W, G, W.follows).fit(0.01, 120).scores([c])[0]); log("012", mem())

    def newest(UU, keep=None, older=None):
        s = np.zeros(N, np.float32)
        for x, (b, l, d) in UU.items():
            if (keep is None or S.ent_src[x] & keep) and (older is None or d < T - older * ek.DAY):
                s[idx[x]] = 1 + d / 1e13
        return s
    sc["feed-mix"] = mix(newest(U, fb))
    sc["feedF-mix"] = mix(newest(UF, fb))
    sc["rec-mix"] = mix(newest(U))
    sc["bcnew-mix"] = mix(newest(UF, None, 14))
    # per target: days from the newest followed-fan buy before T (fans followed before T or date unknown) to T
    pre = fe[(fe.t < T)]
    pre = pre[[ffans.get(f, 0) < T for f in pre.fan]]
    last = pre.groupby("ent").t.max().to_dict()
    fl = []
    for t in c.targets:
        own_t = set(S.ent_src.get(t, set())) | {x for x in (num(S.album_band.get(t)), num(alabel.get(t))) if x}
        cold = t not in G.ent_index
        rd = S.ent[t][2] if t in S.ent else tdate.get(t, np.nan)
        age = (T - rd) / ek.DAY if rd == rd else np.nan
        fl.append((t, cold, (not cold) or first_buy.get(t, np.inf) < T, age, bool(own_t & fb),
                   (T - last[t]) / ek.DAY if t in last else np.nan, t in UF))
    fl = pd.DataFrame(fl, columns=["target", "cold", "avail", "age_d", "followed", "fanbuy_d", "in_disc"])
    for name, s in sc.items():
        rows.append(ek.evaluate(Gx, [c], np.asarray(s)[None, :], name).merge(fl, on="target"))
    pd.concat(rows).to_parquet(f"{PD}{T}.parquet"); log(pd.Timestamp(T, unit="ms").date(), len(c.targets))
R = pd.concat([pd.read_parquet(p) for p in sorted(glob.glob(PD + "*.parquet"))]); R.to_parquet(D + "rows_C1.parquet"); log("done", len(R))
