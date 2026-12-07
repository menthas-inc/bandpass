// The scene filter on one list (spec 033): the list's keys asked as it loads, what the server said held for the visit, the fan's own
// scenes drawn as toggles with their counts over the list, and what a list keeps while some are on. Pure but for its one timer; the
// surface draws `group()` with the kit, filters its cards with `keeps`, and calls `list` whenever its keys change.
import type { SceneName } from "../sync/lists";
import type { TasteEnd } from "../taste/client";

/** The toggle for the list's albums under none of the fan's scenes. */
export const NONE = "none";
/** The kit's id for More scenes, and for None in the head (one callback, `onScene`). */
export const MORE = "more"; export const CLEAR = "clear";
const DRAWN = 8;
export interface SceneRow { id: string; label: string; count: number; on: boolean }
export interface SceneGroup { rows: SceneRow[]; more: number; waiting: boolean }
export type SceneLoad = (keys: readonly string[], onCuts: (cuts: ReadonlyMap<string, number>) => void, onMine: (mine: SceneName[]) => void) => Promise<TasteEnd>;
export interface SceneFilter {
  /** The list's keys now (by `tasteKey`), one a card; what is not held is asked, the first time at once, then gathered for a second. */
  list(keys: readonly string[]): void;
  /** Another list in this place: the choices and the drawn order go; what the server said stays (it is the night's). */
  reset(): void;
  keeps(key: string): boolean;
  active(): boolean;
  group(): SceneGroup | null;
  toggle(id: string, on: boolean): void;
  /** The kit's one callback: a toggle, More or None. */
  press(id: string, on: boolean): void;
  none(): void;
  expand(): void;
  /** "18 of 60 in Hypnotic groove techno", or null with none on (AC-9). */
  clause(kept: number, of: number): string | null;
  /** The clause without its counts, for a surface that says them already: "in Hypnotic groove techno", "not in your scenes". */
  where(): string | null;
  stop(): void;
}

export function sceneFilter(d: { load: SceneLoad; render: () => void; debounceMs?: number }): SceneFilter {
  const cuts = new Map<string, number>();
  /** Every key ever asked: a failed ask is asked again only with a key never asked (a surface calls `list` on each draw). */
  const tried = new Set<string>();
  let mine: SceneName[] | null = null; let keys: string[] = []; let off = false;
  let inFlight = false; let timer: ReturnType<typeof setTimeout> | null = null; let stopped = false; let asked = false;
  let on = new Set<string>(); let order: string[] = []; let expanded = false;
  const nameOf = (id: string) => mine?.find((m) => `s${m.id}` === id)?.name ?? "";

  const ask = () => {
    timer = null;
    if (stopped || off || inFlight) return;
    const want = [...new Set(keys)].filter((k) => !cuts.has(k));
    if (!want.length) return;
    inFlight = true; asked = true; for (const k of want) tried.add(k);
    void d.load(want, (c) => { for (const [k, v] of c) cuts.set(k, v); }, (m) => { mine = m; d.render(); })
      .catch((): TasteEnd => "away")
      .then((end) => {
        inFlight = false;
        if (end === "not-connected" || end === "none") off = true;
        if (stopped) return;
        d.render();
        // What the list gained while this ask was out.
        if (end === "done" && fresh()) schedule();
      });
  };
  const fresh = () => keys.some((k) => !cuts.has(k) && !tried.has(k));
  const schedule = () => { if (!timer && !stopped) timer = setTimeout(ask, d.debounceMs ?? 1_000); };

  /** Each scene's count over the list, and how many albums are under none (a track under none is counted nowhere: its album may be unnamed). */
  const counts = () => {
    const by = new Map<string, number>(); let none = 0;
    for (const k of keys) {
      const c = cuts.get(k);
      if (c === undefined) continue;
      if (c > 0) by.set(`s${c}`, (by.get(`s${c}`) ?? 0) + 1);
      else if (k[0] === "a") none++;
    }
    return { by, none };
  };

  const self: SceneFilter = {
    list(next) {
      keys = [...next];
      if (!asked) { ask(); return; }
      if (fresh()) schedule();
    },
    reset() { on = new Set(); order = []; expanded = false; },
    keeps(key) {
      if (!on.size) return true;
      const c = cuts.get(key);
      if (c === undefined) return true;   // no answer yet: never hidden for want of one (BP-1)
      if (c > 0) return on.has(`s${c}`);
      return key[0] === "t" || on.has(NONE);
    },
    active: () => on.size > 0,
    group() {
      if (off || !mine || !mine.length) return null;
      const { by, none } = counts();
      if (!by.size && !order.length && !keys.some((k) => cuts.has(k))) return asked ? { rows: [], more: 0, waiting: true } : null;
      // New scenes join after the ones drawn, largest first, ties in the night's order (AC-7).
      const fresh = mine.map((m) => `s${m.id}`).filter((id) => by.has(id) && !order.includes(id));
      order = order.concat(fresh.sort((x, y) => by.get(y)! - by.get(x)!));
      if (!order.length && !on.has(NONE)) return null;   // every album under none (AC-8)
      const shown = expanded ? order : order.filter((id, i) => i < DRAWN || on.has(id));
      const rows: SceneRow[] = shown.map((id) => ({ id, label: nameOf(id), count: by.get(id) ?? 0, on: on.has(id) }));
      if (none || on.has(NONE)) rows.push({ id: NONE, label: "Not in your scenes", count: none, on: on.has(NONE) });
      return { rows, more: order.length - shown.length, waiting: false };
    },
    toggle(id, v) { const n = new Set(on); if (v) n.add(id); else n.delete(id); on = n; d.render(); },
    press(id, v) { if (id === MORE) self.expand(); else if (id === CLEAR) self.none(); else self.toggle(id, v); },
    none() { on = new Set(); d.render(); },
    expand() { expanded = true; d.render(); },
    where() {
      if (!on.size) return null;
      const scenes = [...on].filter((id) => id !== NONE);
      const where = scenes.length === 1 ? `in ${nameOf(scenes[0]!)}` : scenes.length ? `in ${scenes.length} scenes` : "not in your scenes";
      return `${where}${scenes.length && on.has(NONE) ? ", or none of yours" : ""}`;
    },
    clause(kept, of) {
      const where = self.where();
      const n = (x: number) => x.toLocaleString("en-US");
      return where ? `${n(kept)} of ${n(of)} ${where}` : null;
    },
    stop() { stopped = true; if (timer) clearTimeout(timer); timer = null; },
  };
  return self;
}
