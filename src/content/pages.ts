// A page module: what one content script knows how to draw on. Each entrypoint bundles one of them,
// so the feed page's script carries no wishlist or discover code and each stays under the size line
// (the per-page split, 2026-09-10 night). The dispatcher in run.ts owns the handover, the popup's
// channel and the pass driver; a module owns its mount and its switch.
import type { PageState } from "../messages";
import { getSettings, onSettingsChanged, type Settings } from "../storage/settings";

export interface PageContext {
  getURL(p: string): string;
  /** True while this content script's extension context is still alive. */
  alive(): boolean;
  /** The whole script tears down: a dead context, or a newer script's handover. */
  teardown(): void;
  debug(message: string): void;
  cleanups: Array<() => void>;
  /** What the popup is told about this page. */
  setState(state: () => PageState): void;
}

export interface PageModule {
  name: "feed" | "fan" | "discover" | "band";
  matches(loc: URL | Location): boolean;
  /** Mounts when the page has what the module needs; false when it does not (the dispatcher then idles with the watcher). */
  mount(doc: Document, loc: URL | Location, ctx: PageContext): Promise<boolean>;
}

/** Subscribe before the first read so a toggle during the read is not lost; a dead context tears the script down. */
export async function followSettings(ctx: PageContext, apply: (s: Pick<Settings, "enabled" | "background">) => void): Promise<void> {
  let wanted: Pick<Settings, "enabled" | "background"> | null = null;
  ctx.cleanups.push(onSettingsChanged((s) => { if (!ctx.alive()) { ctx.teardown(); return; } wanted = s; apply(s); }));
  const s0 = await getSettings();
  apply(wanted ?? s0);
}
