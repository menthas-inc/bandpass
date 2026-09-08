// The one message in 001: the popup asks a tab's content script what it sees.
// Validated on both ends; the response carries no name, id or URL (BP-6).
import * as z from "zod/mini";

export const PAGE_STATE = "bandpass/page-state" as const;

export const PageStateRequest = z.strictObject({ type: z.literal(PAGE_STATE) });
export type PageStateRequest = z.infer<typeof PageStateRequest>;

export const PageState = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("feed"), stories: z.number().check(z.int(), z.minimum(0), z.maximum(100_000)), mounted: z.boolean() }),
  z.object({ kind: z.literal("feed-unreadable") }),
  z.object({ kind: z.literal("bandcamp") }),
]);
export type PageState = z.infer<typeof PageState>;
