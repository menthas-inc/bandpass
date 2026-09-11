import type { WishlistExtrasProps } from '../WishlistExtras/WishlistExtras';

export type ExploreLevel = 'light' | 'normal' | 'wide';
/** The seed window also bounds Recent (2026-09-10 rework); the feed pages twenty at a time. */
export interface GenerateSettings { what: 'releases' | 'fans' | 'both'; taste: 0 | 1 | 2; seed: 'all' | '30d' | '90d' }
export interface Accent { ochre: string; ochreLight: string; passband: string; passbandSoft: string; hairline: string; ruleOchre: string }

export interface RecCardProps {
  kind?: 'release';
  id: string; title: string; artist: string; artUrl: string | null; itemUrl: string | null;
  /** "14 fans who own 6 of yours" */
  reason: string;
  supporters?: number;
  playing?: boolean; wishlisted?: boolean; wishlistBusy?: boolean;
  /** The track list and cart row, composed from kit/WishlistExtras (tracks load on dwell; `loading`, `note`). */
  extras?: WishlistExtrasProps;
  onPlay?: () => void; onWishlist?: (on: boolean) => void; onNotForMe?: () => void;
}
export interface FanCardProps {
  kind: 'fan';
  id: number; url: string | null;
  /** The username slug or, without one, "A fan" (never an id in the copy or in an attribute, AC-18). */
  label: string;
  /** "owns 23 of yours · 3,918 items" or "owns 23 of yours" */
  sharedLine: string;
  /** "12 recent purchases you don't own" */
  unownedLine?: string;
  /** How many of their purchases Play queues; 0 disables Play. */
  count: number;
  playing?: boolean; following?: boolean;
  /** Follow reads "Following…", is aria-disabled and aria-busy, and ignores a press; never natively `disabled`. */
  followBusy?: boolean;
  followError?: string;
  onPlay?: () => void; onFollow?: (on: boolean) => void; onNotForMe?: () => void;
}
export interface RecommendHeader {
  fans: number; items: number;
  extendedAt: number | null; now: number;
  score: { heldOut: number; recovered: number; k: number } | null;
  early?: boolean; earlyFans?: number;
  /** "Balanced · whole collection" */
  asked: string;
  /** "Built 2 h ago" */
  generatedLabel: string;
}
export interface RecommendFeedProps {
  header: RecommendHeader;
  cards: Array<RecCardProps | FanCardProps>;
  /** More pages exist; the caller observes the sentinel `[data-bandpass-slot="more"]` and appends. */
  more?: boolean; loading?: boolean;
  undo?: { label: string; onUndo: () => void };
  empty?: { text: string; action?: { label: string; onPress: () => void } };
  /** Called once with the sentinel element on mount, for the caller's IntersectionObserver. */
  onMore?: (sentinel: HTMLElement | null) => void;
  reducedMotion?: boolean;
  width?: number;
  accent?: Accent | null;
}
export interface RecsControlsProps {
  settings: GenerateSettings; explore: ExploreLevel;
  graph: { fans: number; items: number } | null; collecting: boolean;
  state: 'idle' | 'generating' | 'done' | 'failed';
  hiddenCount?: number;
  onChange?: (s: GenerateSettings) => void; onOpenOptions?: () => void; onClearHidden?: () => void;
}

export declare function ago(t: number, now: number): string;
export declare function RecCard(p: RecCardProps): JSX.Element;
export declare function FanCard(p: FanCardProps): JSX.Element;
/** The recommendations feed, in a closed root of the caller's in place of Bandcamp's story list; one 3 px accent top edge, a 1 px accent edge on every card. */
export declare function RecommendFeed(p: RecommendFeedProps): JSX.Element;
/** The recommendations tab's controls in the rail (What, Taste, Seed, the exploration line, the status, Hidden · Clear); Build feed is the rail's footer. */
export declare function RecsControls(p: RecsControlsProps): JSX.Element;
