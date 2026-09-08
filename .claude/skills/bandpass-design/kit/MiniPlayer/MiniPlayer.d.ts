export interface MiniPlayerProps {
  title?: string;
  artist?: string;
  /** Built by the caller from an art id; rendered as an `<img>`. */
  artUrl?: string;
  playing?: boolean;
  /** Restored from a previous session: a stream needs the feed page. Shows "Open the feed to resume" with a button. */
  needsFeed?: boolean;
  onPlayPause?: () => void;
  onOpenFeed?: () => void;
}
/** The popup's glance at the player: art, title, artist, one control. */
export declare function MiniPlayer(props: MiniPlayerProps): JSX.Element;
