# 036 · tasks

- [x] **0** The check: rounds 1, 2 and 3 (`LOG.md`). Open: the blind listening test, most bought against featured, then `near`.
- [x] **A1** `picks.py` writes picks.db. First test: `ml/jobs/test_picks.py`, a tiny release whose file, scored as the server does, picks what
      `count_mean` picks (AC-1, AC-2).
- [x] **A2** The weekly step, its pointer, the night's bring and publish. First test: a night with no pointer ends as before.
- [x] **A3** The take and the folder. First test: a file with a fifth table is refused and the old one serves.
- [x] **A4** `POST /picks`. First test: two seeds start one album on two tracks (AC-1); a body naming a fan is not read (AC-13).
- [x] **A5** The ninth listen field. First test: a row of 8 still stores, a word not in the list is refused (AC-12).
- [x] **A6** The phone's resolve. First test: a pick not in the release plays the featured track and is not skipped (AC-3).
- [x] **A7** The phone's ask, the choices, the radio setting. First test: a press before the picks arrive plays featured (AC-6).
- [x] **A8** Deploy: the server, the jobs, `--job picks`, a night that takes it. Done 2026-12-16: the night `n-20261216-5c6556e2` was taken whole, picks included (the server's log, read 4:47 AM EST). Not yet seen: an answer to a signed-in phone.
      *2026-12-16:* the server 01:16 EST (`/picks` 401 without a token), the jobs 01:25 EST, uncommitted, from a clean copy of 206f9fb1 with
      036's files alone. The first file, `p-20261216-62bc97c4`: 355 s on a T4, 294 MB, 153,104 albums with a pick, 679,149 tracks, 6,864 radios
      with a second choice (30,568 rows, about 3.5% of all rows). It passes the take's own check and reads back. Left: the night of 04:00 EST.
- [x] **A9** The emulator pass (`docs/usability/036-track-pick.md`).
      *2026-12-16, AVD at 411 dp, a local server, real releases, never signed in to Bandcamp:* the scenarios pass. Found and fixed: a picked track
      was labelled Featured track; the album's name left the player once the track's title came; Play on Home's For you tile asked no picks.
      Open: a signed-in phone, flight mode, the person's ears.
- [ ] **A10** Your taste for the person (found on the iPhone, 2026-12-16): `/picks` by `taste` answered `404 none`, since the Like index left their rows
      out. `owns` now holds them, alone of its tables. First test: `ml/dataset/test_like_index.py`. Deployed 2026-12-16 from 2a3274cc:
      the server, then the jobs (14:05 EST). Open: the night of 12-17, then one signed-in answer.
- [ ] **B** The web.
