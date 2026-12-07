// Sort by your taste, the page's side (spec 026): what every surface that offers the order shares. The key an item is asked and
// looked up by, the ask over the worker's port (the worker asks the Bandpass server, never the page: AC-11), the one comparator,
// and the order's words. The scores are whole numbers 0 to 1000 from the worker's memory; nothing of them is stored on the device
// or drawn as text (AC-10).
import { browser } from "wxt/browser";
import { MARK_KEY, serverOrigin } from "../sync/client";
import type { SceneName, TasteWhy } from "../sync/lists";
import { MAX_REQUEST_KEYS, PORT_SCENES, PORT_TASTE } from "../worker/taste";

/** The key an item is scored by (AC-2): an album its own; a track that belongs to an album its album's, where the surface knows the album;
    a track sold on its own its own. shortcut: a track whose album the page does not name is asked as itself and, belonging to an album, has no
    score and sorts last; upgrade if the scored count on a real list shows it matters. */
export function tasteKey(i: { key: string; albumId?: number | null }): string {
  return i.key[0] === "t" && i.albumId && i.albumId > 0 ? `a${i.albumId}` : i.key;
}

/** A build with no server does not offer the order (States). */
export const tasteOffered = (): boolean => serverOrigin() !== null;

interface PortLike { postMessage(m: unknown): void; disconnect(): void; onMessage: { addListener(cb: (m: unknown) => void): void } }
export type TasteEnd = "done" | "cancelled" | TasteWhy;
const WAIT_MS = 20_000;

/**
 * The scores for a list's keys. `onScores` is called with every score so far each time a run lands, so a long list is sorted as its
 * answers arrive (AC-11); the promise says how it ended. Twenty seconds with no message is `away`, counted from the last message.
 * A message of a later night than the ones before it starts the scores again, so one sort never mixes two nights.
 */
export function loadTaste(keys: readonly string[], onScores: (scores: ReadonlyMap<string, number>) => void, o: AskOptions = {}): Promise<TasteEnd> {
  return ask("taste", keys, onScores, o);
}
type AskOptions = { connect?: () => PortLike; waitMs?: number; signal?: AbortSignal };

/** 033: where a list's keys sit in the fan's own scenes, over the same kind of port: a key's value is its cut node id, 0 for under none;
    `onMine` gets the fan's own scenes, said before the runs. */
export function loadScenes(keys: readonly string[], onCuts: (cuts: ReadonlyMap<string, number>) => void, onMine: (mine: SceneName[]) => void, o: AskOptions = {}): Promise<TasteEnd> {
  return ask("scenes", keys, onCuts, o, onMine);
}

function ask(kind: "taste" | "scenes", keys: readonly string[], onScores: (scores: ReadonlyMap<string, number>) => void, o: AskOptions, onMine?: (mine: SceneName[]) => void): Promise<TasteEnd> {
  const valueOk = (v: number) => Number.isInteger(v) && v >= 0 && (kind === "scenes" ? Number.isSafeInteger(v) : v <= 1_000);
  const want = [...new Set(keys)].filter((k) => MARK_KEY.test(k));
  if (!want.length) return Promise.resolve("done");
  return new Promise((resolve) => {
    let port: PortLike | null = null; let timer: ReturnType<typeof setTimeout> | null = null; let over = false;
    const asked = new Set(want); const scores = new Map<string, number>(); let night: number | null = null; let request = 0;
    const end = (how: TasteEnd) => { if (over) return; over = true; if (timer) clearTimeout(timer); try { port?.disconnect(); } catch { /* gone */ } resolve(how); };
    const wait = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => end("away"), o.waitMs ?? WAIT_MS); };
    const next = () => { const from = request * MAX_REQUEST_KEYS; request++; port!.postMessage({ type: kind, id: request, keys: want.slice(from, from + MAX_REQUEST_KEYS) }); wait(); };
    o.signal?.addEventListener("abort", () => end("cancelled"));
    if (o.signal?.aborted) { end("cancelled"); return; }
    try {
      port = (o.connect ?? (() => browser.runtime.connect({ name: kind === "scenes" ? PORT_SCENES : PORT_TASTE }) as unknown as PortLike))();
      port.onMessage.addListener((raw) => {
        if (over) return;
        const m = raw as { type?: unknown; id?: unknown; why?: unknown; scores?: unknown; builtAt?: unknown; done?: unknown; mine?: unknown } | null;
        if (m?.type !== kind || m.id !== request) return;
        if (Array.isArray(m.mine)) {
          const mine = m.mine.flatMap((x: unknown) => { const n = x as { id?: unknown; name?: unknown } | null; return n && Number.isSafeInteger(n.id) && (n.id as number) > 0 && typeof n.name === "string" && n.name.length > 0 && n.name.length <= 120 ? [{ id: n.id as number, name: n.name }] : []; });
          wait(); try { onMine?.(mine); } catch { /* the caller's own */ }
          return;
        }
        if (typeof m.why === "string") { end(m.why === "not-connected" || m.why === "none" || m.why === "too-many" ? m.why : "away"); return; }
        if (!Array.isArray(m.scores) || typeof m.builtAt !== "number") return;
        if (night !== null && night !== m.builtAt) scores.clear();
        night = m.builtAt;
        for (const pair of m.scores as unknown[]) {
          if (!Array.isArray(pair) || pair.length !== 2) continue;
          const [k, v] = pair as [unknown, unknown];
          if (typeof k === "string" && asked.has(k) && typeof v === "number" && valueOk(v)) scores.set(k, v);
        }
        wait();
        try { onScores(scores); } catch { /* the caller's own */ }
        if (m.done === true) { if (request * MAX_REQUEST_KEYS < want.length) next(); else end("done"); }
      });
      next();
    } catch { end("away"); }
  });
}

/** The one comparator (AC-2): scored items first, closest to the fan's taste first (`reversed`: furthest first); anything with no score after
    everything scored, in either direction, in the list's own order; ties keep the list's order. */
export function tasteOrder<T>(items: readonly T[], keyOf: (item: T) => string, scores: ReadonlyMap<string, number>, reversed: boolean): T[] {
  const dir = reversed ? -1 : 1;
  return items.map((item, i) => ({ item, i, v: scores.get(keyOf(item)) }))
    .sort((a, b) => (a.v === undefined || b.v === undefined ? (a.v === undefined ? 1 : 0) - (b.v === undefined ? 1 : 0) || a.i - b.i : dir * (b.v - a.v) || a.i - b.i))
    .map((x) => x.item);
}

/** The order's words, the same on every surface (AC-1, AC-3, AC-4, States). */
export const TASTE = {
  label: "Your taste",
  direction: (reversed: boolean): string => (reversed ? "Furthest from your taste first" : "Closest to your taste first"),
  /** For a receipt or an announcement. */
  by: (reversed: boolean): string => (reversed ? "furthest from your taste first" : "by your taste"),
  asking: "Sorting by your taste…",
  sorted: (scored: number, of: number): string => `Sorted by your taste, ${scored.toLocaleString()} of ${of.toLocaleString()} scored`,
  noneScored: "Nothing here has a score yet.",
  /** No answer, too many asks, the server busy: one sentence, with Try again. The night has built nothing for this fan yet, and not connected, each its own. */
  failed: (why: TasteWhy): string => (why === "none" ? "Your taste is built overnight. Nothing to sort by yet." : why === "not-connected" ? "Your taste needs the Bandpass server." : "Your taste: the server did not answer"),
  retry: "Try again",
} as const;
