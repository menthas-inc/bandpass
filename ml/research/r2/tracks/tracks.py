"""r2-tracks: one row per single-track target, for the person (cart origins since 2024) and R0 fans (T1 to T3, strict):
the album stage's rank and slot starts at every popularity window, the within-album rank under each ranker, and direct
track popularity's rank at every window. 0 calls. prereg.md defines everything here.

    ml/bin/py research/r2/tracks/tracks.py person|fans [strict|train] [r1]

r1 (review 1, prereg addendum 1): adds the thresholded rankers, target times, the index tie-break album stage, the
negative control, track-level RP3beta and EASE, and an RP3beta album stage; writes *_r1.parquet. Without r1 the
round-2 rows are reproduced (the new rankers' columns are extra).
"""
import sys, json, sqlite3, pickle, time, zlib
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
from lib.bpdata import responses, load_export

PIN = "data/snapshots/crawl-20261017T222218.db"
D = "research/r2/tracks/"
WINDOWS = (30, 60, 120, 365, None)
KS = (1, 2, 3)
mode = sys.argv[1]
t0 = time.time()
log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)

W = pickle.load(open(D + "W.pkl", "rb"))
ALB = W.meta["album"].to_dict()
conn = sqlite3.connect(f"file:{PIN}?mode=ro", uri=True)

# ---- release metadata (not purchase data): tracklists, featured ids, positions, sizes
TL, FEAT, POS, NST = {}, {}, {}, {}
for p, b, _ in responses(conn, "tralbum_details"):
    if p["tralbum_type"] == "a":
        a = f"a{p['tralbum_id']}"
        TL.setdefault(a, {f"t{t['track_id']}": t.get("track_num") for t in b.get("tracks") or []})
        if b.get("featured_track_id") not in (None, "None"):
            FEAT.setdefault(a, f"t{b['featured_track_id']}")
for k, v in load_export().raw["storage"].items():
    if k.startswith("release:") and v["release"].get("type") == "a":
        r = v["release"]
        TL.setdefault(f"a{r['id']}", {f"t{t['id']}": t.get("num") for t in r.get("tracks", [])})
for p, b, _ in responses(conn, "collection_items"):
    for it in b.get("items", []):
        k = f"{it['tralbum_type']}{it['tralbum_id']}"
        if it["tralbum_type"] == "a":
            # a custom featured track is the fan's favourite, not the release's; the person's own answers never count
            if it.get("featured_track") and not it.get("featured_track_is_custom") and int(it["fan_id"]) != W.person:
                FEAT.setdefault(k, f"t{it['featured_track']}")
            if it.get("num_streamable_tracks"):
                NST.setdefault(k, int(it["num_streamable_tracks"]))
        elif it.get("featured_track_number"):
            POS.setdefault(k, int(it["featured_track_number"]))
KNOWN = {}   # album -> {track key: position}, from pages (positions are release metadata)
for k, a in ALB.items():
    if k[0] == "t" and a != k and k in POS:
        KNOWN.setdefault(a, {})[k] = POS[k]
for a, tl in TL.items():
    KNOWN.setdefault(a, {}).update({k: p for k, p in tl.items() if p})


def size(a):
    if a[0] == "t":
        return 1
    if a in TL:
        return len(TL[a])
    kn = KNOWN.get(a, {})
    return max([NST.get(a, 0), len(kn)] + list(kn.values()))


log("tracklists", len(TL), "featured", len(FEAT), "positions", len(POS), "sizes", len(NST))
RANKERS = ("rstar", "feat", "pos", "buyers", "thr2", "thr3", "thr5", "thr10")
R1 = "r1" in sys.argv
BETAS = (0.0, 0.25, 0.5, 0.75)
LAMS = (50, 200, 1000, 5000)


def within(a, owned, buyers, targets):
    """The album's candidates (owned tracks removed) and each target's 0-based rank under every ranker, plus n."""
    if a[0] == "t":
        return 1, {t: {r: 0 for r in RANKERS} for t in targets}, "single"
    kn = dict(KNOWN.get(a, {}))
    f = FEAT.get(a)
    if f and f not in kn:
        kn[f] = POS.get(f)
    for t in targets:   # a target's own position is release metadata; without a tracklist it is known only from POS
        if t not in kn and a not in TL:
            kn[t] = POS.get(t)
    n = size(a)
    src = "tl" if a in TL else "nst" if a in NST else "unknown"
    used = {p for p in kn.values() if p}
    free = [p for p in range(1, n + 1) if p not in used][: max(0, n - len(kn))]   # a known key without a position fills one
    cand = [(k, p) for k, p in kn.items() if k not in owned] + [(None, p) for p in free]
    rnd = lambda k, p: zlib.crc32(f"{a}:{k}:{p}".encode())
    feats = [(k, p or 10**6, buyers(k) if k else 0, int(k is not None and k == f), rnd(k, p)) for k, p in cand]
    keyf = {"rstar": lambda x: (-x[2], -x[3], x[1], x[4]), "feat": lambda x: (-x[3], x[1], x[4]),
            "pos": lambda x: (x[1], x[4]), "buyers": lambda x: (-x[2], x[4])}
    for m in (2, 3, 5, 10):   # thr_m: only a sibling with at least m buyers overrides featured, then position
        keyf[f"thr{m}"] = lambda x, m=m: (-(x[2] if x[2] >= m else 0), -x[3], x[1], x[4])
    out = {t: {} for t in targets}
    for r, kf in keyf.items():
        order = [x[0] for x in sorted(feats, key=kf)]
        for t in targets:
            out[t][r] = order.index(t) if t in order else None
    return len(cand), out, src


class AlbumStage:
    """Popularity order of the scored albums (G.excluded and the population-wide exclusions removed once), seeded ties;
    a case's own exclusions are subtracted per target album: rank and slot starts for k = 1..3 (0-based)."""

    def __init__(self, Ga, excl, w, seed=0):
        s = _pop(Ga, w)
        s[list(excl)] = 0
        rnd = np.arange(len(s)) if seed is None else np.random.default_rng(seed).permutation(len(s))
        idx = np.flatnonzero(s > 0)
        self.order = idx[np.lexsort((rnd[idx], -s[idx]))]
        self.grank = np.full(len(s), -1)
        self.grank[self.order] = np.arange(len(self.order))
        self.nn = np.array([size(Ga.ents[j]) for j in self.order])
        self.gstart = {k: np.r_[0, np.cumsum(np.minimum(np.where(self.nn > 0, self.nn, k), k))[:-1]] for k in KS}
        self.Ga = Ga

    def at(self, a, excl):
        j = self.Ga.ent_index.get(a)
        if j is None or j in excl or self.grank[j] < 0:
            return None, {k: None for k in KS}
        g = self.grank[j]
        before = [self.grank[e] for e in excl if 0 <= self.grank[e] < g]
        r = g - len(before)
        st = {k: int(self.gstart[k][g] - sum(min(self.nn[b] if self.nn[b] > 0 else k, k) for b in before)) for k in KS}
        return int(r), st


class Ease32(bl.EASE):
    """baselines.EASE in float32 that never holds V = X'U (34k x 5k on this pin, killed for memory beside the other
    agents): in the dual, x V = (X x')' U and diag(P) is accumulated over chunks of core items once per lambda."""

    def __init__(self, G, drop_rows=(), min_deg: int = 2, lams=(50, 200, 1000, 5000)):
        import torch, gc
        keep = np.ones(G.X.shape[0], bool)
        keep[list(drop_rows)] = False
        Xk = G.X[keep]
        self.core = np.flatnonzero(np.asarray(Xk.sum(0)).ravel() >= min_deg)
        Xc = Xk[:, self.core].tocsr()
        Xc = Xc[np.asarray(Xc.sum(1)).ravel() > 0].astype(np.float32)
        self.dual = Xc.shape[0] < Xc.shape[1]
        K = torch.from_numpy(((Xc @ Xc.T) if self.dual else (Xc.T @ Xc)).toarray())
        lam, Q = torch.linalg.eigh(K)
        del K; gc.collect()
        self.s, self.Q = lam.numpy().clip(min=0), Q.numpy()
        self.Xc, self.n = Xc, len(G.ents)
        self.den = {}
        if self.dual:
            XT = Xc.T.tocsr()
            acc = {l: np.zeros(len(self.core), np.float32) for l in lams}
            for a in range(0, len(self.core), 4000):
                V2 = np.asarray(XT[a:a + 4000] @ self.Q, dtype=np.float32) ** 2
                for l in lams:
                    acc[l][a:a + 4000] = V2 @ (1 / (l + self.s)).astype(np.float32)
            self.den = {l: 1 - v for l, v in acc.items()}               # lam * diag(P)
        else:
            self.den = {l: (self.Q ** 2) @ (1 / (self.s + l)) for l in lams}   # diag(P)

    def scores(self, H, lam: float):
        x = H[:, self.core].toarray().astype(np.float32)
        if self.dual:
            d = (1 / (lam + self.s)).astype(np.float32)
            xV = (self.Xc @ x.T).T @ self.Q
            num = x - np.asarray(((xV * d) @ self.Q.T) @ self.Xc)     # lam * xP
        else:
            d = 1 / (self.s + lam)
            num = ((x @ self.Q) * d) @ self.Q.T                        # xP
        s = x - num / self.den[lam]
        s = s - s.min(1, keepdims=True) + 1e-6
        out = np.zeros((H.shape[0], self.n), np.float32)
        out[:, self.core] = s
        return out


def _pop(G, w):
    if w is None:
        return G.pop.astype(np.float64)
    Tm = G.Tm.tocoo()
    m = Tm.data >= G.T - w * ek.DAY
    return np.bincount(Tm.col[m], minlength=len(G.ents)).astype(np.float64)


def rows_for(Gt, Ga, cases, excl_extra, pop_label):
    """cases: Case objects at track unit (history = owned keys). One row per single-track target."""
    out = []
    H = Gt.hist([c.history for c in cases])
    direct = {w: _pop(Gt, w) for w in WINDOWS}
    tpop = Gt.pop
    buyers = lambda k: float(tpop[Gt.ent_index[k]]) if k in Gt.ent_index else 0.0
    stages = {w: AlbumStage(Ga, excl_extra, w) for w in WINDOWS}
    if R1:
        stage_i = AlbumStage(Ga, excl_extra, 30, seed=None)   # the index tie-break (prereg H1, run in review 1)
        sel = [c.self_row for c in cases]
        ease = Ease32(Gt, drop_rows=[r for r in sel if r >= 0])
        toa = ek.unit_of(W, "album")
        ha = [[Ga.ents[j] for j in Ga.X[Ga.fan_index[c.fan]].indices] if c.fan in Ga.fan_index else sorted({toa(k) for k in c.history})
              for c in cases]
        HA = Ga.hist(ha)
        asel = [Ga.fan_index.get(c.fan, -1) if c.self_row >= 0 else -1 for c in cases]
    for i, c in enumerate(cases):
        owned = set(c.history)
        excl = {Ga.ent_index[k] for k in owned if (k[0] == "a" or ALB.get(k, k) == k) and k in Ga.ent_index}
        # direct track popularity: evaluate's rank (history and G.excluded masked), default tie-break and tie_seed 0
        dr = {}
        for w in WINDOWS:
            sc = direct[w][None, :]
            for ts, tag in ((None, ""), (0, "s")):
                ev = ek.evaluate(Gt, [c], sc, tie_seed=ts)
                dr[f"d{w}{tag}"] = dict(zip(ev.target, ev["rank"]))
                if w == 120 and ts is None:
                    inu = dict(zip(ev.target, ev.in_universe))
        if R1:   # one case at a time: dense cases x entities blocks do not fit beside the other agents' jobs
            rp3t = bl.rp3beta(Gt, H[i:i + 1], sel[i:i + 1], beta=0.0)[0]
            extra = {f"rp3_{b}": rp3t / np.maximum(Gt.pop, 1) ** b for b in BETAS}
            extra.update({f"ease_{lam}": ease.scores(H[i:i + 1], lam)[0] for lam in LAMS})
            extra["neg"] = bl.own_items(Gt, H[i:i + 1], sel[i:i + 1])[0]
            rp3a = bl.rp3beta(Ga, HA[i:i + 1], asel[i:i + 1], beta=0.0)
            for kk, sc in extra.items():
                ev = ek.evaluate(Gt, [c], sc[None, :])
                dr[kk] = dict(zip(ev.target, ev["rank"]))
            aex = np.array(sorted(excl | set(excl_extra)), dtype=int)
            arank = {}
            for b in BETAS:   # the case's own rank of each album under RP3beta at album unit, index ties, slot = rank (k = 1)
                s_ = (rp3a[0] / np.maximum(Ga.pop, 1) ** b).astype(np.float64)
                s_[aex] = 0
                arank[b] = s_
        # chance control: a uniform album stage
        rs = np.random.default_rng(i).random(len(Ga.ents)) + 1e-9
        rs[list(excl | excl_extra)] = 0
        rorder = np.argsort(-rs)
        rrank = {Ga.ents[j]: r for r, j in enumerate(rorder[: 1000])}
        tg = [t for t in c.targets if t[0] == "t"]
        by_alb = {}
        for t in tg:
            by_alb.setdefault(ALB.get(t, t), []).append(t)
        for a, ts in by_alb.items():
            n, wr, src = within(a, owned, buyers, ts)
            for t in ts:
                row = dict(pop=pop_label, fan=c.fan, origin=c.origin, tag=c.tag, target=t, album=a, m=len(ts), n=n, n_src=src,
                           ceil_track=bool(inu.get(t, False)), ceil_rel=a in Ga.ent_index and Ga.ent_index[a] not in excl | excl_extra,
                           buyers_t=buyers(t), is_feat=FEAT.get(a) == t, pos=POS.get(t) or (TL.get(a, {}).get(t)),
                           rand_rank=rrank.get(a))
                row.update({f"w_{r}": wr[t][r] for r in RANKERS})
                for w in WINDOWS:
                    rank, starts = stages[w].at(a, excl)
                    row[f"a{w}"] = rank
                    for k in KS:
                        row[f"s{w}k{k}"] = starts[k]
                for kk, v in dr.items():
                    row[kk] = v.get(t)
                if R1:
                    row["tt"] = TT.get((c.fan, t)) if c.self_row >= 0 else W.owned.get(t)
                    r_, _ = stage_i.at(a, excl)
                    row["a30i"] = r_
                    j = Ga.ent_index.get(a)
                    for b in BETAS:
                        s_ = arank[b]
                        ok = j is not None and s_[j] > 0
                        row[f"ar_{b}"] = int((s_ > s_[j]).sum() + ((s_ == s_[j]) & (np.arange(len(s_)) < j)).sum()) if ok else None
                out.append(row)
    return out


if R1:
    _E = W.edges[W.edges.src == "p100"].sort_values("t", ascending=False)
    TT = dict(zip(zip(_E.fan.astype(int), _E.key), _E.t))   # first page date of each (fan, key)
suf = "_r1" if R1 else ""
if mode == "person":
    origins = ek.cart_origins(W, "2024-01-01", 72)
    rows = []
    strict = "strict" in sys.argv   # sensitivity: drop the fans only the person's future purchases put above the crawl's cut
    pre = [o for o in origins if o < ek.SHIP]
    # one origin at a time (person_cases builds every origin's graph up front, killed for memory in review 1); the
    # horizon reproduces its window to the next origin, or to SHIP for the last one
    gen = (gc for i, o in enumerate(pre) for gc in ek.person_cases(
        W, "track", origins=[o], horizon=(pre[i + 1] if i + 1 < len(pre) else ek.SHIP) - o,
        post_ship=i + 1 == len(pre), strict=strict)) if R1 else ek.person_cases(W, "track", origins=origins, strict=strict)
    for Gt, c in gen:
        Ga = ek.as_of(W, c.origin, "album", strict=strict)
        rows += rows_for(Gt, Ga, [c], set(), "person")
        log(pd.Timestamp(c.origin, unit="ms").date(), c.tag, len(c.targets), "targets", len(rows), "rows")
    pd.DataFrame(rows).to_parquet(D + ("rows_person_strict" if strict else "rows_person") + suf + ".parquet")
else:
    r0 = {int(json.loads(p)["fan_id"]) for (p,) in conn.execute(
        "select r.params from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-pages100' "
        "and r.outcome = 'ok' and r.endpoint = 'collection_items'")}
    rows = []
    for name, T in (("T1", "2026-07-01"), ("T2", "2026-04-01"), ("T3", "2026-01-01")):
        T = ek.ms(T)
        Gt = ek.as_of(W, T, "track", strict=True)
        Ga = ek.as_of(W, T, "album", strict=True)
        bk = ("train",) if "train" in sys.argv else ("val",)
        cases = [c for c in ek.fan_cases(W, Gt, buckets=bk) if c.fan in r0]
        mine = {Ga.ent_index[ALB.get(k, k)] for k in W.owned if ALB.get(k, k) in Ga.ent_index}
        for c in cases:
            c.tag = name
        rows += rows_for(Gt, Ga, cases, mine, "fan")
        log(name, len(cases), "fans", len(rows), "rows")
    pd.DataFrame(rows).to_parquet(D + ("rows_fans_train" if "train" in sys.argv else "rows_fans") + suf + ".parquet")
log("done")
