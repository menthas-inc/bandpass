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

/** The apex or a band's own subdomain (`www.` is not a band), the same rule as `isBandHost` (host-page review 2026-10-14). */
const BANDCAMP_HOST = /^((?!www\.)[a-z0-9-]{1,63}\.)?bandcamp\.com$/;
/** The origin a call goes to: the page's own on the apex or a band's subdomain, the apex off a bandcamp.com page, null on a bandcamp.com host it must not call from. */
function pageOrigin(): string | null {
  if (typeof location === "undefined" || !/(^|\.)bandcamp\.com$/.test(location.hostname)) return ORIGIN;
  if (location.protocol !== "https:" || location.port !== "" || !BANDCAMP_HOST.test(location.hostname)) return null;
  return `https://${location.hostname}`;
}

/** Same-origin fetch with the page's own session; the path is ours, the rest is data. */
export async function bandcampFetch<T = unknown>(path: string, options: FetchOptions = {}): Promise<Result<T>> {
  // Same-origin only, on whichever bandcamp.com host the page is: the session cookie is on `.bandcamp.com` and
  // attaches on a band's subdomain too, and the apex is cross-origin from there (probed 2026-10-14, 011). The origin
  // is the page's own, checked against an anchored pattern, never built from page data; a deeper host, plain http or
  // a port is refused. Outside a bandcamp.com page (the worker, tests) the apex.
  const origin = pageOrigin();
  if (!origin) return { ok: false, failure: { kind: "network" } };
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
    res = await fetch(`${origin}${path}`, init);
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
