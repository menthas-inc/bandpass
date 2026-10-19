// The research fetcher in a bandcamp.com tab (development build only): over its port, a job from the local
// research service in, the call's raw answer out (src/host/research.ts). Reconnects when the worker goes away.
import { browser } from "wxt/browser";
import { researchFetch, type ResearchAnswer } from "../host/research";

interface PortLike { postMessage(m: unknown): void; disconnect(): void; onMessage: { addListener(cb: (m: unknown) => void): void }; onDisconnect: { addListener(cb: () => void): void } }
const RECONNECT_MS = 5_000;

export function runResearchFetcher(o: { connect: () => PortLike | null; fetchJob: (endpoint: string, params: Record<string, unknown>) => Promise<ResearchAnswer> }): () => void {
  let port: PortLike | null = null; let stopped = false; let timer: ReturnType<typeof setTimeout> | null = null;
  const open = () => {
    if (stopped) return;
    port = o.connect();
    if (!port) return;
    const mine = port;
    mine.onMessage.addListener((m) => {
      const job = (m as { type?: string; job?: { id: number; endpoint: string; params: Record<string, unknown> } })?.job;
      if ((m as { type?: string })?.type !== "job" || !job) return;
      void o.fetchJob(job.endpoint, job.params).catch((): ResearchAnswer => ({ status: 0, ms: 0, body: "" }))
        .then((a) => { try { mine.postMessage({ type: "result", id: job.id, ...a }); } catch { /* gone: the relay times it out */ } });
    });
    mine.onDisconnect.addListener(() => { if (port === mine) port = null; if (!stopped) timer = setTimeout(open, RECONNECT_MS); });
  };
  open();
  return () => { stopped = true; if (timer) clearTimeout(timer); try { port?.disconnect(); } catch { /* gone */ } port = null; };
}

/** This profile's switch (the options page of the development build): off by default, so an everyday profile never crawls. */
export const RESEARCH_SWITCH = "research:fetcher";

/** On the apex only, while the switch is on: the fetcher over a port to the worker's relay (src/worker/research.ts). */
export function startResearchFetcher(loc: URL | Location, connect: () => PortLike | null): () => void {
  if (loc.host !== "bandcamp.com") return () => undefined;
  let stop: (() => void) | null = null;
  const apply = (on: boolean) => {
    if (on && !stop) stop = runResearchFetcher({ connect, fetchJob: (endpoint, params) => researchFetch(endpoint, params) });
    else if (!on && stop) { stop(); stop = null; }
  };
  const onChanged = (changes: Record<string, { newValue?: unknown }>, area: string) => { if (area === "local" && RESEARCH_SWITCH in changes) apply(changes[RESEARCH_SWITCH]!.newValue === true); };
  try { browser.storage.onChanged.addListener(onChanged); } catch { return () => undefined; }
  void browser.storage.local.get(RESEARCH_SWITCH).then((r) => apply(r[RESEARCH_SWITCH] === true)).catch(() => undefined);
  return () => { try { browser.storage.onChanged.removeListener(onChanged); } catch { /* gone */ } stop?.(); stop = null; };
}
