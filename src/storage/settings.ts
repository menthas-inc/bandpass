// The settings 001 and 002 keep: the switch and the background switch; 009 adds its switch (027: the Exploration level left with the collection pass; a stored one is dropped on the next write).
// chrome.storage.local, never sync (BP-3). Missing fields read as their defaults.
import { browser } from "wxt/browser";
import * as z from "zod/mini";

/** 009: one switch, `recommend` (the person's call, 2026-09-10; the two earlier switches read as one). */
/** `buyAtMinimum` (2026-09-14): on, every cart add posts the minimum; off, a price picker opens beside the control first. */
export const SettingsSchema = z.object({ enabled: z.boolean(), background: z.boolean(), recommend: z.boolean(), buyAtMinimum: z.boolean() });
export type Settings = z.infer<typeof SettingsSchema>;

const KEY = "settings";
const DEFAULTS: Settings = { enabled: true, background: true, recommend: false, buyAtMinimum: true };

function debug(message: string): void {
  if (import.meta.env.DEV) console.debug(`[bandpass] ${message}`);
}

function coerce(raw: unknown): Settings {
  if (!raw || typeof raw !== "object") return DEFAULTS;
  const r = raw as Record<string, unknown>;
  return {
    enabled: typeof r.enabled === "boolean" ? r.enabled : DEFAULTS.enabled,
    background: typeof r.background === "boolean" ? r.background : DEFAULTS.background,
    recommend: typeof r.recommend === "boolean" ? r.recommend : (r.recommendCollect === true || r.recommendShow === true),
    buyAtMinimum: typeof r.buyAtMinimum === "boolean" ? r.buyAtMinimum : DEFAULTS.buyAtMinimum,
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

// Patches queue behind one another so two switches pressed in one tick both land (009: the popup's two rows).
let chain: Promise<void> = Promise.resolve();
function patch(p: Partial<Settings>): Promise<void> {
  const step = async () => { const current = await getSettings(); await browser.storage.local.set({ [KEY]: { ...current, ...p } satisfies Settings }); };
  chain = chain.then(step, step);
  return chain;
}

export const setEnabled = (enabled: boolean) => patch({ enabled });
export const setBackground = (background: boolean) => patch({ background });
export const setBuyAtMinimum = (buyAtMinimum: boolean) => patch({ buyAtMinimum });
/** 009: the Recommendations switch. */
export const setRecommend = (p: { on: boolean }) => patch({ recommend: p.on });

/** Fires with the new settings on every change to the key; returns the unsubscribe. */
export function onSettingsChanged(cb: (settings: Settings) => void): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area !== "local" || !(KEY in changes)) return;
    cb(coerce(changes[KEY]?.newValue));
  };
  browser.storage.onChanged.addListener(listener);
  return () => { try { browser.storage.onChanged.removeListener(listener); } catch { /* context gone */ } };
}
