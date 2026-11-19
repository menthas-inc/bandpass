import type { WishlistExtrasProps } from '../WishlistExtras/WishlistExtras';

export type ExploreLevel = 'light' | 'normal' | 'wide';
/** The seed window also bounds Recent (2026-09-10 rework); the feed pages twenty at a time. 012: three sources, no Both. */
export interface GenerateSettings { what: 'albums' | 'labels' | 'fans' | 'local'; taste: 0 | 1 | 2; seed: 'all' | '30d' | '90d' }
export interface Accent { ochre: string; ochreLight: string; passband: string; passbandSoft: string; hairline: string; ruleOchre: string }

export interface RecCardProps {
  kind?: 'release';
  id: string; title: string; artist: string; artUrl: string | null; itemUrl: string | null;
  /** "14 fans who own 6 of yours" */
  /** Why the card is there, by source (010): "more from Hyperdub · 4 fans like you", "on Sacred Bones Records · 1 fan like you", "3 fans like you", "Shares tags with 12 of yours"; 009's "14 fans who own 6 of yours" on an older record. Text, wrapping at the column's width; never in an attribute. */
  reason: string;
  /** 010: the story line by source: "Fans like you bought this." (fan-backed) or "Close to what you buy." (tags alone, no supporters note, no thumbs). */
  story?: 'fans' | 'taste';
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
  /** 2026-11-17: an unheard card's art offers Mark as heard (the heard chip's off state); pressed, this. */
  onMarkHeard?: () => void;
  onPlay?: () => void; onWishlist?: (on: boolean) => void; onNotForMe?: () => void;
}
/** A person card's sidebar shows the fan's photo when a buyer or follow list carried its id; a blank box otherwise. */
export interface FanCardProps {
  avatarUrl?: string | null;
  kind: 'fan';
  id: number; url: string | null;
  /** The username slug or, without one, "A fan" (never an id in the copy or in an attribute, AC-18). */
  label: string;
  /** "owns 23 of yours · 3,918 items" or "owns 23 of yours" */
  /** 010: "buys from 6 of your labels and 14 of your artists · 5 in common · 3,918 items", a zero term dropped; 009's "owns 23 of yours · 3,918 items" on an older record. */
  sharedLine: string;
  /** "12 recent purchases you don't own" */
  unownedLine?: string;
  /** How many of their purchases the run holds; 0 disables Play and reads "Nothing to play yet". */
  count: number;
  /** 2026-09-15: their recent purchases as rows, ten tall and scrolling, a record marked with the album glyph after its title, the playing one lit;
      a press plays the run from that item; the playing row scrolls into view within the list (2026-10-07). Each row carries its own heart and cart (evening): `cartState` 'unavailable' keeps the cart, disabled (owned,
      unpurchasable), so the rows look alike; 'pending' also covers the release being asked for its price. `owned` draws the owned glyph in its own slot between the heart and the cart (night). */
  items?: Array<{ id: string; title: string; artist?: string; album?: boolean; owned?: boolean; playing?: boolean; wishlisted?: boolean; wishlistBusy?: boolean; cartState?: 'idle' | 'pending' | 'incart' | 'unavailable' }>;
  /** The last row asks for twenty more (one call, a larger first page) while more may exist. */
  canMore?: boolean; moreBusy?: boolean;
  /** The price picker under row `index`, when "Buy at the minimum" is off; the caller holds the amount, as on the bar. */
  pricing?: { index: number; amount: number; min: number; currency?: string; onChange: (amount: number) => void; onCancel: () => void; onConfirm: () => void } | null;
  onPlayItem?: (index: number) => void; onMore?: () => void;
  onWishlistItem?: (index: number, on: boolean) => void;
  /** A press on the row's cart; with the price unknown the caller asks for the release and adds when it lands. */
  onCartItem?: (index: number) => void;
  playing?: boolean; following?: boolean;
  /** Follow reads "Following…", is aria-disabled and aria-busy, and ignores a press; never natively `disabled`. */
  followBusy?: boolean;
  followError?: string;
  /** The footer's line; "recommended" when omitted. */
  footer?: string;
  onPlay?: () => void; onFollow?: (on: boolean) => void; onNotForMe?: () => void;
}
/** What the feed was built from, shown in the rail above the controls (2026-09-10 evening). */
export interface BuiltInfo {
  /** "Built 30 min ago from 7,975 fans and 1,030 releases · Balanced · whole collection" */
  line: string;
  fans: number; early?: boolean; earlyFans?: number;
}
export interface RecommendFeedProps {
  cards: Array<RecCardProps | FanCardProps>;
  /** More pages exist; the caller observes the sentinel `[data-bandpass-slot="more"]` and appends. */
  more?: boolean; loading?: boolean;
  empty?: { text: string; action?: { label: string; onPress: () => void } };
  /** Called once with the sentinel element on mount, for the caller's IntersectionObserver. */
  onMore?: (sentinel: HTMLElement | null) => void;
  width?: number;
  accent?: Accent | null;
}
export interface RecsControlsProps {
  built?: BuiltInfo | null;
  settings: GenerateSettings; explore: ExploreLevel;
  graph: { fans: number; items: number; /** 010 */ bands?: number; labels?: number } | null;
  /** The pass's own line while it runs ("collecting buyer lists · 312 of 1,916"), true for a bare "collecting", false while it rests. */
  collecting: boolean | string;
  /** 010: "Bands last asked 2 h ago", "No band asked yet · reasons improve after the next pass", or "Band limit reached for today · resumes in 6 h". */
  bandsLine?: string;
  /** 2026-09-15: why the last build failed, a path and a code, never content. */
  failedReason?: string;
  state: 'idle' | 'generating' | 'done' | 'failed';
  /** While generating: the step and its count, "Ranking · 2 of 3", drawn as "Building the feed · Ranking · 2 of 3" (live pass 2026-11-19). */
  step?: string;
  hiddenCount?: number;
  onChange?: (s: GenerateSettings) => void; onOpenOptions?: () => void; onClearHidden?: () => void;
  /** 015: the What choices; Albums, Labels and Fans when absent (the development build adds Local). */
  whatOptions?: Array<{ value: GenerateSettings['what']; label: string }>;
}

/** 019 Like this: the tab's field, its status line and the hidden row; Find similar is the rail's footer. */
export interface LikeControlsProps {
  /** The field's text, held by the caller; never stored. */
  draft?: string;
  onDraft?: (text: string) => void;
  /** Enter in the field. */
  onSubmit?: () => void;
  /** "Looking it up…", "Reading fans who bought it · 6 of 20", a failure's reason; text, never markup. */
  status?: string | null;
  /** A failure's line is drawn in ink; progress in the muted grey. */
  tone?: 'error' | null;
  /** 020: one text button after the status ("Use this browser instead"), the kit's own Action, 44 px tall, drawn only with a status. `onPress` returns false when the press was not taken. */
  action?: { label: string; onPress: () => boolean | void } | null;
  /** 020: a press on `action` was taken. FilterRail sets this to move focus to its footer action, since the button leaves with its sentence. */
  onActed?: () => void;
  /** 020: where and when the list on screen was built, under the field in the muted grey ("Last built 12 Nov", "Built here, not on the server."); text, never markup. */
  note?: string | null;
  hiddenCount?: number; onClearHidden?: () => void;
}
export declare function ago(t: number, now: number): string;
/** A recommended release in Bandcamp's own story card, measurement for measurement; the accent's edges are the only tell. */
export declare function RecCard(p: RecCardProps): JSX.Element;
/** A recommended person in the same story frame. */
export declare function FanCard(p: FanCardProps): JSX.Element;
/** The recommendations feed, in a closed root of the caller's in place of Bandcamp's story list: story-shaped cards one under another, each with the accent's edge; nothing above them. */
export declare function RecommendFeed(p: RecommendFeedProps): JSX.Element;
/** The recommendations tab's controls in the rail (What, Taste, Seed, the exploration line, the status, Hidden · Clear); Build feed is the rail's footer. */
export declare function RecsControls(p: RecsControlsProps): JSX.Element;
/** 019: a labelled field, 44 px tall, 400 characters at most; keys, input and pastes stop at the root; Escape clears the draft. */
export declare function LikeControls(p: LikeControlsProps): JSX.Element;
