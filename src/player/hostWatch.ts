// On every bandcamp.com page: when Bandcamp's own player starts, tell the worker so
// Bandpass pauses (004 AC-3). One port, one message kind; nothing else crosses it.
import { observePlayback } from "../host/player";
import { PORT_HOST, type HostToWorker } from "../messages";
import { playingTrackOf, type TralbumPage } from "../host/bandpage";
import { markHeard } from "../feed/heardStore";

export interface WatchOptions {
  /** 011: on a release's own page, Bandcamp's own player marks what it plays as heard: the track, and its album. */
  heard?: { fanId: number; page: TralbumPage };
}

export interface WatchPort { postMessage(m: unknown): void; onDisconnect: { addListener(cb: () => void): void }; disconnect?(): void }

export function watchHostAudio(doc: Document, connect: (name: string) => WatchPort, opts: WatchOptions = {}): () => void {
  // One short-lived port per host play: a tab that only listens to Bandcamp does not keep the worker awake.
  const send = (m: HostToWorker) => {
    try { const port = connect(PORT_HOST); port.postMessage(m); setTimeout(() => { try { port.disconnect?.(); } catch { /* gone */ } }, 1_000); } catch { /* worker asleep or gone */ }
  };
  const heard = opts.heard;
  if (!heard) return observePlayback(doc, () => undefined, { onStart: () => send({ type: "hostPlaying" }), seenEnabled: () => false });
  // The keys come only from the page's own projected release: the playing track by its row's number, and the album (AC-8).
  const albumKey = heard.page.albumKey ?? (heard.page.key.startsWith("a") ? heard.page.key : undefined);
  let unresolved = false;
  const resolve = () => {
    const k = playingTrackOf(doc, heard.page);
    if (!k && !unresolved) { unresolved = true; if (import.meta.env.DEV) console.debug("[bandpass] watcher: current_track unresolved"); }
    return k;
  };
  return observePlayback(doc, (key) => { void markHeard(heard.fanId, albumKey ? [key, albumKey] : [key], Math.floor(Date.now() / 1000)).catch(() => undefined); }, { onStart: () => send({ type: "hostPlaying" }), resolve });
}
