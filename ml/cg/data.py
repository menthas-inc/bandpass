"""The candidate model's inputs as of a cutoff (PLAN.md phase 3): the catalogue, the fans' carts, and the examples.

Nothing dated at or after the cutoff is read here: the catalogue, the 5+ line, the vocabularies and the counts the loss
corrects by are all built from purchases before it (review R1, I2).

    python ml/research/v2-models/train/test_data.py      the self-check, no data (numpy, pandas, torch)
"""
from __future__ import annotations
import numpy as np, pandas as pd

DAY = 86_400_000
GAP = 72 * 3_600_000              # a cart: purchases no more than 72 h apart (ml/dataset/bench.py)
MIN_BUYERS = 5                    # an album with this many buyers before the cutoff has an id of its own
AGE_BUCKETS = 27                  # 13 log2 buckets each side of the reference date, and day 0


def purchases(P: pd.DataFrame) -> pd.DataFrame:
    """A release's collection table as the round reads it (the research's bench.purchases, kept equal to it by a test): one row
    a fan and album at its first purchase; a track bought on an album is the album; a track sold on its own is an album
    of one track whose id is minus the track's, so it can never meet an album's."""
    P = P[P.purchased.notna()]
    single = P.album.isna() & (P.item_type == "t")
    C = pd.DataFrame({"fan_id": P.fan_id.to_numpy(), "album": np.where(single, -P.item_id.to_numpy(), P.album.fillna(0).to_numpy()).astype("int64"),
                      "band_id": P.band_id.to_numpy(), "label_id": P.label_id.to_numpy(), "genre_id": P.genre_id.to_numpy(),
                      "t": P.purchased.to_numpy().astype("int64"), "is_person": P.is_person.to_numpy()})
    C = C[C.album != 0]
    return C.sort_values("t", kind="stable").drop_duplicates(["fan_id", "album"]).reset_index(drop=True)


class Catalog:
    """Every album bought before T. Row 0 is padding; an album's row carries what the item tower sums: its own id
    (0 when it has under MIN_BUYERS buyers), its band, label and genre (0 when unknown)."""
    def __init__(self, C: pd.DataFrame, T: int, min_buyers: int = MIN_BUYERS):
        E = C[C.t < T]
        n = E.album.value_counts().sort_index()
        self.T, self.albums, self.min_buyers = T, n.index.to_numpy(), min_buyers
        self.row = pd.Series(np.arange(1, len(n) + 1), index=n.index)
        self.count = np.r_[0, n.to_numpy()]
        own = n.to_numpy() >= min_buyers
        self.id_of = np.zeros(len(n) + 1, np.int64); self.id_of[1:][own] = np.arange(1, own.sum() + 1)
        self.ids = np.flatnonzero(self.id_of > 0)             # the rows a list is drawn from, in id order
        meta = E.drop_duplicates("album").set_index("album").reindex(n.index)
        cols = {"band": meta.band_id, "label": meta.label_id, "genre": meta.genre_id if "genre_id" in meta else pd.Series(np.nan, index=n.index)}
        self.vocab = {}
        for k, v in cols.items():
            codes, uniq = pd.factorize(v.to_numpy(), use_na_sentinel=True)     # -1 for unknown -> 0
            setattr(self, f"{k}_of", np.r_[0, codes + 1].astype(np.int64)); self.vocab[k] = len(uniq)
            setattr(self, f"{k}_ids", np.asarray(uniq, dtype=np.float64))     # the id code c + 1 stands for: kept so the catalogue can be saved and an unseen album coded (spec 025)
        self.sizes = {"id": int(own.sum()), **self.vocab}

    PARTS = ("band", "label", "genre")

    def save(self, path: str) -> None:
        """Everything the model's weights point into, as arrays of numbers (no pickle: a file from a bucket must not be code).
        A catalogue is saved with its model and never built again: built later, from a release that has learned of older
        purchases, every album's row and every code moves, and the weights point at other albums (spec 025 AC-2)."""
        import os
        arrays = {"albums": self.albums, "count": self.count, "id_of": self.id_of, "T": np.int64(self.T), "min_buyers": np.int64(self.min_buyers)}
        for k in self.PARTS: arrays[f"{k}_of"], arrays[f"{k}_ids"] = getattr(self, f"{k}_of"), getattr(self, f"{k}_ids")
        with open(path + ".part", "wb") as f: np.savez(f, **arrays)
        os.replace(path + ".part", path)

    @classmethod
    def load(cls, path: str) -> "Catalog":
        self = object.__new__(cls)
        with np.load(path, allow_pickle=False) as z:
            self.T, self.min_buyers, self.albums, self.count, self.id_of = int(z["T"]), int(z["min_buyers"]), z["albums"], z["count"], z["id_of"]
            for k in self.PARTS: setattr(self, f"{k}_of", z[f"{k}_of"]); setattr(self, f"{k}_ids", z[f"{k}_ids"])
        self.row = pd.Series(np.arange(1, len(self.albums) + 1), index=self.albums)
        self.ids = np.flatnonzero(self.id_of > 0)
        self.vocab = {k: len(getattr(self, f"{k}_ids")) for k in self.PARTS}
        self.sizes = {"id": int((self.id_of > 0).sum()), **self.vocab}
        return self

    def appended(self, albums, band, label, genre) -> "Catalog":
        """This catalogue with albums it never saw put after its own (the night's, for albums first sold since the model was
        trained): no id of their own, and the code of their band, label and genre where it knows them. No row of the
        original moves and no table grows, so the model's weights still point where they did."""
        import copy
        new = copy.copy(self); albums = np.asarray(albums, dtype=np.int64); z = np.zeros(len(albums), np.int64)
        new.albums, new.count, new.id_of = np.r_[self.albums, albums], np.r_[self.count, z], np.r_[self.id_of, z]
        for k, ids in (("band", band), ("label", label), ("genre", genre)):
            setattr(new, f"{k}_of", np.r_[getattr(self, f"{k}_of"), self.codes(k, ids)])
        new.row = pd.Series(np.arange(1, len(new.albums) + 1), index=new.albums)
        return new

    def codes(self, part: str, ids) -> np.ndarray:
        """The code of each band, label or genre id as this catalogue numbered them; 0 for one it never saw, and for none."""
        known = getattr(self, f"{part}_ids"); ids = np.asarray(ids, dtype=np.float64)
        if not len(known): return np.zeros(len(ids), np.int64)
        order = np.argsort(known); at = np.searchsorted(known[order], ids).clip(max=len(known) - 1)
        return np.where(known[order][at] == ids, order[at] + 1, 0).astype(np.int64)

    def rows(self, albums) -> np.ndarray:
        """Catalogue rows of album ids; 0 for an album not sold before T."""
        return self.row.reindex(np.asarray(albums)).fillna(0).to_numpy().astype(np.int64)

    def tensors(self) -> dict:
        return {k: getattr(self, f"{k}_of") for k in ("id", "band", "label", "genre")}


def stale(C: pd.DataFrame, cat: Catalog, T: int) -> tuple:
    """A catalogue made at an earlier day, serving at T (S3: the night's model is up to a week old): the same albums and
    ids with the day moved, so a fan's purchases up to T are read and ages count from T; and the purchases without the
    albums it never saw, which have no row in it."""
    import copy
    later = copy.copy(cat); later.T = T
    return C[C.album.isin(cat.albums)], later


class Fans:
    """Fans' purchases before T as flat arrays: fan i owns item[ptr[i]:ptr[i + 1]], oldest first, with the cart of each."""
    def __init__(self, C: pd.DataFrame, cat: Catalog, fans=None):
        E = C[C.t < cat.T]
        if fans is not None:
            E = E[E.fan_id.isin(fans)]
        E = E.sort_values(["fan_id", "t"], kind="stable")
        f, t = E.fan_id.to_numpy(), E.t.to_numpy()
        self.fans, start = np.unique(f, return_index=True)
        self.ptr = np.r_[start, len(f)]
        self.item, self.t = cat.rows(E.album.to_numpy()), t
        first = np.zeros(len(f), bool); first[start] = True
        new = first | (np.r_[0, np.diff(t)] > GAP)            # a gap over 72 h, or a new fan, opens a cart
        self.cart = np.cumsum(new) - np.cumsum(new)[start].repeat(np.diff(self.ptr))   # the cart's number within its fan
        self.has_id = cat.id_of[self.item] > 0

    def __len__(self): return len(self.fans)

    KEPT = ("fans", "ptr", "item", "t", "cart", "has_id")

    def save(self, path: str) -> None:
        """As arrays, for the step that trains on another machine than the one that built them (spec 025: no pickle between runs)."""
        import os
        with open(path + ".part", "wb") as f: np.savez(f, **{k: getattr(self, k) for k in self.KEPT})
        os.replace(path + ".part", path)

    @classmethod
    def load(cls, path: str) -> "Fans":
        self = object.__new__(cls)
        with np.load(path, allow_pickle=False) as z:
            for k in cls.KEPT: setattr(self, k, z[k])
        return self

    def take(self, idx) -> "Fans":
        """The fans at these positions, as a Fans of their own."""
        out = object.__new__(Fans); idx = np.asarray(idx)
        spans = [np.arange(self.ptr[i], self.ptr[i + 1]) for i in idx]
        at = np.concatenate(spans) if len(spans) else np.zeros(0, int)
        out.fans, out.ptr = self.fans[idx], np.r_[0, np.cumsum([len(x) for x in spans])].astype(np.int64)
        out.item, out.t, out.cart, out.has_id = self.item[at], self.t[at], self.cart[at], self.has_id[at]
        return out

    def of(self, i: int):
        a, b = self.ptr[i], self.ptr[i + 1]
        return self.item[a:b], self.t[a:b], self.cart[a:b], self.has_id[a:b]


class Hard:
    """Negatives chosen on purpose for one fan (E2c), drawn from the catalogue's rows that have an id of their own and
    that the fan does not hold:
      "exposed"   an album of a band the fan buys from (a held album is drawn, then another album of its band);
      "twostep"   an album two steps out in the purchase graph (a held album, another fan who holds it, one of theirs).
    Both are close to what a fan buys next, so some are false negatives: how many to use is the experiment's question."""
    def __init__(self, cat: Catalog, fans: Fans):
        self.fans, self.has_id = fans, cat.id_of > 0
        self.band_of = cat.band_of
        rows = np.flatnonzero(self.has_id & (cat.band_of > 0))
        order = rows[np.argsort(cat.band_of[rows], kind="stable")]
        self.band_rows, self.band_ptr = order, np.r_[0, np.cumsum(np.bincount(cat.band_of[rows], minlength=cat.band_of.max() + 1))]
        owner = np.repeat(np.arange(len(fans)), np.diff(fans.ptr))
        by_item = np.argsort(fans.item, kind="stable")
        self.item_fans, self.item_ptr = owner[by_item], np.r_[0, np.cumsum(np.bincount(fans.item, minlength=len(cat.id_of)))]

    def draw(self, i: int, rng: np.random.Generator, kind: str, n: int) -> np.ndarray:
        """n rows for fan i, 0 where fewer could be found in 4 n tries."""
        held = self.fans.of(i)[0]
        out = np.zeros(n, np.int64)
        if not len(held):
            return out
        seed = held[rng.integers(0, len(held), 4 * n)]
        if kind == "exposed":
            band = self.band_of[seed]
            a, b = self.band_ptr[band], self.band_ptr[band + 1]
            ok = (band > 0) & (b > a)
            cand = np.where(ok, self.band_rows[np.minimum(a + (rng.random(len(seed)) * (b - a)).astype(np.int64), len(self.band_rows) - 1)], 0)
        elif kind == "twostep":
            a, b = self.item_ptr[seed], self.item_ptr[seed + 1]
            other = self.item_fans[a + (rng.random(len(seed)) * (b - a)).astype(np.int64)]      # a held album always has a holder: the fan
            a, b = self.fans.ptr[other], self.fans.ptr[other + 1]
            cand = self.fans.item[a + (rng.random(len(seed)) * (b - a)).astype(np.int64)]
        else:
            raise ValueError(kind)
        cand = cand[self.has_id[cand] & ~np.isin(cand, held)]
        cand = cand[np.sort(np.unique(cand, return_index=True)[1])][:n]                         # each once, in the order drawn
        out[:len(cand)] = cand
        return out


def album_times(C: pd.DataFrame, cat: Catalog) -> tuple:
    """Each catalogue row's first sale, and every sale as a sorted key (row << 42 | t), from purchases before T only: what the
    album side's age and month of sales are read from (round 3, a-cg). Row 0 is padding (first sale 0)."""
    E = C[C.t < cat.T]
    rows, t = cat.rows(E.album.to_numpy()), E.t.to_numpy().astype(np.int64)
    assert (t >= 0).all() and (t < 1 << 42).all()
    first = np.zeros(len(cat.count), np.int64)
    first[1:] = pd.Series(t).groupby(rows).min().reindex(np.arange(1, len(cat.count))).to_numpy()
    return first, np.sort((rows.astype(np.int64) << 42) | t)


def age_bucket(days: np.ndarray) -> np.ndarray:
    """Days from a purchase to the reference date (negative: bought after it) -> one of AGE_BUCKETS, log2-spaced."""
    d = np.asarray(days, float)
    b = np.minimum(np.floor(np.log2(np.abs(d) + 1)), 12).astype(np.int64)
    return np.where(d >= 0, 14 + b, 12 - b)                # 0..12 bought after the date, 14..26 before it; 13 is never used


def example(fans: Fans, i: int, rng: np.random.Generator, hide: str = "random", context: str = "all", max_len: int = 256,
            truncate: float = 0.0, hard: "Hard | None" = None, hard_kind: str = "exposed", hard_n: int = 0, pool: str = "id"):
    """One training example from fan i, or None when the fan has nothing to hide.

    A whole cart is hidden and one of its albums (with an id of its own, or any album when `pool` is "all") is the positive. `hide`: "random" cart or the
    "newest". `context`: "all" other carts, or only the carts "before" the hidden one. The hidden cart's other albums are
    returned too, so they are never used as negatives. Ages are days from each context purchase to the hidden cart's
    start. `truncate`: the chance that the context is cut to a random number of its newest purchases, as a first page
    holds only a fan's newest (review I8)."""
    item, t, cart, has_id = fans.of(i)
    if pool == "all":
        has_id = np.ones_like(has_id)
    n_carts = int(cart[-1]) + 1 if len(cart) else 0
    ok = np.unique(cart[has_id])                              # carts holding something that can be a positive
    if context == "before":
        ok = ok[ok > 0]                                       # the first cart has nothing before it
    if n_carts < 2 or not len(ok):
        return None
    c = ok[-1] if hide == "newest" else rng.choice(ok)
    hidden = cart == c
    ctx = (cart < c) if context == "before" else ~hidden
    ref = t[hidden][0]
    ci, ct = item[ctx], t[ctx]
    keep = np.argsort(np.abs(ref - ct), kind="stable")        # nearest to the reference date first
    if truncate and rng.random() < truncate and len(keep) > 1:
        keep = keep[:rng.integers(1, len(keep) + 1)]
    keep = np.sort(keep[:max_len])
    pos = rng.choice(item[hidden & has_id])
    out = {"ctx": ci[keep], "age": age_bucket((ref - ct[keep]) / DAY), "pos": int(pos), "hidden": item[hidden], "ref": int(ref)}
    if hard is not None and hard_n:
        out["hard"] = hard.draw(i, rng, hard_kind, hard_n)   # never something the fan holds, the hidden cart included
    return out


def serving(fans: Fans, i: int, T: int, max_len: int = 256):
    """Fan i as the model meets them at serving: everything held is context, the reference date is the cutoff."""
    item, t, _, _ = fans.of(i)
    keep = np.sort(np.argsort(T - t, kind="stable")[:max_len])
    return {"ctx": item[keep], "age": age_bucket((T - t[keep]) / DAY)}


def collate(batch: list) -> dict:
    """Pads to the batch's longest context. `own`: per example, the rows that must never be its negatives."""
    import torch
    batch = [b for b in batch if b is not None]
    L = max(len(b["ctx"]) for b in batch)
    H = max(len(b.get("hidden", [])) for b in batch) if "hidden" in batch[0] else 0
    ctx = torch.zeros(len(batch), L, dtype=torch.long); age = torch.zeros(len(batch), L, dtype=torch.long)
    hid = torch.zeros(len(batch), H, dtype=torch.long)
    for k, b in enumerate(batch):
        n = len(b["ctx"]); ctx[k, :n] = torch.from_numpy(b["ctx"]); age[k, :n] = torch.from_numpy(b["age"])
        if H: hid[k, :len(b["hidden"])] = torch.from_numpy(b["hidden"])
    out = {"ctx": ctx, "age": age}
    if H:
        out["pos"] = torch.tensor([b["pos"] for b in batch]); out["hidden"] = hid
    if "ref" in batch[0]:
        out["ref"] = torch.tensor([b["ref"] for b in batch], dtype=torch.long)
    if "hard" in batch[0]:
        out["hard"] = torch.from_numpy(np.stack([b["hard"] for b in batch]))
    return out
