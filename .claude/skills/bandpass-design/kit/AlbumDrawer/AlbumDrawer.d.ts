export interface AlbumDrawerProps {
  album?: { title?: string; artist?: string; label?: string; year?: number | string; artUrl?: string };
  tracks?: Array<{ id?: number | string; n?: number; title?: string; duration?: number }>;
  /** id of the track currently playing; gets the passband fill. */
  currentId?: number | string;
  columns?: number;
  wishlistPending?: boolean;
  /** The person follows the artist; the button reads "Following" and is pressed. */
  following?: boolean;
  followPending?: boolean;
  onQueueAll?: () => void;
  onWishlist?: () => void;
  /** Follow or unfollow the artist; omit to hide the button. */
  onFollow?: () => void;
  onOpen?: () => void;
  onPlayTrack?: (track: object) => void;
}
export declare function AlbumDrawer(props: AlbumDrawerProps): JSX.Element;
