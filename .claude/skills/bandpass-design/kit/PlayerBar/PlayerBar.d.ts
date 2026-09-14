export interface PlayerBarProps {
  /** `artUrl` is rendered as an `<img>`; the caller builds it from an art id on Bandcamp's image host. */
  track?: { id?: number | string; title?: string; artist?: string; album?: string; artUrl?: string; duration?: number };
  position?: number;
  buffered?: number;
  playing?: boolean;
  wishlisted?: boolean;
  /** The wishlist round trip is in flight. */
  wishlistPending?: boolean;
  /** The person follows the track's artist; the Follow pill reads "Following" and is pressed. */
  following?: boolean;
  /** The follow round trip is in flight. */
  followPending?: boolean;
  /** The cart button's name, e.g. "Add Album to cart · $9.00" or "In your cart" (2026-09-08). */
  cartLabel?: string;
  /** The release is in the person's cart: the ring fills and the button is pressed. */
  inCart?: boolean;
  cartPending?: boolean;
  /** A stream is being fetched; the line reads "Loading…". */
  busy?: boolean;
  /** Restored from a previous session, paused; the line says so until play. */
  restored?: boolean;
  /** A word from the player in the second line: "End of the feed", a skipped track. */
  note?: string | null;
  nextDisabled?: boolean;
  /** Polite live region text: announce every track change. */
  announce?: string;
  /** Shown on the Queue pill (queued plus what the run has next); the pill is always there while `onDrawer` is (2026-09-08), reading "Que" at 0 (the pills are abbreviated, 2026-09-09). */
  queueCount?: number;
  /** Shown on the Album pill ("Albm · n"); 0 hides it unless `albumPill` is set. */
  albumCount?: number;
  /** Keep the Album pill with no count, reading "Albm": a single track whose album is not loaded yet (the feed, 2026-09-09). */
  albumPill?: boolean;
  /** Which drawer is open. Pass the matching drawer element as children; it renders in `#bp-drawer`, a focusable region. */
  drawer?: 'none' | 'queue' | 'album';
  onPlayPause?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onSeek?: (seconds: number) => void;
  onWishlist?: () => void;
  /** Follow or unfollow the artist; omit to hide the button (an icon since 2026-09-08). */
  onFollow?: () => void;
  /** Add the release to Bandcamp's cart at its minimum; omit to hide the button. */
  onCart?: () => void;
  /** The price picker above the actions while a cart press waits for an amount (2026-09-14); null when none. */
  pricePicker?: import('../PricePicker/PricePicker').PricePickerProps | null;
  /** Open the track on Bandcamp in a new tab; omit to hide the control. */
  onOpen?: () => void;
  onDrawer?: (drawer: 'none' | 'queue' | 'album') => void;
  /** 0 to 1. Shown on the vertical volume column snapped to the bar's right (2026-09-09), which exists only while `onVolume` is given. Global: the caller feeds the player's level back so every tab agrees. */
  volume?: number;
  /** The slider (pointer, wheel, arrows, Home, End) and the speaker (mute, then the last level back) call this with 0 to 1. Omit to draw no column. */
  onVolume?: (level: number) => void;
  /** position:fixed to the viewport bottom. Off for cards and docs, and off in the extension, whose host is fixed and placed under the story column at 1.2 × its width (2026-09-08). The title block flexes so the bar fits that width. */
  fixed?: boolean;
  showMark?: boolean;
  children?: React.ReactNode;
}
export declare function PlayerBar(props: PlayerBarProps): JSX.Element;
