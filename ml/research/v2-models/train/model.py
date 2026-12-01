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
                 parts: tuple = ("id", "band", "label", "genre"), temperature: float = 0.07,
                 untied: bool = False, fan_mlp: int = 0, item_mix: str = "sum", tok_mlp: int = 0, id_drop: float = 0.0):
        """`cat`: per catalogue row, the index of each part (row 0 is padding and every part of it is 0).
        The topology options (03-topology-review.md), each off by default:
          `untied`    a second set of tables for an album as something a fan holds, apart from the album as something scored;
          `fan_mlp`   a hidden layer of this width (GELU) on the fan vector, as a residual that starts at zero;
          `tok_mlp`   the same hidden layer on each purchase before the average, with no purchase seeing another (E6b: is it
                      the transformer's attention that helps, or its layer on each purchase);
          `item_mix`  "gate": the album's parts weighted per album (a softmax, starting at the plain sum) instead of summed;
          `id_drop`   in training, each album's own id is hidden with this chance wherever the album appears (held, hidden
                      or a negative), so its band, label and genre have to stand in: a regulariser on the id tables, and
                      what an album with no id of its own is to the model anyway (DropoutNet; 03-topology-review.md T9)."""
        super().__init__()
        self.parts, self.k, self.depth, self.item_mix, self.id_drop = tuple(parts), k, depth, item_mix, id_drop
        for p in {*self.parts, "id"}:
            self.register_buffer(f"{p}_of", torch.as_tensor(cat[p], dtype=torch.long), persistent=False)
        tables = lambda: nn.ModuleDict({p: nn.Embedding(sizes[p] + 1, dim, padding_idx=0) for p in self.parts})
        self.emb = tables()
        self.held = tables() if untied else None
        self.age = nn.Embedding(AGE_BUCKETS, dim)
        for e in [*self.emb.values(), *(self.held.values() if untied else []), self.age]:
            nn.init.normal_(e.weight, std=dim ** -0.5)
        for e in [*self.emb.values(), *(self.held.values() if untied else [])]:
            with torch.no_grad(): e.weight[0].zero_()
        self.gate = nn.Embedding(sizes["id"] + 1, len(self.parts)) if item_mix == "gate" else None   # albums with no id share row 0
        if self.gate is not None:
            nn.init.zeros_(self.gate.weight)
        self.mlp = nn.Sequential(nn.LayerNorm(dim), nn.Linear(dim, fan_mlp), nn.GELU(), nn.Linear(fan_mlp, dim)) if fan_mlp else None
        hidden = lambda width: nn.Sequential(nn.LayerNorm(dim), nn.Linear(dim, width), nn.GELU(), nn.Linear(width, dim))
        self.tok = hidden(tok_mlp) if tok_mlp else None
        for layer in (self.mlp, self.tok):
            if layer is not None:
                nn.init.zeros_(layer[-1].weight); nn.init.zeros_(layer[-1].bias)
        self.encoder = nn.TransformerEncoder(nn.TransformerEncoderLayer(dim, heads, 4 * dim, dropout=0.0, batch_first=True, norm_first=True), depth,
                                             enable_nested_tensor=False) if depth else None
        if k > 1:
            self.queries = nn.Parameter(torch.randn(k, dim) * dim ** -0.5)
            self.pool = nn.MultiheadAttention(dim, heads, batch_first=True)
        self.log_temp = nn.Parameter(torch.tensor(math.log(temperature)))

    def items(self, rows: torch.Tensor, held: bool = False) -> torch.Tensor:
        """Catalogue rows -> vectors: the parts' embeddings summed (or weighted per album). Row 0 (padding) is the zero
        vector. `held`: the album as something a fan holds, which is its own set of tables when the model is untied."""
        tables = self.held if held and self.held is not None else self.emb
        at = {p: getattr(self, f"{p}_of")[rows] for p in self.parts}
        if self.training and self.id_drop and "id" in at:
            at["id"] = at["id"].masked_fill(torch.rand(rows.shape, device=rows.device) < self.id_drop, 0)
        vs = [tables[p](at[p]) for p in self.parts]
        if self.gate is None:
            return sum(vs)
        w = torch.softmax(self.gate(self.id_of[rows]), -1) * len(vs)
        return sum(w[..., i:i + 1] * v for i, v in enumerate(vs))

    def fans(self, ctx: torch.Tensor, age: torch.Tensor) -> torch.Tensor:
        """[B, L] context rows (0 pads) and their age buckets -> [B, K, dim]."""
        mask = ctx > 0
        x = self.items(ctx, held=True) + self.age(age)        # a padded position is masked out of every pooling below
        if self.tok is not None:
            x = x + self.tok(x)
        if self.encoder is not None:
            x = self.encoder(x, src_key_padding_mask=~mask)
        if self.k == 1:
            u = ((x * mask.unsqueeze(-1)).sum(1) / mask.sum(1, keepdim=True).clamp(min=1)).unsqueeze(1)
        else:
            q = self.queries.unsqueeze(0).expand(len(ctx), -1, -1)
            u = self.pool(q, x, x, key_padding_mask=~mask, need_weights=False)[0]
        return u if self.mlp is None else u + self.mlp(u)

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
        if self.held is not None:
            g |= {f"held_{p}": [self.held[p].weight] for p in self.parts}
        if self.gate is not None:
            g["gate"] = [self.gate.weight]
        if self.mlp is not None:
            g["mlp"] = list(self.mlp.parameters())
        if self.tok is not None:
            g["tok"] = list(self.tok.parameters())
        if self.encoder is not None:
            for i, layer in enumerate(self.encoder.layers):
                g[f"layer_{i}"] = list(layer.parameters())
        if self.k > 1:
            g["queries"] = [self.queries, *self.pool.parameters()]
        return g


    def dense(self) -> list:
        """The layers, as opposed to the tables: they take a lower learning rate (03-topology-review.md, T10)."""
        ps = [p for layer in (self.mlp, self.tok) if layer is not None for p in layer.parameters()]
        if self.encoder is not None:
            ps += list(self.encoder.parameters())
        if self.k > 1:
            ps += [self.queries, *self.pool.parameters()]
        return ps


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
