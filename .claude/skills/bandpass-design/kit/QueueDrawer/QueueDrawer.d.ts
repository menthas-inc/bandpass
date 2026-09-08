export interface QueueDrawerProps {
  /** `artUrl` renders as an `<img>`; rows are a play button and a remove button, both always present. */
  tracks?: Array<{ id?: number | string; title?: string; artist?: string; artUrl?: string; duration?: number }>;
  /** 2 in the design system's full-width bar; the extension passes 1 in its narrower bar (2026-09-08). */
  columns?: number;
  /** Height of the scrolling list; 260 by default, 352 (eight rows) in the extension. */
  maxHeight?: number | string;
  onClear?: () => void;
  onShuffle?: () => void;
  onPlay?: (track: object, index: number) => void;
  onRemove?: (track: object, index: number) => void;
}
export declare function QueueDrawer(props: QueueDrawerProps): JSX.Element;
