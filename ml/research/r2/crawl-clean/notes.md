# r2-crawl-clean notes

## 2026-10-17, start

Read: BRIEF.md, r0/SYNTHESIS.md, r1/SYNTHESIS.md, lib/*.py, r1/crawl (policy/run.py, r2/replay_cr.py, nextpop.py,
critique-2.md, critic2/breadth_ws.py, prereg amendment 4, notes), r0/replay/designval.py and sim.py, r0/synthesis
make_plan.py and design-r0.csv, r1/synthesis design-r1.csv. Pin: crawl-20261017T222218.

Queue at start: synthesis-r1 1,041 of 3,420 jobs done (500 world-page2 first pages cached, 404 of 500 second pages,
146 of 219 whole-list pages, 0 of 1,200 next-5+ pages, 0 of 1,000 band_details). The person's request: launch what does
not depend on the current data collection. So E1-E5 run on the pin with 0 calls; H23 with the 1,200 next-5+ pages and
the two limits (second pages, whole lists) are registered now and run only on an exploration snapshot taken once
synthesis-r1 has drained, or are left as registered tests.

### The known-pi samples on the pin (world.py, out/world-pin.pkl)

Open population U = every buyer on a dated list of the person's items: 116,288 fans. Design cells:
- world (5,000 export graph fans): the round0 hash sample of 1,000, pi 0.2.
- off-world, split by designval's pool (P = on an export buyer list) and make_plan's strata on snapshot 184704
  (shared 1 / 2-4 / 5+, fans not fetched and not in bg-round0). Recomputed exactly (sizes 64,068 / 35,639 / 6,649 match
  design-r0.csv). designval's 200 uniform off-world fans were excluded from make_plan's pool only because they were
  already fetched; each is put back in the stratum it would have had. Inside a cell every unit then has the same
  inclusion probability (pi_dv + (1 - pi_dv) pi_h): a dual-frame design (Hartley 1962; Lohr and Rao 2000), handled by
  post-stratifying on the frame-overlap domain so no Hartley mixing weight is needed.
- P:none (6,034 fans): off-world fans that were in bg-round0's jobs or already fetched at 184704. **No design sample**
  (designval's 200 are all assigned elsewhere). These are the highest current-overlap off-world fans, exactly where a
  census goes first. Their value is model-based (as-of band mean of the other off-world cells): a fallback, reported.

Sampled pages in U: world 1,000; P:5+ 217; P:2-4 438; P:1 223; N:2-4 11; N:1 41 (65 of designval's 200 are not in U:
on undated export lists only). min_shared (the export graph's selection bar) is 9.

Origins: quarterly (designval's), 9 pre-ship + 1 post; cart origins since 2024 (72 h), 16 pre-ship + 1 post.

### Papers and why they matter

- Hartley, Multiple frame surveys, 1962; Lohr and Rao, Inference from dual frame surveys, JASA 2000. Two independent
  samples (designval's uniform 200 and make_plan's stratified 800) over overlapping frames: naive per-sample weights
  ignore the extra chance of selection in the overlap. Post-stratifying on the overlap domain gives equal pi per cell.
- Thompson, Adaptive cluster sampling, JASA 1990. The density steer asks for a crawl that follows where the signal
  is; adaptive designs keep known inclusion probabilities only if the adaptation rule is recorded. The census's
  integer bands plus hash order are the cheapest version of this: a completed band is a census, a partial band a
  uniform sample, so the order can follow s and still be design-weightable.
- Conte, De Sensi, Grossi, Marino, Versari, Core discovery in hidden graphs (arXiv 1712.02827, DKE 2019). k-core
  decomposition when edges are revealed only by costly probes; a k-core is a 1/2-approximation of the densest
  subgraph. Our probes reveal a fan's whole page at once (a star), not single edges, so their probe-saving pruning
  does not transfer; their objective (the k-core of the hidden graph) is what the density curves measure.
- Fang et al., Efficient algorithms for densest subgraph discovery, PVLDB 2019: densest subgraph via cores, full graph
  assumed. Used only to justify measuring density by k-core size.
- From r1 (kept): knowledge gradient (Frazier et al. 2008), data Shapley (Ghorbani and Zou 2019), confidence
  sequences (Howard et al. 2021), selective harvesting (Murai et al. 2018).
69af0b6f0f5af5b1fca5c652e0e9e9578007f67d96225c3d6a9d18c87f88f54a  prereg.md
Sat Oct 17 22:44:52 UTC 2026

## E3 named (fan validation, R0 val, T1-T3, clean universe): pop|w=60, R@100 2.59 (tied with pop|w=30 at 2.59 to two decimals; idxmax order picked w=60). popall 1.09; best RP3 a=0.5,b=0 1.79; best EASE l=1000 1.38. Written to out/e3-named.txt before any person curve ran.

## Compute
- The machine is shared with five other round-2 agents (7.75 GB Docker VM, 10 CPUs). sim.replay takes about 2 min a
  job under contention; the first E1 run (162 sim jobs, pickled only at the end) was killed after ~25 min and
  restarted with lists150 and shipped's second seed at quarterly origins only, shipped seed 0 at carts, and a pickle
  after every job (a `shortcut:` comment in e1_replay.py). The asked first test (quarterly, designval's origins) is
  complete under this; the cart secondary has shipped at one seed.
- e1_replay.py first crashed on a seed list with no member before T (shipped-held), fixed with mem.get.

## Exploration snapshot crawl-20261017T230832 (19:08 local), and why it is taken before synthesis-r1 drained
At 19:07 the fetcher was disconnected (state: fetcher.connected false, 3 calls in the last minute) and a `holdout`
requester at priority 1 (1,399 jobs) sits ahead of synthesis-r1 (priority 0, 1,376 jobs left: 336 next-5+ pages,
40 whole-list pages, 1,000 band_details). It will not drain in this session. What has landed:
- world-page2: all 500 second pages. Complete: E7 depth reads it.
- next-5+: 864 of 1,200. make_plan.py enqueued them in md5("next5") order and the queue serves by id, so the landed
  part is a hash prefix: itself a uniform sample of the 6,122 pool (pi 0.141). E5 reads it as a preview of the
  registered H23 rerun, labelled so; the registered reading needs the full 1,200.
- whole lists: 146 of 186+ follow-on pages; only lists with no queued page count in E7 lists.
This deviates from the synthesis rule "taken only after its jobs are done" for the parts that are complete or a
hash prefix; the rule exists to avoid a selected partial sample, and neither is one.

## E1 results (out/e1.md), quarterly pre-ship origins, origin-level 95%, hits per 100 calls
- runpy (r1's run.py rule) - shipped: +2.88 [+0.87, +5.42] at 1,000, +2.94 [+1.12, +5.03] at 2,000. Harm does not fire.
- But shipped pays 682 of its first 1,000 calls for lists. shipped-held (same frontier, lists free) - shipped is
  +2.69 [+0.87, +4.96]: almost all of the gain is that the lists are already held. runpy - shipped-held +0.19
  [-0.12, +0.70]: page order alone is not distinguishable from today's frontier.
- runpy - census0: -0.70 [-1.28, -0.25] at 1,000, -0.62 [-1.16, -0.14] at 2,000: the random fifth costs (fires).
  Two-level intervals include zero ([-1.54, +0.16]); origin-level is the registered primary.
- runpy20 - census0: -0.18 [-0.34, -0.03] at 2,000: below zero, so by E2's rule v2 has no random stratum.
- census0 - l150order: +0.28 [-0.03, +0.64] at 1,000: not below zero, so coarse bands stay. census-int - census0
  -0.21 [-0.59, +0.13]. Ordering by exact s adds nothing over bands + hash.
- Carts (secondary, shipped one seed) agree in sign everywhere: runpy - census0 -0.55 [-0.92, -0.21].
- Fallback shares are small (pooled 1-4%, cell-band 0-6%): the estimate rests on sampled pages inside the set.
- So v2 = census0: bands >= 20 / 10-19 / 5-9, hash inside, no random slot. v2-plan (the policy file's plan_order)
  rerun after the change as the parity check (must equal census0).

## E3 transfer (out/e3.md)
Kendall tau, fan-validation order of the 20 configurations vs the person's: carts +0.48, quarters +0.72. Person best on
carts is pop w=120 (4.53) against the named pop w=60 (4.42); popall 1.93 on carts. All-time popularity is not the
person's ranker here either; it is the ranker under which breadth was said to pay.

## E4 (out/e4.md), clean breadth, 20 hash subsets of the world sample, strict world admissibility
- H27a, carts (registered primary), named pop60: world all - 200 = +1.45 [+0.24, +2.92]: passes. Quarterly beside:
  pop60 +0.29 [-0.50, +1.21] (critic 2's +0.53 null reproduced), popall +1.47 [+0.38, +2.66] (critic 2's +1.55
  reproduced). So the origin design decides which ranker shows the breadth gain; carts show it for pop60.
- H27b per 100 pages, carts: off 5+ +0.37 [-0.15, +0.95] against the world's last step +0.19 [-0.00, +0.44]; off 2-4
  +0.01 and off 1 +0.00: below the 5+ census there is nothing for the person's ranking per page.
- Adding off 2-4 and off 1 pages lowers popall and RP3 (popall 2.92 -> 1.93 on carts): low-overlap pages dilute counts.

## E5 preview on the exploration snapshot (864 of 1,200 next-5+ pages; out/e5-explore.md)
- named pop60, carts: B - base +2.07 [+0.60, +3.88]; B - A -0.54 [-2.70, +1.68]. m = 471-984 per cart. The kill
  ("B - base includes zero AND B - A below zero") does not fire: the next 5+ population pays at the margin for the
  named ranker and a next page is not distinguishable from a graph page. Quarterly: B - base +2.99 [+0.70, +5.85].
- popall and RP3: B - A below zero (-1.95 [-4.32, -0.12], -1.68 [-3.20, -0.32]), B - base about zero. Under all-time
  counters the next population's pages are worth less than graph pages; under the 60-day window they are not.
- Preview only: the registered reading needs the remaining 336 pages (a hash prefix is landed, so the reading will
  not change in kind, only in power).

## E7 on the exploration snapshot (out/e7.md, out/e7-lists.md)
- Depth: the 500 world-page2 second pages (49,983 items; 495 fans admissible on carts). Named pop60, carts: pages 1+2
  minus page 1 = -0.13 [-1.55, +1.01], per 100 extra calls -0.03 [-0.31, +0.20], against breadth's +0.19 (world last
  step) and +0.37 (off 5+) per 100 pages. Depth does not pay per call for the named ranker (registered rule). RP3 gains
  +1.52 [+0.42, +2.84] (per 100 calls +0.31 [+0.08, +0.58]); quarterly pop60 +1.20 [+0.00, +2.91] (bound at zero).
  Second pages carry older purchases, which a 60-day window cannot use; walks can.
- Whole lists: the 73 capped lists at their landed depth: 73 extra calls, 34,062 buyers past the cap, 9,710 on no
  other list, 1,885 fans whose shared crosses 5 (25.8 census entrants per call), 27,556 fans' shared raised (7,010
  already in the census). The calls are cheap, but an entrant is worth something only when it is paged; with
  thousands of 5+ fans unpaged the census does not need entrants yet. 40 list pages were still queued.

## E6 (out/e6.md), density on the frozen clean universe (1,272-1,909 fans per cart origin)
- Registered primary, carts, 500 calls: density-greedy - census0: 2-core +351 [+231, +448] albums, named pop60 R@100
  +0.80 [+0.06, +1.69] (micro 12.3 vs 10.7 hits of 326). By the registered rule this is "adopted".
- It does not hold anywhere else: 250 calls -0.94 [-1.85, -0.13]; 1,000 calls -0.30 [-2.13, +1.19]; quarterly 500
  +0.02 [-1.23, +1.78]; popall at 500 -1.55 [-2.80, -0.46]. One cell of a 3 x 2 x 3 grid, 1.7 hits.
- Density by k-core is not density around the person: uniform builds the largest 2-core (it spreads), census builds
  the most 4-cycles through the person (91k vs 40k at 500). density-greedy raises the 2-core and cuts the 4-cycles
  (56k) and the 2-core's pin-wide degree (11 vs 16): it moves off the person and off the popular centre at once.
- The frozen universe over-represents low-overlap off-world fans sampled on current overlap (future purchases), which
  favours rules that page low-s fans early: runpy - census0 +1.41 [+0.34, +2.97] at 500 here, against E1's unbiased
  open-population -0.70 hits/100 calls. Read every frozen-universe order difference with that in mind.
- Decision: density-greedy is not in v2. It cannot be replayed on the open population (it learns from page contents,
  which E1 has only for sampled fans), so it has no contract curve; and its one passing cell does not replicate.

## E5 on the pin (217 off 5+ pages, out/e5-pin.md), the registered run
named pop60, carts: B - base +0.47 [+0.01, +1.14], B - A -0.09 [-0.78, +0.59] (m 87-187). Not killed; same sign as
the exploration preview (+2.07 with m 471-984). popall and RP3: everything at zero.

## Ceilings (ceilings.py), carts, pop60 universe
E4: 200 world fans 18.7%, all world 43.6%, + off 5+ 46.3%, + all off 51.8%. E5 explore A 47.5%, B 45.8%. E6 at 500
calls 32-35% for every rule. E7 59.2% -> 62.9% with second pages. R@100 is 3-6% against ceilings of 35-60%: the
ordering, not the crawl, is the bottleneck, as in every earlier round.

## v2 sizing (census_size.py on crawl-20261017T233053)
Unpaged list buyers by current shared: 20+ 84, 10-19 2,980, 5-9 10,951 (census 14,015); 2-4 37,510; 1 67,883.
bg-round0's 7,436 queued pages overlap the census; the freshness rule (7 days) makes whichever runs second free.

## 2026-10-18 (UTC), round 2 revision after critique 1

Read critique-1.md and critic1/ (checks.py, leak.csv, tie.log, fan.log). The person's request stands: run what does not
depend on the current data collection. At 01:00 UTC the queue held only bg-round0 (6,848 queued): synthesis-r1 and
holdout had drained. So everything below runs on my exploration snapshot **crawl-20261018T010212** (01:02 UTC) with 0
calls; bg-round0's still-queued fans are treated as "will land anyway", never as data.

- prereg amendment 1 written 01:08 UTC before any new number (sha256 4a257d1e...). Deviations D1-D5 logged there.
- world.py on the new snapshot: U = 143,652 buyers (more dated lists than the pin's 116,288); all 1,200 next-5+ pages
  landed (P:5+ cell: 200 d0 + 17 dv + 1,200 r1-next5).
- today.py setup: paged 10,085 fans; UNI (holdout, not already fetched) 1,924; N5 1,200; r1 pool 6,122; bg-round0
  queued 6,849, of which 115 are also UNI (dropped from base and arms); val case fans uniform 389, R0 213, ooe 95;
  base 6,234 fans, arm pool 2,656.
- **Census size net of bg-round0** (census_size2.py, current shared): 20+ 104 unpaged (98 in bg-round0's queue, 6 left),
  10-19 2,839 (2,146 queued, 693 left), 5-9 11,736 (4,476 queued, 7,260 left). bg-round0, the current collection step,
  already pages 6,720 of the census; what a census would add after it is 7,959 pages, 91% of them in 5-9.
- Fan holdout protocol as attack-pop's (monthly T 2025-10 to 2026-09, 30 days, album), case fans out of every graph.
  Fast popularity ranks (today.py fast_pop_r100) checked against evalkit.evaluate on a toy (check ok).
- E8 per T at about 87 uniform, 50 R0, 17 ooe cases; m (equal arm size) about 420; B0 about 5,950 admissible fans.
- H23 rerun (registered) started on the new snapshot: rankers pop60, popall, RP3 (EASE dropped, as before).

### E8/E9 read (out/e8.md), uniform val, R@100 points per 1,000 calls, fan-cluster bootstrap (295 fans, 1,388 fan-cases)
- Full base (B0 ~6,000 fans), m ~420-480 per arm. r_TAIL: pop2 +0.25 [+0.04, +0.51], pop120 +0.09 [-0.10, +0.39],
  pop30 +0.01 [-0.13, +0.14], pop60 -0.08 [-0.28, +0.10]. **H28 fails** (one co-named member of four), **K-tail fires.**
- TAIL - LOW includes zero under every co-named ranker; RP3 favours the low bands (ONE +0.27 [+0.11, +0.44], TAIL - LOW
  -0.41 [-0.98, +0.13]). H29 ("stop at 5") is not supported; neither is "extend below 5" (LOW's lower bounds < 0).
- Doubling rate (today's kind of pages, B0h -> B0): +0.03 to +0.10 per 1,000 calls, every co-named interval includes 0
  on uniform; on all strata pooled pop60 +0.08 [+0.00, +0.16], pop30 +0.10 [+0.02, +0.19], RP3 +0.09 [+0.01, +0.16].
- E9 thin base (B0q ~1,470): TAIL's lower bound < 0 under every co-named ranker. The pass condition fails.
- Ceiling, uniform: B0 45.8%, + all TAIL 48.1%, B0q 29.2%. R@100 2.1%: the order is still the bottleneck.
- Person (diagnostic): intervals of several points either side; nothing decides.

### E10 read (out/e10.md): additive replay from today's state
v2's order holds more fan targets per page than shipped-held (+1.16 [+0.24, +2.28] per 100 calls at 2,000; +0.97
[+0.42, +1.62] at 8,000), uni2 (+2.23) and uni1 (+4.46). As-of, v2 runs out at ~7,400 pages (fans) / 5,700 (person).
The 1-in-20 slot costs -0.22 [-0.34, -0.12] at 2,000. Reach yes, R@100 no (E8): incidences of popular targets rise
for every target alike, so the order does not move.

### E11 (amendment 1b; out/e11.md): second pages on fans
Uniform val: RP3 +0.14 [-0.16, +0.45] per 1,000 extra calls; co-named all include zero (pop30 -0.29 [-0.78, +0.07]).
**H31 fails**: second pages are not proposed even if RP3 wins the multileave. E11's first run cut "page 1" as the
newest 100 dated edges, which removed 20 a fan instead of 100 (the first page holds fewer dated edges than 100); killed
and rerun with E7's exact token-page key sets (39,185 deep edges a T).

### Policy
design-v3 at ml/policies/design-v3/run.py (P1): HEAD s >= 10 census (699 left after bg-round0), Bernoulli samples
of S59 / S24 / S1 at p 0.138 / 0.024 / 0.0125 frozen at first run, interleaved by hash rank; 3,682 calls; DONE when
complete. Dry run on crawl-20261018T010212 and self-check pass. The old research/.../policy/run.py stays for E1's
v2-plan parity only.

### H23 rerun, registered, all 1,417 off 5+ pages (out/e5-full.md; person only, diagnostic)
pop60 carts: B - base +3.57 [+1.53, +5.79], B - A -0.18 [-2.56, +2.14] (micro 15.1 vs 17): not killed by the letter.
popall B - A -2.24 [-4.56, -0.38], RP3 -2.13 [-3.84, -0.60] with B - base including zero: those would kill.
**The registered design degenerates at this m:** m (683-1,309 admissible off 5+ fans) is close to or above the world
sample's admissible 5+ fans (870-1,000), so base = w5 minus m random is 0-187 fans (0 at 8 of 16 carts) and
"B - base" is "about 1,000 pages against almost none". Only B - A (next-5+ pages against world 5+ pages at equal N)
carries information, and it is never positive: pop60 -0.18, popall and RP3 below zero. Nothing here supports a census of
the next 5+ population. Sizes: e5_sizes.py. Co-named pass (pop30, pop120, pop2) run beside.
Co-named pass (out/e5-full-conamed.md), carts: B - A pop30 +1.39 [-1.12, +4.20], pop120 -0.71 [-2.71, +1.26], pop2
+1.20 [-1.36, +3.96]; B - base above zero for each (degenerate base). H23 not killed under any co-named member by the
letter; B - A includes zero under all of them, below zero under popall and RP3.

### Not fixed
E8 power (arms bounded by known-pi samples, ~450 a T: the design crawl buys more); density on fans (no frozen known-pi
universe at today's scale); EASE at 6,000+ fans; crawl-order transfer fans <-> person; the refresh's value. report.md
was refused by the harness again; the report is the structured output.
