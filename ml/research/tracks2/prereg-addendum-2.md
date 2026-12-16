# Addendum 2 to prereg.md, 2026-12-15: a second round, on the context's side

Written before any comparison of the full run was seen. The person asked how the way a track is connected to the radio
or the person is compared. It is not: round 1 compares ways to weigh buyers against ONE definition of each context.
They also proposed that a track counts as bought when its album is.

**Round 2 varies the context, everything else held.** Weighting: round 1's winner among `soft` and `linear` for that
context (`soft` if neither beats `rstar`). Floor 2, the same cases and metric.

| Context | Round 1's | Against it |
| --- | --- | --- |
| fan | the model's vector | the mean of their last 20 albums; the mean of their 10 albums nearest the album in question |
| seed | the seed album's vector | the mean vector of the seed's buyers before T |
| scene | the mean of the scene's albums | that mean weighted by buyers; the mean vector of fans holding 3 or more of its albums |

**Album buyers as evidence.** An album's buyers count for each of its tracks alike, so they add the same amount to every
sibling and cannot change the order under `rstar`, `soft` or `linear`. They can under `mean`: new arm `mean_album`, the
mean of the track's buyers shrunk to the mean of the album's own buyers in place of the album's vector, k in 1, 3, 10.
The floor still asks for 2 buyers of the track itself. A fan who bought the whole album stays out of the cases: every
pick would be a hit.

**Choice and reading.** Definitions and settings are chosen on the fans at 60 to 69, as before. 70 to 79 will have been
read by round 1, so the choice is scored once on fans at 80 to 99 (the locked bucket, opened here as the ship gate's one
reading), against `rstar` and against round 1's definition. A new definition replaces round 1's only with an interval
above 0 against it; the pick ships only with an interval above 0 against `rstar`.
