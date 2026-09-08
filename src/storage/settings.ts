// The one setting 001 keeps: the switch. chrome.storage.local, never sync (BP-3).
import { browser } from "wxt/browser";
import * as z from "zod/mini";

export const SettingsSchema = z.object({ enabled: z.boolean() });
export type Settings = z.infer<typeof SettingsSchema>;

const KEY = "settings";
const DEFAULTS: Settings = { enabled: true };

function debug(message: string): void {
  if (import.meta.env.DEV) console.debug(`[bandpass] ${message}`);
}

export async function getSettings(): Promise<Settings> {
  try {
    const stored = await browser.storage.local.get(KEY);
    const parsed = SettingsSchema.safeParse(stored[KEY]);
    if (!parsed.success && stored[KEY] !== undefined) debug("settings malformed; using defaults");
    return parsed.success ? parsed.data : DEFAULTS;
  } catch (e) {
    debug(`settings unreadable; using defaults: ${(e as Error).message}`);
    return DEFAULTS;
  }
}

export async function setEnabled(enabled: boolean): Promise<void> {
  await browser.storage.local.set({ [KEY]: { enabled } satisfies Settings });
}

/** Fires with the new settings on every change to the key; returns the unsubscribe. */
export function onSettingsChanged(cb: (settings: Settings) => void): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area !== "local" || !(KEY in changes)) return;
    const parsed = SettingsSchema.safeParse(changes[KEY]?.newValue);
    cb(parsed.success ? parsed.data : DEFAULTS);
  };
  browser.storage.onChanged.addListener(listener);
  return () => { try { browser.storage.onChanged.removeListener(listener); } catch { /* context gone */ } };
}
