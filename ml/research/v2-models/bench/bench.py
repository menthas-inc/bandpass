"""The round's benchmark (ml/research/v2-models/PLAN.md, phase 2): forward in time, nothing after the cutoff.

A case is a validation fan at a cutoff T: the history is what they bought before T, the targets are the albums they bought
in the HORIZON days after it and did not own. A model hands in, per fan, a ranked list of album ids; `row` turns it into a
leaderboard row: recall@100 and @300 with fan-bootstrap intervals, the strata apart, and what it adds at equal budget.

    python ml/research/v2-models/bench/test_bench.py      the self-check, no data

Pure numpy and pandas here. `sources` (today's lists: the walk, EASE, new releases, BLEND) borrows ml/local/recs.py's Graph.
"""
from __future__ import annotations
import hashlib
import numpy as np, pandas as pd

DAY = 86_400_000
HORIZON = 30                      # days after the cutoff whose purchases are the targets (the ranker's label)
YOUNG = 60                        # first sold this many days before the cutoff or less: the new-release source's ground
KS = (100, 300)                   # 300 is what the ranker takes from a source
BOOT, SEED = 1000, 0
N_BASE, N_NEW = 300, 200          # a source's share of today's candidates; the hot new releases


def bucket(fan: int) -> str:
    """The harness's fan split (ml/local/recs.py bucket): train < 60 <= val < 80 <= locked."""
    h = int(hashlib.md5(str(fan).encode()).hexdigest(), 16) % 100
    return "train" if h < 60 else "val" if h < 80 else "locked"


def half(fan: int) -> str:
    """Experiments select on one half of the validation fans; the other is read once, at the end (review I9)."""
    return "select" if int(hashlib.md5(f"half:{fan}".encode()).hexdigest(), 16) % 2 == 0 else "confirm"


COLUMNS = ["fan_id", "item_type", "item_id", "album", "band_id", "label_id", "genre_id", "purchased", "is_person"]


def purchases(P: pd.DataFrame) -> pd.DataFrame:
    """The round's purchases from a release's collection table (COLUMNS): one row a fan and album, at its first purchase.

    A track bought on an album folds into the album (the builder's `album`). A standalone single, a track Bandcamp lists
    with no album, is an album of one track (the person, 2026-11-27): its id is minus the track's, so it can never meet
    an album's. The night's loader drops these rows; they are 11% of all purchases (FINDINGS, the data today)."""
    P = P[P.purchased.notna()]
    single = P.album.isna() & (P.item_type == "t")
    C = pd.DataFrame({"fan_id": P.fan_id.to_numpy(), "album": np.where(single, -P.item_id.to_numpy(), P.album.fillna(0).to_numpy()).astype("int64"),
                      "band_id": P.band_id.to_numpy(), "label_id": P.label_id.to_numpy(), "genre_id": P.genre_id.to_numpy(),
                      "t": P.purchased.to_numpy().astype("int64"), "is_person": P.is_person.to_numpy()})
    C = C[C.album != 0]
    return C.sort_values("t", kind="stable").drop_duplicates(["fan_id", "album"]).reset_index(drop=True)


def pick(C: pd.DataFrame, T: int, seen, n: int, person: int | None = None, which: str = "select", min_hist: int = 5) -> list:
    """The validation fans of one half who are cases at T: `min_hist` purchases before it, one in the HORIZON days after,
    and read again after that window closed (`seen`: fan -> when their newest first page was read), so the window is
    whole. At most n, by a hash of the fan: the same fans every time, whoever else joins."""
    before = C[C.t < T].groupby("fan_id").size()
    after = set(C[(C.t >= T) & (C.t < T + HORIZON * DAY)].fan_id.unique())
    ok = [int(f) for f in before.index[before >= min_hist] if f in after and f != person and bucket(f) == "val" and half(f) == which
          and seen.get(f, 0) >= T + HORIZON * DAY]
    return sorted(sorted(ok, key=lambda f: hashlib.md5(f"cases:{f}".encode()).hexdigest())[:n])


class Cases:
    """Validation fans at one cutoff. `hist`: fan -> (albums, times, bands) before T. `targets`: one row a (fan, album)
    bought in [T, T + HORIZON) and not owned before, with its strata."""
    def __init__(self, T: int, hist: dict, targets: pd.DataFrame):
        self.T, self.hist, self.targets = T, hist, targets
        self.fans = np.array(sorted(targets.fan.unique()))


def cases(C: pd.DataFrame, T: int, fans, first: pd.Series | None = None) -> Cases:
    """C: one row a (fan_id, album) with `t` (ms) and `band_id`. Nothing dated T or later reaches a history or a stratum
    except the targets themselves. `first`: album -> first sale (ms), for the age stratum; from C when not given."""
    fans = set(fans)
    before, after = C[C.t < T], C[(C.t >= T) & (C.t < T + HORIZON * DAY)]
    hb = before[before.fan_id.isin(fans)]
    hist = {f: (x.album.to_numpy(), x.t.to_numpy(), x.band_id.to_numpy()) for f, x in hb.groupby("fan_id")}
    owned = set(zip(hb.fan_id, hb.album))
    tg = after[after.fan_id.isin(hist.keys())][["fan_id", "album", "band_id"]].drop_duplicates(["fan_id", "album"])
    tg = tg[[(f, a) not in owned for f, a in zip(tg.fan_id, tg.album)]]
    own_bands = {f: set(b[~pd.isna(b)]) for f, (_, _, b) in hist.items()}
    buyers = before.album.value_counts()
    if first is None:
        first = C.groupby("album").t.min()
    fs = first.reindex(tg.album).to_numpy()
    out = pd.DataFrame({
        "fan": tg.fan_id.to_numpy(), "album": tg.album.to_numpy(),
        "new_band": [b not in own_bands[f] for f, b in zip(tg.fan_id, tg.band_id)],
        "young": ~(fs < T - YOUNG * DAY),                    # first sold in the last YOUNG days, or only after the cutoff
        "single": tg.album.to_numpy() < 0,                   # a standalone single: `purchases`
        "buyers": buyers.reindex(tg.album).fillna(0).to_numpy().astype(int),
        "hist_len": [len(hist[f][0]) for f in tg.fan_id],
    })
    return Cases(T, {f: hist[f] for f in out.fan.unique()}, out.reset_index(drop=True))


STRATA = {
    "all": lambda t: np.ones(len(t), bool),
    "new_band": lambda t: t.new_band.to_numpy(), "own_band": lambda t: ~t.new_band.to_numpy(),
    "old": lambda t: ~t.young.to_numpy(), "young": lambda t: t.young.to_numpy(),
    "old_new_band": lambda t: ~t.young.to_numpy() & t.new_band.to_numpy(),       # where a candidate model has to earn its place
    "single": lambda t: t.single.to_numpy(), "on_album": lambda t: ~t.single.to_numpy(),
    "buyers_0_4": lambda t: t.buyers.to_numpy() < 5, "buyers_1_4": lambda t: (t.buyers.to_numpy() >= 1) & (t.buyers.to_numpy() < 5),   # thin: in the catalogue, no id of its own
    "buyers_5_49": lambda t: (t.buyers.to_numpy() >= 5) & (t.buyers.to_numpy() < 50),
    "buyers_50+": lambda t: t.buyers.to_numpy() >= 50,
    "hist_1_19": lambda t: t.hist_len.to_numpy() < 20, "hist_20_99": lambda t: (t.hist_len.to_numpy() >= 20) & (t.hist_len.to_numpy() < 100),
    "hist_100+": lambda t: t.hist_len.to_numpy() >= 100,
}


def ranks(cs: Cases, ranked: dict) -> np.ndarray:
    """Each target's position in its fan's list (0 is first); a target the list does not hold is at infinity."""
    pos = {f: {a: i for i, a in enumerate(np.asarray(r).tolist())} for f, r in ranked.items()}
    return np.array([pos.get(f, {}).get(a, np.inf) for f, a in zip(cs.targets.fan, cs.targets.album)], float)


def per_fan(cs: Cases, hit: np.ndarray, stratum: str = "all") -> pd.Series:
    """Recall a fan: hits over targets inside the stratum; a fan with no target in it is left out."""
    m = STRATA[stratum](cs.targets)
    g = pd.DataFrame({"fan": cs.targets.fan[m], "hit": hit[m]}).groupby("fan").hit
    return g.mean()


def boot(parts: list, boot: int = BOOT, seed: int = SEED) -> list:
    """Mean and a 95% interval of a per-fan value, in points. `parts`: one Series a cutoff, indexed by fan; a fan seen at
    several cutoffs is drawn whole, so the cutoffs of one fan never count as independent."""
    v = pd.concat(parts)
    if not len(v):
        return [float("nan")] * 3
    by = v.groupby(level=0).agg(["sum", "size"])
    s, n = by["sum"].to_numpy(), by["size"].to_numpy()
    rng = np.random.default_rng(seed)
    draws = rng.integers(0, len(s), (boot, len(s)))
    means = s[draws].sum(1) / n[draws].sum(1)
    return [round(100 * float(x), 3) for x in (s.sum() / n.sum(), np.quantile(means, 0.025), np.quantile(means, 0.975))]


def row(name: str, runs: list, ks: tuple = KS) -> dict:
    """One leaderboard row. `runs`: [(Cases, ranked)] a cutoff. metrics[stratum][k] = [mean, low, high] in points.
    `ks=(None,)` scores a set instead of a list: a target anywhere in it counts ("recall@any")."""
    rk = [(cs, ranks(cs, r)) for cs, r in runs]
    m = {s: {f"recall@{k or 'any'}": boot([per_fan(cs, x < (k or np.inf), s) for cs, x in rk]) for k in ks} for s in STRATA}
    return {"name": name, "cutoffs": [str(pd.Timestamp(cs.T, unit="ms").date()) for cs, _ in runs],
            "fans": int(len(set().union(*[set(cs.fans) for cs, _ in runs]))), "targets": int(sum(len(cs.targets) for cs, _ in runs)), "metrics": m}


def diff(runs_a: list, runs_b: list, k: int = 300, stratum: str = "all") -> list:
    """A minus B, paired by fan and cutoff, in points with a 95% fan-bootstrap interval."""
    parts = []
    for (cs, ra), (_, rb) in zip(runs_a, runs_b):
        a, b = per_fan(cs, ranks(cs, ra) < k, stratum), per_fan(cs, ranks(cs, rb) < k, stratum)
        parts.append(a - b)
    return boot(parts)


def versus(a: list, b: list, k: int = 300, stratum: str = "all", base: list | None = None) -> list:
    """Arm A minus arm B in points, each arm averaged over its own seeds first, then paired by fan and cutoff: the seeds'
    noise is averaged away and the fans' cancels. `a`, `b`: one entry a seed, each [(Cases, ranked)] a cutoff, the cutoffs
    in the same order. With `base` (today's candidates, one a cutoff) the thing compared is candidate recall once the
    arm's top k are added: the difference in what each arm adds at equal budget."""
    parts = []
    for c, (cs, _) in enumerate(a[0]):
        def mean(arm):
            vals = []
            for seed in arm:
                r = seed[c][1]
                if base is None:
                    hit = ranks(cs, r) < k
                else:
                    hit = np.isfinite(ranks(cs, union(base[c], {f: np.asarray(x)[:k] for f, x in r.items()})))
                vals.append(per_fan(cs, hit, stratum))
            return sum(vals) / len(vals)
        parts.append(mean(a) - mean(b))
    return boot(parts)


def union(*lists) -> dict:
    """Per fan, the lists joined: an order is kept only so `ranks` can read it; membership is what counts."""
    fans = set().union(*[set(l) for l in lists])
    return {f: np.array(list(dict.fromkeys(a for l in lists for a in np.asarray(l.get(f, [])).tolist()))) for f in fans}


def adds(runs: list, k: int = N_BASE, stratum: str = "all") -> dict:
    """What a new source adds at equal budget (review I5). `runs`: [(Cases, base, new, controls)] a cutoff: `base` today's
    candidates, `new` the model's list, `controls` {name: list} the cheap next-k of an existing source. Any extra k raise
    recall, so the answer is the union with the model's top k minus the union with the better control's."""
    cut = lambda l: {f: np.asarray(r)[:k] for f, r in l.items()}
    with_new = [(cs, union(base, cut(new))) for cs, base, new, _ in runs]
    out = {}
    for c in runs[0][3]:
        with_c = [(cs, union(base, cut(ctl[c]))) for cs, base, _, ctl in runs]
        out[c] = diff(with_new, with_c, k=10**9, stratum=stratum)
    best = min(out, key=lambda c: out[c][0])                 # the control that leaves the model the least
    base = boot([per_fan(cs, np.isfinite(ranks(cs, b)), stratum) for cs, b, _, _ in runs])
    return {"against": best, "adds": out[best], "each": out, "base": base}

# ---------- the ceiling: recall taken apart by what it takes to reach a target ----------
KINDS = ("id, 50+ buyers", "id, 5 to 49 buyers", "thin (1 to 4 buyers), a band the fan holds", "thin, another band",
         "unseen, a band the fan holds", "unseen, a band sold before", "unseen, band unseen too")


def kinds(t: pd.DataFrame, known_band: np.ndarray) -> np.ndarray:
    """One of KINDS a target, as of the cutoff. An album with five buyers has an id of its own in the candidate model
    (train/data.py MIN_BUYERS); a thin one is in the catalogue through its band, label and genre only; an unseen one had
    no buyer before the cutoff, so no list built from purchases can hold it. `known_band`: the target's band had a sale
    before the cutoff."""
    b, own = t.buyers.to_numpy(), ~t.new_band.to_numpy()
    return np.select([b >= 50, b >= 5, (b >= 1) & own, b >= 1, own, np.asarray(known_band, bool)], KINDS[:6], KINDS[6])


def reach(parts: list) -> dict:
    """{kind: {"targets", "share", <list>: {"points", "within"}}}. `parts`: [(Cases, {list: hit a target}, kind a target)]
    a cutoff. A target weighs 1 / (its fan's targets) / (the fans, over the cutoffs): the shares sum to 100, and a list's
    points sum over the kinds to its leaderboard recall (`row`'s mean). `within` is the list's recall inside the kind."""
    n = sum(len(cs.fans) for cs, _, _ in parts)
    rows = []
    for cs, hits, kind in parts:
        w = (1 / cs.targets.groupby("fan").album.transform("size") / n).to_numpy()
        rows.append(pd.DataFrame({"kind": kind, "targets": 1, "share": w, **{k: w * np.asarray(h, float) for k, h in hits.items()}}))
    g = pd.concat(rows).groupby("kind").sum()
    return {str(k): {"targets": int(r.targets), "share": round(100 * float(r.share), 2),
                **{l: {"points": round(100 * float(r[l]), 2), "within": round(100 * float(r[l] / r.share), 2)} for l in parts[0][1]}} for k, r in g.iterrows()}


# ---------- today's sources, as of the cutoff (borrows the nightly's graph) ----------
def sources(g, cs: Cases, first: pd.Series, log=print) -> dict:
    """{name: {fan: album ids, best first}} from a recs.Graph built at cs.T: the walk (penalty 0.2), EASE, BLEND and the
    own-band and popularity lists to 2 x N_BASE, and `new` (the hot new releases plus the new ones of a fan's bands)."""
    import scipy.sparse as sp
    n = 2 * N_BASE
    age = (g.T - first.reindex(g.ents).to_numpy()) / DAY
    fresh = np.flatnonzero((age >= 0) & (age <= YOUNG))
    hot = fresh[np.argsort(-g.recent[7][fresh] - 1e-3 * g.recent[30][fresh])[:N_NEW]]
    by_band = pd.Series(np.arange(len(g.ents))).groupby(g.band).indices
    pop30 = np.argsort(-g.recent[30] - 1e-6 * g.pop)
    out = {k: {} for k in ("walk", "ease", "blend", "own_band", "pop30", "new")}
    fans = cs.fans.tolist()
    for k0 in range(0, len(fans), 64):
        chunk = fans[k0:k0 + 64]
        Hi, Hj = [], []
        for i, f in enumerate(chunk):
            j = g.col.get_indexer(cs.hist[f][0]); j = j[j >= 0]
            Hi += [i] * len(j); Hj += j.tolist()
        H = sp.csr_matrix((np.ones(len(Hi), np.float32), (Hi, Hj)), shape=(len(chunk), len(g.ents)))
        Wb = g.walk(H, g.row.get_indexer(chunk)) / np.maximum(g.pop, 1) ** 0.2
        EA = g.ease(H)
        for i, f in enumerate(chunk):
            alb, _, bands = cs.hist[f]
            own = g.col.get_indexer(alb); own = own[own >= 0]
            bc = pd.Series(bands).dropna().astype("int64").value_counts()
            ob = np.zeros(len(g.ents), np.float32)
            for b, c in bc.items():
                ob[by_band.get(b, [])] = c
            w, e = Wb[i].copy(), EA[i].copy()
            bl = np.log1p(1e4 * w / max(float(w.max()), 1e-12)) + np.log1p(ob)
            fq = ob + 1e-6 * g.pop
            for v in (w, e, bl, fq):
                v[own] = -np.inf
            fq[ob == 0] = -np.inf
            out["walk"][f], out["ease"][f], out["blend"][f], out["own_band"][f] = (g.ents[top(v, n)] for v in (w, e, bl, fq))
            out["pop30"][f] = g.ents[pop30[~np.isin(pop30, own)][:n]]
            band_new = fresh[np.isin(g.band[fresh], bc.index.to_numpy())] if len(bc) else np.zeros(0, int)
            nw = np.unique(np.concatenate([hot, band_new])); out["new"][f] = g.ents[nw[~np.isin(nw, own)]]
        log(f"sources T {pd.Timestamp(g.T, unit='ms').date()}: {min(k0 + 64, len(fans))}/{len(fans)} fans")
    return out


def top(v: np.ndarray, n: int) -> np.ndarray:
    """Indices of the n largest finite values, best first."""
    t = np.argpartition(-v, min(n, len(v) - 1))[:n]
    t = t[np.argsort(-v[t], kind="stable")]
    return t[np.isfinite(v[t])]


def today(src: dict) -> tuple:
    """Today's candidates (the base) and the cheap controls a new source is weighed against."""
    head = lambda l: {f: np.asarray(r)[:N_BASE] for f, r in l.items()}
    tail = lambda l: {f: np.asarray(r)[N_BASE:2 * N_BASE] for f, r in l.items()}
    return union(head(src["walk"]), head(src["ease"]), src["new"]), {"walk_next": tail(src["walk"]), "ease_next": tail(src["ease"])}
