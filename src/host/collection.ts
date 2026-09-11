// The fan's own collection: owned and wishlisted keys, the purchase time per owned key (009), and the fans they follow.
import * as z from "zod/mini";
import { bandcampFetch, type Result } from "./http";

const Id = z.number().check(z.int(), z.minimum(0), z.maximum(2 ** 53));

const Raw = z.object({
  fan_id: Id,
  collection_summary: z.object({
    tralbum_lookup: z.record(z.string(), z.object({ item_type: z.string(), item_id: Id, band_id: z.optional(z.nullable(Id)), purchased: z.nullable(z.optional(z.string())) })),
    follows: z.optional(z.nullable(z.object({ following: z.optional(z.nullable(z.record(z.string(), z.unknown()))) }))),
  }),
});

export interface Collection { fanId: number; owned: string[]; wishlisted: string[]; following: number[]; /** Unix ms per owned key when Bandcamp's date parses (009 AC-3, AC-9); a wished key never appears. */ purchasedAt: Record<string, number>; /** The band per key (009): kept with the buyer lists the pass fetches; absent on older cache entries. */ bandIds?: Record<string, number> }

export function parseCollection(raw: unknown): Result<Collection> {
  const p = Raw.safeParse(raw);
  if (!p.success) return { ok: false, failure: { kind: "shape" } };
  const owned: string[] = [];
  const wishlisted: string[] = [];
  const purchasedAt: Record<string, number> = {};
  const bandIds: Record<string, number> = {};
  for (const [key, v] of Object.entries(p.data.collection_summary.tralbum_lookup)) {
    if (!/^[at]\d+$/.test(key)) continue;
    if (typeof v.band_id === "number") bandIds[key] = v.band_id;
    if (!v.purchased) { wishlisted.push(key); continue; }
    owned.push(key);
    const t = Date.parse(v.purchased);
    if (Number.isFinite(t)) purchasedAt[key] = t;
  }
  const following = Object.keys(p.data.collection_summary.follows?.following ?? {}).filter((k) => /^\d+$/.test(k)).map(Number);
  return { ok: true, value: { fanId: p.data.fan_id, owned, wishlisted, following, purchasedAt, bandIds } };
}

export async function fetchCollection(): Promise<Result<Collection>> {
  const r = await bandcampFetch("/api/fan/2/collection_summary");
  return r.ok ? parseCollection(r.value) : r;
}
