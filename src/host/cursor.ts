// A leaf on purpose: the crawl's worker (ml/crawler/worker, spec 024) bundles the research mapping, and through `./fan` it
// would take in the whole fan adapter.
/** Bandcamp's paging cursor is `<unix seconds>:<item id>:<type>::`; with no page in hand the first ask uses the clock and no id (accepted live 2026-09-14: twenty items and more, see `research/fan/FAN_REFERENCE.md`). */
export const firstCursor = (nowMs: number): string => `${Math.floor(nowMs / 1000)}::a::`;
