// Bandcamp's CSRF protocol for its fan callbacks, replayed from the isolated world.
// The page publishes its crumbs in `meta#js-crumbs-data[data-crumbs]` (keyed by path
// without the leading slash, observed 2026-09-08); the first post carries that crumb,
// and a crumb challenge in the answer is replayed once with the fresh crumb it hands
// back. The crumb is a local for that call and never reaches storage, a message or a
// log (BP-3).
import * as z from "zod/mini";
import { bandcampFetch, type Result } from "./http";

const CRUMBS = "meta#js-crumbs-data";

/** The page's crumb for a path such as `collect_item_cb`, or null. Read at call time, never kept. */
export function readCrumb(doc: Document | null, path: string): string | null {
  try {
    const raw = doc?.querySelector<HTMLElement>(CRUMBS)?.getAttribute("data-crumbs");
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const value = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>)[path.replace(/^\//, "")] : undefined;
    return typeof value === "string" && value.length > 0 && value.length < 400 ? value : null;
  } catch { return null; }
}

/** The fields every crumb-guarded answer can carry; a caller's schema extends it. */
export const CrumbAnswer = z.object({
  ok: z.optional(z.nullable(z.boolean())),
  error: z.optional(z.nullable(z.string().check(z.maxLength(400)))),
  crumb: z.optional(z.nullable(z.string().check(z.maxLength(400)))),
  /** Bandcamp's word for a refusal, e.g. `read_only` on the fan follow (009); a short token, never content. */
  reason: z.optional(z.nullable(z.string().check(z.maxLength(40)))),
});
type Answer = z.infer<typeof CrumbAnswer>;

/**
 * Posts the form to the path with the page's crumb, answers one challenge, and hands back the
 * parsed answer when Bandcamp says `ok`. Any other answer is a failure that carries no body.
 */
export async function crumbPost<T extends Answer>(path: string, base: Record<string, string>, schema: { safeParse(v: unknown): { success: true; data: T } | { success: false } }, doc: Document | null): Promise<Result<T>> {
  let crumb: string | null = readCrumb(doc, path);
  for (let attempt = 0; attempt < 2; attempt++) {
    const form = crumb ? { ...base, crumb } : base;
    const r = await bandcampFetch(path, { form, allow: [400, 403] });
    if (!r.ok) return r;
    const a = schema.safeParse(r.value);
    if (!a.success) return { ok: false, failure: { kind: "shape" } };
    if (import.meta.env.DEV) console.debug(`[bandpass] ${path.replace(/^\//, "")} answer: ok=${String(a.data.ok)} error=${a.data.error ?? "-"} crumb=${a.data.crumb ? "yes" : "no"}`);
    if (a.data.ok) return { ok: true, value: a.data };
    if (a.data.error === "invalid_crumb" && typeof a.data.crumb === "string" && a.data.crumb && a.data.crumb !== crumb) { crumb = a.data.crumb; continue; }
    const reason = typeof a.data.reason === "string" && /^[a-z_]{1,32}$/.test(a.data.reason) ? a.data.reason : undefined;
    return { ok: false, failure: { kind: "http", status: 403, ...(reason ? { reason } : {}) } };
  }
  return { ok: false, failure: { kind: "http", status: 403 } };
}

/** Ids that go into a form must be bounded non-negative integers; anything else never posts. */
export function validIds(...ids: number[]): boolean {
  return ids.every((n) => Number.isInteger(n) && n >= 0 && n < 1e16);
}
