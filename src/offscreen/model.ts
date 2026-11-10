// The offscreen document's side of the model worker (009 AC-19): one Worker per Generate, spawned
// from the bundle by extension URL, its messages validated before they are relayed to the worker
// port, terminated on result, error or cancel. The audio messages pass through untouched.
import * as z from "zod/mini";
import { GenerateResultSchema, LikeReleaseSchema, OffscreenToWorker, WorkerToOffscreen } from "../messages";
import { writeDiag } from "../recommend/stores";
import { issueReason, runModel } from "../recommend/modelRun";

function debug(message: string): void { if (import.meta.env.DEV) console.debug(`[bandpass] model relay: ${message}`); }

export interface WorkerLike { onmessage: ((e: MessageEvent) => void) | null; onerror: ((e: ErrorEvent) => void) | null; postMessage(m: unknown): void; terminate(): void }
export type WorkerFactory = () => WorkerLike;
interface PortOut { postMessage(m: unknown): void }

const Out = z.discriminatedUnion("type", [
  z.object({ type: z.literal("progress"), done: z.number().check(z.int(), z.minimum(0)), of: z.number().check(z.int(), z.minimum(0)) }),
  z.object({ type: z.literal("result"), result: GenerateResultSchema }),
  z.object({ type: z.literal("error"), reason: z.string().check(z.maxLength(200)) }),
  /** 019 */
  z.object({ type: z.literal("likeResult"), releases: z.array(LikeReleaseSchema).check(z.maxLength(200)), graph: z.object({ fans: z.number(), items: z.number() }) }),
]);

const workerFactory: WorkerFactory = () => new Worker(new URL("../recommend/model.worker.ts", import.meta.url), { type: "module" }) as unknown as WorkerLike;
/* The development build runs the model in this document on a timer instead of a Worker: the module worker the dev
   server serves took the whole extension process down on spawn (2026-09-14). The release build keeps the Worker (AC-19). */
const inlineFactory: WorkerFactory = () => {
  const w: WorkerLike & { alive: boolean } = {
    alive: true, onmessage: null, onerror: null,
    postMessage(m) { setTimeout(() => { if (!w.alive) return; try { runModel(m, (o) => { if (w.alive) w.onmessage?.({ data: o } as MessageEvent); }); } catch (e) { w.onerror?.({ message: (e as Error).message } as ErrorEvent); } }, 0); },
    terminate() { w.alive = false; },
  };
  return w;
};
const defaultFactory: WorkerFactory = import.meta.env.DEV ? inlineFactory : workerFactory;

export function startModelRelay(port: PortOut, factory: WorkerFactory = defaultFactory): { handle(m: WorkerToOffscreen): boolean; stop(): void } {
  let worker: WorkerLike | null = null;
  /** Bumped by every ask and every cancel: a spawn deferred behind the marker's write checks it, so a cancel or a newer ask in that window wins (review 2026-09-14 evening). */
  let generation = 0;
  const send = (m: OffscreenToWorker) => { try { port.postMessage(m); } catch { /* worker gone */ } };
  const kill = () => { if (worker) { try { worker.terminate(); } catch { /* already */ } worker = null; } };
  return {
    handle(m) {
      if (m.type !== "model") return false;
      if (m.command === "cancel") { generation++; kill(); return true; }
      if (!m.snapshot || (m.command === "like" ? !m.like : !m.settings)) return true;
      kill();
      const mine = ++generation;
      const t0 = Date.now();
      debug(`spawning the model worker: ${m.snapshot.fans.length} fans, ${Object.keys(m.snapshot.items).length} items, ${Object.keys(m.snapshot.buyers).length} lists`);
      // The marker is awaited before the spawn, so a crash in the spawn itself leaves it behind (2026-09-14).
      const snapshot = m.snapshot; const settings = m.settings; const like = m.like; const now = m.now ?? Date.now(); const seed = m.seed ?? 1;
      void writeDiag("spawning the model worker", `${snapshot.fans.length} fans, ${Object.keys(snapshot.items).length} items, ${Object.keys(snapshot.buyers).length} lists`).then(() => {
      if (generation !== mine) return; // cancelled or replaced while the marker was written
      const w = factory(); worker = w;
      w.onmessage = (e) => {
        const p = Out.safeParse(e.data);
        // An answer in another shape is said aloud, never dropped (2026-09-15): the worker hears why.
        if (!p.success) { const reason = `result: ${issueReason(p.error.issues)}`; debug(`model answer rejected: ${reason}`); void writeDiag("model answer rejected", reason); send({ type: "modelError", reason }); if (worker === w) kill(); return; }
        if (p.data.type === "error") { debug(`model input rejected: ${p.data.reason}`); void writeDiag("model input rejected", p.data.reason); send({ type: "modelError", reason: p.data.reason }); if (worker === w) kill(); return; }
        if (p.data.type === "likeResult") { void writeDiag("model worker answered", `${p.data.releases.length} similar in ${Date.now() - t0} ms`); send({ type: "likeResult", releases: p.data.releases, graph: p.data.graph }); if (worker === w) kill(); return; }
        if (p.data.type === "progress") { debug(`progress ${p.data.done} of ${p.data.of} at ${Date.now() - t0} ms`); void writeDiag("model worker running", `${Date.now() - t0} ms in`); send({ type: "modelProgress", done: p.data.done, of: p.data.of }); }
        else { debug(`result: ${p.data.result.releases.length} releases, ${p.data.result.fans.length} fans at ${Date.now() - t0} ms`); void writeDiag("model worker answered", `${p.data.result.releases.length} releases in ${Date.now() - t0} ms`); send({ type: "modelResult", result: p.data.result }); if (worker === w) kill(); }
      };
      w.onerror = (e) => { debug(`worker error at ${Date.now() - t0} ms: ${e?.message ?? "?"}`); void writeDiag("model worker error", `${Date.now() - t0} ms in`); send({ type: "modelError" }); if (worker === w) kill(); };
      w.postMessage(m.command === "like" ? { command: "like", snapshot, like, now } : { command: "generate", snapshot, settings, now, seed });
      });
      return true;
    },
    stop: kill,
  };
}
