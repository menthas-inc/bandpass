// Keyboard shortcuts on any page where the player is (2026-09-09): one keydown listener
// in the capture phase, acting only while Bandpass has a current track (the digits always, 2026-11-11), never while the
// person types, and consuming the key only when it did something. The bindings are the
// person's (the options page); a held key repeats a seek but not the transport. < > seek 20 s and
// ` plays the playing album from its start (fixed keys); the digits seek to tenths of the track (2026-11-11).
import type { Current, PlayerCommand, PlayerView } from "../messages";
import { albumOf } from "./PlayerView";
import { ACTIONS, getShortcuts, onShortcutsChanged, type ShortcutAction, type Shortcuts } from "../storage/shortcuts";
import { describeKey } from "./keys";

export interface ShortcutsDeps {
  view(): PlayerView | null;
  command(c: PlayerCommand): void;
  /** Tests inject the bindings; the wirings let the listener read the store and follow it. */
  bindings?: () => Shortcuts;
  /** A single track's album once the page has loaded it, and a press inside it (the bar's own album drawer pair). */
  album?: (c: Current) => Current | null;
  playIn?: (trackId: number) => void;
}

const SEEK_SECONDS = 15;
/** < and >: matched on `key`, so Shift is part of them on a US layout and a layout with its own < key works too. */
const SCRUB: Record<string, number> = { "<": -20, ">": 20 };
/** The keys that carry < and >, Shift or not (the person pressed them bare, 2026-11-10): by place, so any layout's comma and period. */
const SCRUB_KEYS: Record<string, number> = { Comma: -20, Period: 20 };
const REPEATABLE: ReadonlySet<ShortcutAction> = new Set(["seekForward", "seekBack"]);

/** 019: our closed roots by host. A document listener sees a closed root's host, never the field inside; the root's own `activeElement` is readable to whoever holds it. */
const shadows = new WeakMap<Element, ShadowRoot>();
/** Registers a closed root of ours so a focused field or control inside it keeps its keys. */
export function ownShadow(host: Element, shadow: ShadowRoot): void { shadows.set(host, shadow); }
/** The event's first target, read into our own closed roots. */
function targetOf(e: Event): Element | null {
  let t = (typeof e.composedPath === "function" ? e.composedPath()[0] : e.target) as Element | null;
  for (let s = t instanceof Element ? shadows.get(t) : undefined; s?.activeElement; s = shadows.get(t!)) t = s.activeElement;
  return t;
}

function typing(e: Event): boolean {
  const t = targetOf(e);
  if (!t || !(t instanceof Element)) return false;
  const tag = t.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  // A focused slider (the bar's scrubber, the volume) takes its own arrows.
  if (t.getAttribute("role") === "slider") return true;
  return (t as HTMLElement).isContentEditable === true;
}

const PRESSABLE = new Set(["button", "checkbox", "radio", "switch", "tab", "option", "menuitem", "link"]);
const ROVING = new Set(["radio", "tab", "option", "menuitem"]);
/** 013 (live pass): a focused control keeps the keys it acts on: Space and Enter on anything pressable, the arrows inside a group
 *  that moves on them (a radio group, tabs, a list). Read through the shadow boundary, so Bandpass's own rows are covered too. */
function ownedByControl(e: KeyboardEvent): boolean {
  const t = targetOf(e);
  if (!t || !(t instanceof Element)) return false;
  const role = t.getAttribute("role") ?? (t.tagName === "BUTTON" ? "button" : t.tagName === "A" && t.hasAttribute("href") ? "link" : "");
  if ((e.key === " " || e.key === "Enter") && PRESSABLE.has(role)) return true;
  return /^Arrow/.test(e.key) && ROVING.has(role);
}

function commandFor(action: ShortcutAction, v: PlayerView): PlayerCommand | null {
  const clamp = (p: number) => Math.max(0, Math.min(v.duration || 0, p));
  switch (action) {
    case "toggle": return { command: v.playing ? "pause" : "resume" };
    case "nextTrack": return { command: "next" };
    case "prevTrack": return { command: "prev" };
    case "nextRelease": return { command: "runStep", delta: 1 };
    case "prevRelease": return { command: "runStep", delta: -1 };
    case "seekForward": return { command: "seek", position: clamp(v.position + SEEK_SECONDS) };
    case "seekBack": return { command: "seek", position: clamp(v.position - SEEK_SECONDS) };
  }
  return null;
}

export function startShortcuts(doc: Document, deps: ShortcutsDeps): () => void {
  let stored: Shortcuts | null = null;
  const bindings = () => deps.bindings?.() ?? stored;
  let unsubscribe: () => void = () => undefined;
  if (!deps.bindings) {
    void getShortcuts().then((s) => { stored = s; }).catch(() => undefined);
    try { unsubscribe = onShortcutsChanged((s) => { stored = s; }); } catch { /* no storage events */ }
  }
  const onKey = (e: KeyboardEvent) => {
    try {
      const b = bindings();
      if (!b || !b.enabled || e.isComposing || typing(e) || ownedByControl(e)) return;
      const consume = () => { e.preventDefault(); e.stopPropagation(); };
      const v = deps.view();
      // The digits are ours whenever they are on, playing or not: the fan page switches its grid tabs on 1 to 4 (2026-11-11).
      const key = describeKey(e);
      if (b.digitsSeek && key && /^[0-9]$/.test(key) && !ACTIONS.some((a) => b.keys[a] === key)) { consume(); if (v?.current && v.duration > 0) deps.command({ command: "seek", position: (v.duration * Number(key)) / 10 }); return; }
      if (!v?.current) return;
      const scrub = SCRUB[e.key] ?? SCRUB_KEYS[e.code];
      if (scrub !== undefined && !e.ctrlKey && !e.altKey && !e.metaKey) { consume(); deps.command({ command: "seek", position: Math.max(0, Math.min(v.duration || 0, v.position + scrub)) }); return; }
      // ` restarts the album: its first track with audio, the run carrying on from there (2026-11-11).
      if ((e.key === "`" || e.code === "Backquote") && !e.ctrlKey && !e.altKey && !e.metaKey) {
        // A single track (a wishlisted one) plays in its album, as a press in the album drawer does; not yet loaded, nothing.
        const a = albumOf(v.current, deps.album?.(v.current) ?? null);
        if (!a.known) { consume(); return; }
        const first = a.release.tracks.find((t) => t.streamable !== false);
        if (!first) return;
        consume(); if (e.repeat) return;
        if (a.own) deps.command({ command: "playTrack", trackId: first.trackId }); else deps.playIn?.(first.trackId);
        return;
      }
      if (!key) return;
      let cmd: PlayerCommand | null = null;
      const action = ACTIONS.find((a) => b.keys[a] === key);
      if (action) { if (e.repeat && !REPEATABLE.has(action)) { e.preventDefault(); return; } cmd = commandFor(action, v); }
      if (!cmd) return;
      consume();
      deps.command(cmd);
    } catch { /* never the page's problem */ }
  };
  doc.addEventListener("keydown", onKey, true);
  return () => { doc.removeEventListener("keydown", onKey, true); unsubscribe(); };
}
