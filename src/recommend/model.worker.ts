// The model worker (009): spawned by the offscreen document of a release build for one Generate, given the
// snapshot over postMessage, answers progress and the result, and is terminated. Nothing here touches
// storage, the network or the DOM (AC-19); the run is in modelRun.ts, the maths in model.ts.
import { runModel, type ModelOut } from "./modelRun";
import type { GenerateSettings, SnapshotMessage } from "../messages";

export interface ModelIn { command: "generate"; snapshot: SnapshotMessage; settings: GenerateSettings; now: number; seed: number }
export type { ModelOut };

self.onmessage = (e: MessageEvent<ModelIn>) => { runModel(e.data, (o) => self.postMessage(o)); };
