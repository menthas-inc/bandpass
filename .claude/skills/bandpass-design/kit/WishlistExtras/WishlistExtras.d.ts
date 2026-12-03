export interface WishlistTrack {
  id?: number | string;
  /** Track number as printed. */
  n?: number;
  title?: string;
  duration?: number;
  /** Minimum for this track, from tralbum_details. Used on the per-track buy control. */
  price?: number;
  /** False when Bandcamp streams no audio for it (011): the row is faded to 40 %, named "<title> can't be played",
      aria-disabled, with no hover fill, and its press does nothing; its buy stays. Absent means playable. */
  streamable?: boolean;
}
export interface WishlistExtrasProps {
  artist?: string;
  /** band_url (paging items) or url_hints.subdomain (cached items). Opens in a new tab. */
  artistUrl?: string;
  /** Shown as "on <label>" after the artist; text only, the page hands over no label url. */
  label?: string;
  tracks?: WishlistTrack[];
  /** Total tracks on the release; shown while the list is still filling. */
  trackCount?: number;
  currency?: string;
  /** Release minimum, from tralbum_details.price. 0 renders as "free". `undefined` means
      the release call has not landed yet — the cart row shows a disabled button with a
      blank price slot until then. */
  price?: number;
  /** Release-level cart state. `owned`, `preorder` and `unpurchasable` render no cart row
      at all — Bandcamp's own actions row already states each of them one line below. */
  cartState?: 'idle' | 'pending' | 'incart' | 'owned' | 'preorder' | 'unpurchasable';
  /** Per-track cart state, keyed by track id. 'none' hides that row's buy control; 'owned' hides it too and draws the owned
      glyph after the title, the row named "<n>. <title>, <duration>, you own this" (tweak 2026-10-14). */
  trackStates?: Record<string, 'idle' | 'pending' | 'incart' | 'none' | 'owned'>;
  playingTrackId?: number | string;
  /** The track list's cap, not its height: a short list is as tall as its tracks (2026-09-10 night). 130 by default, 104 when `narrow`.
      `'none'` (019 live pass): the whole list, no inner scroll, for story-shaped cards stacked one under another. */
  listHeight?: number | 'none';
  /** A card under 200 px wide (011, the band page's 168 px cards): the row's end slot 40 px, the list 104 px, "View cart" free to wrap. */
  narrow?: boolean;
  /** The release call has not landed yet. */
  loading?: boolean;
  /** The pointer is coarse (touch): the per-track buy is always revealed, never only on
      hover or focus. The caller detects this (`matchMedia('(pointer: coarse)')`). */
  coarse?: boolean;
  /** Release title, for the track list's `aria-label="Tracks on <title>"`. Falls back to
      the bare "Tracks" when omitted. */
  albumTitle?: string;
  /** Shown as a sibling status line under the cart row, e.g. "Could not add. Try again."
      The button's own name stays stable ("Add to cart · $7") whether or not this is set. */
  cartError?: string;
  /** Rendered inside the 130 px track list, after the rows, in the loading line's own
      style — "Tracks load when played" (capped) or "Could not load the tracks" (failed). */
  note?: string;
  /** The host page's colours where its ground is not the kit's paper (discover, 007): ink, muted, rule and the
      two row tints, derived from the card's own text colour. Omit on light pages: the tokens draw. */
  palette?: { ink: string; muted: string; rule: string; passband: string; passbandSoft: string };
  /** More like this (2026-11-17): the person's feed with Like this seeded by this release, opened in a new tab; a link in the
      top row before the count, named "More like <albumTitle>". Omit to draw none. */
  likeHref?: string;
  /** 027: More like this was pressed (pointerdown, or Enter's keydown), before the click navigates: the caller writes the list's record now. */
  onLikePress?: () => void;
  onPlayTrack?: (track: WishlistTrack) => void;
  /** With `askPrice` the picker opens first and the amount comes with the callback (2026-09-14). */
  askPrice?: boolean;
  /** Bandcamp's `is_set_price`: the picker is never offered, the press posts (2026-09-14 evening). */
  setPrice?: boolean;
  onBuyTrack?: (track: WishlistTrack, amount?: number) => void;
  onAddToCart?: (amount?: number) => void;
  onArtist?: () => void;
  /** Fires when the "View cart" link (shown once the release is in the cart) is pressed. */
  onViewCart?: () => void;
}
/**
 * Mount inside `.item-details-container`, in place of `.collection-item-fav-track`: the
 * port hides the tagline in place with an inline style, unhides `.collection-item-actions`,
 * and hides `.collected-by-header` and the host's own `.collection-item-artist` line — the
 * artist credit is ours here, drawn by this component instead.
 *
 * Track rows are real buttons, named "<n>. <title>, <duration>"; focusing one scrolls it
 * into view inside the list. The per-track buy is in the DOM whenever the row can act,
 * revealed on hover or focus-within (always on `coarse`). A pointer reveal ignores a
 * click for its first 150 ms so a pointer crossing the row cannot spend; a focus-within
 * or `coarse` reveal arms immediately. Owned and preorder/unpurchasable release states
 * render no cart row at all (005 C1).
 */
export declare function WishlistExtras(props: WishlistExtrasProps): JSX.Element;
