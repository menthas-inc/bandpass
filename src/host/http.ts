// The one door to bandcamp.com. Every adapter call goes through here, so the
// failure shape is uniform and never carries a URL, a body or a header (BP-6).
const ORIGIN = "https://bandcamp.com";

export type Failure =
  | { kind: "rate-limited"; status: 429; retryAfterMs?: number }
  | { kind: "http"; status: number; /** A refusal's short word from a crumb-guarded answer (`read_only`), never content. */ reason?: string }
  | { kind: "network" }
  | { kind: "shape"; status?: number };

export type Result<T> = { ok: true; value: T } | { ok: false; failure: Failure };

export interface FetchOptions {
  /** Sent as an application/x-www-form-urlencoded POST body. */
  form?: Record<string, string>;
  /** Sent as an application/json POST body. */
  /** A JSON body; arrays and nested objects allowed (the discover call sends lists), serialized as is. */
  json?: Record<string, unknown>;
  /** Statuses whose JSON body is returned as the value instead of an http failure (a 403 crumb challenge). */
  allow?: number[];
  /** Extra request headers, same-origin only (the cart's `x-requested-with`). */
  headers?: Record<string, string>;
}

function retryAfterMs(res: Response): number | undefined {
  const raw = res.headers.get("retry-after");
  if (!raw) return undefined;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds, 3_600) * 1000;
  const at = Date.parse(raw);
  return Number.isFinite(at) ? Math.max(0, Math.min(at - Date.now(), 3_600_000)) : undefined;
}

/** Same-origin fetch with the page's own session; the path is ours, the rest is data. */
export async function bandcampFetch<T = unknown>(path: string, options: FetchOptions = {}): Promise<Result<T>> {
  // Same-origin only: from an artist subdomain the session would not attach and a logged-out
  // payload would look valid. The adapters are only ever called from the apex host.
  if (typeof location !== "undefined" && /(^|\.)bandcamp\.com$/.test(location.hostname) && location.origin !== ORIGIN) return { ok: false, failure: { kind: "network" } };
  const init: RequestInit = { credentials: "same-origin", headers: { accept: "application/json", ...(options.headers ?? {}) } };
  if (options.form) {
    init.method = "POST";
    init.body = new URLSearchParams(options.form).toString();
    init.headers = { ...init.headers, "content-type": "application/x-www-form-urlencoded" };
  } else if (options.json) {
    init.method = "POST";
    init.body = JSON.stringify(options.json);
    init.headers = { ...init.headers, "content-type": "application/json" };
  }
  let res: Response;
  try {
    res = await fetch(`${ORIGIN}${path}`, init);
  } catch {
    return { ok: false, failure: { kind: "network" } };
  }
  if (res.status === 429) {
    const ms = retryAfterMs(res);
    return { ok: false, failure: ms === undefined ? { kind: "rate-limited", status: 429 } : { kind: "rate-limited", status: 429, retryAfterMs: ms } };
  }
  if (!res.ok && !options.allow?.includes(res.status)) return { ok: false, failure: { kind: "http", status: res.status } };
  try {
    const value = (await res.json()) as T;
    return { ok: true, value };
  } catch {
    return { ok: false, failure: { kind: "shape", status: res.status } };
  }
}
