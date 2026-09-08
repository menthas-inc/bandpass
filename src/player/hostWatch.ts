// On every bandcamp.com page: when Bandcamp's own player starts, tell the worker so
// Bandpass pauses (004 AC-3). One port, one message kind; nothing else crosses it.
import { observePlayback } from "../host/player";
import { PORT_HOST, type HostToWorker } from "../messages";

export interface WatchPort { postMessage(m: unknown): void; onDisconnect: { addListener(cb: () => void): void }; disconnect?(): void }

export function watchHostAudio(doc: Document, connect: (name: string) => WatchPort): () => void {
  // One short-lived port per host play: a tab that only listens to Bandcamp does not keep the worker awake.
  const send = (m: HostToWorker) => {
    try { const port = connect(PORT_HOST); port.postMessage(m); setTimeout(() => { try { port.disconnect?.(); } catch { /* gone */ } }, 1_000); } catch { /* worker asleep or gone */ }
  };
  return observePlayback(doc, () => undefined, { onStart: () => send({ type: "hostPlaying" }), seenEnabled: () => false });
}
