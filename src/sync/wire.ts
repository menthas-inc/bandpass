// 006: how the worker hears about sync (entrypoints/background.ts). The token crosses in one message from this
// extension's own page and is never broadcast; a page's hello says which fan is logged in on bandcamp.com.
import { SyncToWorker } from "../messages";

interface SyncLike { connect(token: string): Promise<unknown>; disconnect(): Promise<unknown> }
type Sender = { id?: string; url?: string };

/**
 * The `runtime.onMessage` listener. Only this extension's own pages may hand over or drop the token: a content script's
 * sender url is the bandcamp.com page's, so no page script path reaches here. Returns true when it will answer.
 * `runtime.sendMessage` reaches every extension page with a listener, never a content script: today that is the worker
 * alone. A second extension page with an onMessage listener would see the token; give it a port of its own before that.
 */
export function syncListener(sync: SyncLike, ownId: string, ownRoot: string) {
  return (m: unknown, sender: Sender, respond: (r: unknown) => void): true | undefined => {
    if (sender.id !== ownId || typeof sender.url !== "string" || !sender.url.startsWith(ownRoot)) return undefined;
    const p = SyncToWorker.safeParse(m);
    if (!p.success) return undefined;
    const done = p.data.type === "sync/connect" ? sync.connect(p.data.token) : sync.disconnect().then(() => ({ ok: true }));
    done.then(respond, () => respond({ ok: false, why: "unreachable" }));
    return true;
  };
}

/** The fan id in a page's hello (src/messages.ts FeedToWorker), or null. */
export function helloFan(m: unknown): number | null {
  const f = m as { type?: unknown; fanId?: unknown } | null;
  return f && typeof f === "object" && f.type === "hello" && typeof f.fanId === "number" && Number.isInteger(f.fanId) && f.fanId > 0 ? f.fanId : null;
}
