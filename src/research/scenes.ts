// The person's scene scores in a bandcamp.com tab (016, development build only): one ask over a port to the worker,
// which fetches them from the laptop's service, or the Bandpass server's for a connected fan (006). Null when nothing comes
// back in time; "none" when the server answered that it has built no scores for this fan yet.
import { browser } from "wxt/browser";
import { PORT_SCENES } from "../worker/research";

interface PortLike { postMessage(m: unknown): void; disconnect(): void; onMessage: { addListener(cb: (m: unknown) => void): void } }
const WAIT_MS = 20_000;

export function loadScenes(connect: () => PortLike = () => browser.runtime.connect({ name: PORT_SCENES }) as unknown as PortLike, waitMs = WAIT_MS): Promise<Map<number, number> | null | "none"> {
  return new Promise((resolve) => {
    let port: PortLike | null = null;
    const done = (m: Map<number, number> | null | "none") => { clearTimeout(timer); try { port?.disconnect(); } catch { /* gone */ } resolve(m); };
    const timer = setTimeout(() => done(null), waitMs);
    try {
      port = connect();
      port.onMessage.addListener((raw) => {
        const m = raw as { type?: string; ids?: unknown; pct?: unknown; none?: unknown };
        if (m?.type !== "scenes") return;
        if (m.none === true) return done("none");
        if (!Array.isArray(m.ids) || !Array.isArray(m.pct) || m.ids.length !== m.pct.length) return done(null);
        const out = new Map<number, number>();
        for (let i = 0; i < m.ids.length; i++) if (typeof m.ids[i] === "number" && typeof m.pct[i] === "number") out.set(m.ids[i] as number, m.pct[i] as number);
        done(out);
      });
      port.postMessage({ type: "scenes" });
    } catch { done(null); }
  });
}
