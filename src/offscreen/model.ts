// The offscreen document's side of the model worker (009 AC-19): one Worker per Generate, spawned
// from the bundle by extension URL, its messages validated before they are relayed to the worker
// port, terminated on result, error or cancel. The audio messages pass through untouched.
import * as z from "zod/mini";
import { GenerateResultSchema, OffscreenToWorker, WorkerToOffscreen } from "../messages";

export interface WorkerLike { onmessage: ((e: MessageEvent) => void) | null; onerror: ((e: ErrorEvent) => void) | null; postMessage(m: unknown): void; terminate(): void }
export type WorkerFactory = () => WorkerLike;
interface PortOut { postMessage(m: unknown): void }

const Out = z.discriminatedUnion("type", [
  z.object({ type: z.literal("progress"), done: z.number().check(z.int(), z.minimum(0)), of: z.number().check(z.int(), z.minimum(0)) }),
  z.object({ type: z.literal("result"), result: GenerateResultSchema }),
]);

const defaultFactory: WorkerFactory = () => new Worker(new URL("../recommend/model.worker.ts", import.meta.url), { type: "module" }) as unknown as WorkerLike;

export function startModelRelay(port: PortOut, factory: WorkerFactory = defaultFactory): { handle(m: WorkerToOffscreen): boolean; stop(): void } {
  let worker: WorkerLike | null = null;
  const send = (m: OffscreenToWorker) => { try { port.postMessage(m); } catch { /* worker gone */ } };
  const kill = () => { if (worker) { try { worker.terminate(); } catch { /* already */ } worker = null; } };
  return {
    handle(m) {
      if (m.type !== "model") return false;
      if (m.command === "cancel") { kill(); return true; }
      if (!m.snapshot || !m.settings) return true;
      kill();
      const w = factory(); worker = w;
      w.onmessage = (e) => {
        const p = Out.safeParse(e.data);
        if (!p.success) return;
        if (p.data.type === "progress") send({ type: "modelProgress", done: p.data.done, of: p.data.of });
        else { send({ type: "modelResult", result: p.data.result }); if (worker === w) kill(); }
      };
      w.onerror = () => { send({ type: "modelError" }); if (worker === w) kill(); };
      w.postMessage({ command: "generate", snapshot: m.snapshot, settings: m.settings, now: m.now ?? Date.now(), seed: m.seed ?? 1 });
      return true;
    },
    stop: kill,
  };
}
