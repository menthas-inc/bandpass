// The background scheduler's defaults: the "moderate" preset chosen 2026-09-08 and
// tightened the same day for 003 (docs/tech/decisions.md). Every task inherits
// these; a spec may override per task.
export const SCHEDULER = {
  /** At least this long between two background requests. The walk shares it. */
  minIntervalMs: 2_000,
  /** The interval when the next task is the person's (priority 1 or better: cards on screen, the grids, a Rebuild's own asks); tweak 2026-09-09. */
  userIntervalMs: 1_000,
  /** At most this many background requests per rolling hour, walk included. 1,000 until 2026-09-14 with no rate limit seen in two weeks of daily passes; 2,000 since, the person's call (decisions.md). */
  hourlyBudget: 2000,
  /** A tab holds the executor lease this long; an older lease may be taken over. */
  leaseMs: 15_000,
  /** Queue cap; the lowest priority is dropped first. Fits a render cap of supporters tasks plus their albums. */
  maxQueue: 1_500,
  /** Attempts per task before it is dropped. */
  maxAttempts: 3,
  /** Backoff after a failure: base, doubling per consecutive failure, capped; Retry-After wins when longer. */
  backoffBaseMs: 30_000,
  backoffMaxMs: 15 * 60_000,
  /** Release projection cache. */
  releaseTtlMs: 30 * 24 * 3_600_000,
  releaseCap: 2_000,
  /** What changes inside thirty days (tweak 2026-09-14; the feed's stories were 0 to 1 days old, six of nine): a release in its first fourteen days, or dated ahead, is read again after a day and its buyer list after seven. */
  releaseNewMs: 14 * 24 * 3_600_000,
  releaseNewTtlMs: 24 * 3_600_000,
  collectorsNewTtlMs: 7 * 24 * 3_600_000,
  /** Collection summary cache, per fan id. */
  collectionTtlMs: 6 * 3_600_000,
  /** 003: walked stories per fan, by story date. */
  walkWindowMs: 30 * 24 * 3_600_000,
  walkCap: 5_000,
  /** 003: buyer lists per item. */
  collectorsIdsCap: 5_000,
  /** Was 10: a popular item cost up to ten calls; two pages (1 000 buyers) is enough for the followed-fans overlap on all but the biggest releases (tweak 2026-09-09). */
  collectorsPageCap: 2,
  collectorsPageSize: 500,
  collectorsTtlMs: 30 * 24 * 3_600_000,
  collectorsBudgetBytes: 20 * 1024 * 1024,
  /** 003: the seen record per fan. */
  seenCap: 20_000,
  /** 003: how many of Bandcamp's own cards Rebuild will load before it stops and says so. A judgment call. */
  renderCap: 800,
  /** 003: Bandcamp's loader is given this long to add a card before Rebuild moves on. */
  loadStallMs: 15_000,
  /** 003: the seen rule, in seconds of playback (ten until 2026-09-09; three since, the person's call). */
  seenAfterSeconds: 3,
  /** 009: the recommendations pass, the person's call (2026-09-10): five seconds, and the hour's last 200 stay for on-screen work. */
  recommendIntervalMs: 5_000,
  passReserve: 200,
  /** 009: a fan's page is asked again after thirty days; a private or moved answer waits ninety. */
  fanFreshMs: 30 * 24 * 3_600_000,
  fanNoDataMs: 90 * 24 * 3_600_000,
  /** A close fan (this many shared items or more) buys what the person may want next: their page is asked again after seven days (tweak 2026-09-14). */
  fanCloseShared: 3,
  fanCloseFreshMs: 7 * 24 * 3_600_000,
  /** 010 (2026-09-14): the band phase and the band store. One discography call per band, at most this many in any rolling 24 hours; 008's freshness rule (a day inside 90 days of a release, seven otherwise); the last twenty releases kept per band; one band call in four during the buyers phase. */
  bandDailyCap: 300,
  bandKeep: 20,
  bandCap: 2_000,
  bandBudgetBytes: 10 * 1024 * 1024,
  bandFreshActiveMs: 24 * 3_600_000,
  bandFreshQuietMs: 7 * 24 * 3_600_000,
  bandActiveWindowMs: 90 * 24 * 3_600_000,
  bandInterleave: 4,
  /** 009: the listen log's bounds. */
  listenCap: 5_000,
  listenMaxAgeMs: 180 * 24 * 3_600_000,
  /** 009: under this many fans the block calls its list early. */
  recommendEarlyFans: 100,
  /** 009: the graph's byte budget; over it whole fans go, fewest shared first, down to 80 percent. 012: five times the items per fan. */
  /** 013: a fan's collection read for sorting. A hundred per call; under 500 items it starts on its own, at most twenty fans an hour; a press asks at most 800 buyer lists; Bandpass's grid shows a hundred at a time; the copy is kept thirty days in its own byte budget. */
  fanCollPageSize: 100,
  fanCollAutoMax: 500,
  fanCollAutoFansPerHour: 20,
  fanCollBuyersPerPress: 800,
  fanCollShowStep: 100,
  fanCollTtlMs: 30 * 24 * 3_600_000,
  fanCollStoreBytes: 20 * 1024 * 1024,
  graphBudgetBytes: 100 * 1024 * 1024,
  /** 012: a fan page is a hundred items (the answer's limit, probed 2026-10-14); the person's own collection is read in such pages once a week. */
  fanPageCount: 100,
  ownFreshMs: 7 * 24 * 3_600_000,
  /** 009 AC-3a: the Exploration levels, each a combination of the pass's limits; nothing in the pass reads a literal. */
  recommendExplore: {
    // 012: `followed` is the follow ids kept per close fan (one call), no followed fan's page asked; `explore` the share of the cap
    // open to exploration fans, one page call in five while under it.
    light: { fanCap: 1_000, perItem: 5, followed: 0, close: Infinity, explore: 0 },
    normal: { fanCap: 5_000, perItem: 15, followed: 100, close: 3, explore: 0.2 },
    wide: { fanCap: 15_000, perItem: 30, followed: 100, close: 2, explore: 0.2 },
  },
} as const;
export type ExploreLevel = keyof typeof SCHEDULER.recommendExplore;
