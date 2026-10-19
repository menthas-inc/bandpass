# r1-content notes

Direction: transfer from content where interactions are sparse. Snapshot: `crawl-20261017T184704.db` (pinned).

## Literature, and why it matters here

- **Artist catalogs for cold-start music rec** (arXiv 2604.07090, UMAP 2026, ACARec). New tracks are "semi-cold": most come from artists with history. Attending over the artist's catalog more than doubles recall/nDCG over content-only (audio, text, metadata) baselines. Here: 38.7 to 43.5% of the fan task's cold album targets come from a band already in the as-of graph. The artist is the transfer channel to test first, text second.
- **Oramas et al., DLRS 2017**, hierarchical artist (bio + usage) to track (audio) embeddings; splitting by level helps. Same message: the artist level carries the collaborative signal into cold items.
- **DropoutNet** (Volkovs et al., NeurIPS 2017): train a latent model with input dropout so it serves cold items from content alone. A reviewer noted the dropout may not be necessary. Relevant only once a content feature has shown it carries signal; we have not shown that yet.
- **Magron and Fevotte 2022** (neural content-aware CF, DMKD): content as a prior on item factors, warm and cold. Again a model to train after a signal exists.
- **Text matching vs popularity** (sparsity study found by search; TASTE, CIKM 2023; arXiv 2308.14029): SBERT text embeddings beat item-count popularity only in the sparse domain; in denser domains popularity matches or wins. Benchmark against popularity under a sparsity-aware protocol, which is what the brief demands.
- **Sentence-BERT** (Reimers and Gurevych 2019): the encoder family used. Titles and artist names are short, multilingual, often non-words; a general semantic encoder is a weak prior for them. Expect it to mostly do string matching on band names.

## Data facts measured here (explore.py)

- Fan task, album, round0-pages100 val fans: 182/193/195 cases at T1/T2/T3, about 37 to 64 targets a case.
- Cold-at-T share of targets: 56.4% (T1), 65.3% (T2), 70.7% (T3).
- Of the cold targets: 98.6 to 99.2% are first seen anywhere in the snapshot at or after T; only 0.8 to 1.4% were known before T through out-of-graph pages. Cold supply from the pages we already have is nil.
- 38.7 to 43.5% of cold targets have their band in G (a discography generator could reach them); only 2.3 to 3.8% have a band in the fan's own history.
- The person: 9 pre-ship origins; 172 of 326 album targets are cold; 26 of the 172 are from bands they already own.
- `why` text is on 0.3% of page items: unusable. Pages carry item_title, album_title, band_name, featured_track_title, genre_id.
- tralbum_details for the 2-core sample and owned releases: 1 of 1,664 landed at start (queued behind 892 pages).

## Log

- Model cache was empty. Downloaded `paraphrase-multilingual-MiniLM-L12-v2` and `all-MiniLM-L6-v2` from Hugging Face into the cache volume (no dataset content leaves the laptop; encoding runs in the container).
- Encoding 137,160 album texts twice (band + title, title only) took about 1 h 50 min on the shared CPU (6 containers, load 25 on 10 cores). Benchmark: 56 texts/s at 2 threads. Next time use all-MiniLM-L6-v2 or encode only U(T).
- H5 probe: 267 band_details calls (200 uniform bands in G at T1, 67 = every band of the person's pre-ship cold album targets). Exploration snapshot `crawl-20261017T194316.db`.
  - Uniform bands: median 12 releases (mean 36.6, max 836: labels). 75% of the snapshot's keys of a band are in its discography.
  - Cold candidates per band: 0.92 in the snapshot vs 33.3 in the full discography dated before T1+90d. **Inflation 36x** for "the whole discography" as a generator. Person bands: 5.7x.
  - Exploratory (probe2.py, post-hoc): the cold targets are new releases. Fan cold targets of probed bands: 67 to 78% released inside the 90-day window, 3 to 12% in the 90 days before, about 20% older. Person: 53% in window, 13% before, 8% within a year, 27% older.
  - A "new releases of bands in G" generator (released in [T-90d, T+90d)): 2.5 to 3.2 per band, about 50 to 60k candidates over 16 to 22k bands. That is about 2.5x the snapshot's cold supply, not 36x, and it covers about 75 to 80% of the band-in-G cold targets.
- Bug on first run: `pd.factorize` returned an ArrowStringArray (no `get_loc`); fixed with `pd.Index(uniq)`. Both runs repeated.
- H1 to H4 (run.py, analyse.py -> out/tables.md): title text is far below band popularity on cold albums; band transfer does not move R@100 in the merged list; AUC rises because cold albums leave the middle tie block.
- H7 (h7.py): own>rp3 below ctl|own. H8: the person's band RP3 picks the same top bands as band popularity (900 owned bands: the walk is popularity).
- H10 (h10.py): first filter (never on any list) left only 64 fans because r0-replay's discover lists count as lists; fixed to "never on a list of the person's items": 520 fans. Text beats popularity out of ego.
- H11 (h11.py): the out-of-ego text gain is own-band re-finding; on non-own-band targets text is at random.
- tiebreak.py: evalkit's index tie-break is not neutral (albums sort before standalone tracks). Worth 1.9 points of cold R@100 in ego, 7.4 out of ego, over a random tie-break. Flagged, not fixed in lib (it would move every round-0 number).
- sens.py (inflation k for the merged list) not run: H3 and H4 already fail at k=1, and k > 1 only pushes cold albums further down.
- Not done: tags and review text (tralbum_details still queued: 1,663 of 1,664 at the end), two-tower or graph+text model training (no content signal to train on), audio.

## After critique-1 (2026-10-17, round 1 redo)

- Critique-1 refuted the report. Amendment 5 was registered before any re-run: protocol R (self-only candidates out, seeded random ties), H5b (real distractors), and the H6 power gate. Each prereg version is now copied to `prereg-archive/`. Versions before amendment 4 are lost, and only their hashes survive.
- **H9 reproduced, killed.** h9.py is the critic's critic1_h9.py, unchanged after review. On exploration snapshot crawl-20261017T200735 (synthesis-r0's 1,005 band_details, all done) it gives hits@100 2.66 against pop|w=60 4.30, difference -1.63 [-5.27, 1.43]. That is 5 hits over 326 targets in 9 origins.
  - The list holds 465 to 562 releases a quarter, from 561 to 650 owned bands. My "thousands from 900 bands" was wrong.
  - Reach is 11.2%. Exploratory only, not a claim: newest first gives +1.04 [-1.18, 3.42].
- **Reconciling the own-band share (critique M7).** The numbers differ because the denominators differ, and partly because band lookup and averaging differ:
  - explore.py divides by all cold targets: 2.3 to 3.8%.
  - h11 divides by cold targets in C(T) (band in G): about 10% at T1 in ego (112 of 1,164).
  - The critic divides per target and looks bands up by W.meta.band, not G.attrs: 8.4%.
  - 3.8% of all cold is about 9.6% of C(T) cold, since 40% of cold is in C(T). The statements are consistent, but the report quoted the wrong one beside a C(T) result.
- **Averaging.** The 9.52 in tables.md is evalkit's mean over cases. tiebreak.py's 8.42 and the critic's 7.99 are means over targets. fix.py reports per-case means throughout.
- **H6 power gate (amendment 5): fails, so H6 is dropped as untestable, not killed.**
  - Non-own cold targets in the 500-album sample: 17 at T1 (174 cases), 11 at T2, 12 at T3.
  - Cold sampled candidates number only 106 to 226, so random R@100 is already 44 to 94%. R@100 cannot measure anything on that set.
  - MDE: 22 to 59 points.
  - The sample's 2-core membership is also counted on post-T data (critique M6), which is the same target-dependence as C(T).
  - Tags would need a sample of thousands of cold albums with tralbum_details, about one call each. I am not proposing it: no content signal has survived to justify it.
- **Protocol R (fix.py -> out/fix.md).** Self-only candidates removed, random ties, per-case means, r0 val fans.
  - The original protocol reproduces: own band 9.52 / 8.45 / 8.22 with index ties.
  - Self-only share of C(T) cold targets: 28.2 / 30.7 / 23.2% in ego, 27.1 / 15.8% out of ego, 14.5% for the person (8 of 55).
  - Own band cold R@100 under R: in ego 6.94 / 6.06 / 5.24; out of ego 24.41 / 21.44; person 1.01.
  - Own minus bandpop in ego: +2.39 [-0.55, 5.71] / +3.43 [0.44, 6.97] / +3.93 [1.15, 7.40]. Out of ego: +24.2 / +21.4.
  - Text minus bandpop in ego: -3.80 / -2.17 / -1.15, every interval below zero. H1 stays killed.
  - bt minus pop in the merged list: 0.00 / -0.00 / -0.51 [-0.95, -0.17]; the person -2.71 [-4.75, -0.85].
  - Ceilings, extended original -> R: in ego 68.5 -> 61.7, 69.7 -> 63.3, 65.3 -> 59.0; out of ego 40.3 -> 30.3, 35.4 -> 27.6; person 60.9 -> 57.8.
  - Reading the ceilings: ext_R is the reach of snapshot knowledge. ext_orig is the reach of a crawl of every graph band's discography, before the 75% discography coverage, because a self-only target from a band in G would be fetched by that crawl too. The critic's inflation point concerns the distractors, which is the rank side, not this reach.
- **H5b (200 uniform bands): underpowered.** 23 targets at T1 in ego, 3 out of ego. The kill fires as registered on n alone.
- **H5c (900 owned bands, real full discographies): powered at T1 in ego.** 397 targets, 120 cases.
  - Full set: own 2.20, bandpop 3.15, bandrp3 2.63, random 0.30.
  - own minus bandpop -0.95 [-4.50, 2.40]; bandrp3 minus bandpop -0.53 [-4.00, 2.57]. Both killed.
  - New-release set: own 10.54, bandpop 13.54, bandrp3 13.23, random 6.06.
  - Out of ego T1: 38 targets; own minus bandpop +12.12 [0.00, 25.76], so the kill also fires there (lower bound exactly 0).
  - Conclusion: the C(T) own-band advantage was the leak plus the tie-break. Among real releases, the band identity orders cold releases no better than band popularity.
- **H12 (owned-band list by band popularity): +0.05 [-3.03, 3.12], killed.**
  - Exploratory union check: pop top-100 ∪ slot top-100 against pop top-200 gives +0.86 [-1.64, 3.64]; hits 16 vs 19.
  - The person's origin-level MDE on these per-origin differences is about 5.1 points, larger than popularity's 4.3. Nothing smaller than doubling popularity is detectable on 9 origins.
- **H5c at T2 (out/h5c.md): the kill stands on T1, but the signal is not stable across cutoffs.**
  - In ego, T2 (381 targets): own minus bandpop +5.75 [2.05, 10.08]; bandrp3 minus bandpop +2.93 [0.87, 5.56]. Band popularity's full-set level falls from 3.15 at T1 to 0.23 at T2.
  - Out of ego, T2 (40 targets, underpowered): own minus bandpop +18.41 [4.76, 36.51].
  - Reading: on real releases the band identity is null at one cutoff and positive at the other. It is not the robust 9.5% signal I reported.
  - H5c-1 and H5c-2 are killed as registered (T1 in ego). This is a pattern to re-register on the next pin, not a claim.
- report.md: the harness again refused a subagent write of report.md, so the revised report is in the structured output only.
