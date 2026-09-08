// Rebuild: walk the range as data, let Bandcamp load the cards, rank, move. Each
// step is injected so the sequence is testable without a page; a failure at any
// step leaves the page as it was (BP-1).
import type { LoadStop } from "./loadCards";
import type { WalkStop } from "./walk";

export interface RebuildEvent { step: "walk" | "load" | "apply" | "done" }
export interface RebuildDeps {
  walk(): Promise<{ stopped: WalkStop; inRange: number }>;
  loadCards(wanted: number): Promise<LoadStop>;
  /** True while the list still holds the snapshot's stories (Bandcamp has not refilled it). */
  matches(): boolean;
  rank(): { shown: number; total: number } | Promise<{ shown: number; total: number }>;
  apply(): void;
  scrollToReceipt(): void;
  onEvent?(e: RebuildEvent): void;
}
export type RebuildResult =
  | { ok: true; walkStopped: WalkStop; loadStopped: LoadStop; shown: number; total: number }
  | { ok: false; reason: WalkStop | "reset" | "error" };

export async function rebuild(d: RebuildDeps): Promise<RebuildResult> {
  try {
    d.onEvent?.({ step: "walk" });
    const w = await d.walk();
    if (w.stopped !== "covered" && w.stopped !== "end") return { ok: false, reason: w.stopped };
    d.onEvent?.({ step: "load" });
    const l = await d.loadCards(w.inRange);
    if (l === "cancelled") return { ok: false, reason: "cancelled" };
    if (!d.matches()) return { ok: false, reason: "reset" };
    d.onEvent?.({ step: "apply" });
    const r = await d.rank();
    d.apply();
    d.scrollToReceipt();
    d.onEvent?.({ step: "done" });
    return { ok: true, walkStopped: w.stopped, loadStopped: l, shown: r.shown, total: r.total };
  } catch {
    return { ok: false, reason: "error" };
  }
}
