// The first service worker (004): it owns the offscreen audio document, the player
// record and the message bus. It makes no Bandcamp request (docs/tech/decisions.md).
import { defineBackground } from "wxt/utils/define-background";
import { browser } from "wxt/browser";
import { PlayerWorker } from "@/src/worker/player";
import { RecommendHub } from "@/src/worker/recommend";
import { GraphStore } from "@/src/recommend/graphStore";
import { OFFSCREEN_REASONS } from "@/src/messages";
import { startRemoteLog } from "@/src/dev/remoteLog";
import { serverOrigin } from "@/src/sync/client";
import { Sync } from "@/src/sync/heard";
import { helloFan, syncListener } from "@/src/sync/wire";
import { ServerLists, likeSource, recsSource, sceneSource, tasteSource } from "@/src/sync/lists";
import { PORT_SCENES, PORT_TASTE, TasteRelay } from "@/src/worker/taste";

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
    const offscreen = (browser as unknown as { offscreen: { createDocument(o: { url: string; reasons: string[]; justification: string }): Promise<void>; closeDocument(): Promise<void> } }).offscreen;
    // A createDocument that never settles would otherwise hold every later call on this one promise for the
    // worker's whole life (usability run 1, 2026-09-09: twenty minutes with nothing answering). Ten seconds, then
    // the document is closed if it exists and the next call starts afresh.
    const create = offscreen.createDocument({ url: OFFSCREEN_URL, reasons: [...OFFSCREEN_REASONS], justification: "Plays Bandcamp streams across page navigations" })
      .catch((e: unknown) => { if (!/already exists|single offscreen/i.test(String(e))) throw e; });
    let timer: ReturnType<typeof setTimeout> | null = null;
    const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("offscreen document did not start in time")), 10_000); });
    creating = Promise.race([create, timeout])
      .catch(async (e: unknown) => { try { await offscreen.closeDocument(); } catch { /* none to close */ } throw e; })
      .finally(() => { if (timer) clearTimeout(timer); creating = null; });
  }
  await creating;
}

async function closeOffscreen(): Promise<void> {
  if (!(await hasOffscreen())) return;
  const offscreen = (browser as unknown as { offscreen: { closeDocument(): Promise<void> } }).offscreen;
  await offscreen.closeDocument();
}

export default defineBackground(() => {
  if (import.meta.env.DEV) {
    startRemoteLog("sw", self);
    // A dev reload leaves every open bandcamp.com tab on a dead content script: one reload each, after the reload only (wxt.config.ts hooks).
    browser.runtime.onInstalled.addListener(() => {
      void browser.tabs.query({ url: ["https://bandcamp.com/*", "https://*.bandcamp.com/*"] }).then((tabs) => { for (const t of tabs) if (t.id !== undefined) void browser.tabs.reload(t.id); });
    });
  }
  const worker = new PlayerWorker({ ownId: browser.runtime.id, ensureOffscreen, closeOffscreen });
  // The listen log's database (it was the graph's, 009) opens once per worker life; the hub routes through the player's ports.
  let graph: Promise<GraphStore> | null = null;
  const store = () => (graph ??= GraphStore.open().catch((e) => { graph = null; throw e; }));
  // 006: the Bandpass server, in a development build that was given one (WXT_BANDPASS_SERVER); otherwise none of it exists.
  const server = import.meta.env.DEV ? serverOrigin() : null;
  const lists = server ? new ServerLists({ server }) : null;
  // 006: the heard record synced with that server; with none, nothing here exists and nothing is ever sent.
  const sync = server ? new Sync({ server, listens: async (since) => (await store()).listens(since) }) : null;
  // 020: Like this asks the server for the connected fan; a refused token is the sync's own to mark.
  // 023: For you is the server's list in every build; with no server (`lists` null, as in the store build) it asks nobody and says so.
  // 026: the taste scores for a list a page is sorting, asked of the server for the connected fan and held in memory for their night.
  // With no server, or not connected, it answers that and asks nobody. 027: the hub's Like this orders read the same map.
  const taste = new TasteRelay({ ownId: browser.runtime.id, ...tasteSource(lists, () => (sync ? sync.refused() : Promise.resolve())) });
  // 033: the same relay for where a list's keys sit in the fan's own scenes, asked as the list loads; memory only.
  const scenes = new TasteRelay({ ownId: browser.runtime.id, kind: "scenes", perMinute: 10, ...sceneSource(lists, () => (sync ? sync.refused() : Promise.resolve())) });
  const hub = new RecommendHub({ fetchLocal: recsSource(lists), ...(lists && sync ? { likeServer: likeSource(lists, () => sync.refused()) } : {}), taste: (keys) => taste.scores(keys), store, broadcastFeeds: (m) => worker.sendFeeds(m), broadcastPopups: (m) => worker.sendPopups(m), now: Date.now });
  worker.attachRecommend(hub);
  void hub.start().catch(() => undefined);
  if (sync) {
    sync.start();
    browser.runtime.onMessage.addListener(syncListener(sync, browser.runtime.id, browser.runtime.getURL("")) as never);
  }
  browser.runtime.onConnect.addListener((port) => {
    if (port.name === PORT_TASTE) return taste.accept(port as never);
    if (port.name === PORT_SCENES) return scenes.accept(port as never);
    // A page's hello names the fan logged in there: a sync when the last one is more than a minute old.
    if (sync && port.sender?.id === browser.runtime.id) port.onMessage.addListener((m: unknown) => { const fan = helloFan(m); if (fan !== null) sync.hello(fan); });
    worker.accept(port as unknown as Parameters<PlayerWorker["accept"]>[0]);
  });
  // A new browser session gets a new id; stores that must not outlive the session compare against it (005).
  try { browser.runtime.onStartup.addListener(() => { void worker.onStartup(); }); } catch { /* not in this runtime */ }
  void worker.start();
});
