export interface QueueDrawerProps {
  /** `artUrl` renders as an `<img>`; rows are a play button and a remove button, both always present. */
  tracks?: Array<{ id?: number | string; title?: string; artist?: string; artUrl?: string; duration?: number }>;
  columns?: number;
  onClear?: () => void;
  onShuffle?: () => void;
  onPlay?: (track: object, index: number) => void;
  onRemove?: (track: object, index: number) => void;
}
export declare function QueueDrawer(props: QueueDrawerProps): JSX.Element;
