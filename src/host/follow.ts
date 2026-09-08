// Follow and unfollow an artist through Bandcamp's own call (`POST /fan_follow_band_cb`,
// answer `{ok, is_following}`, research/feed/FEED_REFERENCE.md), with the page's crumb
// protocol from crumb.ts. Fixture: src/host/__fixtures__/follow-band.json.
import * as z from "zod/mini";
import { CrumbAnswer, crumbPost, validIds } from "./crumb";
import type { Result } from "./http";

const Answer = z.extend(CrumbAnswer, { is_following: z.optional(z.nullable(z.boolean())) });

export interface FollowTarget { fanId: number; bandId: number }

/** Resolves to the artist's new followed state as Bandcamp reports it (the request's own intent when it says nothing). */
export async function setFollowing(target: FollowTarget, on: boolean, doc: Document | null = typeof document !== "undefined" ? document : null): Promise<Result<boolean>> {
  if (!validIds(target.fanId, target.bandId)) return { ok: false, failure: { kind: "shape" } };
  const base: Record<string, string> = { fan_id: String(target.fanId), band_id: String(target.bandId), action: on ? "follow" : "unfollow" };
  const r = await crumbPost("/fan_follow_band_cb", base, Answer, doc);
  if (!r.ok) return r;
  return { ok: true, value: typeof r.value.is_following === "boolean" ? r.value.is_following : on };
}
