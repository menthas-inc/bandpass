// Player adapter: the only code that knows how Bandcamp's own feed player shows
// what is playing (BP-4). It watches, never steers: passive listeners, no
// preventDefault, nothing written to the page (BP-1). Fixture: __fixtures__/player.html.
import { SCHEDULER } from "../scheduler/config";

const AUDIO = "body > audio";
/** Bandcamp's own audio elements on a page: direct children of body, none inside another extension's container. */
export function hostAudios(doc: Document): HTMLMediaElement[] {
  return Array.from(doc.querySelectorAll<HTMLMediaElement>(AUDIO)).filter((el) => !el.closest("[class^='bes-'], [class*=' bes-']"));
}
// Bandcamp marks the story whose track is loaded with `track_play_hilite` and adds
// `playing` while it plays (fan_dash.js). The key is the story's own attribute.
const PLAYING = "li.story > .story-innards.track_play_hilite.playing";

export interface PlaybackOptions {
  threshold?: number;
  /** Bandcamp's audio began playing (004 AC-3: Bandpass pauses itself). */
  onStart?: () => void;
  /** When false, playback is watched but nothing is marked seen (Bandpass owns play, 004 AC-15). */
  seenEnabled?: () => boolean;
  /** Which key is playing, read on every tick; default the feed's playing story (011: a release's own page names its track). */
  resolve?: () => string | null;
}

/**
 * Calls `onPlayed(storyKey, seconds)` once per story once its track has played for
 * `threshold` cumulative seconds. Cumulative: a seek does not reset the count, a
 * source change does. The playing story is re-resolved on every tick so a swap
 * mid-track starts the count over for the new story.
 */
export function observePlayback(doc: Document, onPlayed: (storyKey: string, seconds: number) => void, opts: PlaybackOptions = {}): () => void {
  const threshold = opts.threshold ?? SCHEDULER.seenAfterSeconds;
  let key: string | null = null;
  let last: number | null = null;
  let played = 0;
  const reported = new Set<string>();
  const options: AddEventListenerOptions = { passive: true };

  const playingKey = (): string | null => {
    const innards = doc.querySelector(PLAYING);
    const li = innards?.parentElement;
    const k = li?.getAttribute("data-story-tralbum-key");
    return k && /^[at]\d{1,16}$/.test(k) ? k : null;
  };
  const reset = () => { key = null; last = null; played = 0; };
  const onTime = (e: Event) => {
    try {
      const el = e.currentTarget as HTMLMediaElement | null;
      if (!el) return;
      const now = Number(el.currentTime);
      const k = (opts.resolve ?? playingKey)();
      if (k !== key) { key = k; last = Number.isFinite(now) ? now : null; played = 0; return; }
      if (!k || last === null || !Number.isFinite(now)) { last = Number.isFinite(now) ? now : null; return; }
      const delta = now - last;
      last = now;
      // A seek jumps further than playback can between ticks (even throttled in a background
      // tab, which spaces them by seconds, not tens of seconds); count only forward motion.
      if (delta > 0 && delta < 30) played += delta;
      if (played >= threshold && !reported.has(k) && (opts.seenEnabled?.() ?? true)) { reported.add(k); onPlayed(k, Math.round(played)); }
    } catch { /* never reaches the page */ }
  };
  const onSource = () => reset();
  const onPlayEvent = () => { try { opts.onStart?.(); } catch { /* ours */ } };

  // Bandcamp's pages carry one or two audio elements as direct children of body (the feed
  // one, album pages two); another extension's player sits inside its own container. Every
  // Bandcamp one is watched; the playing story is resolved by class, never by element.
  const bound = new Set<HTMLMediaElement>();
  const listen = (el: HTMLMediaElement) => {
    if (bound.has(el)) return;
    bound.add(el);
    el.addEventListener("timeupdate", onTime, options);
    el.addEventListener("loadstart", onSource, options);
    el.addEventListener("emptied", onSource, options);
    el.addEventListener("play", onPlayEvent, options);
  };
  const unlisten = (el: HTMLMediaElement) => {
    bound.delete(el);
    el.removeEventListener("timeupdate", onTime);
    el.removeEventListener("loadstart", onSource);
    el.removeEventListener("emptied", onSource);
    el.removeEventListener("play", onPlayEvent);
  };
  const sync = () => {
    const now = new Set(hostAudios(doc));
    for (const el of Array.from(bound)) if (!now.has(el)) unlisten(el);
    for (const el of now) listen(el);
    if (!bound.size) reset();
  };

  let observer: MutationObserver | null = null;
  try {
    sync();
    // Bandcamp can replace its audio element; the body's direct children are all we watch.
    observer = new MutationObserver(sync);
    observer.observe(doc.body, { childList: true });
  } catch { /* nothing bound; nothing to do */ }

  return () => { try { observer?.disconnect(); for (const el of Array.from(bound)) unlisten(el); } catch { /* gone */ } };
}
