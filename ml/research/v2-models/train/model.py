"""The candidate model (PLAN.md phase 3): two towers and a dot product.

Items are a sum of embeddings (own id, band, label, genre). A fan is a set of purchases, each the item's vector plus the
purchase's age, pooled into K vectors; an album's score is its best cosine over them. Depth 0 with K = 1 is a plain mean:
the floor every other configuration has to beat (E0).

    python ml/research/v2-models/train/test_model.py     the self-check, no data (torch)
"""
from __future__ import annotations
import math
import torch
from torch import nn
import torch.nn.functional as F

AGE_BUCKETS = 27                  # data.py's


class Towers(nn.Module):
    def __init__(self, cat: dict, sizes: dict, dim: int = 64, depth: int = 0, heads: int = 4, k: int = 1,
                 parts: tuple = ("id", "band", "label", "genre"), temperature: float = 0.07):
        """`cat`: per catalogue row, the index of each part (row 0 is padding and every part of it is 0)."""
        super().__init__()
        self.parts, self.k, self.depth = tuple(parts), k, depth
        for p in self.parts:
            self.register_buffer(f"{p}_of", torch.as_tensor(cat[p], dtype=torch.long), persistent=False)
        self.emb = nn.ModuleDict({p: nn.Embedding(sizes[p] + 1, dim, padding_idx=0) for p in self.parts})
        self.age = nn.Embedding(AGE_BUCKETS, dim)
        for e in [*self.emb.values(), self.age]:
            nn.init.normal_(e.weight, std=dim ** -0.5)
        for e in self.emb.values():
            with torch.no_grad(): e.weight[0].zero_()
        self.encoder = nn.TransformerEncoder(nn.TransformerEncoderLayer(dim, heads, 4 * dim, dropout=0.0, batch_first=True, norm_first=True), depth,
                                             enable_nested_tensor=False) if depth else None
        if k > 1:
            self.queries = nn.Parameter(torch.randn(k, dim) * dim ** -0.5)
            self.pool = nn.MultiheadAttention(dim, heads, batch_first=True)
        self.log_temp = nn.Parameter(torch.tensor(math.log(temperature)))

    def items(self, rows: torch.Tensor) -> torch.Tensor:
        """Catalogue rows -> vectors: the sum of the parts' embeddings. Row 0 (padding) is the zero vector."""
        return sum(self.emb[p](getattr(self, f"{p}_of")[rows]) for p in self.parts)

    def fans(self, ctx: torch.Tensor, age: torch.Tensor) -> torch.Tensor:
        """[B, L] context rows (0 pads) and their age buckets -> [B, K, dim]."""
        mask = ctx > 0
        x = self.items(ctx) + self.age(age)                   # a padded position is masked out of every pooling below
        if self.encoder is not None:
            x = self.encoder(x, src_key_padding_mask=~mask)
        if self.k == 1:
            return ((x * mask.unsqueeze(-1)).sum(1) / mask.sum(1, keepdim=True).clamp(min=1)).unsqueeze(1)
        q = self.queries.unsqueeze(0).expand(len(ctx), -1, -1)
        return self.pool(q, x, x, key_padding_mask=~mask, need_weights=False)[0]

    def score(self, u: torch.Tensor, v: torch.Tensor) -> torch.Tensor:
        """[B, K, d] fans against [N, d] items -> [B, N]: the best cosine over a fan's vectors, over the temperature."""
        s = torch.einsum("bkd,nd->bkn", F.normalize(u, dim=-1), F.normalize(v, dim=-1)).amax(1)
        return s / self.log_temp.exp().clamp(0.01, 1.0)

    def rows(self, u: torch.Tensor, v: torch.Tensor) -> torch.Tensor:
        """[B, K, d] fans each against their own [B, n, d] items -> [B, n]: for negatives that are a fan's alone."""
        s = torch.einsum("bkd,bnd->bkn", F.normalize(u, dim=-1), F.normalize(v, dim=-1)).amax(1)
        return s / self.log_temp.exp().clamp(0.01, 1.0)

    def pair(self, u: torch.Tensor, v: torch.Tensor) -> torch.Tensor:
        """[B, K, d] fans against their own [B, d] item -> [B]."""
        s = torch.einsum("bkd,bd->bk", F.normalize(u, dim=-1), F.normalize(v, dim=-1)).amax(1)
        return s / self.log_temp.exp().clamp(0.01, 1.0)

    def groups(self) -> dict:
        """Parameter groups by role, for the gradient and weight norms a run records."""
        g = {f"emb_{p}": [self.emb[p].weight] for p in self.parts} | {"age": [self.age.weight], "temperature": [self.log_temp]}
        if self.encoder is not None:
            for i, layer in enumerate(self.encoder.layers):
                g[f"layer_{i}"] = list(layer.parameters())
        if self.k > 1:
            g["queries"] = [self.queries, *self.pool.parameters()]
        return g


def sampled_softmax(pos: torch.Tensor, neg: torch.Tensor, logq: torch.Tensor, valid: torch.Tensor) -> torch.Tensor:
    """Softmax cross-entropy of each row's positive against sampled negatives.

    `pos` [B] the positive's logit; `neg` [B, M] the negatives'; `logq` [M] the log of how many times each negative is
    expected in the sample (the popularity correction: an item drawn c times as often counts 1/c each); `valid` [B, M]
    false where a negative is the row's own positive or something the fan owns. The positive is placed, not sampled, so
    it gets no correction (review R9)."""
    neg = (neg - logq).masked_fill(~valid, float("-inf"))
    return (torch.logsumexp(torch.cat([pos.unsqueeze(1), neg], 1), 1) - pos).mean()


def effective_rank(v: torch.Tensor) -> float:
    """exp of the entropy of the normalised singular values: how many dimensions a table really uses (review R7)."""
    s = torch.linalg.svdvals(v - v.mean(0))
    p = s / s.sum().clamp(min=1e-12)
    return float(torch.exp(-(p * torch.log(p.clamp(min=1e-12))).sum()))
