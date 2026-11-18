// The never-sync registry (009 AC-4). One list of `chrome.storage.local` key prefixes, bare keys and
// IndexedDB database names (as `idb:<name>`) that the account and sync spec (006) must never migrate:
// bulk copies of a feed and of other people's purchases stay on the device (BP-3). MIGRATES is 006's list: the
// person's own Bandpass data. Since 006 (BP-3 as amended 2026-11-17) the heard record is on it: marks by id, synced
// with the Bandpass server by src/sync/. `registry.test.ts` scans src/ and fails
// when a key is written that is in neither list.
export const NEVER_SYNC: readonly string[] = [
  // 003: walked stories, buyer lists per item, the seen record; 004: the player record.
  "walk:", "collectors:", "seen:", "player",
  // 008: the follow graph and other people's catalogues; the pass record shared with 009.
  "follows:", "band:", "followpass", "pass",
  // 009: the graph, its results, negatives, the pass cursor and the rate-limit events.
  "recommend:", "ratelimit", "idb:bandpass-graph", "diag:",
  // 011: the heard record's one-time seed flag, a fact about this device (the record itself syncs since 006).
  "heard:seeded:",
  // 006: the sync's own token and cursor, and the lists kept from the server (a cache of what its nightly built).
  "sync:", "idb:bandpass-server",
  // 012: the per-algorithm metrics' action log (wishlist and cart adds) and the wishlist's last sight; the research fetcher's switch.
  "metrics:", "research:",
  // 013: a fan's collection as read for sorting (another person's purchases), and the auto-read counter.
  "fancoll:",
  // Operational, never meaningful off this device: the scheduler, the session id, the cart memory, releases and the collection cache.
  "scheduler", "session", "cart", "release:", "collection:", "update:",
];

/** 006 migrates these: the person's own settings and choices. */
export const MIGRATES: readonly string[] = ["settings", "shortcuts", "volume", "selection:", "heard:", /* 006 slice D: Not for me, alone of `recommend:` */ "recommend:negatives:"];

/** Where a key is on both lists' prefixes, the longer, more specific entry decides (`heard:seeded:` over `heard:`, `recommend:negatives:` over `recommend:`). */
export function isNeverSynced(key: string): boolean {
  const longest = (list: readonly string[]) => list.filter((p) => (p.endsWith(":") ? key.startsWith(p) : key === p)).reduce((m, p) => Math.max(m, p.length), 0);
  const never = longest(NEVER_SYNC);
  return never > 0 && never >= longest(MIGRATES);   // a tie keeps the key on the device
}
