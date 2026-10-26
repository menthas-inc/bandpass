// Development build only (2026-10-20): the worker's and the offscreen page's console lines, errors and event-loop
// stalls go to the laptop's crawl service (ml/data/logs/ext.log), so a stuck worker can be read after the fact.
// DevTools on the worker would keep it alive and hide exactly the lifecycle being chased.

type Level = "debug" | "log" | "info" | "warn" | "error";
const LEVELS: Level[] = ["debug", "log", "info", "warn", "error"];
const TICK_MS = 1_000;
const STALL_MS = 1_000;          // a tick this late means the thread was held
const KEEP = 2_000;              // lines held while the service is down

export interface RemoteLogDeps {
  post(rows: object[]): Promise<unknown>;
  now(): number;
  every(ms: number, fn: () => void): unknown;
  target: Record<Level, (...a: unknown[]) => void>;
}

const fmt = (a: unknown): string => {
  if (a instanceof Error) return `${a.name}: ${a.message}${a.stack ? ` | ${a.stack.split("\n").slice(1, 3).join(" ").trim()}` : ""}`;
  if (typeof a === "string") return a;
  try { return JSON.stringify(a)?.slice(0, 500) ?? String(a); } catch { return String(a); }
};

export function installRemoteLog(src: string, d: RemoteLogDeps): { flush(): Promise<void> } {
  let buf: object[] = [];
  const add = (level: string, args: unknown[]) => { buf.push({ t: d.now(), src, level, msg: args.map(fmt).join(" ") }); if (buf.length > KEEP) buf = buf.slice(-KEEP); };
  for (const l of LEVELS) { const orig = d.target[l].bind(d.target); d.target[l] = (...a: unknown[]) => { orig(...a); add(l, a); }; }
  let last = d.now();
  let sending = false;
  const flush = async () => {
    const now = d.now(); const late = now - last - TICK_MS; last = now;
    if (late > STALL_MS) add("stall", [`event loop held ${late} ms`]);
    if (!buf.length || sending) return;
    const out = buf; buf = []; sending = true;
    try { await d.post(out); } catch { buf = [...out, ...buf].slice(-KEEP); } finally { sending = false; }
  };
  d.every(TICK_MS, () => void flush());
  add("info", ["remote log started"]);
  return { flush };
}

/** The real wiring: a worker or a page of this extension, posting to the crawl service. */
export function startRemoteLog(src: string, scope: { addEventListener(t: string, fn: (e: unknown) => void): void }): void {
  // Two Chromes run the dev build (the person's and the crawler's): the version tells their lines apart.
  installRemoteLog(`${src}/${/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] ?? "?"}`, {
    post: (rows) => fetch("http://127.0.0.1:8787/api/devlog", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(rows) }).then((r) => { if (!r.ok) throw new Error(String(r.status)); }),
    now: Date.now, every: (ms, fn) => setInterval(fn, ms), target: console as unknown as RemoteLogDeps["target"],
  });
  scope.addEventListener("error", (e) => console.error("uncaught", (e as ErrorEvent).error ?? (e as ErrorEvent).message));
  scope.addEventListener("unhandledrejection", (e) => console.error("unhandled rejection", (e as PromiseRejectionEvent).reason));
}
