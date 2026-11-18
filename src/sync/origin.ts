// 006: the Bandpass server's address for this build, from WXT_BANDPASS_SERVER (.env.local, development build only). An https
// origin or nothing; plain http only for this machine itself, for a server run locally while developing (`node server/main.mjs`).
// Pure, so the build's manifest (wxt.config.ts) and the worker (src/sync/client.ts) read it the same way.
const LOOPBACK = new Set(["127.0.0.1", "localhost"]);
export function syncOrigin(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw || raw.includes("*")) return null;
  try {
    const u = new URL(raw);
    return u.hostname && (u.protocol === "https:" || (u.protocol === "http:" && LOOPBACK.has(u.hostname))) ? u.origin : null;
  } catch { return null; }
}
