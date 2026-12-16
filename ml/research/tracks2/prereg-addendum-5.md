# Addendum 5 to prereg.md, 2026-12-15: round 3 is judged on consistency

Before any run of round 3. The person, on why the radio should play the track closest to its others: "for consistency". Hits say
what is bought. This replaces addendum 4's "it goes on only with an interval above 0 against `rstar`".

- **Consistency of a radio:** the mean cosine between the vectors of the tracks it plays, all pairs of its first 50 albums as the
  scene's list orders them (the same albums for every arm, so only the track picked differs).
- **Not marked by its own pencil:** buyers are split in two halves by a hash of the fan. The pick is made from half A's buyers
  (floor 2 in A); the cosine is taken on vectors made from half B's alone. An album counts only where every arm's track has a
  buyer in B; the share of albums that count is reported.
- **Arms:** `first`, `featured`, `rstar`, and `near` and `centre` at every b and k. One figure a radio, the paired bootstrap over
  radios. Mixed albums' part beside it: the mean cosine of a mixed album's track to the radio's others.
- **Choice,** on radios whose node hashes to the even half: the setting with the highest consistency among those whose hits on
  fans at 60 to 69 are no more than 1 point under `rstar`. **Reading** on the other half of the radios, and hits on 70 to 79.
- **It goes to the listening test** if its consistency beats `rstar` with an interval above 0 and the hits' interval stays above
  -1.0 point. The blind listening test then decides. Otherwise `rstar` stands.
- Known limit: half B's vectors come from the same model, so this is agreement in taste, not in sound. Only the ear checks sound.
