// The model worker (009): spawned by the offscreen document of a release build for one run (023: a Like this walk),
// given the snapshot over postMessage, answers the result, and is terminated. Nothing here touches
// storage, the network or the DOM (AC-19); the run is in modelRun.ts, the maths in model.ts.
import { runModel, type ModelOut } from "./modelRun";
import type { LikeSeed, SnapshotMessage } from "../messages";

export interface ModelIn { command: "like"; snapshot: SnapshotMessage; like: LikeSeed; now: number }
export type { ModelOut };

self.onmessage = (e: MessageEvent<ModelIn>) => { runModel(e.data, (o) => self.postMessage(o)); };
