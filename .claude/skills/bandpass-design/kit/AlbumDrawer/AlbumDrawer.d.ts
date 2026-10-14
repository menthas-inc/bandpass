export interface AlbumDrawerProps {
  album?: { title?: string; artist?: string; label?: string; year?: number | string; artUrl?: string };
  /** `price` is the track's own (the minimum when name-your-price); a row without one gets no cart button (2026-09-08). */
  /** `streamable: false` (2026-10-07): Bandcamp streams no audio for it; the row is faded, named "<title> can't be played", and its press does nothing. */
  tracks?: Array<{ id?: number | string; n?: number; title?: string; duration?: number; price?: number; streamable?: boolean }>;
  /** ISO code for the track prices. */
  currency?: string;
  /** Track ids already in the cart: their button is filled and pressed. */
  inCartIds?: Array<number | string>;
  cartPendingId?: number | string;
  /** Track ids the person owns (tweak 2026-10-14): the owned glyph in a 20 px slot between the heart and the cart, named "You own this". Omit to draw no slot. */
  ownedIds?: Array<number | string>;
  /** Add one track to the cart at its price; omit to hide the row buttons. */
  /** A track without a price keeps its cart, disabled and named "<title> can't be added to cart" (2026-09-15 night). */
  onCartTrack?: (track: object) => void;
  /** id of the track currently playing; gets the passband fill. */
  currentId?: number | string;
  /** 2 in the design system's full-width bar; the extension passes 1 in its narrower bar (2026-09-08). */
  columns?: number;
  /** Height of the scrolling track list; 240 by default, 352 (eight rows) in the extension. */
  maxHeight?: number | string;
  wishlistPending?: boolean;
  /** The person follows the artist; the button reads "Following" and is pressed. */
  following?: boolean;
  followPending?: boolean;
  /** Track ids in the person's wishlist: their heart is filled and pressed (2026-09-14). */
  wishlistedTrackIds?: Array<number | string>;
  /** Toggle one track in the wishlist; omit to hide the row hearts. Queue all is gone: the first track pressed queues the rest. */
  onWishlistTrack?: (track: object) => void;
  /** Omit to hide "Wishlist album" (the extension does since 2026-09-08: the bar's heart covers it). */
  onWishlist?: () => void;
  /** Follow or unfollow the artist; omit to hide the button. */
  onFollow?: () => void;
  onOpen?: () => void;
  onPlayTrack?: (track: object) => void;
}
export declare function AlbumDrawer(props: AlbumDrawerProps): JSX.Element;
