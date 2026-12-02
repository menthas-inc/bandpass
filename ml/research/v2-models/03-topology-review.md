# Topology review: where could the network itself be the bottleneck (2026-11-28)

> Closed 2026-12-01. What each point led to is in `04-candidate-model.md`, "What the reviews asked, and what
> happened". The text below is as written on the day.

Every run so far is one network: an album is the sum of four table rows, a fan is the average of their albums'
vectors, the score is a cosine (`NOTES.md`; no layer, no activation). The person's question: is that simplicity what
limits learning, and which few changes are worth testing, given that the space of possible networks is unbounded.
Sources were read as search summaries, not in full; (memory) marks what was not confirmed today.

## What the published work says

| # | Finding | Source | What it means here |
| --- | --- | --- | --- |
| T1 | In matrix factorisation on implicit data, **the embedding dimension is the main lever** and "chosen too small" is the usual reason a simple model loses: 512 to 1,024 dimensions beat EASE and Mult-VAE on standard benchmarks. The advice is to tune at 128 and keep doubling while it helps. | [Revisiting the Performance of iALS](https://arxiv.org/html/2110.14037v1) | We are at 64. Width is the first thing to test. |
| T2 | The item-based models this network descends from (FISM) keep **two tables**: one for an item as something a fan holds, one for an item as something to recommend. SASRec with uniform attention and unshared tables is exactly FISM. | [NAIS](https://arxiv.org/pdf/1809.07053.pdf); [SASRec](https://arxiv.org/pdf/1808.09781) | We share one table for both roles, so the model can only say "albums like the ones held". "Fans who hold A go on to buy B" needs the two roles apart. |
| T3 | Learned **weights over a fan's history** (attention) improve on the plain average, but fail unless normalised for how long histories are. | [NAIS](https://arxiv.org/pdf/1809.07053.pdf) | A transformer or attention pooling over the set is worth one arm; our histories run from 5 to thousands of purchases, so the warning applies. |
| T4 | YouTube's candidate model fed the averaged history through fully connected ReLU layers, and wider and deeper towers helped (the paper's own table is for its ranking model; the candidate model's depth result is from memory). | [Deep Neural Networks for YouTube Recommendations](https://research.google.com/pubs/archive/45530.pdf) | Hidden layers after the average: one arm. |
| T5 | On pure id embeddings, **feature transformations and non-linear activations contributed little or hurt** collaborative filtering; removing them improved a graph model. | [LightGCN](https://arxiv.org/pdf/2002.02126v2) | A caution against expecting much from T4. If layers help here it will be because of the side features, not the ids. |
| T6 | A tuned **dot product beats a learned MLP scorer**, and an MLP struggles even to learn a dot product. | [Neural Collaborative Filtering vs. Matrix Factorization Revisited](https://arxiv.org/abs/2005.09683) | The top stays a dot product. A learned scorer is not tested. |
| T7 | For sampled-softmax training, **cosine with a temperature** is the better similarity; an inner product ties an item's score to its popularity through its length. | [On the Effectiveness of Sampled Softmax Loss](https://arxiv.org/pdf/2201.02327); [NISER](https://arxiv.org/pdf/1909.04276) | The cosine stays. Not tested. |
| T8 | An item with side information is better as a **weighted** sum of its own vector and its side vectors, the weights learned per item; this is also how items with no history get a vector. | [Billion-scale Commodity Embedding (EGES)](https://arxiv.org/pdf/1803.02349) | Replaces our plain sum: a popular album can lean on its own id, a thin one on its band and label. One arm, and the natural base for albums with no id. |
| T9 | Dropping an item's own (preference) input at random during training teaches the network to work from content alone, for cold items, at no cost to warm ones. | [DropoutNet](https://proceedings.neurips.cc/paper/2017/file/dbd22ba3bd0df8f385bdac3e9f8be207-Paper.pdf) | For the missing-id work after this experiment: train with the album id sometimes hidden, so band, label and a scene fallback learn to stand in. |
| T10 | Sparse tables and dense layers want **different learning rates** (100 times apart in one production model), often different optimisers. | [NVIDIA Merlin](https://medium.com/nvidia-merlin/training-larger-and-faster-recommender-systems-with-pytorch-sparse-embeddings-53348a2cde3f); [On the Factory Floor](https://arxiv.org/pdf/2209.05310) | Our 0.01 was tuned for tables. Layers get their own, lower rate, or a layered arm fails for the wrong reason. |
| T11 | Two-tower variants that let the towers interact early (DAT, IntTower, FIT) report modest gains, mostly as pre-rankers, not first-stage retrieval. | [IntTower](https://arxiv.org/pdf/2210.09890); [FIT](https://arxiv.org/pdf/2509.12948) | Not tested: the ranker is our interaction stage. |

## The leads chosen: five arms, each one change from today's network

| Arm | The change | Why this one |
| --- | --- | --- |
| `wide` | 256 dimensions instead of 64 | T1: the best-supported lever, and the cheapest to state. |
| `untied` | Separate tables for "held" and "scored" | T2: the one thing today's network cannot express at any width. |
| `mlp` | One hidden layer (GELU) on the fan vector, as a residual that starts at zero | T4 against T5: the first activation in the model, added so it cannot start worse than the average. |
| `attn` | A two-layer transformer over the fan's purchases | T3: purchases weighing differently and informing each other. |
| `gate` | The album's parts combined with learned per-album weights instead of a plain sum | T8: and it is what the missing-id work builds on. |

Left out, with the reason: a learned scorer on top (T6), an inner product (T7), activations inside the item tower
(T5), early-interaction towers (T11). Combinations of whatever wins come after, not before.

**The trap to avoid** (the person, 2026-11-27, and review R4): a larger network judged at a budget tuned for a smaller
one. Each arm's curve is read for whether it was still climbing at the end of 20 epochs; one that was gets 40 before
it is called.
