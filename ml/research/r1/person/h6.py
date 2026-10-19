"""H6 as amended (prereg addendum 3): owned-band and owned-label releases of the last 120 days, ranked by the person's
affinity, top 50 served above pop w=60. Controls with the same 50/50 split: C-rec (newest release first), C-rand (random,
seeds 0-4). Album discovery. Graph from the pinned snapshot, discographies from the snapshot holding synthesis-r0's
band_details. One parquet of evaluate() rows per (carts, lag, cadence).

    ml/bin/py research/r1/person/h6.py
"""
import os, sys, json, sqlite3, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/person")
import numpy as np, pandas as pd, scipy.sparse as sp
from lib import evalkit as ek, baselines as bl
from lib.bpdata import responses
from carts import cart_origins

PIN = "data/snapshots/crawl-20261017T184704.db"
DISCO = "data/snapshots/crawl-20261017T200735.db"
OUT = "research/r1/person/out/h6"
os.makedirs(OUT, exist_ok=True)
WIN, TOP, HL = 120 * ek.DAY, 50, 365 * ek.DAY
t0 = time.time()
log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)

W = ek.load_world(PIN)
to = ek.unit_of(W, "album")
band, label = W.meta["band"].to_dict(), W.meta["label"].to_dict()
conn = sqlite3.connect(f"file:{DISCO}?mode=ro", uri=True)
disco = {}  # band_details band_id -> {key: release ms}; newest answer first
for p, b, _ in responses(conn, "band_details"):
    bid = int(p["band_id"])
    if bid not in disco:
        disco[bid] = {f"{'a' if d['item_type'] == 'album' else 't'}{d['item_id']}": ek.ms(d["release_date"])
                      for d in b.get("discography", []) if d.get("release_date")}
owned_ents = {band.get(k) for k in W.owned} | {label.get(k) for k in W.owned if str(label.get(k, "")).startswith("l")}
have = {e for e in owned_ents if e and e[1:].isdigit() and int(e[1:]) in disco}
log("discographies", len(disco), "owned bands", sum(e.startswith("b") for e in owned_ents), "with one", sum(e.startswith("b") for e in have),
    "| owned real labels", sum(e.startswith("l") for e in owned_ents), "with one", sum(e.startswith("l") for e in have))


def affinity(T):
    aff = {}
    for k, at in W.owned.items():
        if at < T:
            w = np.exp(-(T - at) / HL)
            for e in {band.get(k), label.get(k)}:
                if e in have:
                    aff[e] = aff.get(e, 0.0) + w
    return aff


def candidates(T, hist, aff, cutoff=None):
    """entity -> (affinity, newest release ms) for releases in [T - WIN, visible) not owned; visible = T, or each
    entity's last fetch before T (the refresh replay)."""
    c = {}
    for e, a in aff.items():
        vis = T if cutoff is None else cutoff(e, T)
        for k, r in disco[int(e[1:])].items():
            if T - WIN <= r < vis and k not in W.owned:
                x = to(k)
                if x in hist:
                    continue
                pa, pr = c.get(x, (0.0, 0))
                c[x] = (max(pa, a), max(pr, r))
    return c


def any_release(T, aff):
    return {to(k) for e in aff for k, r in disco[int(e[1:])].items() if r < T and k not in W.owned}


def extend(G, new):
    """G with the candidates outside it appended as empty columns (pop 0), so evaluate() ranks over the extended universe."""
    add = [x for x in new if x not in G.ent_index]
    if not add:
        return G
    n = len(G.ents)
    pad = lambda M: sp.hstack([M, sp.csr_matrix((M.shape[0], len(add)))]).tocsr()
    ents = G.ents + add
    return ek.Graph(G.T, G.unit, ents, {x: i for i, x in enumerate(ents)}, G.fans, G.fan_index, pad(G.X), pad(G.Tm),
                    np.r_[G.pop, np.zeros(len(add))], G.attrs.reindex(ents).fillna(""), G.excluded)


def served(G, pop, order):
    """The served list: `order`'s first TOP entities above pop's list (pop's own order below, duplicates skipped)."""
    s = pop.astype(np.float64).copy()
    top = float(s.max()) + 1
    for i, x in enumerate(order[:TOP]):
        s[G.ent_index[x]] = top + TOP - i
    return s[None, :]


def run(origins, lag=0, cutoff=None, tag=""):
    rows, info = [], []
    for G0, c in ek.person_cases(W, "album", origins=origins, post_ship=True):
        T = c.origin - lag * ek.DAY if c.tag == "pre" else c.origin
        G0 = G0 if T == c.origin else ek.as_of(W, T, "album")
        hist = set(c.history)
        aff = affinity(T)
        cand = candidates(T, hist, aff, cutoff)
        G = extend(G0, cand)
        pop = bl.popularity(G, G.hist([c.history]), [-1], 60)[0]
        R = {"pop|w=60": pop[None, :].astype(np.float64)}
        R["h6"] = served(G, pop, sorted(cand, key=lambda x: (-cand[x][0], -cand[x][1], x)))
        R["c-rec"] = served(G, pop, sorted(cand, key=lambda x: (-cand[x][1], x)))
        for s in range(5):
            R[f"c-rand|s={s}"] = served(G, pop, list(np.random.default_rng(s).permutation(sorted(cand))))
        for n, S in R.items():
            rows.append(ek.evaluate(G, [c], S, n))
        anyr = any_release(T, aff)
        info.append(dict(origin=c.origin, tag=c.tag, targets=len(c.targets), cands=len(cand), ents=len(aff),
                         ceil_graph=np.mean([t in G0.ent_index for t in c.targets]),
                         ceil_win=np.mean([t in G.ent_index for t in c.targets]),
                         ceil_any=np.mean([t in G0.ent_index or t in anyr for t in c.targets]),
                         new_bands=sum(e.startswith("b") for e in aff), labels=sum(e.startswith("l") for e in aff)))
    R = pd.concat(rows)
    R.to_parquet(f"{OUT}/{tag}.parquet")
    pd.DataFrame(info).to_csv(f"{OUT}/{tag}-info.csv", index=False)
    log(tag, "cases", R.origin.nunique())
    return R


if __name__ == "__main__":
    o72 = cart_origins(W.owned, "2022-01-01")
    run(o72, tag="g72")
    run([o for o in o72 if o >= ek.ms("2024-01-01")], lag=3, tag="g72-lag3")
    run(cart_origins(W.owned, "2024-01-01", 336), tag="g336")

    # R1: refresh replay. Weekly for the 300 owned entities with the highest affinity at the origin, monthly for the rest.
    o24 = [o for o in o72 if o >= ek.ms("2024-01-01")]
    for ph in range(4):
        rank_cache = {}
        def cutoff(e, T, ph=ph):
            if T not in rank_cache:
                a = affinity(T)
                rank_cache[T] = set(sorted(a, key=a.get, reverse=True)[:300])
            c = (7 if e in rank_cache[T] else 30) * ek.DAY
            p = ph * c // 4
            return (T - p) // c * c + p  # the last fetch on the grid at or before T
        run(o24, cutoff=cutoff, tag=f"r1-phase{ph}")
    log("done")
