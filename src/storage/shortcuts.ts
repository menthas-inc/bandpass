// The keyboard shortcuts (2026-09-09): a master switch, one key per action, and the
// digits row. chrome.storage.local, never sync (BP-3). Missing or malformed fields read
// as their defaults, key by key, so a settings page that wrote one field leaves the rest.
import { browser } from "wxt/browser";

export const ACTIONS = ["toggle", "nextTrack", "prevTrack", "nextRelease", "prevRelease", "seekForward", "seekBack"] as const;
export type ShortcutAction = (typeof ACTIONS)[number];
/** `digitsSeek` is the digits switch; the name is kept for stored settings, the digits seek to tenths of the track (back from album tracks, 2026-11-11). */
export interface Shortcuts { enabled: boolean; digitsSeek: boolean; keys: Record<ShortcutAction, string> }

export const DEFAULT_SHORTCUTS: Shortcuts = {
  enabled: true,
  digitsSeek: true,
  keys: { toggle: "Space", nextTrack: "ArrowRight", prevTrack: "ArrowLeft", nextRelease: "ArrowDown", prevRelease: "ArrowUp", seekForward: "Shift+ArrowRight", seekBack: "Shift+ArrowLeft" },
};

const KEY = "shortcuts";
/** What `describeKey` produces: optional modifiers, then one key name. Anything else is refused. */
const BINDING = /^((Ctrl|Alt|Shift|Meta)\+){0,4}[A-Za-z0-9]{1,20}$/;

function coerce(raw: unknown): Shortcuts {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const keysRaw = r.keys && typeof r.keys === "object" ? (r.keys as Record<string, unknown>) : {};
  const keys = {} as Record<ShortcutAction, string>;
  for (const a of ACTIONS) { const v = keysRaw[a]; keys[a] = typeof v === "string" && BINDING.test(v) ? v : DEFAULT_SHORTCUTS.keys[a]; }
  return {
    enabled: typeof r.enabled === "boolean" ? r.enabled : DEFAULT_SHORTCUTS.enabled,
    digitsSeek: typeof r.digitsSeek === "boolean" ? r.digitsSeek : DEFAULT_SHORTCUTS.digitsSeek,
    keys,
  };
}

export async function getShortcuts(): Promise<Shortcuts> {
  try { return coerce((await browser.storage.local.get(KEY))[KEY]); } catch { return DEFAULT_SHORTCUTS; }
}

export interface ShortcutsPatch { enabled?: boolean; digitsSeek?: boolean; keys?: Partial<Record<ShortcutAction, string>> }

export async function setShortcuts(p: ShortcutsPatch): Promise<void> {
  const current = await getShortcuts();
  const next: Shortcuts = { ...current, ...(p.enabled !== undefined ? { enabled: p.enabled } : {}), ...(p.digitsSeek !== undefined ? { digitsSeek: p.digitsSeek } : {}), keys: { ...current.keys, ...(p.keys ?? {}) } };
  await browser.storage.local.set({ [KEY]: coerce(next) });
}

export const resetShortcuts = () => browser.storage.local.set({ [KEY]: DEFAULT_SHORTCUTS });

/** Fires with the new shortcuts on every change to the key; returns the unsubscribe. */
export function onShortcutsChanged(cb: (s: Shortcuts) => void): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area !== "local" || !(KEY in changes)) return;
    cb(coerce(changes[KEY]?.newValue));
  };
  browser.storage.onChanged.addListener(listener);
  return () => { try { browser.storage.onChanged.removeListener(listener); } catch { /* context gone */ } };
}
