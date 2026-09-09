export interface WishlistTrack {
  id?: number | string;
  /** Track number as printed. */
  n?: number;
  title?: string;
  duration?: number;
  /** Minimum for this track, from tralbum_details. Used on the per-track buy control. */
  price?: number;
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
  /** Per-track cart state, keyed by track id. 'none' hides that row's buy control. */
  trackStates?: Record<string, 'idle' | 'pending' | 'incart' | 'owned' | 'none'>;
  playingTrackId?: number | string;
  /** Uniform list height — the C2 decision. Every card gets the same one. */
  listHeight?: number;
  /** The release call has not landed yet. */
  loading?: boolean;
  /** The pointer is coarse (touch): the per-track buy is always revealed, never only on
      hover or focus. The caller detects this (`matchMedia('(pointer: coarse)')`). */
  coarse?: boolean;
  /** Release title, for the track list's `aria-label="Tracks on <title>"`. Falls back to
      the bare "Tracks" when omitted. */
  albumTitle?: string;
  /** Shown in the cart row's price slot in place of the price, e.g. "Could not add. Try again." */
  cartError?: string;
  onPlayTrack?: (track: WishlistTrack) => void;
  onBuyTrack?: (track: WishlistTrack) => void;
  onAddToCart?: () => void;
  onArtist?: () => void;
  /** Fires when the "view cart" link (shown once the release is in the cart) is pressed. */
  onViewCart?: () => void;
}
/**
 * Mount inside `.item-details-container`, replacing `.collection-item-fav-track`, and
 * unhide the container. Leave `.collection-item-actions` and `.collected-by` alone —
 * the actions row's wishlist item is how an item is removed.
 *
 * Track rows are real buttons, named "<n>. <title>, <duration>"; focusing one scrolls it
 * into view inside the list. The per-track buy is in the DOM whenever the row can act,
 * revealed on hover or focus-within (always on `coarse`), and ignores a click for its
 * first 150 ms so a pointer crossing the row cannot spend. Owned and preorder/unpurchasable
 * release states render no cart row at all (005 C1).
 */
export declare function WishlistExtras(props: WishlistExtrasProps): JSX.Element;
