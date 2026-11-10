// One Generate run, given the validated input and a way to post: the model worker calls this on its
// message, and the development build's offscreen document calls it inline (2026-09-14: the dev server's
// module worker took the extension process down; the release build keeps the worker, AC-19).
import * as z from "zod/mini";
import { generate, similar } from "./model";
import { GenerateSettingsSchema, LikeSeedSchema, SnapshotSchema } from "../messages";

const In = z.discriminatedUnion("command", [
  z.object({ command: z.literal("generate"), snapshot: SnapshotSchema, settings: GenerateSettingsSchema, now: z.number(), seed: z.number() }),
  /** 019 */
  z.object({ command: z.literal("like"), snapshot: SnapshotSchema, like: LikeSeedSchema, now: z.number() }),
]);

export type ModelOut = { type: "progress"; done: number; of: number } | { type: "result"; result: ReturnType<typeof generate> } | ({ type: "likeResult" } & ReturnType<typeof similar>) | { type: "error"; reason: string };

/** The first issue's place, as a path and a code: never content (2026-09-15, a silent drop left Build on Cancel for good). */
export const issueReason = (issues: ReadonlyArray<{ path: PropertyKey[]; code: string }>): string => { const i = issues[0]; return i ? `${i.path.map(String).join(".") || "input"} ${i.code}`.slice(0, 200) : "invalid"; };

/** Validates the input, posts one progress mark, then the result; an input in another shape posts an error with the failing path. */
export function runModel(input: unknown, post: (o: ModelOut) => void): void {
  const p = In.safeParse(input);
  if (!p.success) { post({ type: "error", reason: `snapshot: ${issueReason(p.error.issues)}` }); return; }
  const m = p.data;
  if (m.command === "like") { post({ type: "likeResult", ...similar(m.snapshot, m.like) }); return; }
  post({ type: "progress", done: 0, of: 1 });
  post({ type: "result", result: generate(m.snapshot, m.settings, { now: m.now, seed: m.seed }) });
}
