// 006: the Bandpass server's address for this build, from WXT_BANDPASS_SERVER (.env.local, development build only). An https
// origin or nothing. Pure, so the build's manifest (wxt.config.ts) and the worker (src/sync/client.ts) read it the same way.
export function syncOrigin(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw || raw.includes("*")) return null;
  try { const u = new URL(raw); return u.protocol === "https:" && u.hostname ? u.origin : null; } catch { return null; }
}
