export interface PlayerBarProps {
  track?: { id?: number | string; title?: string; artist?: string; album?: string; artUrl?: string; duration?: number };
  position?: number;
  buffered?: number;
  playing?: boolean;
  wishlisted?: boolean;
  /** Shown on the Queue pill; 0 hides it. */
  queueCount?: number;
  /** Shown on the Album pill; 0 hides it. */
  albumCount?: number;
  /** Which drawer is open. Pass the matching drawer element as children. */
  drawer?: 'none' | 'queue' | 'album';
  onPlayPause?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onSeek?: (seconds: number) => void;
  onWishlist?: () => void;
  onOpen?: () => void;
  onDrawer?: (drawer: 'none' | 'queue' | 'album') => void;
  /** position:fixed to the viewport bottom. Off for cards and docs. */
  fixed?: boolean;
  showMark?: boolean;
  children?: React.ReactNode;
}
export declare function PlayerBar(props: PlayerBarProps): JSX.Element;
