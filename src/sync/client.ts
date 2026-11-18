// 006 slice B: the one place that knows the Bandpass server. Development build only, and only when the build was given a
// server (WXT_BANDPASS_SERVER); the store build never contacts it (AC-13). The worker is the only caller.
// Nothing that authenticates to Bandcamp is ever sent (BP-3): requests carry no cookie, and a body is built from a named
// list of fields by the builder below, which refuses anything else (AC-14).
import * as z from "zod/mini";
import { syncOrigin } from "./origin";

/** The token, read by the worker alone. Never shown again once pasted, never logged. */
export const SYNC_TOKEN = "sync:token";
/** The cursor and the standing of the sync: what the options page reads. Present exactly while a token is. */
export const SYNC_STATE = "sync:state";

export type SyncError = "refused" | "other-account" | "unreachable";
const Count = z.number().check(z.int(), z.minimum(0));
export const SyncStateSchema = z.object({
  /** The fan the token belongs to, as the server said. */
  fanId: z.number().check(z.int(), z.positive()),
  /** The server's sequence this device has read through. */
  heardSeq: Count,
  /** When the last push that succeeded started, on this device's clock: marks made since are what the next push sends. */
  pushedAt: Count, syncedAt: Count,
  error: z.optional(z.union([z.literal("refused"), z.literal("other-account"), z.literal("unreachable")])),
  /** The browser session a refusal happened in: quiet until the next one (AC-10). */
  refusedIn: z.optional(z.string().check(z.maxLength(80))),
});
export type SyncState = z.infer<typeof SyncStateSchema>;

/** The server this build syncs with, or null: unset, not https, or not the development build. */
export function serverOrigin(): string | null {
  if (!import.meta.env.DEV) return null;
  return syncOrigin((import.meta.env as Record<string, unknown>).WXT_BANDPASS_SERVER);
}

export const MARK_KEY = /^[at]\d{1,16}$/;
export const MAX_MARKS = 5_000;
export type Mark = [key: string, firstHeardMs: number];
const whole = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n);

/** The heard request's body: `since` and `add`, item keys and times, and nothing else. Throws on anything that is not that. */
export function heardBody(since: number, add: Mark[]): string {
  if (!whole(since) || since < 0) throw new Error("since");
  if (add.length > MAX_MARKS) throw new Error("too many marks");
  for (const m of add) if (m.length !== 2 || !MARK_KEY.test(m[0]) || !whole(m[1]) || m[1] <= 0) throw new Error("mark");
  return JSON.stringify({ since, add: add.map(([k, at]) => [k, at]) });
}

const MeSchema = z.object({ fanId: z.number().check(z.int(), z.positive()) });
const HeardSchema = z.object({ seq: Count, add: z.array(z.tuple([z.string().check(z.regex(MARK_KEY)), z.number().check(z.int(), z.positive())])).check(z.maxLength(MAX_MARKS)), more: z.boolean() });
export type Answer<T> = { ok: true; data: T } | { ok: false; why: "refused" | "unreachable" };

export class SyncClient {
  constructor(private server: string, private token: string, private fetchFn: typeof fetch = globalThis.fetch.bind(globalThis)) {}
  /** An answer of another shape is a failure like an unreachable server: nothing of it is used (SEC-1). */
  private async call<T>(path: string, schema: { safeParse(v: unknown): { success: true; data: T } | { success: false } }, body?: string): Promise<Answer<T>> {
    try {
      const r = await this.fetchFn(this.server + path, { method: body === undefined ? "GET" : "POST", credentials: "omit", cache: "no-store", redirect: "error",
        headers: { Authorization: `Bearer ${this.token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, ...(body === undefined ? {} : { body }) });
      if (r.status === 401) return { ok: false, why: "refused" };
      if (!r.ok) return { ok: false, why: "unreachable" };
      const p = schema.safeParse(await r.json());
      return p.success ? { ok: true, data: p.data } : { ok: false, why: "unreachable" };
    } catch { return { ok: false, why: "unreachable" }; }
  }
  me(): Promise<Answer<{ fanId: number }>> { return this.call("/me", MeSchema); }
  heard(since: number, add: Mark[]): Promise<Answer<{ seq: number; add: Mark[]; more: boolean }>> { return this.call("/sync/heard", HeardSchema, heardBody(since, add)); }
}

/** The options page's one line (AC-19). `waiting`: marks made on this device since the last push. */
export function statusLine(state: SyncState | null, waiting: number, now: number): string {
  if (!state) return "Not connected";
  if (state.error === "refused") return "Not connected. That token no longer works.";
  if (state.error === "other-account") return "This token belongs to another Bandcamp account.";
  if (state.error === "unreachable") return `${waiting > 0 ? `${waiting} change${waiting === 1 ? "" : "s"} waiting. ` : ""}Cannot reach the server.`;
  if (!state.syncedAt) return "First sync running";
  const s = Math.max(0, Math.round((now - state.syncedAt) / 1000));
  return s < 60 ? "Synced just now" : s < 3_600 ? `Synced ${Math.round(s / 60)} min ago` : `Synced ${Math.round(s / 3_600)} h ago`;
}
