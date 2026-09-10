// The model worker (009): spawned by the offscreen document for one Generate, given the snapshot
// over postMessage, answers progress and the result, and is terminated. Nothing here touches
// storage, the network or the DOM (AC-19); the maths is in model.ts.
import * as z from "zod/mini";
import { generate } from "./model";
import { GenerateSettingsSchema, SnapshotSchema, type GenerateSettings, type SnapshotMessage } from "../messages";

const In = z.object({ command: z.literal("generate"), snapshot: SnapshotSchema, settings: GenerateSettingsSchema, now: z.number(), seed: z.number() });

export interface ModelIn { command: "generate"; snapshot: SnapshotMessage; settings: GenerateSettings; now: number; seed: number }
export type ModelOut = { type: "progress"; done: number; of: number } | { type: "result"; result: ReturnType<typeof generate> };

self.onmessage = (e: MessageEvent<ModelIn>) => {
  const p = In.safeParse(e.data);
  if (!p.success) return;
  const m = p.data;
  const post = (o: ModelOut) => self.postMessage(o);
  post({ type: "progress", done: 0, of: 1 });
  const result = generate(m.snapshot, m.settings, { now: m.now, seed: m.seed });
  post({ type: "result", result });
};
