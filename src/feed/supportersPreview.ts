// The page session's supporter thumbs per item, for a recommendation card's "supported by" row: the
// first six buyers' ids, slugs, image ids and names, as the host's own row shows them. Memory only,
// never stored (BP-6, 003 AC-12); the collectors store keeps ids alone.
export interface SupporterThumb { id: number; slug: string; imageId: number; name: string }
const CAP = 2_000;
const KEEP = 6;
let thumbs = new Map<string, SupporterThumb[]>();
const listeners = new Set<(key: string) => void>();

export function rememberThumbs(key: string, list: SupporterThumb[]): void {
  if (thumbs.size >= CAP && !thumbs.has(key)) thumbs = new Map(Array.from(thumbs).slice(Math.floor(CAP / 10)));
  thumbs.set(key, list.slice(0, KEEP));
  for (const cb of listeners) { try { cb(key); } catch { /* a listener's own error stays its own */ } }
}
export function thumbsOf(key: string): SupporterThumb[] | undefined { return thumbs.get(key); }
export function onThumbsChanged(cb: (key: string) => void): () => void { listeners.add(cb); return () => { listeners.delete(cb); }; }
export function resetThumbs(): void { thumbs = new Map(); listeners.clear(); }
