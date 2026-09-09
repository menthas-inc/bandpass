export interface WishlistToolbarProps {
  /** Items in the grid. */
  items?: number;
  /** Tracks across every item whose release call has landed. */
  trackCount?: number;
  playing?: boolean;
  /** 1-based position in the run, shown while playing. */
  playingIndex?: number;
  /** How many items have their track list; omit to hide the readout. */
  loadedFor?: number;
  orders?: Array<{ id: string; label: string }>;
  order?: string;
  /** False renders the order chips disabled — the placeholder until the rail lands here. */
  ordersEnabled?: boolean;
  onPlayAll?: () => void;
  onOrder?: (id: string) => void;
  marked?: boolean;
}
export declare function WishlistToolbar(props: WishlistToolbarProps): JSX.Element;
