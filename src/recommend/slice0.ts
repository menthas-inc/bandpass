// Slice 0 (009 AC-20): the Fans like you order on the feed from what 003 already stores. The
// snapshot is the person's collection plus every buyer list; no fan pages, no request.
import { collection } from "../feed/collectionCache";
import { allCollectors } from "../feed/collectorsStore";
import { rankStories, type Snapshot } from "./model";

export interface SimilarResult { order: string[]; reasons: Map<string, { neighbours: number; shared: number }>; score: { heldOut: number; recovered: number; k: number } | null }

/** The stored graph without fan pages: the person's items and 003's buyer lists. */
export async function buyersSnapshot(fanId: number): Promise<Snapshot | null> {
  const c = await collection(fanId).catch(() => null);
  if (!c) return null;
  const buyers: Record<string, number[]> = {};
  for (const [k, v] of await allCollectors()) buyers[k] = v.fanIds;
  return { fanId, owned: c.owned, purchasedAt: c.purchasedAt ?? {}, wished: c.wishlisted, followed: c.following, negatives: { items: [], fans: [] }, buyers, fans: [], items: {} };
}

export async function similarStories(keys: string[], fanId: number, now: number): Promise<SimilarResult> {
  const s = await buyersSnapshot(fanId);
  if (!s) return { order: [], reasons: new Map(), score: null };
  const r = rankStories(keys, s);
  // 012: the walk's held-out score is gone with the walk as a source; the learned score lives in the recommendations result.
  void now;
  return { order: r.order.filter((k) => r.reasons.has(k)), reasons: r.reasons, score: null };
}
