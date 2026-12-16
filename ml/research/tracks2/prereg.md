# tracks2: which track of an album should a list play (spec 036 AC-0)

Written 2026-12-15, before any run. Hash in `prereg.sha256`. Reviewed beforehand by an ML reviewer and the project lead.

**Question.** Does weighing a track's earlier single-track buyers by how near they are to the list's context name the
track a fan buys more often than counting them (r*)?

**Data.** Release v36, read-only from the jobs' volume. Model `t-20260920-109729eb`, whose catalogue and training fans
stop at T = 2026-09-20 and whose training holds no `val` fan. Evidence: single-track purchases dated before T, not
flagged private or hidden, not the person's. The scene tree is this month's: the one part newer than T, said here.

**Case.** A `val` fan and an album first bought at or after T, of which they bought one or more tracks on their own and
not the whole; the album's tracklist is known from its own answer and has 2 or more tracks. A hit: the pick is one of
the tracks bought in that fan's first cart (72 h) with the album. The fan held nothing of the album before T, so no
purchase of theirs is in its evidence.

**Contexts.** `fan`: the fan's vector as of T. `seed`: an album of another band from the same cart, drawn by a fixed seed.
`scene`: the mean vector of the album's scene without the album, on fans holding 3 or more albums of that scene before T.

**Arms.** `first`; `featured`; `rstar` (most buyers); `soft` (a buyer weighs exp(b z), b in 0.25 to 4, z the standardised
cosine of buyer and context); `linear` (n (1 + l mean z), servable from sums); `held` (a buyer who holds the seed, or 3 of
the scene's albums, weighs 1 + g); `mean` (the sketch: cosine of the buyers' mean, shrunk to the album's vector).
Every arm: a track under the floor has no evidence; ties and no evidence go to featured, then position.

**Choice of settings.** A grid on the `val` fans whose hash is 60 to 69, at floor 3; one setting an arm and context goes to
the fans at 70 to 79, read once. Grid, since each arm has one setting.

**Metric.** Hit rate, the mean over a fan's cases then over fans; paired differences, bootstrap over fans, 2,000 draws.

**Rule, for each context apart, on the second half at floor 3.**
- Context minus `rstar`, interval above 0: the context pick goes on. Among arms that do, `linear` unless another is
  better than it with an interval above 0.
- Otherwise `rstar` for that context, if `rstar` minus `featured` has an interval above 0.
- Otherwise featured, and the choice ships without a best fit for that context.
- The radio needs the listening test too, whatever this says.

**Reported beside it, deciding nothing.** Floors 1 and 5. Mixed albums (the top third by the between-track F of their
buyers' vectors, over albums with 2 or more tracks of 3 or more buyers). Albums of 2 tracks. Cases whose bought track had
evidence, and had none. Weighted by case instead of by fan. A placebo: each case given another case's context.

**Coverage.** Over the atlas's radio lists, evidence to today: the share of albums with a track over the floor (1, 3, 5),
and the share where `rstar` is not the featured track.

**What this cannot say.** Purchases follow exposure: the featured track is bought partly since it is featured. That favours
`featured`, so a win is the safer reading and a loss the weaker one. And buying is not fitting a radio.

**Cost.** One function, a T4, under an hour; line $10.
