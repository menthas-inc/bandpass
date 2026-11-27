// One model run, given the validated input and a way to post: the model worker calls this on its
// message, and the development build's offscreen document calls it inline (2026-09-14: the dev server's
// module worker took the extension process down; the release build keeps the worker, AC-19).
// 023: the one run left is Like this's walk; no list is built here.
import * as z from "zod/mini";
import { similar } from "./model";
import { LikeSeedSchema, SnapshotSchema } from "../messages";

const In = z.object({ command: z.literal("like"), snapshot: SnapshotSchema, like: LikeSeedSchema, now: z.number() });

export type ModelOut = ({ type: "likeResult" } & ReturnType<typeof similar>) | { type: "error"; reason: string };

/** The first issue's place, as a path and a code: never content (2026-09-15, a silent drop left Build on Cancel for good). */
export const issueReason = (issues: ReadonlyArray<{ path: PropertyKey[]; code: string }>): string => { const i = issues[0]; return i ? `${i.path.map(String).join(".") || "input"} ${i.code}`.slice(0, 200) : "invalid"; };

/** Validates the input, then posts the walk's result; an input in another shape posts an error with the failing path. */
export function runModel(input: unknown, post: (o: ModelOut) => void): void {
  const p = In.safeParse(input);
  if (!p.success) { post({ type: "error", reason: `snapshot: ${issueReason(p.error.issues)}` }); return; }
  post({ type: "likeResult", ...similar(p.data.snapshot, p.data.like) });
}
