import type { WishlistExtrasProps } from '../WishlistExtras/WishlistExtras';

export type ExploreLevel = 'light' | 'normal' | 'wide';
export interface GenerateSettings { what: 'releases' | 'fans' | 'both'; taste: 0 | 1 | 2; seed: 'all' | '90d'; recent: boolean; count: 20 | 50 }

export interface RecCardProps {
  id: string; title: string; artist: string; artUrl: string | null; itemUrl: string | null;
  /** "14 fans who own 6 of yours" */
  reason: string;
  supporters?: number;
  playing?: boolean; wishlisted?: boolean; wishlistBusy?: boolean;
  /** The track list and cart row, composed from kit/WishlistExtras (tracks load on dwell; `loading`, `note`). */
  extras?: WishlistExtrasProps;
  onPlay?: () => void; onWishlist?: (on: boolean) => void; onNotForMe?: () => void;
}
export interface FanRowProps {
  fanId: number; url: string | null;
  /** The username slug or, without one, "A fan" (never an id in the copy or in an attribute, AC-18). */
  label: string;
  /** "owns 23 of yours · 3,918 items" or "owns 23 of yours" */
  sharedLine: string;
  /** "12 recent purchases you don't own" */
  unownedLine?: string;
  following: boolean;
  /** Follow reads "Following…", is aria-disabled and aria-busy, and ignores a press; never natively `disabled`, so focus survives the flip (the kit's rule since 005). */
  followBusy?: boolean;
  /** "Could not follow. Try again" or Bandcamp's read-only line, as a status line under the row. */
  followError?: string;
  onFollow?: (on: boolean) => void; onNotForMe?: () => void;
}
export interface RecommendHeader {
  fans: number; items: number;
  /** When the graph last grew, or null before the first collection ("not extended yet"). */
  extendedAt: number | null; now: number;
  /** "Of {heldOut} purchases held back, {recovered} came back in the top {k}"; null reads "Not scored yet". */
  score: { heldOut: number; recovered: number; k: number } | null;
  explore: ExploreLevel;
  /** "Early: Bandpass has N fans of the 100 it needs". Also drawn when `fans` is under `earlyFans` (100). */
  early?: boolean; earlyFans?: number;
  /** "20 releases · Balanced · whole collection" */
  asked: string;
  /** "Generated 2 h ago" (build it with `ago`). */
  generatedLabel: string;
}
export interface RecommendBlockProps {
  header: RecommendHeader;
  releases: RecCardProps[]; fans: FanRowProps[];
  /** Collapsed shows at most `strip` cards (fan rows fill what the strip leaves); expanded shows all. */
  expanded: boolean;
  /** Cards shown collapsed, default 6. 0 collapses to the header alone (Hide). */
  strip?: number;
  /** Fills the header's fixed undo slot, which keeps its width either way (item 9). */
  undo?: { label: string; onUndo: () => void };
  empty?: { text: string; action?: { label: string; onPress: () => void } };
  onShowAll?: () => void; onHide?: () => void; onOpenPanel?: () => void;
  /** "Skip to the feed", the block's first focusable. */
  onSkip?: () => void;
  /** No transition anywhere in the block. */
  reducedMotion?: boolean;
  /** The story column's width, 645 by default. */
  width?: number;
}
export interface RecommendPanelProps {
  settings: GenerateSettings; explore: ExploreLevel;
  graph: { fans: number; items: number } | null; collecting: boolean;
  state: 'idle' | 'generating' | 'done' | 'failed'; progress?: { done: number; of: number };
  hiddenCount?: number;
  /** No transition on the progress fill. */
  reducedMotion?: boolean;
  onChange?: (s: GenerateSettings) => void; onGenerate?: () => void; onCancel?: () => void;
  /** Called on Escape and on Close; the caller returns focus to the rail row's Open. */
  onClose?: () => void;
  onOpenOptions?: () => void; onClearHidden?: () => void;
}

/** "just now", "12 min ago", "2 h ago", "3 d ago". */
export declare function ago(t: number, now: number): string;
export declare function RecCard(p: RecCardProps): JSX.Element;
export declare function FanRow(p: FanRowProps): JSX.Element;
/**
 * The block above the story list, in a closed shadow root of the caller's: the mark at the
 * rail's size on its left and one 2 px ochre top edge on the whole block (tier 1); nothing
 * inside carries ochre text or a second edge. Focus order: Skip to the feed, the disclosure,
 * the header controls, the cards, the fan rows.
 */
export declare function RecommendBlock(p: RecommendBlockProps): JSX.Element;
/**
 * The panel body for the rail's `extra` slot, under the Recommendations row. Segmented rows
 * of real radio buttons, Recent as a switch, Generate in the rail's filled idiom or Cancel
 * with a 2 px ochre progress while generating. Focus moves to the first control on mount.
 */
export declare function RecommendPanel(p: RecommendPanelProps): JSX.Element;
