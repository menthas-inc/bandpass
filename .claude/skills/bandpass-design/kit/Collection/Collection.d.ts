/** 013: a fan's collection in the person's order, on the fan page's collection tab. */

export interface CollectionOrder {
  id: string;
  label: string;
  /** The chosen order's accessible name in each direction, e.g. "Supporters, most first" / "Supporters, fewest first". */
  names?: { forward: string; reversed: string };
  /** A shuffle (2026-11-10): ↻ in place of the arrow and "Press again to reshuffle"; the caller reshuffles on a second press. */
  shuffle?: boolean;
}
export interface CollectionFilterRow { id: string; label: string; /** How many read items this filter alone keeps. */ count?: number; on?: boolean }
export interface CollectionLine { text: string; /** One press on the line: Read all, Stop, Read the rest, Ask for the next 800, Clear filters, Try again. */ action?: { label: string; onPress: (e: Event) => void } }

export interface CollectionControlsProps {
  orders?: CollectionOrder[];
  order?: string;
  /** The chosen order runs the other way: an up arrow and its reversed name. Pressing the chosen order again asks `onOrder` with the same id; the caller flips. */
  reversed?: boolean;
  /** The press's event rides along so the caller can check it is the person's. */
  onOrder?: (id: string, e: Event) => void;
  filters?: CollectionFilterRow[];
  onFilter?: (id: string, on: boolean, e: Event) => void;
  /** "84 shown · 1,200 read of 3,918". */
  status?: string;
  lines?: CollectionLine[];
  /** The polite live region's text: the order applied, a read finished or stopped, the shown count. */
  announce?: string;
  /** 033: "Your scenes" on its own last line, the row's filter toggles named with their counts. Absent, not drawn. */
  scenes?: SceneGroupProps;
  /** 033: a scene's toggle (`s<node>` or `none`), or `more` (draw the rest) or `clear` (None: every one off). */
  onScene?: (id: string, on: boolean, e: Event) => void;
}
/** 033: the fan's own scenes over a list. `rows` in their drawn order, `Not in your scenes` (`none`) last; `more` how many are folded
 *  under More scenes; `waiting` the first answer is out: the head and one line's height are held. */
export interface SceneGroupProps { rows: Array<{ id: string; label: string; count: number; on: boolean }>; more: number; waiting: boolean }
/**
 * The row between the tabs and the grid, the grid's width (zone B; the feed's rail does not fit beside the fan page's
 * 1,256 px grid at 1,440 px). A block Bandpass owns: our ground, the ochre top edge. The orders are one radio group
 * (roving tabindex, arrow keys, Home and End); the filters are checkboxes; every press has a 44 px hit area.
 */
export declare function CollectionControls(props: CollectionControlsProps): JSX.Element;

export interface CollectionFrameProps {
  /** The region's name; "Bandpass's collection grid" when absent. 026: "Bandpass's wishlist grid" on a wishlist. */
  label?: string;
  /** The region's heading, read by assistive technology and focused when the block replaces Bandcamp's grid: "84 of 312, sorted by supporters, most first". */
  heading?: string;
  /** "Show Bandcamp's grid": back to purchase order with no filter, Bandcamp's grid shown exactly as it was. */
  onShowHost?: (e: Event) => void;
  /** "Show 100 more", drawn only with both `onMore` and `moreLabel`. */
  onMore?: (e: Event) => void;
  moreLabel?: string;
  /** Bandcamp's own grid width, measured before it was hidden (1,256 px at five columns); absent, the cards wrap in the wrapper's width plus the bleed. */
  gridWidth?: number;
  /** The heading, for focus when the frame replaces Bandcamp's grid. */
  headRef?: (el: HTMLElement | null) => void;
  /** The end marker ("Skip the grid" lands there; so does focus when the last "Show more" goes). */
  endRef?: (el: HTMLElement | null) => void;
  children?: unknown;
}
/** The block standing in for Bandcamp's collection grid: a region named "Bandpass's collection grid" with the ochre top edge, a heading, its head (Show Bandcamp's grid; Skip the grid, a button), the cards on the host's 10 px bleed so they wrap as Bandcamp's do, "Show 100 more" and an end marker. */
export declare function CollectionFrame(props: CollectionFrameProps): JSX.Element;

export interface CollectionCardProps {
  /** From Bandcamp's answer: rendered as text, never markup. */
  title?: string;
  /** Absent, no "by" line: on the fan page the extras draw the artist, as on Bandcamp's own treated cards. */
  artist?: string;
  /** Built by the art-url helper from a numeric art id only. */
  artUrl?: string;
  /** The release's own page on its Bandcamp subdomain, validated by the adapter; absent, the title is plain text. */
  itemUrl?: string;
  /** Bandcamp's own buy link for the release (the adapter's), absent with no item url. */
  buyUrl?: string;
  /** The person owns it: "You own this" where the wishlist control would be, and no buy now. */
  owned?: boolean;
  wishlisted?: boolean;
  /** Bandcamp's own wishlist call, as the person. Omitted, no control. */
  onWishlist?: (e: Event) => void;
  /** The art is a button: play the release from its first track. The caller checks the event is the person's. */
  onPlay?: (e: Event) => void;
  /** Default "Play <title>". */
  playLabel?: string;
}
/**
 * Bandcamp's `li.collection-item-container`, measurement for measurement (`HOST.cc*`, collection.css): 230 px wide, at
 * least 360 tall, children 9 px in, the 210 px art, the title 700 14/16 and "by artist" 12 px in `.item-link`'s grey,
 * the actions row in the host's blue. Two empty slots for the extension to fill: `[data-slot="art"]` (the chip row and
 * the playing cover, over the art) and `[data-slot="extras"]` (WishlistExtras, under the title). No "New" ribbon: it is
 * drawn from a third party's purchase date, in Bandcamp's cyan.
 */
export declare function CollectionCard(props: CollectionCardProps): JSX.Element;
