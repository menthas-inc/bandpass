# 025 The new night: the candidate model and the new ranker behind For you, feature spec

Status: **drafted and clarified 2026-12-03 (the person's two answers folded in), before any review.** Product-level. It puts the
research's two models (`ml/research/v2-models/`) into the weekly training and the night that 022 moved to Modal, and
makes the one file 026 and 027 read. The clients do not change. The plan it comes from is
`docs/tech/recs-serving-plan.md`. **It does not ship before the ship gate is read** (`ml/research/v2-models/LOG.md`,
r7-confirm: the held-back half, once, then an independent read, then the person).

## Why

The night ranks each listed fan's candidates (a walk over who bought what, EASE, new releases) with a gradient
boosted ranker. Round 2 of the research found two things that move what it finds of a fan's next purchases, on the
benchmark's validation fans (three cutoffs, 81,142 purchases):

- **A candidate model** (a two-layer transformer over a fan's last 256 purchases) that names albums the walk and EASE
  do not reach, and scores any album for any fan.
- **A ranker fed by it:** its first 600 and its first 300 little-bought albums as candidates, its score and rank as
  features, a purchase of a little-bought album counted twice, 12,000 training fans a cutoff in place of 3,000.

Together: recall@100 12.26 against today's 10.32, recall@300 17.53 against 13.93, and on albums with 5 to 49
buyers 16.49 against 12.80 (one seed, the half the choices were made on; the held-back half is the gate). The same
model's vectors are what Sort by your taste (026) and Like this's second engine (027) read.

## Decided by the person

1. The list stays 200 items ("let's keep the size as 200 for now to avoid changes").
2. Training's cutoffs are **fixed dates, each made once**, with a new gate against the ranker being served ("Fixed
   monthly, new gate", 2026-12-02), and **the ranker is refitted every week, as the candidate model is** (2026-12-03:
   "why not do the ranker weekly like CG? otherwise replace unless worse sounds good"). Monthly was chosen to avoid
   five GPU trainings a week; keeping each week's own model as that week's cutoff costs no GPU time at all, so the
   cutoffs are weekly.
3. The ship gate is the held-back half and an independent read; the test window is opened later, on what is live.
4. The candidate model is the round's final (two layers, 40 epochs), listing from its last step, not its best.
5. The ranker keeps the night's settings: the tuning pass and the week-old check were set aside (2026-12-03: "let's
   skip both the week-old check and HP tuning for now").
6. The model's list enters the ranker at 600 ("Model's list at 600").
7. A little-bought album's purchase counts twice; a new band's does not ("Niche only").
8. The server's stores stay SQLite and files.
9. No personal layer, no longer feed, for now.
10. **The gate replaces unless worse** ("replace unless worse sounds good").
11. **It goes live by a switch with a way back**, not shadow nights ("Switch, with a way back").

## What

### The weekly training

- **AC-1 A candidate model as of now, weekly.** Each week's training makes one candidate model from the newest
  release, on a GPU, and keeps its last step. A training that fails or is cut short leaves the model in use where
  it is, and the night's report says so.
- **AC-2 Every week's model is that week's cutoff, made once.** The model AC-1 makes is kept. Once the 30 days after
  its date are known, its lists for that date's 12,000 training fans and the ranker's table for that date are made,
  once, and kept. No candidate model is ever trained a second time for a date. The first training has no kept
  weeks to use and makes its five cutoffs itself, once.
- **AC-3 The ranker is fitted every week** on five cutoffs four weeks apart, the newest being the newest whose labels
  are complete, with the candidates, features and label of decisions 5 to 7. A week moves the five by a week.
- **AC-4 The gate: replace unless worse.** The newly fitted ranker is compared with the one being served, on
  validation fans at the newest cutoff whose 30 days are known, fans paired. It takes over unless its recall@100 is
  clearly below the served one's (the interval of the difference wholly below zero) or albums with 5 to 49 buyers
  at 300 fall more than 0.5 below it. A ranker that fails is kept and reported, and the served pair stays.
- **AC-5 A model and its ranker are one pair.** The ranker is only ever served with the candidate model whose lists
  it is fed; the pair is put whole or not at all, as the model and its report are today.

### The night

- **AC-6 The candidate model lists for each listed fan** from their purchases up to the night's release: its first
  600 and its first 300 little-bought albums, with its score for every candidate. The ranker then orders the
  walk's 300, EASE's 300, the new releases and those, and the list is its first 200, with the words the phone
  draws, as today.
- **AC-7 A night without the model is a night as before.** If the model or its lists cannot be made, the night
  serves the list today's ranker makes and its report says which ranker served. No night serves nothing because
  the new part failed.
- **AC-8 The vectors.** The night hands the server one file beside the lists: a vector for every album and
  stand-alone track the release knows and for every listed fan, with the night it is from. This is what 026 scores
  with. Albums' vectors change with the weekly model; fans' every night.
- **AC-9 Neighbours.** With them, for every album with five or more buyers, the albums nearest it in the model, a
  few hundred each, made with the weekly model. This is what 027's second engine reads, as a lookup: it settles
  027 AC-20 with the fallback the plan named. Only titled albums no fan's page marks private or hidden are in it.
- **AC-10 The server takes the new file as it takes the Like index:** named by the run it asked for, checked before
  it is used, the previous one kept to go back to.

### What the person can see, and the way back

- **AC-11 The list says what made it.** A fan's list carries which ranker and which candidate model made it; plays
  from the new list carry a new origin (`local@2`), so the listen log can tell the two apart.
- **AC-12 The night's report** gains the new steps (their time and memory), the candidate model's age in days, the
  gate's numbers when a training ran, and whether the night fell back (AC-7).
- **AC-13 The switch, and the way back.** The first night after the person's yes serves the new list. For the
  fourteen nights after, the night still makes today's ranker's list beside it, and one command on the jobs serves
  that one again from the next night (the server's own step back returns the last night's files at once). After
  fourteen nights the old ranker's step leaves the night at the person's word.

## States

- **The training failed or the gate refused:** the served pair stays; the report says why.
- **The model is more than fourteen days old** (two trainings missed): the report flags it; the night still serves.
- **The night fell back:** the list is today's ranker's; its file says so; `local@1` plays.
- **No vectors taken:** 026 and 027's second engine say their own "built overnight" lines; For you is unaffected.

## Switch-off story

One setting on the jobs returns the night to today's ranker alone (no model, no vectors); the server goes back one
run for lists and vectors with the command it has for the Like index. Nothing on a device changes either way.

## Out of scope

- The clients (026, 027). The crawl (024). A personal layer, a longer list, new sources.
- The tuning pass and the week-old check (decision 5): **what a week-old model costs the ranker is not measured.**
  Weekly training is the plan; if the listen log or a later check says it costs, training more often is a change
  to one schedule.
- The test window.

## What it costs (estimates from the research's rates, to be measured in the first runs and written here)

One GPU training a week (about 70 minutes on a T4), one table a week of 12,000 fans (about 25 minutes of eight
cores), a weekly fit (about ten minutes a cutoff), minutes of CPU a night: about $12 a month on top of today's
jobs. The first training makes five cutoffs at once: about $12, once.
