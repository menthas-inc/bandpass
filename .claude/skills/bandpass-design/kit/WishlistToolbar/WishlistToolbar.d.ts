export interface WishlistToolbarProps {
  /** Items in the grid. 0 renders the empty state ("Nothing here yet") and no Play all. */
  items?: number;
  /** Tracks across every item whose release call has landed. Shown as "N tracks known"
      only once greater than zero. */
  trackCount?: number;
  playing?: boolean;
  /** True when there is a paused release to pick back up. While `!playing`, the button
      reads "Resume" instead of "Play all" (still the play glyph). No effect while playing. */
  resumable?: boolean;
  /** 1-based position in the current release, shown while playing. */
  playingIndex?: number;
  /** Tracks in the current release, paired with playingIndex as "playing track n of k". */
  playingOf?: number;
  /** How many items have their track list; shown as "tracks loaded for k of N" only
      when set and the grid is 200 items or fewer. */
  loadedFor?: number;
  onPlayAll?: () => void;
  marked?: boolean;
  /** Announced by the toolbar's own visually-hidden aria-live="polite" region. */
  liveRegion?: string;
}
/**
 * The row between the tabs and the grid (005 C2). No order chips — left out until
 * ordering is built here (the person's call, 2026-09-09). Play all takes a 44 px hit
 * area and ochre-light fill with ink text at rest and on hover — hover signals with an
 * inset ink edge, never a darker fill; digits in every count are in the mono face, the
 * words in the UI face. No aria-pressed: the button's changing name is the state.
 */
export declare function WishlistToolbar(props: WishlistToolbarProps): JSX.Element;
