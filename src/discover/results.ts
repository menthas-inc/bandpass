// The results index (007 B2): what the discover page's own results call knows about the
// cards on screen, asked for the same way the page asks, one page of sixty at a time, one
// call in flight, never the same page twice for one state. Memory only, for the page's life.
import { fetchDiscoverPage, stateKey, type DiscoverItem, type DiscoverQuery } from "../host/discover";
import type { Result } from "../host/http";

export interface ResultsIndexDeps {
  fetch?(query: DiscoverQuery, cursor: string): Promise<Result<{ items: DiscoverItem[]; cursor: string | null; count: number }>>;
  onChange(): void;
}
export interface ResultsIndex {
  /** The grid shows `cardCount` cards for `query`: fetch what the index lacks, page by page. */
  syncTo(query: DiscoverQuery, cardCount: number): Promise<void>;
  get(itemId: number): DiscoverItem | undefined;
  size(): number;
  /** The last call's outcome for this state: null before any, "ok", or the failure kind. */
  status(): "idle" | "ok" | "failed";
  stop(): void;
}

function debug(message: string): void { if (import.meta.env.DEV) console.debug(`[bandpass] discover results: ${message}`); }

export function createResultsIndex(deps: ResultsIndexDeps): ResultsIndex {
  const fetch = deps.fetch ?? ((q: DiscoverQuery, c: string) => fetchDiscoverPage(q, c));
  let key = "";
  let items = new Map<number, DiscoverItem>();
  let cursor: string | null = "*";
  let inFlight: Promise<void> | null = null;
  let stopped = false;
  let status: "idle" | "ok" | "failed" = "idle";
  /** The ask (state and card count) the last failure answered, so the same ask is not retried by itself. */
  let failedAsk: string | null = null;

  const reset = (k: string) => { key = k; items = new Map(); cursor = "*"; status = "idle"; failedAsk = null; };

  const syncTo = async (query: DiscoverQuery, cardCount: number): Promise<void> => {
    if (stopped) return;
    const k = stateKey(query);
    if (k !== key) reset(k);
    if (inFlight) { await inFlight; if (stopped || k !== key) return; }
    const ask = `${k}#${cardCount}`;
    if (failedAsk === ask) return;
    while (!stopped && cursor && items.size < cardCount) {
      const at = cursor;
      inFlight = (async () => {
        const r = await fetch(query, at).catch(() => ({ ok: false as const, failure: { kind: "network" as const } }));
        if (stopped || k !== key) return;
        if (!r.ok) { status = "failed"; failedAsk = ask; cursor = at === "*" ? "*" : null; debug(`page failed (${r.failure.kind})`); return; }
        for (const it of r.value.items) items.set(it.itemId, it);
        cursor = r.value.cursor && r.value.items.length > 0 && r.value.cursor !== at ? r.value.cursor : null;
        status = "ok";
        debug(`page landed: ${r.value.items.length} items, ${items.size} known`);
        try { deps.onChange(); } catch { /* theirs */ }
      })();
      await inFlight;
      inFlight = null;
      if (status === "failed") return;
    }
  };

  return {
    syncTo,
    get: (id) => items.get(id),
    size: () => items.size,
    status: () => status,
    stop: () => { stopped = true; },
  };
}
