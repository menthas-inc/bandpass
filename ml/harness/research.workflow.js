export const meta = {
  name: 'bandpass-research-loop',
  description: 'Round 0 builds the testbed; then three rounds of six research directions on Bandpass recommendations, each researched, critiqued, redone and critiqued again, then synthesized',
  whenToUse: 'The ML research harness in ml/ (BRIEF.md). Needs the crawl service on 127.0.0.1:8787, the research fetcher connected, and an export in ml/data/exports.',
  phases: [
    { title: 'Round 0', detail: 'the testbed and the crawl replay, critiqued twice' },
    { title: 'Synthesis 0', detail: 'pin the snapshot, adjust round one' },
    { title: 'Round 1' }, { title: 'Synthesis 1' },
    { title: 'Round 2' }, { title: 'Synthesis 2' },
    { title: 'Round 3' }, { title: 'Synthesis 3' },
    { title: 'Final', detail: 'open the locked bucket once; top hypotheses, data, proofs of concept, online tests' },
  ],
}

const ROUNDS = 3

// Round 0: everyone after depends on these two being right (the plan review of 2026-10-17).
const ZERO = [
  { slug: 'testbed', name: 'The testbed', brief: 'Rebuild ml/lib/evalkit.py to the brief\'s evidence standard, on a crawl snapshot that includes round 0\'s shared crawl (wait for the round0-* jobs to drain; check /api/jobs?requester=round0-buyers&state=queued): the as-of graph at a global cutoff T (page items by purchased date, buyer memberships by mod_date, popularity counted in-sample before T, fans whose only path is post-T removed); the person\'s rolling-origin holdout (6+ cutoffs over their dated purchases, next 90 days, held-out items\' buyer lists and the fans selected only through them removed, track/album/band/label units, post-2026-09-11 purchases reported separately); three hash buckets (train, validation, locked: the locked bucket must be unreadable by default); paired bootstrap differences; the reach ceiling; chance and negative controls; Kendall tau transfer between the fan task and the person. Implement and tune the baselines with equal budgets: popularity (album, band), RP3beta, EASE^R on the degree>=2 core, and a Python port of the shipped 012 ranker (src/recommend/learned.ts). Then answer round 0\'s first question with them: at 100-item pages (the round0-pages100 fans), does co-purchase structure beat popularity at any unit, and what is the reach ceiling? Publish a baseline table in your report that every later agent must beat.' },
  { slug: 'replay', name: 'The crawl replay', brief: 'Build the offline crawl simulator the brief calls for: freeze a snapshot as the world, remove evaluation fans\' pages from it, replay crawl policies from the person\'s seeds serving every call from cached answers, at 250/500/1,000/2,000 calls, retrain a baseline after each budget and score it on a fixed reference universe (the person\'s holdout from evalkit, close fans, out-of-ego fans), with curves of metric gain per 100 calls and bootstrap over 5+ replay seeds; check the policy order holds on nested subsamples (50% vs 100% of the world). Log for every fan in the graph why and from where it was fetched (inclusion path) so later rounds can weight by design. Also complete the out-of-ego reference sample: from the round0-reference discover answers, enqueue collectors for about 300 random releases and 100-item pages for about 500 random buyers (within 1,200 calls, requester r0-replay), and measure the new coverage of album_id, label_id and genre_id on the 100-item pages. Coordinate with the testbed agent through ml/lib/evalkit.py (read it, do not fork it).' },
]

// Round one's lenses, revised after the plan review; Synthesis 0 adjusts them to round 0's findings.
const FIRST = [
  { slug: 'crawl', name: 'What to crawl', brief: 'The crawl as a decision problem: value of information per call for the person\'s ranking, measured with the replay simulator before any live budget. Frontier policies (overlap-first as today, uniform, exploration share, uncertainty or Thompson on frontier fans, label and genre diversity, bandits over endpoints), design-based weights from the inclusion log, and cheap data we ignore (buyers\' mod_date and fav_track_title, review text, wishlists with added dates, labels\' rosters, follower graphs, discover slices). Deliver a strategy with its curve and a stopping rule.' },
  { slug: 'structure', name: 'Where the signal is', brief: 'Adversarial: find where co-purchase structure exists at all, and show whether tuned baselines plus the 012 ranker are already near the reach ceiling. Which unit (track, album, band, label), which core (degree threshold), which population (close fans, out-of-ego), which time scale (mod_date windows). If structure is weak, say what replaces it and prove it on the person\'s holdout.' },
  { slug: 'person', name: 'The person as n=1', brief: 'The person as the task: 1,688 dated purchases, mostly single tracks. The right unit and label for a DJ-style buyer; a hierarchical or meta-learned prior from fans weighted by behavioural similarity (track share, bands, labels), adapted on the person\'s own dated history; rolling-origin evaluation at every unit. What a model of one person can learn that a model of 5,000 fans cannot, and the reverse.' },
  { slug: 'supply', name: 'New releases and cold items', brief: 'The supply side: new and cold releases with no buyers in the graph yet, which is probably what a DJ wants most. Discographies and label rosters, release cadence and recency, buyer velocity from mod_date (early buyers, taste-makers who buy first), discover\'s new slices. How to rank items with zero in-graph co-purchase, evaluated on the person\'s holdout restricted to items that were cold at the cutoff.' },
  { slug: 'content', name: 'Content and transfer', brief: 'Transfer from content where interactions are sparse: text embeddings of titles, artists, tags, review text, fans\' comments and favourite-track titles; tags via tralbum_details for the degree>=2 core (size the calls); pretrained text encoders; how content and the graph combine (hybrid, two-tower, graph plus text). Evaluate on cold and out-of-ego items, where graph features are weakest and content should win; audio only as a sized proposal.' },
  { slug: 'loop', name: 'The loop and online evidence', brief: 'Contrarian: the offline proxy cannot decide this product; design what can. Exposure and selection under the person\'s own feed, the logging spec (impressions, positions, ranker version, propensities, stochastic serving, randomised slots), team-draft interleaving and its power at about 65 plays a week, off-policy estimates with tiny logs, and filter-bubble drift measured in the replay simulator. Quantify how many of the person\'s recent purchases were exposed in Bandpass first. Deliver a pre-registered online test plan the extension could ship.' },
]

const REPORT = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: 'Three sentences: the bet, the evidence, the cheapest test.' },
    directions: { type: 'array', minItems: 1, maxItems: 2, items: { type: 'object', properties: {
      title: { type: 'string' }, claim: { type: 'string' }, lens: { type: 'string' }, unit: { type: 'string' }, loop_channel: { type: 'string' },
      why_here: { type: 'string' }, evidence: { type: 'string' }, evaluation_population: { type: 'string' }, reach_ceiling: { type: 'string' },
      transfer_to_person: { type: 'string', description: 'Kendall tau with the person\'s holdout, or "untested".' },
      poc_plan: { type: 'string' }, kill_criterion: { type: 'string' }, data_needed: { type: 'string' }, calls_needed: { type: 'string' },
      strongest_objection: { type: 'string' }, answer_to_objection: { type: 'string' }, conviction: { type: 'number', minimum: 0, maximum: 1 },
    }, required: ['title', 'claim', 'lens', 'unit', 'loop_channel', 'why_here', 'evidence', 'evaluation_population', 'reach_ceiling', 'transfer_to_person', 'poc_plan', 'kill_criterion', 'data_needed', 'calls_needed', 'strongest_objection', 'answer_to_objection', 'conviction'] } },
    crawl_proposal: { type: 'string', description: 'What to crawl next, how many calls, the information it buys, how it was evaluated offline.' },
    calls_enqueued: { type: 'number' },
    measured: { type: 'string', description: 'Every number measured, with its interval and protocol; "none" if nothing was measured.' },
    prereg_path: { type: 'string' },
    report_path: { type: 'string' },
  },
  required: ['summary', 'directions', 'crawl_proposal', 'calls_enqueued', 'measured', 'prereg_path', 'report_path'],
}
const CRITIQUE = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['strong', 'promising', 'weak', 'refuted'] },
    evidence_strength: { type: 'number', minimum: 1, maximum: 5 },
    novelty: { type: 'number', minimum: 1, maximum: 5 },
    leakage_check: { type: 'string', description: 'Global time cutoff, buckets, self-exclusion, the person\'s holdout: checked how, and what was found.' },
    fatal_flaws: { type: 'array', items: { type: 'string' } },
    major_issues: { type: 'array', items: { type: 'string' } },
    unverified_claims: { type: 'array', items: { type: 'string' } },
    tests_demanded: { type: 'array', items: { type: 'string' } },
    would_change_my_mind: { type: 'string' },
    resolved: { type: 'array', description: 'Second review only: each earlier fatal flaw and major issue, ruled.', items: { type: 'object', properties: { issue: { type: 'string' }, resolved: { type: 'boolean' }, why: { type: 'string' } }, required: ['issue', 'resolved', 'why'] } },
    summary: { type: 'string' },
  },
  required: ['verdict', 'evidence_strength', 'novelty', 'leakage_check', 'fatal_flaws', 'major_issues', 'unverified_claims', 'tests_demanded', 'would_change_my_mind', 'resolved', 'summary'],
}
const SYNTH = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    ranked: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, from: { type: 'string' }, evidence: { type: 'string' }, kill_criterion_status: { type: 'string' }, poc: { type: 'string' }, data: { type: 'string' } }, required: ['title', 'from', 'evidence', 'kill_criterion_status', 'poc', 'data'] } },
    disagreements: { type: 'string' },
    methods_audit: { type: 'string', description: 'Every number in the round checked against the current testbed: which stand, which do not.' },
    crawl_plan: { type: 'string', description: 'What was enqueued now, how many calls, why.' },
    snapshot: { type: 'string', description: 'The pinned snapshot path for the next round.' },
    next_directions: { type: 'array', minItems: 6, maxItems: 6, items: { type: 'object', properties: { slug: { type: 'string', pattern: '^[a-z0-9-]{2,24}$' }, name: { type: 'string' }, kind: { type: 'string', enum: ['exploit', 'explore', 'adversarial'] }, brief: { type: 'string' } }, required: ['slug', 'name', 'kind', 'brief'] } },
    path: { type: 'string' },
  },
  required: ['summary', 'ranked', 'disagreements', 'methods_audit', 'crawl_plan', 'snapshot', 'next_directions', 'path'],
}

const status = (id, name, round, direction) => `Post your status to the dashboard as you go (start, milestones, finish): curl -s -X POST -H 'Content-Type: application/json' localhost:8787/api/agents -d '{"id":"${id}","name":${JSON.stringify(name)},"round":${round},"direction":${JSON.stringify(direction.slice(0, 120))},"state":"running","message":"..."}' (state "finished" or "failed" at the end).`
const dirOf = (r, d) => `ml/research/r${r}/${d.slug}`
// Critics judge the evidence, not the author's confidence in it.
const blind = (rep) => rep && { ...rep, directions: (rep.directions ?? []).map(({ conviction: _c, ...x }) => x) }

const research = (r, d, context) => `You are a staff ML engineer researching Bandpass recommendations. Read ml/BRIEF.md first (all of it: the measured facts and the evidence standard are binding), then ml/lib/*.py.
Round ${r}. Your direction, "${d.name}": ${d.brief}
${context ? `What came before (read the files it names before you start):\n${context}\n` : ''}
Your id is r${r}-${d.slug}; your folder is ${dirOf(r, d)}/ (create it). Keep notes.md as you go (papers and why they matter here, what you tried, what failed). Write prereg.md, your hypotheses and kill criteria, BEFORE you run the experiments that test them.
${status(`r${r}-${d.slug}`, d.name, r, d.brief)}
Work like a researcher, not a summariser: search the literature, read the relevant papers, look at the actual data, run the cheapest experiment that could falsify your idea under the evidence standard, and critique your idea before you present it. Up to 300 targeted crawl calls of your own (requester r${r}-${d.slug}); larger crawls are proposals.
Write ${dirOf(r, d)}/report.md in the brief's report format, then return the structured report.`

const critique = (r, d, report, pass, previous) => `You are a principal ML research scientist reviewing a colleague's research on Bandpass recommendations (ml/BRIEF.md: the measured facts and the evidence standard are binding). Your job is to refute it. Default to skepticism: a claim without measured evidence under the evidence standard is unverified; a metric without the brief's current protocol (the random holdout on known-pi fans first, the time cutoff to confirm; the person only as a diagnostic), a paired interval against the best baseline and the reach ceiling is not evidence; optimistic absolute numbers are acceptable, the change between rankers is what counts; a method that assumes a large, fully observed dataset is suspect here. Judge novelty and evidence separately: a novel idea with no evidence yet can still be promising if its kill criterion is decisive and cheap.
Their folder: ${dirOf(r, d)}/ (read prereg.md, report.md, notes.md and their code; rerun what you doubt with ml/bin/py; check the cutoff, the buckets, self-exclusion, sampled negatives, cherry-picked fans, untuned baselines, and whether the kill criterion was written before the experiment).
${pass === 2 ? `This is the second review, after they redid the work. Your first review:\n${JSON.stringify(previous)}\nRule each earlier fatal flaw and major issue resolved or not, with why, in "resolved"; an unresolved fatal flaw caps the verdict at "weak". Then look for new problems.\n` : 'Leave "resolved" empty on this first review.\n'}Their structured report:
${JSON.stringify(blind(report))}
${status(`r${r}-${d.slug}-critic${pass}`, `Critic ${pass}: ${d.name}`, r, `review ${pass} of ${d.slug}`)}
Write your review to ${dirOf(r, d)}/critique-${pass}.md, then return the structured critique.`

const redo = (r, d, report, crit) => `You are the staff ML engineer who researched "${d.name}" in round ${r} of the Bandpass recommendations research (id r${r}-${d.slug}). Re-read ml/BRIEF.md, your notes (${dirOf(r, d)}/notes.md), prereg.md, your report and code: you are picking your own work back up.
A principal reviewer tried to refute it (${dirOf(r, d)}/critique-1.md):
${JSON.stringify(crit)}
Redo the work: answer every fatal flaw and major issue with evidence (run the tests they demand where feasible), drop or change a direction that does not survive, and say plainly what you could not fix. Do not move a kill criterion after the fact; add new ones to prereg.md with the date. Keep notes.md current.
${status(`r${r}-${d.slug}`, d.name, r, d.brief)}
Overwrite ${dirOf(r, d)}/report.md with the revised report (add a "Changes after review" section), then return the structured report. Your first report, for reference:
${JSON.stringify(report)}`

const synthesize = (r, results, nextHint) => `You are the research lead of the Bandpass recommendations research (ml/BRIEF.md). Round ${r} is done. For each direction read its folder: prereg.md, the revised report.md, both critiques, notes.md.
${results.map((x) => `- ${x.d.name} (${dirOf(r, x.d)}/): final verdict ${x.c2?.verdict ?? 'missing'} (evidence ${x.c2?.evidence_strength ?? '?'}/5, novelty ${x.c2?.novelty ?? '?'}/5); ${x.rep?.summary ?? 'no report'}`).join('\n')}
Rules: rank hypotheses by evidence against their pre-registered kill criteria and the critics' evidence scores, never by the authors' own conviction. Audit methods: check every number in the round against the current testbed (ml/lib/evalkit.py) and say which stand. Do not merge two hypotheses unless they make the same testable prediction; write a disagreements section instead of averaging.
Crawl: consolidate the reports' crawl proposals into one plan for the next round, up to 4,000 calls, and enqueue it now with requester "synthesis-r${r}" (check localhost:8787/api/state first). Pin the snapshot the next round will use: curl -s -X POST -H 'Content-Type: application/json' localhost:8787/api/snapshot -d '{}' (after round 0, only once the round0-* and r0-* jobs have drained).
${nextHint}
${status(`synth-r${r}`, `Synthesis ${r}`, r, `synthesis of round ${r}`)}
Post the run's state when done: curl -s -X POST -H 'Content-Type: application/json' localhost:8787/api/run -d '{"round":${r},"phase":"synthesis ${r} done","note":"..."}'
Write ml/research/r${r}/SYNTHESIS.md, then return the structured synthesis.`

const runRound = async (r, directions, context) => {
  phase(`Round ${r}`)
  const results = await pipeline(
    directions,
    (d) => agent(research(r, d, context), { label: `r${r} research: ${d.slug}`, phase: `Round ${r}`, schema: REPORT }),
    (rep, d) => agent(critique(r, d, rep, 1), { label: `r${r} critique 1: ${d.slug}`, phase: `Round ${r}`, schema: CRITIQUE }).then((c1) => ({ rep, c1 })),
    ({ rep, c1 }, d) => agent(redo(r, d, rep, c1), { label: `r${r} redo: ${d.slug}`, phase: `Round ${r}`, schema: REPORT }).then((rep2) => ({ rep: rep2 ?? rep, c1 })),
    ({ rep, c1 }, d) => agent(critique(r, d, rep, 2, c1), { label: `r${r} critique 2: ${d.slug}`, phase: `Round ${r}`, schema: CRITIQUE }).then((c2) => {
      // An unresolved fatal flaw caps the verdict, whatever the critic wrote.
      const unresolvedFatal = (c2?.resolved ?? []).some((x) => !x.resolved && (c1?.fatal_flaws ?? []).some((f) => f.slice(0, 40) === x.issue.slice(0, 40))) || (c2?.fatal_flaws ?? []).length > 0
      if (c2 && unresolvedFatal && (c2.verdict === 'strong' || c2.verdict === 'promising')) c2.verdict = 'weak'
      return { d, rep, c1, c2 }
    }),
  )
  const done = results.filter(Boolean)
  log(`Round ${r}: ${done.length} of ${directions.length} directions completed; verdicts ${done.map((x) => `${x.d.slug}=${x.c2?.verdict}`).join(', ')}`)
  return done
}

// Round 0: the testbed and the replay; Synthesis 0 pins the snapshot and adjusts round one.
// Resume at a round without replaying earlier ones: mid-run edits changed the cache keys (2026-10-18). args.from = r takes args.synth[r - 1] as given.
const FROM = args?.from ?? 0
const zero = FROM ? [] : await runRound(0, ZERO, '')
phase('Synthesis 0')
let synth = FROM ? args.synth[FROM - 1] : await agent(synthesize(0, zero, `Then return round one's six directions: start from these and adjust each brief to round 0's findings (which unit has signal, the baseline table to beat, the reach ceiling, the replay simulator's paths), keeping the lenses distinct; kinds: crawl explore, structure adversarial, the rest exploit or explore as fits:\n${JSON.stringify(FIRST)}`), { label: 'synthesis 0', phase: 'Synthesis 0', schema: SYNTH })
const history = [{ round: 0, synth, verdicts: zero.map((x) => ({ slug: x.d.slug, verdict: x.c2?.verdict })) }]
let directions = synth?.next_directions ?? FIRST
let context = synth ? `Round 0 (the testbed): ml/research/r0/SYNTHESIS.md. Pinned snapshot: ${synth.snapshot}. ${synth.summary}` : ''

function after(r, synth) { return `Round 0 testbed: ml/research/r0/SYNTHESIS.md. Round ${r} synthesis: ml/research/r${r}/SYNTHESIS.md. Pinned snapshot: ${synth.snapshot}. ${synth.summary}\nTop hypotheses: ${synth.ranked.slice(0, 5).map((h) => `${h.title} (from ${h.from}; ${h.kill_criterion_status})`).join('; ')}\nDisagreements: ${synth.disagreements}` }
if (FROM) context = after(FROM - 1, synth)
for (let r = Math.max(1, FROM); r <= ROUNDS; r++) {
  // The lead's review between rounds (the person's ask, 2026-10-18): a resume may hand a round its directions and a note.
  const override = args?.rounds?.[r]
  if (override) { directions = override.directions ?? directions; context = `${context}\n${override.note ?? ''}` }
  const done = await runRound(r, directions, context)
  phase(`Synthesis ${r}`)
  // A synthesis the lead wrote by hand replaces the agent's (the review between rounds 2 and 3, 2026-10-18).
  synth = args?.synth?.[r] ?? await agent(synthesize(r, done, r < ROUNDS
    ? `Then define six directions for round ${r + 1}: 3 exploit (deeper on the strongest evidence), 2 explore (new or underexplored lenses), 1 adversarial (attack the current front-runner). At least one must build on a direction whose verdict was not the top. Each brief names the paths to build on and the first test to run.`
    : 'This was the last round; still return six directions as the next worth pursuing (3 exploit, 2 explore, 1 adversarial).'), { label: `synthesis ${r}`, phase: `Synthesis ${r}`, schema: SYNTH })
  history.push({ round: r, synth, verdicts: done.map((x) => ({ slug: x.d.slug, verdict: x.c2?.verdict })) })
  if (!synth) { log(`Synthesis ${r} failed; stopping.`); break }
  directions = synth.next_directions
  context = after(r, synth)
}

phase('Final')
const final = await agent(`You are the research lead. The Bandpass recommendations research is done: round 0 (the testbed) and rounds 1..${ROUNDS} (read ml/BRIEF.md, every ml/research/r*/SYNTHESIS.md and the reports they cite). Now, and only now, open the locked bucket: score the top hypotheses and the best baseline on it once with ml/lib/evalkit.py and report it as is, whatever it says. Write ml/research/FINAL.md for the person, who will decide what to build: the top hypotheses (three at most), each with its evidence (validation, locked bucket, the person's rolling holdout, transfer), the data it needs (what to crawl, how many calls, how long at the current rate), the cheapest proof of concept and its kill criterion, the deployment target (in the browser or on the laptop) and its cost; a pre-registered list of online tests the extension could ship (arms, metric, sessions needed, stopping rule); what was ruled out and why; the open questions. The person will run hyperparameter tuning and further experiments in the cloud next (2026-10-18): name the single algorithm to carry there (or one per list, cold start and catalog, if separate models won), its search space and budget, and the dataset package it needs. Plain language, no hype. ${status('final', 'Final report', ROUNDS, 'the final report')} Post the run's state when done: curl -s -X POST -H 'Content-Type: application/json' localhost:8787/api/run -d '{"round":${ROUNDS},"phase":"final report ready","note":"ml/research/FINAL.md"}'. Return a summary of FINAL.md in under 300 words.`, { label: 'final report', phase: 'Final' })
return { final, history }
