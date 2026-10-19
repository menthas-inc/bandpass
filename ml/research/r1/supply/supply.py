"""r1-supply: the as-of discography universe D_T and the supply ranker S on the person's rolling origins (prereg.md).

    ml/bin/py research/r1/supply/supply.py <disc_snapshot.db> [out_dir]

Graph, cases and every baseline come from the pinned snapshot; only band_details answers come from <disc_snapshot.db>.
Writes rows_album.parquet (every ranker on the extended graph G'), ceilings.json and prints the tables.
"""
from __future__ import annotations
import json, os, pickle, sqlite3, sys, time
from collections import defaultdict
sys.path.insert(0, "/work")
import numpy as np, pandas as pd, scipy.sparse as sp
from lib import evalkit as ek, baselines as bl
from lib.bpdata import load_export, responses

PIN = "/work/data/snapshots/crawl-20261017T184704.db"
D = "/work/research/r1/supply/"
DAY = ek.DAY
GRID = [(h, g, l) for h in (90, 180, 365, None) for g in (0.0, 0.5) for l in (0.0, 0.5)]
PRIMARY = (180, 0.5, 0.5)
FOL = {}
cfg_name = lambda h, g, l: f"S|h={h},g={g},l={l}"


def world():
    if os.path.exists(D + "W.pkl"):
        return pickle.load(open(D + "W.pkl", "rb"))
    W = ek.load_world(PIN); pickle.dump(W, open(D + "W.pkl", "wb")); return W


# ---------------------------------------------------------------- inputs

def person_meta(W):
    """The person's owned keys -> (band id, label id or None) from the export and their own 100-item pages (pinned)."""
    x = load_export()
    band = {k: int(b) for k, b in x.raw["storage"][f"collection:{W.person}"]["bandIds"].items()}
    label = {}
    conn = sqlite3.connect(f"file:{PIN}?mode=ro", uri=True)
    for p, b, _ in responses(conn, "collection_items"):
        if int(p.get("fan_id", 0)) != W.person:
            continue
        for it in b.get("items", []):
            k = f"{it['tralbum_type']}{it['tralbum_id']}"
            if it.get("band_id"):
                band.setdefault(k, int(it["band_id"]))
            if it.get("label_id") not in (None, "None", 0):
                label.setdefault(k, int(it["label_id"]))
    return band, label


def discographies(path):
    """band_details answers: band id -> (is_label, [(key, type, release ms, listed band id)]).
    path 'export': the export's 300 band: entries (newest 20, chosen with future purchases known: exploratory only)."""
    if path == "export":
        st = load_export().raw["storage"]
        return {int(k[5:]): (v.get("kind") == "label", [(f"{r['type']}{r['itemId']}", r["type"], int(r["releasedAt"]), int(r.get("bandId") or k[5:]))
                                                         for r in v["releases"] if r.get("releasedAt")]) for k, v in st.items() if k.startswith("band:")}
    conn = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    out = {}
    for p, b, _ in responses(conn, "band_details"):
        bid = int(p["band_id"])
        if bid in out or not isinstance(b, dict) or "discography" not in b:
            continue
        rel = []
        for r in b.get("discography") or []:
            if not r.get("release_date") or not r.get("item_id"):
                continue
            t = "a" if r.get("item_type") == "album" else "t"
            rel.append((f"{t}{r['item_id']}", t, ek.ms(pd.Timestamp(r["release_date"])), int(r.get("band_id") or bid)))
        out[bid] = (bool(b.get("artists")), rel)
    return out


# ---------------------------------------------------------------- the universe at T

class Supply:
    def __init__(self, W, disc, pband, plabel):
        self.W, self.disc = W, disc
        self.to_a = ek.unit_of(W, "album")
        self.album_band = W.meta.groupby("album")["band"].first().to_dict()
        self.labels = {b for b, (is_l, _) in disc.items() if is_l}
        self.pband, self.plabel = pband, plabel
        # entity -> (band, label, release ms) over every discography; a release listed by a label account carries that label
        ent = {}
        for bid, (is_l, rel) in disc.items():
            for key, t, d, lb in rel:
                e = self.to_a(key) if t == "t" else key
                b0, l0, d0 = ent.get(e, (None, None, None))
                band = b0 or f"b{lb}"
                ml = W.meta.label.get(key, "") if key in W.meta.index else ""
                lab = l0 or (f"l{bid}" if is_l else (ml if ml.startswith("l") else None))
                ent[e] = (band, lab, d if d0 is None else min(d, d0))
        self.ent = ent
        self.ent_src = defaultdict(set)   # entity -> discography owners listing it
        for bid, (is_l, rel) in disc.items():
            for key, t, d, lb in rel:
                self.ent_src[self.to_a(key) if t == "t" else key].add(bid)

    def owned_before(self, T):
        keys = [k for k, at in self.W.owned.items() if at < T]
        bands = {self.pband[k] for k in keys if k in self.pband}
        labels = {self.plabel[k] for k in keys if k in self.plabel} | (bands & self.labels)
        return keys, bands, labels

    def universe(self, T, extra=frozenset()):
        """D_T: entities of discographies of bands and labels owned before T (plus `extra` owners) with release_date < T."""
        _, bands, labels = self.owned_before(T)
        owners = bands | labels | set(extra)
        out = {}
        for e, srcs in self.ent_src.items():
            if srcs & owners:
                b, l, d = self.ent[e]
                if d < T:
                    out[e] = (b, l, d)
        return out

    def affinity(self, T):
        """A_b, A_l: distinct history albums per band (b<id>) and per real label (l<id>) before T."""
        keys, _, _ = self.owned_before(T)
        Ab, Al = defaultdict(set), defaultdict(set)
        for k in keys:
            a = self.to_a(k)
            if k in self.pband:
                Ab[f"b{self.pband[k]}"].add(a)
                if self.pband[k] in self.labels:
                    Al[f"l{self.pband[k]}"].add(a)
            if k in self.plabel:
                Al[f"l{self.plabel[k]}"].add(a)
            m = self.W.meta.label.get(k, "")
            if m.startswith("l"):
                Al[m].add(a)
        return {b: len(v) for b, v in Ab.items()}, {l: len(v) for l, v in Al.items()}


def extend(G, U):
    """G' = G plus U's entities not in G as zero columns; attrs carry band and label."""
    new = sorted(e for e in U if e not in G.ent_index)
    ents = list(G.ents) + new
    ei = {x: i for i, x in enumerate(ents)}
    pad = lambda M: sp.hstack([M, sp.csr_matrix((M.shape[0], len(new)))]).tocsr()
    at = pd.DataFrame([(U[e][0], U[e][1] or U[e][0], "") for e in new], columns=["band", "label", "genre"], index=new)
    attrs = pd.concat([G.attrs, at])
    return ek.Graph(G.T, G.unit, ents, ei, G.fans, G.fan_index, pad(G.X), pad(G.Tm), np.concatenate([G.pop, np.zeros(len(new))]), attrs), len(G.ents)


def s_scores(Gx, U, Ab, Al, T, h, g, lam):
    """S(e) = (A_b + lam A_l) 2^(-(T-d)/h) / (1 + n)^g over D_T; 0 elsewhere."""
    s = np.zeros(len(Gx.ents), np.float32)
    nb, nl = defaultdict(int), defaultdict(int)
    for e, (b, l, d) in U.items():
        if T - d <= 365 * DAY:
            nb[b] += 1
            if l: nl[l] += 1
    for e, (b, l, d) in U.items():
        a = Ab.get(b, 0) + lam * Al.get(l, 0) if l else Ab.get(b, 0)
        if a <= 0:
            continue
        n = nb[b] if Ab.get(b, 0) > 0 else nl.get(l, 0)
        rec = 1.0 if h is None else 2 ** (-(T - d) / (h * DAY))
        s[Gx.ent_index[e]] = a * rec / (1 + n) ** g + 1e-12
    return s


def merge(orders, mask, n):
    """Interleave rankings (lists of entity indices, best first), skipping masked and repeated ones -> scores."""
    out = np.zeros(n, np.float32)
    seen, pos = set(mask), 0
    its = [iter(o) for o in orders]
    alive = list(range(len(its)))
    while alive:
        for i in list(alive):
            for j in its[i]:
                if j not in seen:
                    seen.add(j); out[j] = n - pos; pos += 1; break
            else:
                alive.remove(i)
    return out


def order(s):
    idx = np.flatnonzero(s > 0)
    return idx[np.argsort(-s[idx], kind="stable")]


# ---------------------------------------------------------------- the origin-level interval

def origin_level(rows_a, rows_b, metric="recall@100", boot=10000, seed=0):
    ca, cb = ek.case_metrics(rows_a), ek.case_metrics(rows_b)
    assert (ca.origin.values == cb.origin.values).all()
    a, b = ca[metric].values, cb[metric].values
    rnd = np.random.default_rng(seed)
    idx = rnd.integers(0, len(a), (boot, len(a)))
    d = a[idx].mean(1) - b[idx].mean(1)
    return float(a.mean() - b.mean()), float(np.quantile(d, 0.025)), float(np.quantile(d, 0.975))


def run(disc_path, out):
    t0 = time.time()
    W = world()
    pband, plabel = person_meta(W)
    disc = discographies(disc_path)
    S = Supply(W, disc, pband, plabel)
    global FOL
    from follows import followed
    FOL = followed(W)
    print(f"discographies {len(disc)} (labels {len(S.labels)}), entities {len(S.ent)}; person bands {len(set(pband.values()))}, labels {len(set(plabel.values()))}", flush=True)
    rows, ceil = [], []
    for G, c in ek.person_cases(W, "album", strict="strict" in sys.argv):
        T = c.origin
        U = S.universe(T)
        Ab, Al = S.affinity(T)
        Gx, n0 = extend(G, U)
        H = Gx.hist([c.history]); Hg = G.hist([c.history])
        mask = list(H[0].indices)
        pad = lambda s: np.concatenate([np.asarray(s).ravel(), np.zeros(len(Gx.ents) - n0, np.float32)])[None, :]
        sc = {}
        for w in (60, 120, 365):
            sc[f"pop|w={w}"] = pad(bl.popularity(G, Hg, [-1], w)[0])
        sc["ctl|own"] = pad(bl.own_items(G, Hg, [-1])[0])
        sc["ctl|own-ext"] = bl.own_items(Gx, H, [-1])
        sc["rp3|a=0.5,b=0.0"] = pad(bl.rp3beta(G, Hg, [-1], 0.5, 0.0)[0])
        for h, g, l in GRID:
            sc[cfg_name(h, g, l)] = s_scores(Gx, U, Ab, Al, T, h, g, l)[None, :]
        Sp = sc[cfg_name(*PRIMARY)][0]
        P = sc["pop|w=60"][0]
        sc["S-mix"] = merge([order(Sp), order(P)], mask, len(Gx.ents))[None, :]
        sc["S-first"] = merge([np.concatenate([order(Sp), order(P)])], mask, len(Gx.ents))[None, :]
        # amendment 1: S-graph, the same score on G's own entities, release proxied by the first in-graph edge before T
        Tc = G.Tm.tocsc()
        Ug = {}
        for j, (e, b, l) in enumerate(zip(G.ents, G.attrs.band.values, G.attrs.label.values)):
            l = l if l.startswith("l") else None
            if (b in Ab or (l and l in Al)) and Tc.indptr[j + 1] > Tc.indptr[j]:
                Ug[e] = (b, l, Tc.data[Tc.indptr[j]:Tc.indptr[j + 1]].min())
        Sg = s_scores(Gx, Ug, Ab, Al, T, *PRIMARY)
        sc["S-graph"] = Sg[None, :]
        sc["S-graph-mix"] = merge([order(Sg), order(P)], mask, len(Gx.ents))[None, :]
        # chance control: S's values dealt to random D_T entities
        perm = Sp.copy(); ui = np.array([Gx.ent_index[e] for e in U], dtype=np.int64)
        perm[ui] = np.random.default_rng(int(T // DAY)).permutation(Sp[ui])
        sc["ctl|S-shuffled"] = perm[None, :]
        for name, s in sc.items():
            r = ek.evaluate(Gx, [c], s, name)
            r["cold"] = [t not in G.ent_index for t in r.target]
            r["in_D"] = [t in U for t in r.target]
            r["own_band"] = [S.album_band.get(t, "?") in Ab for t in r.target]
            rows.append(r)
        # ceilings and the refresh ceiling (owned before T, released in [T, purchase))
        _, bands, labels = S.owned_before(T)
        owners = bands | labels
        tgt = c.targets
        refresh = []
        tt = {}
        for k, at in W.owned.items():
            if T <= at:
                tt[S.to_a(k)] = min(at, tt.get(S.to_a(k), at))
        for t in tgt:
            e = S.ent.get(t)
            refresh.append(bool(e and (S.ent_src[t] & owners) and T <= e[2] <= tt.get(t, T)))
        ceil.append(dict(origin=str(pd.Timestamp(T, unit="ms").date()), tag=c.tag, targets=len(tgt),
                         inG=float(np.mean([t in G.ent_index for t in tgt])), inD=float(np.mean([t in U for t in tgt])),
                         inGx=float(np.mean([t in Gx.ent_index for t in tgt])), refresh=float(np.mean(refresh)),
                         D_size=len(U), D_new=len(Gx.ents) - n0, bands=len(bands), labels=len(labels)))
        # amendment 2: bands and labels followed before T (F1 ceiling; S+F on its own extended graph)
        if FOL:
            fb = {b for b, t in FOL.items() if t < T}
            UF = S.universe(T, fb)
            GF, _ = extend(G, UF)
            ceil[-1]["inGF"] = float(np.mean([t in GF.ent_index for t in tgt]))
            ceil[-1]["inDF"] = float(np.mean([t in UF for t in tgt]))
            fset = {f"b{b}" for b in fb} | {f"l{b}" for b in fb}
            AbF = dict(Ab); AlF = dict(Al)
            for e in fset:
                (AbF if e[0] == "b" else AlF)[e] = (AbF if e[0] == "b" else AlF).get(e, 0) + 1   # phi = 1 (lam scales the label one)
            SF = s_scores(GF, UF, AbF, AlF, T, *PRIMARY)
            HF = GF.hist([c.history]); PF = np.concatenate([P[:n0], np.zeros(len(GF.ents) - n0, np.float32)])
            for name, s in (("S+F", SF[None, :]), ("S+F-mix", merge([order(SF), order(PF)], list(HF[0].indices), len(GF.ents))[None, :])):
                r = ek.evaluate(GF, [c], s, name)
                r["cold"] = [t not in G.ent_index for t in r.target]; r["in_D"] = [t in UF for t in r.target]
                r["own_band"] = [S.album_band.get(t, "?") in Ab for t in r.target]
                rows.append(r)
        print(ceil[-1], f"{time.time() - t0:.0f}s", flush=True)
    R = pd.concat(rows)
    R.to_parquet(out + "rows_album.parquet")
    json.dump(ceil, open(out + "ceilings.json", "w"), indent=1)
    return R, ceil


if __name__ == "__main__":
    run(sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else D))
