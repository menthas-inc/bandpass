# Addendum 6 to prereg.md, 2026-12-16: consistency without the popularity in it

After the 3% smoke of round 3, before its full run. Addendum 5 took the cosine of two unit mean vectors. A mean of many buyers is
less noisy than a mean of two, so its cosine to anything near is higher: a track with more buyers looks more consistent whatever
it is, which favours `rstar` over every arm, and over `featured` too. The smoke's 90.1 against 88.8 has that in it.

- **The measure the rule reads:** the mean dot product of the two tracks' plain mean vectors (unit vectors averaged, not made unit
  again), half B's buyers, all pairs of the radio's counted albums. Its expected value is the mean cosine between one buyer of the
  one track and one buyer of the other, however many buyers each has.
- Addendum 5's measure is printed beside it and decides nothing. Everything else stands: the halves, the arms, the choice within
  1 point of hits, the two intervals.
- The choice and the reading run in one go (`--read`): the choice is mechanical, and the smoke ran the reading's code.
