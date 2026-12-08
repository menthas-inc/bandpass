# Round 3: twice the recs (from 2026-12-08)

The person, 2026-12-08: "figure out a way to make recs better by 2x ... give me better recs and a better like this",
$150 of Modal and the week's Claude budget; planning in the lead session, the work handed to cheaper agents.

## The yardsticks

- **For you:** recall@100 of the next 30 days' purchases, round 2's benchmark (release v14, cutoffs 2026-08-15,
  09-15, 10-15, the "select" half of the validation fans; the "confirm" half is spent). The bar is what serves
  today: round 2's `final` (12.97 on the confirm half; its select-half row is fitted first, as `ref`). Twice is 26.
- **Like this:** two rulers, because the old one cannot see likeness (W25's caveat; and For you itself scores 13
  on it with no seed at all, above any Like this arm). (1) 020's: the asking fan's next 30 days, recall@100, today's
  walk 5.26, Blended 7.85. (2) New, "same cart": a validation fan's cart after the cutoff with two or more albums;
  one is the seed, the rest are the targets; recall@20 and @100. An arm wins on (2) without losing on (1).

**Said before anything runs:** nothing in `FINDINGS.md` supports 2x on For you's recall@100. Today's candidates
hold 23.9% of what is bought, 22.6% is unreleased at the cutoff, and round 2's whole gain was +24%. My estimate for
this round is +15 to +35% on For you; Like this has more room (one step of a walk, no cart signal, no learned
fusion). The round goes for the largest levers and reports what it finds against 26, not against a moved target.

## Where the room is (read from the code, 2026-12-08)

1. **The candidate model's album side knows nothing about time** (`ml/cg/model.py:61-71`: id, band, label, genre),
   while the ranker's first feature is the album's age. Fans buy what is recent; the model cannot say so.
2. **The walk as a source is undecayed over all history** (`ml/local/recs.py:196-199`); decay exists only as a
   feature on candidates other sources found (W5: recent purchases are worth more).
3. **The ranker turns 23.9 held into 13.0 at 100.** It has the model's score and rank, nothing finer: no
   candidate-against-recent-purchases similarity, no "your neighbours bought this lately".
4. **Several fan vectors** are in the model (`k>1`) and were never run (E7).
5. **Like this is one step from the seed** (`server/like.mjs`), with no cart co-occurrence and RRF as its only fusion.

## Arms, stage A (one cutoff 2026-09-15, one seed, select half; successive halving: the top quarter goes on)

| Track | Arm | What |
| --- | --- | --- |
| cg | `age` | album's age at the reference date (days since first sale, bucketed) added on the album side; albums not yet sold at the reference date masked from negatives |
| cg | `age+vel` | `age` plus the album's sales in the 30 days before the reference date, bucketed |
| cg | `k4` | four fan vectors, 300/4 a vector, fused |
| cg | `wide-wd` | 128 dimensions with weight decay (N14's untested half) |
| src | `walk-decay` | the walk from the fan's history weighted 0.5^(age/90 d), its top 300 as a source |
| src | `walk-recent` | the walk on edges weighted by the other fans' purchase age (half-lives 180, 365 d) |
| src | `fan-knn` | the 200 nearest fans by the model's fan vector, what they bought in the last 60 days |
| src | `cart` | albums bought in the same 72-hour cart as the fan's newest 20 purchases |
| rank | `xsim` | candidate against the fan's purchases by the model's vectors: max and mean cosine over the newest 10 and over all |
| rank | `nbr-recent` | how many of the fan's walk neighbours bought the candidate in the last 30 and 90 days |
| like | `cart`, `two-step`, `tau-beta grid`, `learned` | cart co-occurrence from the seed; a second step; the walk's decay and penalty on a grid; a small LambdaRank over (walk, cart, taste, popularity, age, own band) trained on training-bucket cases |

cg arms are read by recall@300 and adds@300 against `e6d/l2` at 20 epochs' reference (`e2a3/corr25`), niche guard
D15. Source arms by what they add to `ref`'s candidates and by `ref` refitted with them. Ranker arms by recall@100
against `ref`, guard D20. Stage B: the winners together, all three cutoffs, the ten cg models retrained if a cg arm
wins. Stage C, the gate: a cutoff nobody has tuned on (release v29 allows 2026-11-05), read once, an independent
reader, then the night.

## Budget

Modal read 2026-12-08 17:55 EST: $192.09 metered in December. This round's line: **$342 metered** (stage A stops
launching at $262, stage B at $312). Modal's own limit was $300 on 2026-12-05: the person raises it or the round
ends there.
