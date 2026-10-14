// The enrichment controller (005 D3, AC-3): a treated wishlist/collection card
// asks the background queue for its release once it has dwelt in view for
// 400 ms; leaving before that cancels, leaving after drops the task and the
// card goes back to idle; at most `cap` asks per page session, after which a
// card reads "capped" and is never asked. A landing release (the cache's own
// change notification) flips a loading card to loaded. No storage here and no
// title is ever logged; every read goes through `deps`.
import type { GridCard } from "../host/fanpage";
import type { Release } from "../host/release";
import { taskKey, type Task } from "../scheduler/queue";

export interface CardTracks {
  /** The release's label as the cache has it, for "on <label>". */
  label?: string;
  tracks: Array<{ id: number; n: number; title: string; duration: number; price?: number; streamable?: false }>;
  trackCount?: number;
  price?: number;
  currency?: string;
  purchasable?: boolean;
  /** 011: the release is a preorder (the release call says so). */
  preorder?: true;
  setPrice?: boolean;
  status: "loading" | "loaded" | "capped" | "failed" | "idle";
}

export interface EnrichmentDeps {
  cards(): GridCard[];
  enqueue(task: Task): Promise<void>;
  /** Removes a queued (not running) task by its key; the scheduler's `remove`. */
  drop(key: string): Promise<void>;
  getRelease(key: string): Promise<(Release & { stale?: boolean }) | null>;
  onReleasesChanged(cb: () => void): () => void;
  featured(key: string): { trackId: number; title: string; num: number; duration: number } | undefined;
  onChange(): void;
  /** How long a card must stay visible before it is asked for. Default 400. */
  dwellMs?: number;
  /** Release calls per page session. Default 120. */
  cap?: number;
  now?: () => number;
  /** How long a task may sit "loading" with no landing and no explicit failure before it reads "failed". Default ten minutes. */
  failAfterMs?: number;
  /** False while background work is off: visible cards are remembered, not asked for; `rearm()` asks for them (review 2026-09-09). */
  askEnabled?(): boolean;
}

export interface EnrichmentHandle {
  observe(card: GridCard): void;
  unobserve(card: GridCard): void;
  stateFor(card: GridCard): CardTracks;
  /** Re-reads the cache for every observed card (also run on the cache's own change notification). */
  refresh(): void;
  /** Asks for the cards that were visible while asking was off. */
  rearm(): void;
  /** The scheduler's queue changed: a loading card whose task is gone (dropped by another tab, or run without a landing) asks again while on screen (2026-09-09). */
  queueChanged(queued: Set<string>): void;
  /** The caller learned a task failed by some other signal (never used by this module itself). */
  markFailed(key: string): void;
  stop(): void;
}

interface Entry {
  status: CardTracks["status"];
  release?: Release & { stale?: boolean };
  taskKey?: string;
  dwellTimer?: ReturnType<typeof setTimeout> | null;
  failTimer?: ReturnType<typeof setTimeout> | null;
}

export function startEnrichment(deps: EnrichmentDeps): EnrichmentHandle {
  const dwellMs = deps.dwellMs ?? 400;
  const cap = deps.cap ?? 120;
  const failAfterMs = deps.failAfterMs ?? 10 * 60_000;

  let stopped = false;
  /** Distinct releases asked for this page session: a card that left and came back does not spend the cap twice. */
  const askedKeys = new Set<string>();
  /** Cards that were visible while asking was off. */
  const waiting = new Set<string>();
  /** Cards on screen right now, by key. */
  const visible = new Set<string>();
  const entries = new Map<string, Entry>();
  const liToCard = new Map<Element, GridCard>();
  const keyToCard = new Map<string, GridCard>();

  const ensure = (key: string): Entry => {
    let e = entries.get(key);
    if (!e) { e = { status: "idle" }; entries.set(key, e); }
    return e;
  };
  const clearTimers = (e: Entry) => {
    if (e.dwellTimer) { clearTimeout(e.dwellTimer); e.dwellTimer = null; }
    if (e.failTimer) { clearTimeout(e.failTimer); e.failTimer = null; }
  };
  const setStatus = (key: string, status: CardTracks["status"]) => {
    if (stopped) return;
    ensure(key).status = status;
    deps.onChange();
  };

  /** Stale entries (an older projection) already refreshed once this page session. */
  const refreshed = new Set<string>();
  const checkCache = (card: GridCard) => {
    void deps.getRelease(card.key).then((rel) => {
      if (stopped || !rel) return;
      const e = ensure(card.key);
      // A stale entry (written by an older bundle or projection) is shown as it is and refreshed once in the background, at the background priority.
      if (rel.stale && !refreshed.has(card.key)) {
        refreshed.add(card.key);
        void deps.enqueue({ kind: "release", tralbumType: card.type, tralbumId: card.tralbumId, bandId: card.bandId, priority: 2 }).catch(() => undefined);
      }
      if (e.status === "loaded" && !(e.release?.stale && !rel.stale)) return;
      clearTimers(e);
      e.taskKey = undefined;
      e.release = rel;
      setStatus(card.key, "loaded");
    }).catch(() => undefined);
  };

  const onVisible = (card: GridCard) => {
    const key = card.key;
    visible.add(key);
    const e = ensure(key);
    if (e.status !== "idle") return;
    checkCache(card);
    if (e.dwellTimer) return;
    e.dwellTimer = setTimeout(() => {
      e.dwellTimer = null;
      if (stopped || e.status !== "idle") return;
      if (deps.askEnabled && !deps.askEnabled()) { waiting.add(key); return; }
      if (!askedKeys.has(key) && askedKeys.size >= cap) { setStatus(key, "capped"); return; }
      askedKeys.add(key);
      const tk = taskKey({ kind: "release", tralbumType: card.type, tralbumId: card.tralbumId });
      e.taskKey = tk;
      setStatus(key, "loading");
      e.failTimer = setTimeout(() => {
        e.failTimer = null;
        if (!stopped && e.status === "loading") setStatus(key, "failed");
      }, failAfterMs);
      void deps.enqueue({ kind: "release", tralbumType: card.type, tralbumId: card.tralbumId, bandId: card.bandId, priority: 1 }).catch(() => undefined);
    }, dwellMs);
  };

  const onLeave = (card: GridCard) => {
    const key = card.key;
    visible.delete(key);
    waiting.delete(key);
    const e = entries.get(key);
    if (!e) return;
    if (e.dwellTimer) { clearTimeout(e.dwellTimer); e.dwellTimer = null; return; }
    if (e.status === "loading") {
      clearTimers(e);
      const tk = e.taskKey;
      e.taskKey = undefined;
      setStatus(key, "idle");
      if (tk) void deps.drop(tk).catch(() => undefined);
    }
  };

  const io = typeof IntersectionObserver === "function"
    ? new IntersectionObserver((observed) => {
        for (const en of observed) {
          const card = liToCard.get(en.target);
          if (!card) continue;
          if (en.isIntersecting) onVisible(card);
          else onLeave(card);
        }
      })
    : null;

  const observe = (card: GridCard) => {
    liToCard.set(card.li, card);
    keyToCard.set(card.key, card);
    ensure(card.key);
    if (io) io.observe(card.li);
    else onVisible(card);
  };

  const unobserve = (card: GridCard) => {
    if (io) { try { io.unobserve(card.li); } catch { /* stale */ } }
    liToCard.delete(card.li);
    keyToCard.delete(card.key);
    onLeave(card);
  };

  const stateFor = (card: GridCard): CardTracks => {
    const e = entries.get(card.key);
    if (e?.status === "loaded" && e.release) {
      return {
        tracks: e.release.tracks.map((t) => ({ id: t.id, n: t.num, title: t.title, duration: t.duration, ...(t.price !== undefined ? { price: t.price } : {}), ...(t.streamable === false ? { streamable: false as const } : {}) })),
        trackCount: e.release.trackCount,
        ...(e.release.label ? { label: e.release.label } : {}),
        ...(e.release.price !== undefined ? { price: e.release.price } : {}),
        ...(e.release.currency !== undefined ? { currency: e.release.currency } : {}),
        ...(e.release.purchasable !== undefined ? { purchasable: e.release.purchasable } : {}),
        ...(e.release.setPrice !== undefined ? { setPrice: e.release.setPrice } : {}),
        ...(e.release.preorder ? { preorder: true as const } : {}),
        status: "loaded",
      };
    }
    const status = e?.status ?? "idle";
    const feat = deps.featured(card.key);
    const tracks = feat ? [{ id: feat.trackId, n: feat.num, title: feat.title, duration: feat.duration }] : [];
    return { tracks, status };
  };

  const refresh = () => {
    for (const [key, card] of keyToCard) {
      const e = entries.get(key);
      if (e?.status === "loaded" && !e.release?.stale) continue;
      checkCache(card);
    }
  };

  const markFailed = (key: string) => {
    const e = entries.get(key);
    if (!e) return;
    clearTimers(e);
    e.taskKey = undefined;
    setStatus(key, "failed");
  };

  const unsubReleases = deps.onReleasesChanged(() => refresh());

  const stop = () => {
    stopped = true;
    unsubReleases();
    if (io) io.disconnect();
    for (const e of entries.values()) clearTimers(e);
    entries.clear();
    liToCard.clear();
    keyToCard.clear();
  };

  return { observe, unobserve, stateFor, refresh,
    rearm: () => { for (const key of Array.from(waiting)) { waiting.delete(key); const card = keyToCard.get(key); if (card) onVisible(card); } },
    queueChanged: (queued) => {
      if (stopped) return;
      for (const [key, e] of entries) {
        if (e.status !== "loading" || !e.taskKey || queued.has(e.taskKey)) continue;
        const card = keyToCard.get(key);
        if (!card) continue;
        // The task is gone but nothing landed for it: back to idle, and asked again while the card is on screen (the dwell applies).
        void deps.getRelease(key).then((rel) => {
          if (stopped || rel) { if (rel) checkCache(card); return; }
          clearTimers(e); e.taskKey = undefined; setStatus(key, "idle");
          if (visible.has(key)) onVisible(card);
        }).catch(() => undefined);
      }
    }, markFailed, stop };
}
