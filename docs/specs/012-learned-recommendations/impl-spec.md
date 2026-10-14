# 012 Learned recommendations, impl spec

Status: 2026-10-14. Everything here is local; nothing goes to any server.

## Surfaces and tracks

- **Host page**: the fan adapter's three new fields and the hundred-item page; the pass's own-collection phase, follow ids and exploration fans; the rail's What (Albums, Labels, Fans).
- **Background** (the worker hub): the snapshot's new fields, the follow store, the result's score.
- **Offscreen**: `src/recommend/learned.ts`, the learned models, run by the model worker.
- **Popup**: the score lines.

## Host page dependencies

| Field | Value |
| --- | --- |
| Pages | As 009. |
| Selectors | None new. |
| Page data | None new. |
| Endpoints | `POST /api/fancollection/1/collection_items` (existing): `count` 100 (probed live 2026-10-14 for three followed fans: a hundred items each). New fields read: `album_id` (on a track: its album, null for a single; on an album: itself), `label_id` and `label` (11 to 40 % of items), `genre_id` (about 85 %, nine to twelve distinct per fan). For the person's own id the same call pages through the whole collection by `last_token`. `POST /api/fancollection/1/following_fans` (existing): `count` 100, one call (probed 2026-10-14: up to 39 returned, `more_available` false). |
| Rate | The pass as 009. Per fan page: one call, as before, five times the answer. Own collection: ⌈owned / 100⌉ calls (17 on this account) once per `ownFreshMs` (7 d). Follow lists: one call per close fan, as before; the followed fans' page calls (up to ten per close fan) are gone. |
| When it breaks | The three fields are optional at parse: a missing one reads as unknown, the item still parses. A page answering fewer than a hundred items is a page. |
| Fixtures | `fan-collection-items.json` gains `label_id` and `label` on two items and a single without `album_id`. |

## Data and sync

- **IndexedDB `bandpass-graph`, version 2.** `items` rows gain `albumId?`, `labelId?`, `labelName?` (Short), `genreId?`, and `own?: true` on the person's own items, which the sweep never treats as orphans; a later write of the same key keeps the flag and the album, label and genre it does not carry. The snapshot's `buyerCounts` carries Bandcamp's total for every list, the person's seeds too, so popularity never falls back to a list's length. A new store `follows`: `{ fanId, ids: number[] (≤100), fetchedAt }`, cleared by Forget, swept with the fan it belongs to. `fans` rows' `source` gains `"explore"`.
- **The pass cursor** gains `ownAt?: number` (the last complete read of the person's collection) and `ownToken?: string | null` (the next page while reading).
- **The snapshot** gains `follows: Record<fanId, number[]>`; its items gain `albumId`, `labelId`, `labelName`, `genreId`; their `title` and `artist` become optional and are sent for the person's own items only (the model reads neither elsewhere).
- **The result** `recommend:result:<fanId>` `v: 3`: `settings.what` is `"albums" | "labels" | "fans"`; `score` becomes the model score below; a v2 record reads as absent (the tab builds on open).
- Config: `fanPageCount` 100, `ownFreshMs` 7 d, `graphBudgetBytes` 100 MB; Exploration's `followed` becomes follow ids per close fan (light 0, normal 100, wide 100) and gains `explore`, the share of the cap open to exploration fans (light 0, normal 0.2, wide 0.2).

Nothing syncs. The registry already covers `idb:bandpass-graph` and `recommend:`.

## The model (`src/recommend/learned.ts`)

Notation: fans `U` (the paged fans, buyer-list fans in two or more lists, and the person `u₀`), entities `E` (albums, or labels), `ent(k)` the entity of an item key.

- **Fold.** `ent(k)` for albums: an album key is itself; a track with an `albumId` is `a<albumId>`; a track without one takes the album with the same band and art, else stays itself. For labels: the label of the item, else of its album, else of any of its album's tracks; none, no entity. `N(e) = ⋃ buyers(k)` over keys folding to `e`; `n_e = Σ max(supporters_k, total_k)` over the same keys, at least 1.
- **Graph.** A fan's entities are their page's and their buyer-list memberships', folded. The page keeps its order (newest first).
- **Examples.** A fan with at least eight distinct page entities (four for labels) is a case. `hash(fanId)` (fixed salt) puts a fifth in **test**, the rest in **train**, each capped (1,500 train, 600 test) in hash order. Targets `Y_u` are the newest ⌈20 %⌉ of the page's entities, at most ten; history `H_u` the rest of the page (buyer-list memberships are undated and never history). The person's case: history the owned entities bought before the last ninety days plus the wishlist, targets those bought in the ninety days that are not in the history; at least three, else no case.
- **Features** for a case `(u, H)` and a candidate `e ∉ H`, each computed with `u` removed from the graph:
  - `walk = ln(1 + 10⁴·p₃(e))`, `p₃(e) = Σ_f acc_f / deg f · [e ∈ f]`, `acc_f = Σ_{i∈H, f∈N(i), f≠u} w_i / (W·|N(i)|)` (owned 1, wished ½ for the person, 1 otherwise).
  - `pop = ln n_e`.
  - `social = ln(1 + Σ_{f∈N(e)} s_f)`, `s_f = [f ∈ Fol(u)] + |Fol(u)∩Fol(f)| / √(|Fol(u)||Fol(f)|)` where both lists are known.
  - For each attribute `a` of the entity (albums: band, label, genre; labels: genre): `own_a = ln(1 + #{i∈H : a(i) = a(e)})` (genre as the share of `H`), `nb_a = ln(1 + 10³·Σ_{j : a(j)=a(e)} p₃(j))` over every reached entity.
- **Candidates** `C_u`: every reached entity, plus for albums the cached discographies of the bands in `H` and the hundred bands with the most walk mass, minus `H` (and, serving, minus owned, wished and Not for me); the top 400 (training) or 1,000 (scoring, serving) by the prior `w₀`.
- **Training.** Features standardised over the training rows. `L(w) = Σ_u ω_u/|Y_u| Σ_{y∈Y_u} [ln Σ_{j∈C_u∪Y_u} e^{wᵀz_j} − wᵀz_y] / Σω + λ‖w − w₀‖²`, λ 0.01, ω 1 per fan and the person a fifth of the total. A hundred and twenty full-batch Adam steps (rate 0.05), deterministic.
- **Score.** On test cases, ranking `C_u` by `wᵀz`: Recall@20, Recall@100, nDCG@20, mean over cases with its standard error, `reached` the share of targets in `C_u`; the close stratum (test fans sharing at least three entities with the person); the person's own figure on the training case, labelled.
- **Serving.** The person's case with `H` all owned (Seed: owned in the window, else all) and the wishlist, `w` learned; Taste adds `+0.5, 0, −0.5` to the popularity weight in raw `ln n` units; Seed's Recent filter as 010. Albums: 010's variety pages (three per band, label, fan page per twenty) over the learned order. Labels: top labels in order, each contributing its three best albums by the albums model, until two hundred.

## Biases and what corrects them

| Bias | Correction |
| --- | --- |
| Leakage through time | Split by fan; a test fan never trains; history only from dated page entries older than the targets; the case's own fan removed from the walk, so its targets are reached only through others. |
| Sampled metrics | Ranked against the full candidate set; a target outside it counts as missed and `reached` says how often. |
| Sparsity | The fold, and the band, label and genre terms as backoff for entities seen once. |
| The graph is sampled around the person | Popularity from Bandcamp's global counts, never in-sample degree; one page call in five to exploration fans, evicted last; train and test drawn by hash, not by overlap. |
| The person differs from the fans | Always in training at a fifth of the weight; the close stratum reported beside all fans. |
| Unbought is not unwanted | Candidates are what the sources would show (reached), not random items: negatives are things the case could have been shown. |
| Compilations | Popularity summed over every known track, so a hub album pays for its reach. |
| A track bought, an album heard | Both fold to the album. |

## Permissions

None added.

## Failure modes

- No case (a fresh graph): the prior `w₀` serves, the score is null, the popup says "Albums model · not scored yet".
- A label model with no labelled targets: the labels list is empty and says so; the score is null.
- The person without own pages yet: their tracks stay tracks; the fold catches up after the own phase.

## Constitution check

DEV-1: one new pure module; the walk and the band model's release scoring removed, its fan model kept. QUAL-1/3: `tasks.md`. BP-3, BP-6: ids, counts and metrics only; a label name stays on the device in the graph like a title. BP-4: the fields in `src/host/fan.ts` with the fixture. BP-5: none. BP-8: the own phase's cursor in storage.
