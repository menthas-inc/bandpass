// On every bandcamp.com page: when Bandcamp's own player starts, tell the worker so
// Bandpass pauses (004 AC-3). One port, one message kind; nothing else crosses it.
import { observePlayback } from "../host/player";
import { PORT_FEED, type FeedToWorker } from "../messages";

export interface WatchPort { postMessage(m: unknown): void; onDisconnect: { addListener(cb: () => void): void }; disconnect?(): void }

export function watchHostAudio(doc: Document, connect: (name: string) => WatchPort): () => void {
  let port: WatchPort | null = null;
  const send = (m: FeedToWorker) => {
    try {
      if (!port) { port = connect(PORT_FEED); port.onDisconnect.addListener(() => { port = null; }); }
      port.postMessage(m);
    } catch { port = null; }
  };
  const stop = observePlayback(doc, () => undefined, { onStart: () => send({ type: "hostPlaying" }), seenEnabled: () => false });
  return () => { stop(); try { port?.disconnect?.(); } catch { /* gone */ } port = null; };
}
