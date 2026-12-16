# Addendum 3 to prereg.md, 2026-12-15: a new arm and a finer grid, for round 2

Written after round 1's `fan` comparison was seen (70 to 79, floor 2: featured 38.24, rstar 50.15, mean 45.86, soft 51.25
at b = 2, linear 50.25 at l = 0.1) and before `seed` and `scene`. The person asked for most bought weighed by the averaged
vector, and for two more weights.

- **New arm `count_mean`, every context:** score = n exp(b d), d = sum over the track's buyers of (z - the mean z of all the
  album's track buyers) / (n + k). The count, times how much nearer the track's average buyer is than the album's, held
  towards the album's when buyers are few. b in 0.5, 1, 2, 4, 8; k in 3, 10. Round 1's `linear` is the same idea
  without the holding back.
- **`soft`, two more weights:** 1.5 and 3, beside 0.25, 0.5, 1, 2, 4.
- If the best setting of an arm sits at an end of its grid, that is said beside the result.

Both are chosen on 60 to 69 with everything else of round 2 and read once on 80 to 99, as addendum 2 says. `count_mean`
replaces `soft` only with an interval above 0 against it; a tie goes to the one that can be served from sums.
