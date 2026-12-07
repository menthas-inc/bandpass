export interface FilterRailProps {
  /** 274 px since 2026-09-08 (was 216, then 238). */
  width?: number;
  /** Viewport-bounded height; the middle scrolls, header and footer stay. */
  maxHeight?: number | string;
  /** `names` (2026-10-07): the chosen row's accessible name in each direction, e.g. "Supporters, most first" / "Supporters, fewest first". */
  orders?: Array<{ id: string; label: string; count?: number | string; names?: { forward: string; reversed: string }; /** A shuffle (2026-11-10): ↻ in place of the arrow; the caller reshuffles on a second press. */ shuffle?: boolean; /** 027: false for an order with one direction (List order, Blended): no arrow, and its `forward` name whatever `orderReversed` says. Default true. */ reversible?: boolean }>;
  order?: string;
  /** The chosen order runs the other way (2026-10-07): the row shows an up arrow and its reversed name. Pressing the chosen order again asks `onOrder` with the same id; the caller flips. */
  orderReversed?: boolean;
  /** 027 (the Like this tab's Order group; absent, the feed's group is as it was): rows 44 px tall; one tab stop, the chosen row, with the arrows, Home and End moving the focus and choosing nothing.
      `blocked`: the group waits (a re-cut is asked for): every row aria-disabled, a press ignored, the focus kept. `line`: one muted sentence under the group, which the group is described by. */
  orderGroup?: { blocked: boolean; line: string | null };
  ranges?: Array<{ id: string; label: string }>;
  range?: string;
  /** The story filters (not owned, purchasable, albums only). Switch rows in the top block with Unheard only, one per row; `count` is how many cards the filter alone would keep (since 2026-09-09; was an "Only show" section of options). */
  filters?: Array<{ id: string; label: string; count?: number; on?: boolean }>;
  /** Hide anything already seen or played. Bandpass keeps this state; Bandcamp has none. Applies live. */
  newOnly?: boolean;
  /** How many stories survive the filter. */
  newCount?: number;
  /** Omit to hide the Unheard only switch (was "New only" until 2026-09-08) entirely. */
  onNewOnly?: (on: boolean) => void;
  /** Only release stories (an artist you follow put something out), hiding fans' purchases. Applies live; off by default. Its own row under Unheard only (stacked 2026-09-08 so neither label is cut). */
  releasesOnly?: boolean;
  /** How many release stories are loaded. */
  releasesCount?: number;
  /** Omit to hide the New releases only switch. */
  onReleasesOnly?: (on: boolean) => void;
  /** The heaviest buyers in the current feed, ranked by count. `on: false` hides them. Applies live. */
  /** `avatarUrl` is rendered as a 36 px `<img>` (never a CSS url); the caller vets the host. */
  fans?: Array<{ id: string | number; name: string; count: number; on?: boolean; avatarUrl?: string }>;
  /** Scroll height of the fan list. */
  fanListHeight?: number;
  /** How many fans are folded into the "Everyone else" row. */
  otherFans?: number;
  /** How many stories those fans account for. */
  otherCount?: number;
  otherOn?: boolean;
  shown?: number;
  total?: number;
  /** Order or range changed since the last rebuild — fills the footer button. It always reads "Rebuild feed". Filters never set it. */
  dirty?: boolean;
  /** While Rebuild runs: the footer button reads "Cancel scan" and the live region reads the progress. */
  scanning?: { label: string; done: number; of: number };
  onCancel?: () => void;
  /** The background queue as one job, in its own row directly under the header. */
  background?: { label: string; done: number; of: number; /** Drawn as an X on the label's line, "Clear the queue" (2026-09-09); omitted, no button. */ onClear?: () => void } | null;
  /** Shown in its own row above the footer while an undo is available; replaces Mark all as seen. */
  undo?: { label: string; onUndo: () => void };
  onMarkAllSeen?: () => void;
  /** Text for the polite live region, e.g. "84 of 312 stories". */
  announce?: string;
  onOrder?: (id: string) => void;
  onRange?: (id: string) => void;
  onFilter?: (id: string, on: boolean) => void;
  onFan?: (id: string | number, on: boolean) => void;
  /** Select-all / select-none for the whole fan section. */
  onFansAll?: (on: boolean) => void;
  /** Solo one fan — always-present control on each row. */
  onFanOnly?: (id: string | number) => void;
  onOther?: (on: boolean) => void;
  onReset?: () => void;
  onApply?: () => void;
  /** 009 (2026-09-10 rework): the two feed sources, shown only while recommendations are on. */
  /** 019: `like` draws a third tab, Like this, and the labels shorten to Feed · Recs · Like this. */
  /** 023: Feed, then For you with `recs`, then Like this with `like`; an `active` that is not drawn reads as Feed. */
  tabs?: { active: 'feed' | 'recs' | 'like'; recs?: boolean; like?: boolean; onSwitch?: (tab: 'feed' | 'recs' | 'like') => void } | null;
  /** The recommendations tab's controls, drawn first in the scrolling middle. */
  recs?: import('../Recommend/Recommend').RecsControlsProps | null;
  /** 019: Like this's controls, drawn where `recs` is. */
  like?: import('../Recommend/Recommend').LikeControlsProps | null;
  /** The footer action's label: "Rebuild feed" (default), (023) "Refresh list" or (019) "Find similar"; while `scanning` it reads "Cancel scan", or "Cancel" under Find similar. Refresh list has no Cancel: the caller disables it while the list is read. */
  applyLabel?: 'Rebuild feed' | 'Refresh list' | 'Find similar';
  /** The footer action is `aria-disabled` and ignores a press (never natively disabled): Refresh list while the list is read; Find similar on an empty field. */
  applyDisabled?: boolean;
  /** The accent in force: null for ochre, the kit's RECS for the recommendations tab. */
  accent?: import('../Recommend/Recommend').Accent | null;
  /** 033: "Your scenes", last in the scrolling middle: the rail's checkbox rows, 44 px, a long name cut and whole in its title. Absent, not drawn. */
  scenes?: import('../Collection/Collection').SceneGroupProps;
  /** 033: a scene's toggle (`s<node>` or `none`), `more` or `clear` (None). */
  onScene?: (id: string, on: boolean, e: Event) => void;
}
export declare function FilterRail(props: FilterRailProps): JSX.Element;
