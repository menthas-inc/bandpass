export interface StoryBadgeProps {
  /** 013: with a followed slice, "2 986 · 11 you follow": no word, no plus, so it fits a 210 px art beside the heard chip; `name` carries the full wording. */
  compact?: boolean;
  /** 013: without `onClick`, the chip is a named image (`role="img"`, this label) rather than `aria-hidden`: Bandpass's own collection card, where nothing else says the count. */
  name?: string;
  /** Total supporters for the item. Omit to hide. */
  supporters?: number;
  /** How many of those you follow, the story's own buyer included. Shown as "+N-1 others you follow"; one or fewer shows nothing. */
  following?: number;
  label?: string;
  corner?: 'top-right' | 'top-left';
  /** Static position, for a host that lays both chips out as one row. */
  inline?: boolean;
  /** When given, the chip renders as a `<button type="button">` named `aria-label={label}`,
      not `aria-hidden`, with `pointerEvents: 'auto'` — the wishlist grid wires this to
      forward a press to Bandcamp's own collectors link (005 AC-4). Omitted, the chip is
      the feed's original inert `aria-hidden` div. The button gets a 44px hit area around
      the drawn chip (the chip's own visual size never changes), with hover and focus
      treatment on the button variant only. */
  onClick?: () => void;
  /** Mapped to `aria-expanded` only when set — most callers don't toggle anything
      expanded, so the attribute is absent for them rather than defaulting to `false`. */
  expanded?: boolean;
}
/** Renders nothing when both counts are absent. */
export declare function StoryBadge(props: StoryBadgeProps): JSX.Element | null;

export interface NowPlayingProps { playing?: boolean; inline?: boolean; corner?: 'top-left' | 'top-right' }
export interface ArtPlayProps { label?: string; revealed?: boolean; /** Set while the card is the one in the player: drawn at all times, the pause glyph when true (2026-10-14). */ playing?: boolean; onClick?: () => void }
/** 011: the art's play control where the host draws none (the band page): the cover's 44 px ochre-light square with the play
    glyph at the art's bottom left, a real button named `label`. Always focusable; drawn when `revealed` or focused. */
export declare function ArtPlay(props: ArtPlayProps): JSX.Element;
export interface PlayCoverProps { playing?: boolean; box?: { left: number; bottom: number; width: number; height: number } }
/** The host's play glyph (18 x 20) or the pause bars in the same box, in `currentColor` (tweak 2026-10-14: shared with the recommendation card). */
export declare function CoverGlyph(props: { playing?: boolean }): JSX.Element;
/** Bandpass's play state drawn over Bandcamp's own play control while the card is in the player. */
export declare function PlayCover(props: PlayCoverProps): JSX.Element;
export interface SupportersNoteProps { supporters?: number; following?: number; label?: string; /** 009 slice 0: the Fans like you reason, "3 fans who own 2 of yours", after the counts. */ reason?: string }
/** The line between Bandcamp's "supported by" header and its thumbs: "30 supporters · +1 more you follow". */
export declare function SupportersNote(props: SupportersNoteProps): JSX.Element | null;
/** The chip on the card whose track is in the Bandpass player. */
export declare function NowPlaying(props: NowPlayingProps): JSX.Element;

export interface QueueButtonProps { onClick?: () => void; queued?: boolean; label?: string; queuedLabel?: string }
/** The per-card Queue control, mounted in the card's own actions row. */
export declare function QueueButton(props: QueueButtonProps): JSX.Element;

export interface FollowedNoteProps {
  /** Followed fans among the item's buyers, the story's own included; renders "+N-1 more you follow", nothing at one or fewer. */
  following?: number;
  label?: string;
}
/** Mounts under Bandcamp's "supported by" block, beside the art. */
export declare function FollowedNote(props: FollowedNoteProps): JSX.Element | null;

export interface HeardChipProps {
  /** Static position, for a host that lays the chips out as one row (playing, then heard, then the track count). */
  inline?: boolean;
  corner?: 'top-left' | 'top-right';
  /** False (2026-11-17): not heard yet; with `onMark`, the bare headphones in muted on paper, a button named "Mark as heard" with a 44 px hit area. Without `onMark`, nothing. Default true. */
  heard?: boolean;
  onMark?: () => void;
}
/** The person has heard this release (011): the headphones-and-check glyph at 24 px in ink on light ochre, no text, `role="img"` named "Heard",
    inert to the pointer. The left end of the art's top row on every card surface, after the playing chip when there is one; the two share a 34 px min-height. */
export declare function HeardChip(props: HeardChipProps): JSX.Element;

export interface TrackCountProps {
  /** Tracks on the release. Renders nothing under two. */
  count?: number;
  /** Renders nothing unless this is 'album'. */
  itemType?: 'album' | 'track';
  corner?: 'top-left' | 'top-right';
  inline?: boolean;
  /** Optional — wire to opening the album drawer. Makes the chip a button. */
  onClick?: () => void;
}
export declare function TrackCount(props: TrackCountProps): JSX.Element | null;

export interface FeedReceiptProps {
  /** One sentence in place of the filter text (the recommendations tab's receipt, 2026-09-10 night). */
  message?: string;
  /** The edge's colour for another mode (moss in the recommendations tab); ochre when omitted. */
  accent?: { ochre: string; hairline?: string; ground?: string; passbandSoft?: string } | null;
  /** Absent means the order is Bandcamp's and the receipt reads "Filtered". */
  orderLabel?: string;
  rangeLabel?: string;
  /** The active filters, e.g. "not in my collection, albums only". */
  filtersLabel?: string;
  /** Reads "N stories" when equal, "N of M stories" otherwise. */
  shown?: number;
  total?: number;
  /** Loaded cards older than the range, hidden by the rebuild; read as "N older hidden". */
  olderHidden?: number;
  /** Second stories of an item already shown, hidden (2026-09-14): "· 3 duplicates hidden". */
  duplicatesHidden?: number;
  /** Why the numbers are what they are: the feed ended, the cap was reached, the walk was cut short. */
  note?: string;
  /** Rebuild's progress; replaces the receipt text in the same node. */
  progress?: { label: string; done: number; of: number };
  onCancel?: () => void;
  /** Offered when buyer lists arrived after the last rebuild. */
  onRerank?: () => void;
  rerankLabel?: string;
  width?: number | string;
  /** Stacked layout for the rail (text above, actions below). Unused by the feed since 2026-09-09; the receipt is a row above the story list. */
  compact?: boolean;
  /** The row above the story list (2026-09-09): a 1 px hairline border on the ground, 12 px below, and the reset drawn as a 32 px bordered button. */
  toast?: boolean;
  onReset?: () => void;
  resetLabel?: string;
}
export declare function FeedReceipt(props: FeedReceiptProps): JSX.Element;

export declare function FeedMarks(): null;

export interface NowPlayingCoverProps {
  /** Pause glyph when true, play glyph when false. */
  playing?: boolean;
  onClick?: () => void;
  label?: string;
}
/** The play cover on host artwork, a button over the whole art (pulled 2026-09-09; the extension renders it as a real button). */
export declare function NowPlayingCover(props: NowPlayingCoverProps): JSX.Element;
