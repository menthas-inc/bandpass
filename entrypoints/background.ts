// The first service worker (004): it owns the offscreen audio document, the player
// record and the message bus. It makes no Bandcamp request (docs/tech/decisions.md).
import { defineBackground } from "wxt/utils/define-background";
import { browser } from "wxt/browser";
import { PlayerWorker } from "@/src/worker/player";

const OFFSCREEN_URL = "/offscreen.html";
let creating: Promise<void> | null = null;

async function hasOffscreen(): Promise<boolean> {
  const rt = browser.runtime as unknown as { getContexts?: (f: { contextTypes: string[] }) => Promise<unknown[]> };
  if (!rt.getContexts) return false;
  const contexts = await rt.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] });
  return contexts.length > 0;
}

async function ensureOffscreen(): Promise<void> {
  if (await hasOffscreen()) return;
  if (!creating) {
    const offscreen = (browser as unknown as { offscreen: { createDocument(o: { url: string; reasons: string[]; justification: string }): Promise<void> } }).offscreen;
    creating = offscreen.createDocument({ url: OFFSCREEN_URL, reasons: ["AUDIO_PLAYBACK"], justification: "Plays Bandcamp streams across page navigations" })
      .catch((e: unknown) => { if (!/already exists|single offscreen/i.test(String(e))) throw e; })
      .finally(() => { creating = null; });
  }
  await creating;
}

async function closeOffscreen(): Promise<void> {
  if (!(await hasOffscreen())) return;
  const offscreen = (browser as unknown as { offscreen: { closeDocument(): Promise<void> } }).offscreen;
  await offscreen.closeDocument();
}

export default defineBackground(() => {
  const worker = new PlayerWorker({ ownId: browser.runtime.id, ensureOffscreen, closeOffscreen });
  browser.runtime.onConnect.addListener((port) => worker.accept(port as unknown as Parameters<PlayerWorker["accept"]>[0]));
  // A new browser session gets a new id; stores that must not outlive the session compare against it (005).
  try { browser.runtime.onStartup.addListener(() => { void worker.onStartup(); }); } catch { /* not in this runtime */ }
  void worker.start();
});
