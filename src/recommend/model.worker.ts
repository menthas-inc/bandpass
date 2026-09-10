// The model worker (009): spawned by the offscreen document for one Generate, given the snapshot
// over postMessage, answers progress and the result, and is terminated. Nothing here touches
// storage, the network or the DOM (AC-19); the maths is in model.ts.
import { generate } from "./model";
import type { GenerateSettings, SnapshotMessage } from "../messages";

export interface ModelIn { command: "generate"; snapshot: SnapshotMessage; settings: GenerateSettings; now: number; seed: number }
export type ModelOut = { type: "progress"; done: number; of: number } | { type: "result"; result: ReturnType<typeof generate> };

self.onmessage = (e: MessageEvent<ModelIn>) => {
  const m = e.data;
  if (!m || m.command !== "generate") return;
  const post = (o: ModelOut) => self.postMessage(o);
  post({ type: "progress", done: 0, of: 1 });
  const result = generate(m.snapshot, m.settings, { now: m.now, seed: m.seed });
  post({ type: "result", result });
};
