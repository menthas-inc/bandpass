"""The Bandpass benchmark loader: one line from a release folder to the round's splits. Needs pandas, numpy, scipy, pyarrow.

    import bench
    D = bench.load("path/to/v1")                       # or $BANDPASS_DATASET; checks every file's sha256
    s = D.split("RH", population="uniform", bucket="val")
    s.train   # fan, ent, t: the training graph       s.cases   # fan, history, targets, origin, pi, stratum, row
    X, fans, ents = s.matrix()                         # CSR fans x entities; cases' `row` indexes X (-1: not a row)
    s.freeze("cases.parquet"); D2.split(frozen="cases.parquet")   # the same cases on a later release (paired deltas)

Protocols (the shared harness of round 3, r2/synthesis/rescore.py, reproduced on the dataset alone):
- RH: a seeded random 20% (at least 2) of each population fan's page entities is hidden; the person's entities never.
  The fan's hidden edges leave every source (pages, buyer lists); the rest of the graph is as of the newest edge.
- RHC: the same, hiding whole 72 h carts until 20% is reached, so no cart sibling of a target sits in its history.
- TC: carts of 72 h starting in [T, T + 30 d) at a cutoff T; the graph holds only edges dated before T, and only fans
  admitted by a buyer list of the person's items before T (strict: at least `ego_min_shared` of them).
The graph is the ego graph by default (evalkit.as_of): fans with a page that a buyer list of the person's items lists,
their page edges, and their memberships of the person's items. ego=False keeps every fan with a page.
Buckets: a fixed md5 hash, 60% train, 20% val, 20% locked; the locked bucket raises unless BANDPASS_OPEN_LOCKED=final.
The person: never a case, never a row of the training graph; their entities are never targets (`s.excluded`).
"""
from __future__ import annotations
import hashlib, json, os
from dataclasses import dataclass, field

import numpy as np
import pandas as pd

DAY = 86_400_000
GAP = 72 * 3_600_000
TC_CUTOFFS = ("2025-11-01", "2026-01-01", "2026-03-01", "2026-05-01", "2026-07-01", "2026-09-01")
POPULATIONS = {  # name -> (design, strata or None for all)
    "uniform": ("uniform-5000", None), "uniform-2000": ("uniform-2000", None), "R0": ("R0", None), "ooe": ("ooe", None),
    "offw": ("offw", None), "offworld-r0": ("design-r0", ("offworld-overlap-1", "offworld-overlap-2-4", "offworld-overlap-5+")),
    "design-v3": ("design-r2", ("HEAD", "S59", "S24", "S1")), "next-5plus": ("design-r1", ("next-5plus",)),
}


def ms(s) -> int:
    t = pd.Timestamp(s)
    return int((t if t.tzinfo else t.tz_localize("UTC")).value // 10**6)


def bucket(fan) -> str:
    h = int(hashlib.md5(f"bandpass-r0-bucket:{int(fan)}".encode()).hexdigest(), 16) % 100
    return "train" if h < 60 else "val" if h < 80 else "locked"


def _seed(tag: str, fan: int) -> np.random.Generator:
    return np.random.default_rng(int(hashlib.md5(f"synthesis-r2:{tag}:{fan}".encode()).hexdigest()[:8], 16))


@dataclass
class Split:
    protocol: str
    origin: int
    train: pd.DataFrame          # fan, ent, t (first time the fan had it), one row per (fan, ent)
    cases: pd.DataFrame          # fan, history (list), targets (list), origin, pi, stratum, row
    excluded: set = field(default_factory=set)   # entities never ranked nor targets (the person's)

    def matrix(self):
        """(X, fans, ents): binary CSR of the training graph, its row fan ids and column entities."""
        import scipy.sparse as sp
        fi, fans = pd.factorize(self.train.fan, sort=True)
        ei, ents = pd.factorize(self.train.ent, sort=True)
        X = sp.csr_matrix((np.ones(len(fi), np.float32), (fi, ei)), shape=(len(fans), len(ents)))
        return X, np.asarray(fans), np.asarray(ents)

    def freeze(self, path: str):
        """Write the cases so a later release scores the very same cases: load(...).split(frozen=path)."""
        c = self.cases[["fan", "history", "targets", "origin", "pi", "stratum"]].copy()
        c["protocol"], c["cut"] = self.protocol, self.origin
        c.to_parquet(path, index=False)


class Dataset:
    def __init__(self, root: str, verify: bool = True):
        self.root = root
        self.manifest = json.load(open(os.path.join(root, "manifest.json")))
        if verify:
            for f, meta in self.manifest["files"].items():
                h = hashlib.sha256(open(os.path.join(root, f), "rb").read()).hexdigest()
                if h != meta["sha256"]:
                    raise ValueError(f"{f}: sha256 differs from the manifest; the release is damaged or edited")
        self.person_id = int(self.manifest["person_fan_id"])
        self._t, self._edges = {}, {}

    def t(self, name: str) -> pd.DataFrame:
        if name not in self._t:
            df = pd.read_parquet(os.path.join(self.root, "tables", f"{name}.parquet"))
            for c in df.columns:
                if isinstance(df[c].dtype, pd.CategoricalDtype):
                    df[c] = df[c].astype(object)
            self._t[name] = df
        return self._t[name]

    # ------------------------------------------------------------ entities

    def unit_map(self, unit: str):
        """Function from the collection's (item_type, item_id, album, band_id, label_id) columns to entity strings."""
        def f(df):
            key = df.item_type + df.item_id.astype("int64").astype(str)
            if unit == "track":
                return key
            alb = ("a" + df.album.astype("Int64").astype(str)).where(df.album.notna(), key)
            if unit == "album":
                return alb
            band = "b" + df.band_id.astype("Int64").astype(str)
            if unit == "band":
                return band
            if unit == "label":
                return ("l" + df.label_id.astype("Int64").astype(str)).where(df.label_id.notna(), band)
            raise ValueError(unit)
        return f

    def person(self) -> pd.DataFrame:
        """The person's own collection rows (diagnostic only: exposure-confounded)."""
        c = self.t("collection")
        return c[c.is_person].reset_index(drop=True)

    def edges(self, unit: str = "album", lists: str = "person") -> pd.DataFrame:
        """fan, key, ent, t, src (page | list): dated page edges of every fan but the person, and buyer memberships of the
        person's items (lists="person", all the ego graph uses) or of every listed release (lists="all")."""
        if (unit, lists) in self._edges:
            return self._edges[(unit, lists)]
        c = self.t("collection")
        c = c[~c.is_person & c.purchased.notna()]
        to = self.unit_map(unit)
        P = pd.DataFrame({"fan": c.fan_id.astype("int64").values, "key": (c.item_type + c.item_id.astype("int64").astype(str)).values,
                          "ent": to(c).values, "t": c.purchased.astype("int64").values, "src": "page"})
        m = self.t("memberships")
        m = m[(m.fan_id != self.person_id) & m.mod_date.notna()]
        if lists == "person":
            p = self.person()
            w = self.t("wishlist"); w = w[w.fan_id == self.person_id]
            mine = pd.MultiIndex.from_frame(pd.concat([p[["item_type", "item_id"]], w[["item_type", "item_id"]]]))
            m = m[pd.MultiIndex.from_frame(m[["item_type", "item_id"]]).isin(mine)]
        else:  # graph() drops fans without a page, so their memberships are only memory
            m = m[m.fan_id.isin(set(P.fan))]
        r = self.t("releases").set_index(["item_type", "item_id"])
        meta = r.reindex(pd.MultiIndex.from_frame(m[["item_type", "item_id"]]))
        mm = pd.DataFrame({"item_type": m.item_type.values, "item_id": m.item_id.values, "album": meta.album.values,
                           "band_id": meta.band_id.values, "label_id": meta.label_id.values})
        L = pd.DataFrame({"fan": m.fan_id.astype("int64").values, "key": (m.item_type + m.item_id.astype("int64").astype(str)).values,
                          "ent": to(mm).values, "t": m.mod_date.astype("int64").values, "src": "list"})
        self._edges[(unit, lists)] = pd.concat([P, L], ignore_index=True)
        return self._edges[(unit, lists)]

    def mine(self, unit: str = "album"):
        """The person's dated owned keys -> time, their wishlist keys -> added, and their entities."""
        p = self.person()
        p = p[p.purchased.notna()]
        owned = dict(zip(p.item_type + p.item_id.astype("int64").astype(str), p.purchased.astype("int64")))
        w = self.t("wishlist")
        w = w[(w.fan_id == self.person_id) & w.added.notna()]
        wished = dict(zip(w.item_type + w.item_id.astype("int64").astype(str), w.added.astype("int64")))
        return owned, wished, set(self.unit_map(unit)(p))

    # ------------------------------------------------------------ populations

    def population(self, name: str, bucket_: tuple = ("val",)) -> pd.DataFrame:
        """fan, stratum, pi: the design's fans with a dated page, in the given buckets, the person never."""
        if "locked" in bucket_ and os.environ.get("BANDPASS_OPEN_LOCKED") != "final":
            raise PermissionError("the locked bucket is opened once, in the final report (BANDPASS_OPEN_LOCKED=final)")
        design, strata = POPULATIONS.get(name, (name, None))
        d = self.t("designs")
        d = d[(d.design == design) & (d.unit == "fan")]
        if strata:
            d = d[d.stratum.isin(strata)]
        paged = set(self.edges().fan[self.edges().src == "page"].unique())
        d = d[d.id.isin(paged) & (d.id != self.person_id)].drop_duplicates("id")
        d = d[d.id.map(bucket).isin(bucket_)]
        return pd.DataFrame({"fan": d.id.astype("int64").values, "stratum": d.stratum.values, "pi": d.pi.values})

    # ------------------------------------------------------------ the graph at a cutoff

    def graph(self, E: pd.DataFrame, T: int, had: set, ego: bool = True, strict: bool = False, all_lists: bool = False) -> pd.DataFrame:
        """evalkit.as_of on the dataset: edges before T of admitted fans; list edges only for the person's items had before T
        (all_lists: every membership of an admitted fan, a denser graph than the harness's)."""
        crawled = set(E.fan[E.src == "page"].unique())
        lm = (E.src == "list") & (E.t < T) & E.key.isin(had)
        if ego:
            n = E.fan[lm].value_counts()
            ok = set(n.index[n >= (self.manifest.get("ego_min_shared") or 1)] if strict else n.index) & crawled
        else:
            ok = crawled
        keep = (E.t < T) & E.fan.isin(ok) & ((E.src != "list") | all_lists | E.key.isin(had))
        g = E[keep].sort_values("t", kind="stable").drop_duplicates(["fan", "ent"])
        return g[["fan", "ent", "t"]].reset_index(drop=True)

    def carts(self, fans, unit: str = "album") -> dict:
        """fan -> [(start ms, [entities])]: page purchases split where the gap exceeds 72 h."""
        E = self.edges(unit)
        e = E[(E.src == "page") & E.fan.isin(set(fans))].sort_values(["fan", "t"])
        out = {}
        for f, g in e.groupby("fan"):
            t, k = g.t.values, g.ent.values
            cut = np.r_[0, np.flatnonzero(np.diff(t) > GAP) + 1, len(t)]
            out[int(f)] = [(int(t[a]), list(k[a:b])) for a, b in zip(cut[:-1], cut[1:])]
        return out

    def split(self, protocol: str = "RH", population: str = "uniform", bucket: str | tuple = "val", unit: str = "album",
              T=None, ego: bool = True, frac: float = 0.2, lists: str = "person", frozen: str | None = None) -> Split:
        if frozen is not None:
            return self._frozen(pd.read_parquet(frozen), unit, ego, lists)
        buckets = (bucket,) if isinstance(bucket, str) else tuple(bucket)
        pop = self.population(population, buckets)
        fans = set(pop.fan)
        E = self.edges(unit, lists)
        owned, wished, mine = self.mine(unit)
        info = pop.drop_duplicates("fan").set_index("fan")
        if protocol in ("RH", "RHC"):
            P = E[(E.src == "page") & E.fan.isin(fans)]
            CC = self.carts(fans, unit) if protocol == "RHC" else {}
            spec, held = [], []
            for f, g in P.groupby("fan"):
                f = int(f)
                ents = sorted(set(g.ent) - mine)
                k = max(2, int(round(frac * len(ents))))
                if len(ents) - k < 3:
                    continue
                rng = _seed(protocol.lower(), f)
                if protocol == "RH":
                    hid = sorted(rng.choice(ents, k, replace=False).tolist())
                else:
                    cs = [sorted(set(keys) - mine) for _, keys in CC.get(f, [])]
                    hs = set()
                    for j in rng.permutation(len(cs)):
                        if len(hs) >= k:
                            break
                        hs |= set(cs[j])
                    hid = sorted(hs)
                    if len(ents) - len(hid) < 3 or len(hid) < 2:
                        continue
                spec.append((f, sorted(set(g.ent) - set(hid)), hid))
                held += [(f, e) for e in hid]
            hk = pd.MultiIndex.from_tuples(held, names=["fan", "ent"]) if held else None
            E2 = E[~pd.MultiIndex.from_arrays([E.fan.values, E.ent.values]).isin(hk)] if held else E
            NOW = int(E.t.max()) + 1
            had = {k for k, at in owned.items() if at < NOW} | {k for k, at in wished.items() if 0 < at < NOW}
            G = self.graph(E2, NOW, had, ego, all_lists=lists == "all")
            ents = set(G.ent)
            rows = [(f, h, t, NOW) for f, h, t in spec if sum(e in ents for e in h) >= 3]
            origin = NOW
        elif protocol == "TC":
            T = ms(T) if T is not None else ms(TC_CUTOFFS[-1])
            had = {k for k, at in owned.items() if at < T} | {k for k, at in wished.items() if 0 < at < T}
            G = self.graph(E, T, had, ego, strict=True, all_lists=lists == "all")
            ents = set(G.ent)
            CC = self.carts(fans, unit)
            P = E[(E.src == "page") & E.fan.isin(fans)]
            hist_all = {int(f): (g.t.values, g.ent.values) for f, g in P.groupby("fan")}
            rows = []
            for f in sorted(fans):
                for start, keys in CC.get(f, []):
                    if not (T <= start < T + 30 * DAY):
                        continue
                    ts, es = hist_all[f]
                    hist = sorted(set(es[ts < start]))
                    if sum(e in ents for e in hist) < 3:
                        continue
                    tg = sorted(set(keys) - set(hist) - mine)
                    if tg:
                        rows.append((f, hist, tg, start))
            origin = T
        else:
            raise ValueError("protocol is RH, RHC or TC")
        fan_rows = {f: i for i, f in enumerate(sorted(G.fan.unique()))}
        cases = pd.DataFrame(rows, columns=["fan", "history", "targets", "origin"])
        cases["pi"] = cases.fan.map(info.pi)
        cases["stratum"] = cases.fan.map(info.stratum)
        cases["row"] = cases.fan.map(fan_rows).fillna(-1).astype(int)
        return Split(protocol, origin, G, cases, mine & ents)

    def _frozen(self, F: pd.DataFrame, unit: str, ego: bool, lists: str) -> Split:
        """Frozen cases (Split.freeze) on this release: a case fan's page edges are its frozen history only and its targets
        leave every source; everyone else's edges are this release's. RH/RHC: as of this release's newest edge (the treatment
        is the new data); TC: as of the frozen cutoff. `evaluable`: 3+ history entities in this graph."""
        protocol = F.protocol.iloc[0]
        E = self.edges(unit, lists)
        owned, wished, mine = self.mine(unit)
        ix = lambda col: pd.MultiIndex.from_arrays([np.repeat(F.fan.values.astype("int64"), F[col].map(len).values),
                                                    np.concatenate([np.asarray(v, dtype=object) for v in F[col]])])
        key = pd.MultiIndex.from_arrays([E.fan.values, E.ent.values])
        drop = E.fan.isin(set(F.fan)).values & (((E.src == "page").values & ~key.isin(ix("history"))) | key.isin(ix("targets")))
        T = int(E.t.max()) + 1 if protocol in ("RH", "RHC") else int(F.cut.iloc[0])
        had = {k for k, at in owned.items() if at < T} | {k for k, at in wished.items() if 0 < at < T}
        G = self.graph(E[~drop], T, had, ego, strict=protocol == "TC", all_lists=lists == "all")
        ents = set(G.ent)
        fan_rows = {f: i for i, f in enumerate(sorted(G.fan.unique()))}
        cases = F[["fan", "history", "targets", "origin", "pi", "stratum"]].copy()
        cases["history"], cases["targets"] = cases.history.map(list), cases.targets.map(list)
        cases["evaluable"] = [sum(e in ents for e in h) >= 3 for h in cases.history]
        cases["row"] = cases.fan.map(fan_rows).fillna(-1).astype(int)
        return Split(protocol, T, G, cases, mine & ents)


def load(path: str | None = None, verify: bool = True) -> Dataset:
    """A release folder (with manifest.json), or $BANDPASS_DATASET, or this file's own folder."""
    path = path or os.environ.get("BANDPASS_DATASET") or os.path.dirname(os.path.abspath(__file__))
    return Dataset(path, verify)


if __name__ == "__main__":
    import sys
    D = load(sys.argv[1] if len(sys.argv) > 1 else None)
    print(D.manifest["version"], D.manifest["source_snapshot"], "ok: every file matches its sha256")
    for p in ("RH", "RHC", "TC"):
        s = D.split(p)
        print(p, "graph fans", s.train.fan.nunique(), "entities", s.train.ent.nunique(), "edges", len(s.train),
              "cases", len(s.cases), "targets", int(s.cases.targets.map(len).sum()))
