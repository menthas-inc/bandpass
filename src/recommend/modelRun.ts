// One Generate run, given the validated input and a way to post: the model worker calls this on its
// message, and the development build's offscreen document calls it inline (2026-09-14: the dev server's
// module worker took the extension process down; the release build keeps the worker, AC-19).
import * as z from "zod/mini";
import { generate } from "./model";
import { GenerateSettingsSchema, SnapshotSchema } from "../messages";

const In = z.object({ command: z.literal("generate"), snapshot: SnapshotSchema, settings: GenerateSettingsSchema, now: z.number(), seed: z.number() });

export type ModelOut = { type: "progress"; done: number; of: number } | { type: "result"; result: ReturnType<typeof generate> };

/** Validates the input, posts one progress mark, then the result; posts nothing for an input in another shape. */
export function runModel(input: unknown, post: (o: ModelOut) => void): void {
  const p = In.safeParse(input);
  if (!p.success) return;
  const m = p.data;
  post({ type: "progress", done: 0, of: 1 });
  post({ type: "result", result: generate(m.snapshot, m.settings, { now: m.now, seed: m.seed }) });
}
