import type { WishlistExtrasProps } from '../WishlistExtras/WishlistExtras';

export interface Accent { ochre: string; ochreLight: string; passband: string; passbandSoft: string; hairline: string; ruleOchre: string }

export interface RecCardProps {
  kind?: 'release';
  id: string; title: string; artist: string; artUrl: string | null; itemUrl: string | null;
  /** "14 fans who own 6 of yours" */
  /** Why the card is there, by source (010): "more from Hyperdub · 4 fans like you", "on Sacred Bones Records · 1 fan like you", "3 fans like you", "Shares tags with 12 of yours"; 009's "14 fans who own 6 of yours" on an older record. Text, wrapping at the column's width; never in an attribute. */
  reason: string;
  /** 010: the story line by source: "Fans like you bought this." (fan-backed) or "Close to what you buy." (tags alone, no supporters note, no thumbs). */
  /** 027 slice C: 'near', a Nearby albums card: "Bought in the same company as <seed>." (with `seedTitle`). */
  story?: 'fans' | 'taste' | 'near';
  /** 020: a Like this card. The story line names the seed, "Fans of Untrue also bought this.", in place of "Fans like you"; text, never markup. */
  seedTitle?: string;
  supporters?: number;
  /** The card plays: the feed's ochre cover with the pause bars on the art's play control and the playing chip at the art's top left (tweak 2026-10-14). */
  playing?: boolean;
  /** The card is in the player, paused: the same cover with the play glyph and the chip reading paused. At rest the control is Bandcamp's own dark square. */
  paused?: boolean;
  wishlisted?: boolean; wishlistBusy?: boolean;
  /** 011: the person has heard this release: the heard chip at the art's top left. */
  heard?: boolean;
  /** The track list under the art for an album, composed from kit/WishlistExtras (tracks load on dwell; `loading`, `note`;
      `onBuyTrack` and `trackStates` for its per-track adds). Its own artist line and cart row are not drawn. Omit for a track. */
  extras?: WishlistExtrasProps;
  /** A track recommendation's own cart control in the row, in place of a one-row list (2026-09-10 night): "Add track $2". Buy now itself is Bandcamp's link to `itemUrl`. */
  track?: { price?: number; currency?: string; state: 'idle' | 'pending' | 'incart' | 'owned' | 'unpurchasable'; onAdd: (amount?: number) => void };
  /** "Buy at the minimum" off: every cart control on the card asks the price first (2026-09-14). */
  askPrice?: boolean;
  /** The band's page for the artist line (the item page's origin); plain text when unknown. */
  artistUrl?: string | null;
  /** The band's photo for the sidebar, where the host draws the actor's; a blank box until the release is known. Never the mark: the work is theirs. */
  avatarUrl?: string | null;
  /** The host's follow link under the avatar: Follow / Following for the band; `busy` while a press waits. */
  follow?: { on: boolean; busy?: boolean; onToggle: (on: boolean) => void };
  /** The first supporters as the host's row draws them: the 42 px image (null for none), the fan's page (null when unknown), the name. Absent until the buyer list ran. */
  thumbs?: Array<{ url: string | null; href: string | null; name: string }>;
  /** The release's tags for the footer, as the host's story footer draws them; the footer reads `footer` ("recommended") until they are known. */
  tags?: Array<{ name: string; url: string }>;
  /** The footer's line while the tags are unknown; "recommended · 1,284 supporters" (from `supporters`) when omitted. */
  footer?: string;
  /** Play on the playing card (`playing`) reads Pause and the caller pauses. */
  /** More like this (2026-11-17): the person's feed with Like this seeded by this card, in a new tab; ours in the actions row after Not for me. */
  likeHref?: string;
  /** 027: More like this was pressed (pointerdown, or Enter's keydown), before the click navigates: the caller writes the list's record now. */
  onLikePress?: () => void;
  /** 2026-11-17: an unheard card's art offers Mark as heard (the heard chip's off state); pressed, this. */
  onMarkHeard?: () => void;
  onPlay?: () => void; onWishlist?: (on: boolean) => void; onNotForMe?: () => void;
}
/** 023: when and where the For you list was built, shown at the top of the rail's block. */
export interface BuiltInfo {
  /** "Built on the server, 27 Nov", "Last built 12 Nov, the server did not answer" */
  line: string;
}
/** 027 AC-10: the links to the last Like this requests. */
export interface LikeRecentsProps {
  /** Newest first. `title` and `artist` are the server's answer's words for the seed (an artist's or a label's name the device's own lookup's); text, never markup. `href` opens that list in a new tab. */
  items: Array<{ id: string; title: string; artist?: string; at: number; href: string }>;
  now: number;
  onClear?: () => void;
  /** Just cleared: the head reads "Cleared · Undo" in place for as long as this is given. */
  undo?: { onUndo: () => void } | null;
}
export interface RecommendFeedProps {
  cards: RecCardProps[];
  /** More pages exist; the caller observes the sentinel `[data-bandpass-slot="more"]` and appends. */
  more?: boolean; loading?: boolean;
  empty?: { text: string; action?: { label: string; onPress: () => void } };
  /** 027: the Like this tab with no list chosen: its links, drawn where `empty` would be whenever there is a row or an Undo to show. */
  recents?: LikeRecentsProps;
  /** Called once with the sentinel element on mount, for the caller's IntersectionObserver. */
  onMore?: (sentinel: HTMLElement | null) => void;
  width?: number;
  accent?: Accent | null;
}
/** 023: the For you tab's own lines. The list is the server's nightly one, so there is no source or knob here. */
export interface RecsControlsProps {
  built?: BuiltInfo | null;
  /** 023 tweak (2026-12-03): one line under the built line, in ink, when the server has a newer list than the one drawn ("A newer list is ready."); the caller fills Refresh list (`dirty`) with it. Text, never markup. */
  newer?: string;
  /** 'generating': the list is being read from the server ("Reading the list…"). 'failed': `failedReason`, in ink. */
  state?: 'idle' | 'generating' | 'done' | 'failed';
  /** Why the read gave no list, one of our own sentences ("No list yet. The server builds one each night."); "Could not read the list. Try again" when absent. Text, never markup. */
  failedReason?: string;
  hiddenCount?: number; onClearHidden?: () => void;
}

/** 019 Like this: the tab's field, its status line and the hidden row; Find similar is the rail's footer. */
export interface LikeControlsProps {
  /** The field's text, held by the caller; never stored. */
  draft?: string;
  onDraft?: (text: string) => void;
  /** Enter in the field. */
  onSubmit?: () => void;
  /** "Looking it up…", "Finding similar…", a failure's reason; text, never markup. */
  status?: string | null;
  /** A failure's line is drawn in ink; progress in the muted grey. */
  tone?: 'error' | null;
  /** 020: where and when the list on screen was built, under the field in the muted grey ("Built on the server, 19 Nov", "Last built 12 Nov"); text, never markup. */
  note?: string | null;
  /** 027 slice C (AC-16): Similar by, under the field: the engines as chips (Fans also bought, Nearby albums), the one the list is from marked; absent, no switch. */
  engines?: Array<{ id: string; label: string }>;
  engine?: string;
  onEngine?: (id: string) => void;
  /** Blocked while a list is asked for (aria-disabled, focus kept), and one muted line under the group (why Nearby albums could not answer). */
  engineGroup?: { blocked: boolean; line: string | null };
  hiddenCount?: number; onClearHidden?: () => void;
}
export declare function ago(t: number, now: number): string;
/** A recommended release in Bandcamp's own story card, measurement for measurement; the accent's edges are the only tell. */
export declare function RecCard(p: RecCardProps): JSX.Element;
/** The recommendations feed, in a closed root of the caller's in place of Bandcamp's story list: story-shaped cards one under another, each with the accent's edge; nothing above them. */
export declare function RecommendFeed(p: RecommendFeedProps): JSX.Element;
/** The For you tab's lines in the rail (the built line, the read's status, Hidden · Clear); Refresh list is the rail's footer. Draws nothing with nothing to say. */
export declare function RecsControls(p: RecsControlsProps): JSX.Element;
/** 027: the links view; draws nothing with no row and nothing to undo. */
export declare function LikeRecents(p: LikeRecentsProps): JSX.Element | null;
/** 019: a labelled field, 44 px tall, 400 characters at most; keys, input and pastes stop at the root; Escape clears the draft. */
export declare function LikeControls(p: LikeControlsProps): JSX.Element;
