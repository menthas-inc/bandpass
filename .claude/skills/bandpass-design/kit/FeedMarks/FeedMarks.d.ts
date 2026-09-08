export interface StoryBadgeProps {
  /** Total supporters for the item (`also_collected_count`). Omit to hide. */
  supporters?: number;
  /** How many of those you follow — what the reordered feed ranks on. Omit to hide. */
  following?: number;
  label?: string;
  corner?: 'top-right' | 'top-left';
}
export declare function StoryBadge(props: StoryBadgeProps): JSX.Element;

export interface TrackCountProps {
  /** Tracks on the release. Renders nothing when absent. */
  count?: number;
  /** Renders nothing unless this is 'album'. */
  itemType?: 'album' | 'track';
  corner?: 'top-left' | 'top-right';
  /** Optional — wire to opening the album drawer. */
  onClick?: () => void;
}
export declare function TrackCount(props: TrackCountProps): JSX.Element | null;

export interface FeedReceiptProps {
  orderLabel?: string;
  rangeLabel?: string;
  shown?: number;
  total?: number;
  width?: number | string;
  onReset?: () => void;
  resetLabel?: string;
}
export declare function FeedReceipt(props: FeedReceiptProps): JSX.Element;

export declare function FeedMarks(): null;
