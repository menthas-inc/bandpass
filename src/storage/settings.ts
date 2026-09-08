// The settings 001 and 002 keep: the switch and the background switch.
// chrome.storage.local, never sync (BP-3). Missing fields read as their defaults.
import { browser } from "wxt/browser";
import * as z from "zod/mini";

export const SettingsSchema = z.object({ enabled: z.boolean(), background: z.boolean() });
export type Settings = z.infer<typeof SettingsSchema>;

const KEY = "settings";
const DEFAULTS: Settings = { enabled: true, background: true };

function debug(message: string): void {
  if (import.meta.env.DEV) console.debug(`[bandpass] ${message}`);
}

function coerce(raw: unknown): Settings {
  if (!raw || typeof raw !== "object") return DEFAULTS;
  const r = raw as Record<string, unknown>;
  return {
    enabled: typeof r.enabled === "boolean" ? r.enabled : DEFAULTS.enabled,
    background: typeof r.background === "boolean" ? r.background : DEFAULTS.background,
  };
}

export async function getSettings(): Promise<Settings> {
  try {
    const stored = await browser.storage.local.get(KEY);
    if (stored[KEY] !== undefined && !SettingsSchema.safeParse(stored[KEY]).success) debug("settings partial or malformed; defaults fill the gaps");
    return coerce(stored[KEY]);
  } catch (e) {
    debug(`settings unreadable; using defaults: ${(e as Error).name}`);
    return DEFAULTS;
  }
}

async function patch(p: Partial<Settings>): Promise<void> {
  const current = await getSettings();
  await browser.storage.local.set({ [KEY]: { ...current, ...p } satisfies Settings });
}

export const setEnabled = (enabled: boolean) => patch({ enabled });
export const setBackground = (background: boolean) => patch({ background });

/** Fires with the new settings on every change to the key; returns the unsubscribe. */
export function onSettingsChanged(cb: (settings: Settings) => void): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area !== "local" || !(KEY in changes)) return;
    cb(coerce(changes[KEY]?.newValue));
  };
  browser.storage.onChanged.addListener(listener);
  return () => { try { browser.storage.onChanged.removeListener(listener); } catch { /* context gone */ } };
}
