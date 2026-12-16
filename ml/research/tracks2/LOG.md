# tracks2 log (spec 036 AC-0)

## 2026-12-15 · round 1 · does weighing a track's buyers by the list's context beat counting them
Bar: `prereg.md` and addendum 1 (floor 2), hashed before the run. Baseline `rstar`; hit rate, fans at 70 to 79, read once.
Ran: `uvx modal run --detach ml/research/tracks2/app.py::full`, uncommitted tree on 206f9fb1, v36, model `t-20260920-109729eb`, T4,
1,018 s, 42.7 GB at its peak. A first full run at floor 3 was stopped before it compared anything.
Result (`result.json`; hit %, the differences in points with 95% intervals):

| Context | cases, fans | first | featured | rstar | soft | linear | mean | soft - rstar | rstar - featured |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fan | 58,543, 7,593 | 33.3 | 38.2 | 50.2 | 51.3 (b 2) | 50.3 | 45.9 | +1.10 [+0.73, +1.47] | +11.91 [+11.20, +12.69] |
| seed | 56,597, 6,645 | 33.2 | 38.5 | 50.1 | 51.4 (b 2) | 50.3 | 29.1 | +1.28 [+0.85, +1.69] | +11.68 [+10.92, +12.42] |
| scene | 12,448, 2,899 | 33.3 | 37.2 | 46.8 | 47.1 (b 0.5) | 47.1 | 24.0 | +0.28 [-0.15, +0.71] | +9.64 [+8.39, +10.92] |

Mixed albums, soft - rstar: fan +1.64 [+1.16, +2.16], seed +2.33 [+1.75, +2.91], scene +0.63 [-0.05, +1.28]; rstar - featured
+14.4, +14.3, +12.6. Placebo (another case's context), soft - rstar: fan -1.15, seed -1.20, both clear of 0; scene +0.13 [-0.33, +0.55].
Floors 1, 3 and 5 move `rstar` by 0.1 at most. A bought track with no evidence: featured beats `rstar` by 2.6 to 3.5.
Coverage of the radios' rows at floor 2: 64.2% with evidence, 34.2% moved off the featured track.
Reading, by the rule: `soft` goes on for fan and seed (it beats `linear` with its interval). For scene no context arm beats
`rstar`, so `rstar` stands there unless round 2 finds a better scene vector; its placebo scores as well as the real scene, so the
scene vector as defined carries next to nothing inside an album. Expected in part: an album sits in one scene, so most of
its buyers are of that scene already.
Next: round 2 (addenda 2 and 3).
Findings: W30 and N23.

## 2026-12-15 · round 2 · how the list's context is described, and the count boosted by the mean
Bar: addenda 2 and 3, hashed before the run. Chosen on 60 to 69 (`round2-selection.json`), read once on 80 to 99, now spent.
Ran: `round2.py::full --weights fan=soft,seed=soft,scene=soft`, then the same with `--open-locked`; uncommitted tree on 206f9fb1, v36,
`t-20260920-109729eb`, T4, 490 s and 847 s, 26.8 GB at its peak. The second run's selection was identical to the first's.
Result (`round2-locked.json`; hit %, differences in points with 95% intervals):

| Context | cases, fans | featured | rstar | round 1's | chosen | chosen - rstar | count_mean - soft, same context |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fan | 108,977, 14,916 | 37.8 | 50.6 | 51.7 | 52.4 (`last20`, b 1.5) | +1.75 [+1.47, +2.03] | -0.01 [-0.21, +0.19] |
| seed | 112,444, 13,346 | 38.6 | 50.5 | 51.5 | 51.5 (`album`, b 2) | +0.95 [+0.65, +1.25] | -0.14 [-0.40, +0.11] |
| scene | 24,960, 5,855 | 38.8 | 48.0 | 47.9 | 48.3 (`weighted`, b 0.5) | +0.22 [-0.14, +0.60] | -0.08 [-0.23, +0.06] |

`last20` - the model's vector: +0.67 [+0.39, +0.96]. Mixed albums, chosen - rstar: fan +2.70 [+2.32, +3.09], seed +2.34 [+1.91,
+2.79], scene -0.02 [-0.54, +0.53]. Placebo - rstar: fan -1.17, seed -1.33, both clear of 0. `mean_album` is 10 to 15 under `rstar`.
Reading, by the rule: fan ships with `last20`, seed with the seed album; `count_mean` ties `soft` in both, so it is the one served
(fan b 2, k 3; seed b 4, k 10): a count and a sum of vectors a track. No scene definition beats `rstar`.
The `fan` cases leave out about 6% whose album has no vector (`near10` needs one).
Next: round 3 (addenda 4 and 5), the radio's own tracks, judged on consistency.
Findings: W30 and N23.

## 2026-12-16 · round 3 · the track nearest to the radio's other tracks, judged on consistency
Bar: addenda 4, 5 and 6, hashed before the full run; 6 (consistency without the popularity in it) was written after the 3% smoke.
Ran: `round3.py::full --read`, uncommitted tree on 206f9fb1, v36, `t-20260920-109729eb`, T4, 630 s, 24.3 GB at its peak.
Chosen on the even half of the radios and fans at 60 to 69: `near`, b 4, k 3, both at the end of their grid. Reading (`round3-read.json`),
3,679 radios of the other half; hits on 12,448 cases of 2,899 fans at 70 to 79:

| | first | featured | rstar | near | another radio's tracks (placebo) |
| --- | --- | --- | --- | --- | --- |
| consistency x 100 | 73.37 | 73.46 | 73.46 | 73.61 | 73.62 |
| hits % | 33.3 | 37.2 | 46.8 | 46.3 | 43.6 |

near - rstar: consistency +0.16 [+0.11, +0.20], mixed albums +0.30 [+0.25, +0.36]; hits -0.51 [-1.22, +0.19].
Reading, by the rule: the hits' interval goes under -1.0, so it does not go on and `rstar` stands for the radio. The gain in consistency
is not the radio's either: another radio's tracks give the same, so `near` mostly moves to tracks whose buyers are nearer to everyone.
`rstar` is no more consistent than `featured` by this measure (0.00 [-0.08, +0.08]): most bought is a better track to start on, and
whether a radio of them holds together better is not shown. 29.3% of the radios' first 50 albums count (60.6% of those with a tracklist).
Shipped all the same as a choice to listen to, at the person's word (feature-spec, decision 6): `near` is the second best, not a winner.
Findings: W30 and N23.
