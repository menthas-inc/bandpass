// The collection tab's order, direction and filters (013 AC-10), per logged-in fan. Under the
// `selection:` prefix, so it migrates with the feed's selection when sync exists (the person's
// own setting, BP-7). A malformed record reads as the default.
import * as z from "zod/mini";
import { browser } from "wxt/browser";
import { DEFAULT_COLL_SELECTION, type CollSelection } from "./rank";

const key = (viewerId: number) => `selection:collection:${viewerId}`;
const Schema = z.object({
  order: z.union([z.literal("purchase"), z.literal("supporters"), z.literal("following"), z.literal("random"), /** 016 */ z.literal("scenes")]),
  reversed: z.boolean(),
  seed: z.optional(z.number().check(z.int(), z.minimum(0))),
  filters: z.object({ notOwned: z.boolean(), purchasable: z.boolean(), albumsOnly: z.boolean(), unheard: z.boolean(), following: z.boolean() }),
});
const parse = (raw: unknown): CollSelection => { const p = Schema.safeParse(raw); return p.success ? p.data : DEFAULT_COLL_SELECTION; };

export async function getCollSelection(viewerId: number): Promise<CollSelection> {
  try { return parse((await browser.storage.local.get(key(viewerId)))[key(viewerId)]); } catch { return DEFAULT_COLL_SELECTION; }
}
export async function setCollSelection(viewerId: number, s: CollSelection): Promise<void> {
  try { await browser.storage.local.set({ [key(viewerId)]: s }); } catch { /* kept for this page only */ }
}
export function onCollSelectionChanged(viewerId: number, cb: (s: CollSelection) => void): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area !== "local" || !(key(viewerId) in changes)) return;
    cb(parse(changes[key(viewerId)]?.newValue));
  };
  try { browser.storage.onChanged.addListener(listener); } catch { return () => undefined; }
  return () => { try { browser.storage.onChanged.removeListener(listener); } catch { /* gone */ } };
}
