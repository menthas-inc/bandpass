# Critique 2: r3 age-route (second review)

Verdict: **weak** (evidence 2, novelty 2). The revision is honest. The forward-fit refit, the product comparisons and
the real no-band ablation were all done, the four new kills were hashed before the reruns (K-P3 was known to fire
when it was written, and they say so), and they fire. The learned New list is dead on its own registered terms. The
work that survives is a reach measurement (direction 1) and an online test (direction 2). The reach number does not
hold at serving time, and the online kill cannot separate value from the feed confound the direction now concedes.

Reruns are in `critic2/` (0 calls): `reach_check.py`, `reach_lag.py`, `frozen_g.py`.

## Earlier issues, ruled

| # | Issue (critique 1) | Ruling | Why |
|---|---|---|---|
| 1 | coldmix fit leaks future carts across cutoffs | resolved | Fit forward in `rereview.py` (`TR.T + 33 d <= T`), cutoff 1 dropped for every ranker. coldmix minus ease3000 is +6.83 [+2.62, +11.01], matching my +6.87. RH and RHC use the TC train fit, and every TC window there closed by 2026-10-04. |
| 2 | Product metric missing | resolved | K-P1 (extra exposure against ranks 101-120), K-P3 (taking slots) and in-slice R@20 were measured. They lose under RH and RHC and win under TC. Ranks are 0-indexed (`r_all >= 100 & < 120`), so "100-119" means ranks 101-120. |
| 3 | K-D1a cannot fail | resolved | Superseded by K-P1 to K-P4 in Addendum 2, which is hashed. |
| 4 | H1 failed; coldmix post hoc, no addendum | resolved | Addendum 2 records H1 as failed and every coldmix number as exploratory. |
| 5 | Under RH coldmix does not beat ownband | resolved | The RH-fitted coldmix beats ownband (R@20 +6.46 [+1.94, +11.19]). K-P2 needs both protocols and TC includes zero, so ownband is what ships. Minor: the RH-fit graph keeps the val fans' held-out edges. That is a feature shift, not a label leak. |
| 6 | Feed-confound ablation keeps owned-band signal | resolved | The real no-band ablation equals the best parent (TC -0.05 [-3.06, +3.35]), K-P4 fires and the claim is withdrawn. On not-owned-band targets, every variant is at or below the best parent. |
| 7 | H6 against pop60m, one seed | resolved | Withdrawn as support. It is reported against RP3* as description only. |
| 8 | ease3000 missing from the best parent | resolved | The whole EASE family is now in the best parent, and ease3000 is the TC best. |
| 9 | Protocols disagree (tau +0.38) | resolved | Accepted. The offline-winner claim is dropped, and the remaining value is placed where TC is the only protocol that can see it. |

## New problems

### 1. Most of the "true cold start" is a frozen graph, not a cold item (major)

TC freezes G at T while carts start up to 30 days later (median 15.6 d after T). I counted the 5,412 val targets that
are not in G and checked whether another fan bought each one in the pin (dated p100 or buyer-list edge) before the
cart started (`critic2/frozen_g.py`):
- **59.5%** were bought by another fan before the cart started;
- **48.0%** were bought by another fan at least 7 days before it.

A graph refreshed weekly would hold about half of the "44% outside G". The reach comparison then mixes two freshness
regimes: the discography arm is refreshed up to T + 30 d (`release_date before T + 30 d`), while G stays frozen at T.
The brief asks for a frozen reference candidate universe when comparing crawl policies. The 10-to-15-point ceiling
gain is measured against a straw graph. The discography's increment has to be measured over a graph refreshed on the
same cadence, which means counting only targets that no other fan bought before cart start minus the lag.

### 2. The reach kill passes by construction, and the serving-time number is below it (major)

The kill is a "share found with release_date before T + 30 d, at least 10%". Every target was bought inside the window,
so the date condition removes almost nothing. The 22.3% page-metadata bound then passes 10% before a single call is
made. That bound also counts labels, which the plan does not fetch (it fetches bands only). At serving time
(`critic2/reach_check.py`, `reach_lag.py`, val):
- **Owned bands only:** 19.4% of not-in-G targets.
- **Top-10 bands only:** the plan fetches each fan's 10 most-owned bands. They cover 789 of the 996 owned-before-T
  cases (79%), which bounds the share at **14.6%**.
- **Release timing, on the dated 29%:**
  - 34% were released before T, so a discography fetched at T would have them;
  - 47% were released at least 7 days before cart start, so a weekly refresh would have them;
  - 76% were released before cart start, so a same-day refresh would have them.
- **Combined:** 14.6% x 0.34 to 0.47 is about **5 to 7% of not-in-G targets**, below the 10% kill. This assumes
  undated items time like dated ones, so the undated 71% could move it.
- **Overlap with problem 1:** part of what remains was bought by others before the cart, so it is not new reach.

There is also a leak in how the plan ranks. It breaks ties by release recency over a pool that holds releases up to
T + 30 d, so items released just before the cart, which are the targets, rise to the top. The pool has to be dated
as of cart start minus the refresh lag.

The second kill compares ownband's R@100 on the extended pool with its R@100 on G. Nobody ships ownband as the
whole list, so that comparison decides nothing about the product. The product shape is the one K-P1 already uses:
the tab drawn from the extended pool against the graph list's ranks 101-120, both under the same refresh cadence.

### 3. The online kill repeats the confound it was meant to escape (major)

"The tab's per-impression wishlist-or-cart rate is above the graph list's ranks 101-120" compares conversion rates,
not incremental purchases. Owned-band new releases convert at a high rate because the fan was going to buy them
anyway, through the feed and the release emails. That is the very confound K-P4 conceded, so the test would pass
whether or not the tab adds anything.

The causal version randomises exposure among eligible items: hold out a random half of each fan's eligible
owned-band young items from the tab, then compare purchase rates of shown and held-out items. Interleaving is an
alternative.

Power is also missing from the plan. The brief's figure is about 2,500 plays per arm for wishlist-after-play, and the
person plays about 65 a week, so each arm takes about 38 weeks. The report says "about 2,500 plays per arm" without
stating that duration.

### 4. Smaller

- **Dating:** release dates are known for only 20% of not-in-G targets (29% of the owned-band ones). "Most released
  after T" rests on the crawled subset.
- **Calls:** `calls_enqueued: 300` is the round-start following_bands probe. No new calls were spent in this revision.
  That is consistent with what they report.
- **What holds:** the TC K-P1 win (+1.15 [+0.57, +1.84]) is real under TC. But it comes from the same frozen-G
  regime, where the graph list is up to 30 days stale while young owned-band items are bought at release. Under RH
  and RHC it loses, as registered.

## What would change my mind

- **Toward promising:** a reach measurement against a weekly-refreshed G with the discography dated as of cart start
  minus 7 d. If, on the 3,000-call sample, the owned and followed band discographies still add at least 10% of the
  targets that no other fan bought before the cart, and the tab built from them beats the refreshed graph's ranks
  101-120 under TC with an interval above zero, the reach direction stands.
- **Toward refuted:** the as-of-T or 7-day-lag share is below 10% on the sample. Then the crawler line ("the only
  source of next-cart new releases") is wrong, and the direction reduces to one recommendation: refresh the graph
  more often.
