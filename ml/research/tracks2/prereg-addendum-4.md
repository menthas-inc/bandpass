# Addendum 4 to prereg.md, 2026-12-15: round 3, the radio's own tracks (scene only)

Written while round 2's reading on 80 to 99 ran, its result not seen; its selection on 60 to 69 was. The person asked for the
track closest to the other tracks in the radio.

- **The radio's tracks:** of the case album's scene, the 200 albums with the most buyers before T, the case album left out; each
  stands by its `rstar` track (floor 2, else it is left out). A track's vector is the mean of its buyers' vectors before T, unit
  length. A radio track the case's own fan bought is left out for that case.
- **Nearness of a candidate track**, two definitions: `near`, the mean cosine to its 10 nearest radio tracks; `centre`, the cosine
  to the mean of the radio tracks' vectors.
- **Score:** n exp(b s n / (n + k)), s the nearness less its buyer-weighted mean over the album's tracks, divided by the
  standard deviation of s over all candidates; n the track's buyers, floor 2. b in 0.25, 0.5, 1, 2, 4; k in 3, 10.
  b = 0 is `rstar`.
- **Choice** on 60 to 69. **Reading** once on 70 to 79, against `rstar`, mixed albums beside it, with the placebo (another scene's
  tracks). 70 to 79 was read by round 1 for other arms, never for this one; 80 to 99 is spent by round 2.
- It goes on for the radio only with an interval above 0 against `rstar`. Whatever the number, it is the second arm of the blind
  listening test beside `rstar`: the hits say what is bought, not what fits a radio.
