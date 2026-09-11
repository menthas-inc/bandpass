export interface FilterRailProps {
  /** 274 px since 2026-09-08 (was 216, then 238). */
  width?: number;
  /** Viewport-bounded height; the middle scrolls, header and footer stay. */
  maxHeight?: number | string;
  orders?: Array<{ id: string; label: string; count?: number | string }>;
  order?: string;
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
  /** The Recommendations entry point (009), a static row directly under the job row: the label ("Recommendations" unless `label`), one state line ("Off", "Collecting · 1,240 fans", "Generated 2 h ago") and an Open text button (omitted without `onOpen`). `working` draws the job idiom: passband fill, the working glyph and a 2 px ochre progress, determinate with `progress` and a pulsing full bar without; no pulse under reduced motion. Null or omitted hides the row. */
  /** Rendered directly under the Recommendations row, above the scrolling middle: the Generate panel (`RecommendPanel`) goes here so it pushes the rail's own rows down and never covers the host. */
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
  tabs?: { active: 'feed' | 'recs'; onSwitch?: (tab: 'feed' | 'recs') => void } | null;
  /** The recommendations tab's controls, drawn first in the scrolling middle. */
  recs?: import('../Recommend/Recommend').RecsControlsProps | null;
  /** The footer action's label: "Rebuild feed" (default) or "Build feed"; while `scanning` it reads "Cancel scan" or "Cancel". */
  applyLabel?: 'Rebuild feed' | 'Build feed';
  /** The footer action is `aria-disabled` and ignores a press (never natively disabled): Build feed until the settings change (2026-09-10 evening). */
  applyDisabled?: boolean;
  /** The accent in force: null for ochre, the kit's RECS for the recommendations tab. */
  accent?: import('../Recommend/Recommend').Accent | null;
}
export declare function FilterRail(props: FilterRailProps): JSX.Element;
