// The settings 001 and 002 keep: the switch and the background switch; 009 adds its two switches and the Exploration level.
// chrome.storage.local, never sync (BP-3). Missing fields read as their defaults.
import { browser } from "wxt/browser";
import * as z from "zod/mini";

export const EXPLORE_LEVELS = ["light", "normal", "wide"] as const;
export type ExploreLevel = (typeof EXPLORE_LEVELS)[number];
export const SettingsSchema = z.object({ enabled: z.boolean(), background: z.boolean(), recommendCollect: z.boolean(), recommendShow: z.boolean(), recommendExplore: z.enum(EXPLORE_LEVELS) });
export type Settings = z.infer<typeof SettingsSchema>;

const KEY = "settings";
const DEFAULTS: Settings = { enabled: true, background: true, recommendCollect: false, recommendShow: false, recommendExplore: "normal" };

function debug(message: string): void {
  if (import.meta.env.DEV) console.debug(`[bandpass] ${message}`);
}

function coerce(raw: unknown): Settings {
  if (!raw || typeof raw !== "object") return DEFAULTS;
  const r = raw as Record<string, unknown>;
  return {
    enabled: typeof r.enabled === "boolean" ? r.enabled : DEFAULTS.enabled,
    background: typeof r.background === "boolean" ? r.background : DEFAULTS.background,
    recommendCollect: typeof r.recommendCollect === "boolean" ? r.recommendCollect : DEFAULTS.recommendCollect,
    recommendShow: typeof r.recommendShow === "boolean" ? r.recommendShow : DEFAULTS.recommendShow,
    recommendExplore: (EXPLORE_LEVELS as readonly string[]).includes(r.recommendExplore as string) ? (r.recommendExplore as ExploreLevel) : DEFAULTS.recommendExplore,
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
/** 009: the two switches and the Exploration level, any subset. */
export const setRecommend = (p: { collect?: boolean; show?: boolean; explore?: ExploreLevel }) =>
  patch({ ...(p.collect !== undefined ? { recommendCollect: p.collect } : {}), ...(p.show !== undefined ? { recommendShow: p.show } : {}), ...(p.explore !== undefined ? { recommendExplore: p.explore } : {}) });

/** Fires with the new settings on every change to the key; returns the unsubscribe. */
export function onSettingsChanged(cb: (settings: Settings) => void): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area !== "local" || !(KEY in changes)) return;
    cb(coerce(changes[KEY]?.newValue));
  };
  browser.storage.onChanged.addListener(listener);
  return () => { try { browser.storage.onChanged.removeListener(listener); } catch { /* context gone */ } };
}
