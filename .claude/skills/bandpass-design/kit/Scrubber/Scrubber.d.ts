export interface ScrubberProps {
  /** Playhead in seconds. */
  position?: number;
  /** Track length in seconds. */
  duration?: number;
  /** Fraction 0–1 of the stream already loaded. */
  buffered?: number;
  /** Fired on pointer release or arrow key, with the new position in seconds. */
  onSeek?: (seconds: number) => void;
  /** 'dark' for the ink player bar, 'light' for paper surfaces. */
  tone?: 'dark' | 'light';
  /** Height of the pointer target. 40 is the default and the reason this exists. */
  hitHeight?: number;
  railHeight?: number;
  railHeightActive?: number;
  /** Right-hand readout: time left (default) or track length. */
  rightTime?: 'remaining' | 'total';
  showTimes?: boolean;
  timeWidth?: number;
  label?: string;
}
export declare function Scrubber(props: ScrubberProps): JSX.Element;
