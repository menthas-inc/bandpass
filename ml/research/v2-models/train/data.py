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


class Catalog:
    """Every album bought before T. Row 0 is padding; an album's row carries what the item tower sums: its own id
    (0 when it has under MIN_BUYERS buyers), its band, label and genre (0 when unknown)."""
    def __init__(self, C: pd.DataFrame, T: int, genre: pd.Series | None = None, min_buyers: int = MIN_BUYERS):
        E = C[C.t < T]
        n = E.album.value_counts().sort_index()
        self.T, self.albums = T, n.index.to_numpy()
        self.row = pd.Series(np.arange(1, len(n) + 1), index=n.index)
        self.count = np.r_[0, n.to_numpy()]
        own = n.to_numpy() >= min_buyers
        self.id_of = np.zeros(len(n) + 1, np.int64); self.id_of[1:][own] = np.arange(1, own.sum() + 1)
        self.ids = np.flatnonzero(self.id_of > 0)             # the rows a list is drawn from, in id order
        meta = E.drop_duplicates("album").set_index("album").reindex(n.index)
        cols = {"band": meta.band_id, "label": meta.label_id, "genre": genre.reindex(n.index) if genre is not None else pd.Series(np.nan, index=n.index)}
        self.vocab = {}
        for k, v in cols.items():
            codes, uniq = pd.factorize(v.to_numpy(), use_na_sentinel=True)     # -1 for unknown -> 0
            setattr(self, f"{k}_of", np.r_[0, codes + 1].astype(np.int64)); self.vocab[k] = len(uniq)
        self.sizes = {"id": int(own.sum()), **self.vocab}

    def rows(self, albums) -> np.ndarray:
        """Catalogue rows of album ids; 0 for an album not sold before T."""
        return self.row.reindex(np.asarray(albums)).fillna(0).to_numpy().astype(np.int64)

    def tensors(self) -> dict:
        return {k: getattr(self, f"{k}_of") for k in ("id", "band", "label", "genre")}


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


def age_bucket(days: np.ndarray) -> np.ndarray:
    """Days from a purchase to the reference date (negative: bought after it) -> one of AGE_BUCKETS, log2-spaced."""
    d = np.asarray(days, float)
    b = np.minimum(np.floor(np.log2(np.abs(d) + 1)), 12).astype(np.int64)
    return np.where(d >= 0, 14 + b, 12 - b)                # 0..12 bought after the date, 14..26 before it; 13 is never used


def example(fans: Fans, i: int, rng: np.random.Generator, hide: str = "random", context: str = "all", max_len: int = 256,
            truncate: float = 0.0):
    """One training example from fan i, or None when the fan has nothing to hide.

    A whole cart is hidden and one of its albums (with an id of its own) is the positive. `hide`: "random" cart or the
    "newest". `context`: "all" other carts, or only the carts "before" the hidden one. The hidden cart's other albums are
    returned too, so they are never used as negatives. Ages are days from each context purchase to the hidden cart's
    start. `truncate`: the chance that the context is cut to a random number of its newest purchases, as a first page
    holds only a fan's newest (review I8)."""
    item, t, cart, has_id = fans.of(i)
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
    return {"ctx": ci[keep], "age": age_bucket((ref - ct[keep]) / DAY), "pos": int(pos), "hidden": item[hidden]}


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
    return out
