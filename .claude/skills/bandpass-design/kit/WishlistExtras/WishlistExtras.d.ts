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
  /** Release minimum, from tralbum_details.price. 0 renders as "free". */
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
  onPlayTrack?: (track: WishlistTrack) => void;
  onBuyTrack?: (track: WishlistTrack) => void;
  onAddToCart?: () => void;
  onArtist?: () => void;
}
/**
 * Mount inside `.item-details-container`, replacing `.collection-item-fav-track`, and
 * unhide the container. Leave `.collection-item-actions` and `.collected-by` alone —
 * the actions row's wishlist item is how an item is removed.
 */
export declare function WishlistExtras(props: WishlistExtrasProps): JSX.Element;
