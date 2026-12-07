// The recommendations feed on the feed page (009, 2026-09-10 rework; 023: one list, For you, the server's): while its tab is active,
// Bandcamp's story list is hidden (one inline style, restored exactly) and our own feed sits in
// its place in a closed root, twenty cards a page as the person scrolls, every card with the
// accent's edge (027: the person cards went with the browser's graph). The rail's tabs, controls and footer action
// come from here and the feed wiring composes them by tab. Errors stay inside (BP-1).
import { LOCAL_ORIGIN, likeOrigin, type Impression } from "./metrics";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { LIKE, RECS } from "@kit/theme";
import { ago, RecommendFeed, type RecCardProps, type RecommendFeedProps, type RecsControlsProps, type LikeControlsProps, type LikeRecentsProps, type Accent } from "@kit/Recommend/Recommend";
import { registerFonts } from "../fonts";
import { findStoriesHeader, findStoryList, HOST_STORY_COLUMN_WIDTH, type StoryCard } from "../host/feed";
import { avatarUrl, fanUrl } from "../host/fan";
import { bandUrl, tagUrl, type Release, type ReleaseTrack } from "../host/release";
import type { SupporterThumb } from "../feed/supportersPreview";
import type { Result } from "../host/http";
import type { WishlistItem } from "../host/wishlist";
import { artUrl, LikeEngineSchema, LikeOrderSchema, type GenerateSettings, type LikeEngine, type LikeOrder, type LikeSeed, type WorkerToFeed } from "../messages";
import { TASTE } from "../taste/client";
import { sceneFilter, type SceneLoad } from "../scenes/filter";
import type { SceneGroupProps } from "@kit/Collection/Collection";
import { parseSeedLink, type SeedHit, type SeedLink } from "../host/search";
import { feedSlug, likeHash, likeHref, readLikeLink } from "../host/likeLink";
import type { LikeReadResult, LikeReadUpTo } from "./likeRead";
import type { LikeCards } from "./likeOn";
import { listNote } from "../sync/note";
import type { AddResult } from "../player/cartFlow";
import { playsCard, type PlayingCard } from "../player/run";
import { getSettings, onSettingsChanged, type Settings } from "../storage/settings";
import type { Seen } from "../feed/seenStore";
import { addNegative, clearNegatives, DEFAULT_UI, likeSeedKey, nameLikeLink, newLikeId, onLikeLinksChanged, putLikeLink, readLikeLinks, writeLikeLinks, type LikeLink, onResultChanged, readNegatives, readResult, readUi, removeNegative, writeUi, type RecsUi, type ResultRecord } from "./stores";
import { ownShadow } from "../player/shortcuts";
import { heardWithAlbum, readHeard } from "../feed/heardStore";

export const BLOCK_HOST_SELECTOR = '[data-bandpass="recommend"]';
type GenerateState = Extract<WorkerToFeed, { type: "generateState" }>;
type LikeState = Extract<WorkerToFeed, { type: "likeState" }>;
type LikeListMessage = Extract<WorkerToFeed, { type: "likeList" }>;
const PAGE = 20;
/** 019: Like this's words (feature-spec AC-6, AC-7, AC-12, AC-13, States). */
const LIKE_COPY = {
  notSeed: "Paste a link to an album, a track, an artist or a label.", miss: "Bandcamp's search did not find that page.", artistMiss: "Bandcamp's search did not find that artist. Paste one of their release links.",
  changed: "Bandcamp's search changed; Like this cannot look links up until Bandpass is updated.", lookingUp: "Looking it up…", building: "Finding similar…",
  empty: "Not enough fans who bought this are in Bandpass's data yet.", allHidden: "Everything similar is already yours or hidden.", nothing: "Paste a link to find music like it.",
  failed: "Finding similar failed.", lookupFailed: "Could not look it up. Try again.",
  slow: (ms: number) => `Bandcamp asked Bandpass to slow down · resumes in ${Math.max(1, Math.ceil(ms / 60_000))} min`,
  /** 020 (feature-spec AC-14, AC-17, AC-18, States). */
  thin: "This one is new to Bandpass. Reading who bought it…", buyersChanged: "Bandcamp's buyer list changed; Like this cannot read who bought this until Bandpass is updated.", bandCap: "Band limit reached for today", bandCapOn: "Band limit reached for today · asking with what Bandpass has", noReleases: "Bandcamp lists no releases for this artist or label. Paste one of their release links.",
  /** 027 AC-4, States: every failure's one button, and the line a list keeps when the connection goes mid-visit. */
  tryAgain: "Try again", needsServer: "Like this needs the Bandpass server.",
  /** 027 AC-8: a load never reads Bandcamp: a thin seed with no buyer list kept says so, and the press reads it. */
  thinLoad: "This one is new to Bandpass.", readBuyers: "Read who bought it",
};
/** 020 AC-14: the worker's codes, each a sentence of ours (never the server's words); `true` where asking again can come to something else (027: Try again, the only button). */
const LIKE_CODES: Record<string, readonly [string, boolean]> = {
  "server-away": ["The server did not answer.", true], "not-connected": ["This device is no longer connected. Check Sync on the options page.", true],
  "too-many": ["Too many requests just now. Try again in a minute.", true], "no-data": ["No data yet. The server builds it overnight.", true],
  busy: ["A Find similar is already running.", true], empty: [LIKE_COPY.empty, false], "all-yours": [LIKE_COPY.allHidden, false],
  /** 027 slice C (AC-18): Nearby albums cannot answer. Said under the switch, never in the list's place: the other engine's list is drawn. */
  "near-none": ["Nearby albums are made with each week's model. None yet.", false], "near-seed": ["This one is not in the model yet. It needs five buyers.", false],
};
/** 027 slice C (AC-16): Similar by, the two engines. */
const LIKE_ENGINES = [{ id: "walk" as const, label: "Fans also bought" }, { id: "near" as const, label: "Nearby albums" }];
/** 026 C1, 027 AC-14: the Like this tab's three orders. List order and Blended run one way; Your taste reverses as everywhere. */
const BLENDED = "Blended, the list and your taste together";
const LIKE_ORDERS: NonNullable<RailSlice["orders"]> = [
  { id: "list", label: "List order", names: { forward: "List order", reversed: "List order" }, reversible: false },
  { id: "blended", label: "Blended", names: { forward: BLENDED, reversed: BLENDED }, reversible: false },
  { id: "taste", label: TASTE.label, names: { forward: TASTE.direction(false), reversed: TASTE.direction(true) } },
];
/** 020: how long this tab waits for the worker's word on a server ask (the ask itself gives up at five seconds). */
const SERVER_WAIT_MS = 20_000;
/** The heading of a list, in the answer's own words for what was answered (027 AC-12: a track the server folded reads as its album). */
const seedLine = (s: { kind: LikeSeed["kind"]; title: string; artist: string; type?: "a" | "t" }): string => (s.kind === "release" ? `Like ${s.type === "a" ? "the album " : s.type === "t" ? "the track " : ""}${s.title}${s.artist ? ` by ${s.artist}` : ""}` : `Like ${s.title}`);
const likeReason = (s: { kind: LikeSeed["kind"]; title: string }, n: number): string => `Bought by ${n > 0 ? `${n.toLocaleString()} ${n === 1 ? "fan" : "fans"}` : "fans"} who bought ${s.kind === "release" ? "" : "from "}${s.title}`;
/** 023 tweak (2026-12-03): the kept list stays until asked; the tab says when the server has a newer one. */
const NEWER = "A newer list is ready.";
/** The receipt above "Fan Activity" while the For you tab is active, in the Feed tab's own mount and frame, with the moss edge: the list is not made in this browser, and the receipt says where it was (live check 2026-11-19). */
const RECEIPT_SERVER = "Built on the Bandpass server from purchases fans have made public on Bandcamp, yours among them. Your Bandcamp sign-in never leaves this browser.";

export interface RecommendDeps {
  doc: Document; fanId: number; getURL(p: string): string; now?(): number;
  /** 033: Your scenes over the list on screen, asked as it is drawn; `offered`: a build with a server and Recommendations on. Absent, not drawn. */
  scenes?: { offered(): boolean; load: SceneLoad };
  /** `origin` (012): the algorithm that listed the run. */
  /** `startTrackId`: a track pressed in the card's list; without it a press on the playing card is play/pause. */
  play(card: StoryCard, source: StoryCard[], origin?: string, startTrackId?: number): Promise<void>;
  /** 2026-11-17: the person marks a card heard by hand (the heard chip's off state). */
  markHeard?(key: string): void;
  /** What the Bandpass player plays while it plays (the worker's broadcast view); undefined when paused or empty. */
  playing(): PlayingCard | undefined;
  /** What the player holds, playing or paused (tweak 2026-10-14: a paused card reads paused, as on the feed); `playing` when omitted. */
  current?(): PlayingCard | undefined;
  /** Pauses the player. */
  pause(): void;
  /** Fires when the player's view changes; the cards' play controls follow it. */
  onPlayingChange?(cb: () => void): () => void;
  getRelease(key: string): Promise<(Release & { stale?: boolean }) | null>;
  /** Asks the queue for a release at person priority; the feed asks for at most fifty per page session (AC-6). */
  /** `first`: one of the cards at the top of the list, asked ahead of whatever is already queued. */
  enqueueRelease(card: { type: "a" | "t"; tralbumId: number; bandId: number; first?: boolean }): Promise<void>;
  /** Asks the queue for an item's buyer list at person priority, so the card's supporter row can draw the first six (2026-09-10 night); the same cap as releases. */
  enqueueCollectors(card: { type: "a" | "t"; tralbumId: number; bandId: number }): Promise<void>;
  /** The page session's supporter thumbs for an item, once its buyer list ran in this tab. */
  thumbsOf(key: string): SupporterThumb[] | undefined;
  onThumbsChanged(cb: (key: string) => void): () => void;
  /** Whether the person follows a band (the page's own list plus what they toggled), and the toggle itself; null when the post failed (2026-09-10 night: the sidebar's follow link). */
  bandFollowed(bandId: number): boolean;
  followBand(bandId: number, on: boolean): Promise<boolean | null>;
  /** Fires when a release lands in the cache. */
  onReleasesChanged?(cb: () => void): () => void;
  releaseUrl?(key: string): string | null;
  cart: { add(item: { key: string; itemType: "a" | "t"; itemId: number; bandId: number; unitPrice: number; currency?: string }): Promise<AddResult>; inCart(key: string): boolean; pending(key: string): boolean };
  wishlist(item: WishlistItem, on: boolean): Promise<Result<true>>;
  /** Whether this browser is connected to the Bandpass server as this fan (src/sync/client.ts connectedAs). 023 AC-1: the For you tab is drawn only on `true`.
      027 AC-4: Like this (its tab, and More like this on a card) only while it is not `false`. */
  connected?(): Promise<boolean | "refused">;
  /** 027 AC-4: the connection changed while the page is open; the tab row follows it quietly. */
  onConnectedChange?(cb: (c: boolean | "refused") => void): () => void;
  client: { /** 023: read the server's list. */ generate(fanId: number, s: GenerateSettings): void; onState(cb: (s: GenerateState) => void): () => void;
    /** 023 tweak (2026-12-03): ask the worker, quietly, whether the server has a newer list than the kept one; it answers `onNewer`, or not at all. */ check?(fanId: number): void; onNewer?(cb: (m: { newer: boolean }) => void): () => void;
    /** 020, 027: the list's id, the keys to ask the server by, and a thin seed's buyers; the states and the list come back to this tab alone. */ like?(fanId: number, like: LikeSeed, o: { id: string; seeds: string[]; buyers?: number[]; /** 027 AC-14: the order to cut the answer in; absent, the engine's own. */ order?: LikeOrder; reversed?: boolean; /** 027 slice C: absent, the walk. */ engine?: LikeEngine }): void; onLikeState?(cb: (s: LikeState) => void): () => void; onLikeList?(cb: (m: LikeListMessage) => void): () => void };
  /** 019: Like this's lookup (`src/host/search.ts`) and seed read (`likeRead.ts`); without them the tab is not drawn. */
  like?: { lookup(link: SeedLink): Promise<Result<SeedHit | null>>; read(seed: LikeSeed, o: { signal: AbortSignal; /** Stop at the keys to ask by, or at the buyers of a thin seed. */ upTo: LikeReadUpTo }): Promise<LikeReadResult>;
    /** 020 AC-12: the sync's standing, read again at each press: anything but `true` (not connected, or a token that no longer works) and nothing is asked, of the server or of Bandcamp. */ connected?(): Promise<boolean | "refused">;
    /** 027 AC-8: a thin seed's buyers from the lists already kept, for a load (which never calls Bandcamp); null when one is missing. */ cachedBuyers?(keys: string[]): Promise<number[] | null> };
  /** 027: More like this on this wiring's own cards: the list's address for a card, and the press that writes its record (src/recommend/likeOn.ts). */
  likeLinks?: Pick<LikeCards, "href" | "press">;
  /** 027 A7: how long a load whose id is not in the store waits for the record (a press in another tab writes it as the click navigates); two seconds when absent. */
  linkWaitMs?: number;
  announce(text: string): void;
  /** The rail re-renders (its tabs, controls and footer come from `rail()`). */
  onRailChange(): void;
  seen(): Promise<Seen>; onSeenChanged(cb: (s: Seen) => void): () => void;
  /** 011: the person has heard this release (the play-only record); `onHeardChange` fires when it changes. */
  heard?(key: string): boolean; onHeardChange?(cb: () => void): () => void;
  /** 014 AC-3: the cards drawn, for the worker's impressions log. */
  impressions?(rows: Impression[]): void;
  /** An IntersectionObserver factory, for tests. */
  observe?(el: Element, cb: () => void): () => void;
}
/** What the feed wiring composes into the rail for the active tab. */
export interface RailSlice {
  /** `recs` (023): the For you tab is drawn, which it is only while this browser is connected. */
  tabs: { active: "feed" | "recs" | "like"; recs: boolean; like?: boolean; onSwitch: (tab: "feed" | "recs" | "like") => void } | null;
  /** The block's tab is active: For you or (019) Like this. */
  recsActive: boolean;
  recs: RecsControlsProps | null;
  /** 019: Like this's controls while its tab is active. */
  like: LikeControlsProps | null;
  accent: Accent | null;
  applyLabel: "Rebuild feed" | "Refresh list" | "Find similar";
  /** Refresh list is live unless a read is already under way; Find similar needs a link. An ask of the server cannot be recalled, so neither has a Cancel. */
  applyDisabled: boolean;
  /** The rail's own undo row while a card was just removed (UX review 2026-09-10 night: the feed's slot was off-screen for a card low in the list). */
  undo?: { label: string; onUndo: () => void };
  /** What the feed wiring's receipt mount draws above the heading while the tab is active; null in the Feed tab (its own receipt then). */
  receipt: { message: string; accent: Accent } | null;
  onApply: () => void; onCancel: () => void; onReset: () => void;
  filters: Array<{ id: string; label: string; count?: number; on?: boolean }>;
  onFilter: (id: string, on: boolean) => void;
  /** 026 C1, 027 AC-14: the Order group, on the Like this tab alone (For you offers none, 026 AC-5; the Feed tab's is the rail controller's). `order` is the order the
      list on screen is in (AC-15: the mark stays there until the re-cut lands), or with no list the remembered choice. `orderGroup`: blocked while an ask or a re-cut
      is out, and the one line under the group (sorting, the count scored, or why an order could not answer). */
  orders?: Array<{ id: LikeOrder; label: string; names: { forward: string; reversed: string }; reversible?: boolean }>;
  order?: LikeOrder; orderReversed?: boolean; onOrder?: (id: string) => void;
  orderGroup?: { blocked: boolean; line: string | null };
  /** Unheard only; absent on Like this, which has no chips (019 live pass: the switch was drawn there, dead). */
  newOnly: boolean; newCount: number; onNewOnly?: (on: boolean) => void;
  shown: number; total: number; dirty: boolean;
  /** 033: Your scenes over the list on screen, For you's or Like this's. */
  scenes?: SceneGroupProps; onScene?: (id: string, on: boolean, e: Event) => void;
}
export interface RecommendHandle { rail(): RailSlice; root(): ShadowRoot | null; stop(): void; /** The bar's own heart changed a release's wishlist state: the card's control follows (2026-09-10 night). */ noteWishlisted(key: string, on: boolean): void }

/** 023: the one list. */
const FOR_YOU: GenerateSettings = { what: "local" };
function debug(message: string): void { if (import.meta.env.DEV) console.debug(`[bandpass] recommend: ${message}`); }
const defaultObserve = (el: Element, cb: () => void): (() => void) => {
  if (typeof IntersectionObserver === "undefined") return () => undefined;
  // The next page comes when the end of the list reaches the viewport, as Bandcamp's own loader does.
  const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) cb(); }, { rootMargin: "0px 0px 120px 0px" });
  io.observe(el);
  return () => io.disconnect();
};

/** A card's reason, agreeing in number (usability run 3, 2026-09-14: "1 fan who own"). */
/** 010: the four short forms, singularised; a band the person buys from with no fan behind it names the band alone. */
/** How many cards at the top of a list ask for their details ahead of the queue. */
const FIRST_CARDS = 3;
export function reasonText(r: { form: "band" | "label"; name: string; fans: number } | { form: "walk"; fans: number } | { form: "tags"; items: number } | { form: "local"; text: string } | { form: "bought"; fans?: number; of?: number } | { form: "near" }): string {
  const n = (x: number) => x.toLocaleString();
  const fans = (x: number) => `${n(x)} ${x === 1 ? "fan" : "fans"} like you`;
  // In the band and label forms the fans bought from the band, not this release, and the line says so (UX review 2026-09-14); the walk form's fans bought this one.
  switch (r.form) {
    case "band": return r.fans > 0 ? `more from ${r.name} · ${fans(r.fans)} ${r.fans === 1 ? "buys" : "buy"} from them` : `more from ${r.name}`;
    case "label": return r.fans > 0 ? `on ${r.name} · ${fans(r.fans)} ${r.fans === 1 ? "buys" : "buy"} from it` : `on ${r.name}`;
    case "walk": return fans(r.fans);
    case "tags": return `shares tags with ${n(r.items)} of yours`;
    case "local": return r.text;
    // 020 AC-18: k of the n buyers the server looked at; no number for a list walked from supplied buyers.
    case "bought": return r.fans && r.of ? `${n(r.fans)} of ${n(r.of)} fans who bought it also bought this` : "Fans who bought it also bought this";
    case "near": return "Close to it in Bandpass's model";
  }
}
export function reasonFor(neighbours: number, shared: number): string { return `${neighbours} ${neighbours === 1 ? "fan who owns" : "fans who own"} ${shared} of yours`; }

/** The track an album card starts on (014 AC-10; 027: the fans' own buys of a track came from the browser's walk and went with it): of its
    playable tracks the person does not own, Bandcamp's featured track, then the lowest number; with every playable track owned, the same of all of them. */
export function leadTrack(rel: Pick<Release, "tracks" | "featuredTrackId">, owned: ReadonlySet<string>): ReleaseTrack | undefined {
  const playable = rel.tracks.filter((t) => t.streamable !== false);
  const open = playable.filter((t) => !owned.has(`t${t.id}`)); const f = rel.featuredTrackId;
  return [...(open.length ? open : playable)].sort((a, b) => Number(b.id === f) - Number(a.id === f) || a.num - b.num)[0] ?? rel.tracks[0];
}

export function startRecommend(d: RecommendDeps): RecommendHandle {
  const now = d.now ?? Date.now;
  const observe = d.observe ?? defaultObserve;
  const cleanups: Array<() => void> = [];
  let settings: Settings | null = null;
  let ui: RecsUi = DEFAULT_UI;
  let record: ResultRecord | null = null;
  /** 027 AC-6: the list this page holds, and nothing of it anywhere else: set by the worker's `likeList` alone, never by `reload()`. Its link carries the seed's
      words as the answer named them. */
  type LikeList = { link: LikeLink & { type?: "a" | "t" }; releases: ResultRecord["releases"]; builtAt: number; nightAt?: number };
  let likeRecord: LikeList | null = null; let likeDraft = ""; let likeStatus: string | null = null;
  /** 027 AC-14, AC-15: the order the list on screen is in, with its count scored when the order read the fan's taste; the re-cut asked for while the list stays
      drawn (its timer is this tab's own clock on the worker's word); and why the last order asked for could not answer, said once. */
  let likeOrder: { order: LikeOrder; reversed: boolean; scored?: number; of?: number; /** 027 slice C: the engine the list is from. */ engine: LikeEngine } = { order: "list", reversed: false, engine: "walk" };
  /** A re-cut asked for while the list stays drawn; `engine`: it is an engine press, which asks for another list and draws "Finding similar…" in its place. */
  let ordering: { timer: ReturnType<typeof setTimeout>; engine?: true } | null = null;
  let orderFailed: string | null = null;
  /** 027 slice C (AC-18): why Nearby albums could not answer, under the switch, said once. */
  let engineNote: string | null = null;
  /** 027: the links for the view with no list; the ask in flight (its record, its seed, whether it came from a load); what the column says in a list's place
      (a failure with Try again, a thin seed on a load); the links just cleared, while Undo is offered; the id a load is still waiting on. */
  let links: LikeLink[] = []; let asking: { link: LikeLink; seed: LikeSeed; load: boolean; engine?: LikeEngine } | null = null;
  let column: { text: string; action?: { label: string; onPress: () => void } } | null = null;
  let cleared: { was: LikeLink[]; timer: ReturnType<typeof setTimeout> } | null = null;
  let waitingFor: { id: string; timer: ReturnType<typeof setTimeout> } | null = null;
  let likeBusy: "lookup" | "read" | "build" | null = null; let readCtl: AbortController | null = null;
  /** A failure's status reads as one; each press a run, so a Reset or a later press makes an older continuation stop (review 2026-11-10). */
  let likeError = false; let likeRun = 0; let likeTimer: ReturnType<typeof setTimeout> | null = null;
  /** 020: why a thin seed's buyer list could not be read. */
  let thinNote: string | null = null;
  let negatives: { items: string[]; fans: number[] } = { items: [], fans: [] };
  let seen: Seen = {};
  // Bug 2026-12-05: "Unheard only" also hides what the heard record held at load (another device, a release page), as the feed rail does;
  // a mark that arrives later lights its chip and moves nothing until the next load (006 AC-18).
  let heardAtLoad: Seen = {};
  let wishlisted = new Set<string>(); let owned = new Set<string>();
  /** The bands the person buys from (the collection summary's band ids), for the New to me filter (2026-09-15). */
  let ownBands = new Set<number>();
  const releases = new Map<string, Release & { stale?: boolean }>();
  let genState: GenerateState["state"] | "idle" = "idle";
  /** 023 tweak: the worker said the server has a newer list than the one drawn; cleared when the list is read. */
  let newer = false;
  /** 023 AC-1: this browser is connected to the server as this fan, read once at load (every navigation is a page load). */
  let connected = false;
  /** 027 AC-4: Like this exists while the connection is not plainly absent (a token that stopped working still gets its sentence at a press); followed while the
      page is open. `lost`: it went with a list on screen, and the tab and that list stay until the next load. */
  let linked = false; let lost = false;
  let undo: { label: string; run: () => Promise<void> } | null = null;
  const wishBusy = new Set<string>();
  const asked = new Map<string, number>();
  const askedThumbs = new Set<string>();
  const bandFollows = new Map<number, boolean>(); const bandBusy = new Set<number>();
  let page = 1;
  /** 2026-10-19: a release card pressed before its release landed plays when it lands (Local's cards start from ids alone). */
  let pendingReleasePlay: string | null = null;
  // Optimistic play (fix 2026-09-10): the pressed card reads Pause at once, until the view confirms it, three seconds pass, or Pause is pressed.
  let pendingPlay: { key: string; timer: ReturnType<typeof setTimeout> } | null = null;
  /** 014: the card just started fresh; its first track is said once the player reports it (the cache's lead can differ from the fresh release call). */
  let startNote: string | null = null;
  /** The lead track is not where a listener expects an album to start: said aloud (the playing row lights for the eye). */
  const sayStart = () => {
    const cur = d.playing(); if (!startNote || !cur || !playsCard(cur, startNote)) return;
    const rel = releases.get(startNote); startNote = null;
    const t = rel?.tracks.find((x) => x.id === cur.trackId);
    if (t && t.id !== rel!.tracks[0]?.id) announce(`Starting on track ${t.num}`);
  };
  let announceTick = false; let genTimer: ReturnType<typeof setTimeout> | null = null;
  let host: HTMLElement | null = null; let root: Root | null = null; let shadow: ShadowRoot | null = null; let removeFonts: () => void = () => undefined;
  let hidden: { list: HTMLElement; display: string | null; heading: HTMLElement | null; headingDisplay: string | null } | null = null;
  let unobserve: () => void = () => undefined;
  let stopped = false; let loaded = false;
  /** 027 AC-7: the id in the fragment this page was opened with; it names a list only if this device wrote a record for it. */
  let linkId: string | null = d.like ? readLikeLink(d.doc.defaultView?.location.hash ?? "") : null;
  const setHash = (hash: string) => { try { const l = d.doc.defaultView?.location; if (l) d.doc.defaultView!.history.replaceState(null, "", l.pathname + l.search + hash); } catch { /* the page keeps it */ } };

  const on = () => Boolean(settings?.enabled && settings.recommend);
  /** 023: For you exists only while connected; the stored tab choice is left alone and comes back with the connection. */
  const recsOn = () => on() && connected;
  const recsActive = () => recsOn() && ui.tab === "recs";
  const likeOn = () => on() && Boolean(d.like) && (linked || lost);
  const likeActive = () => likeOn() && ui.tab === "like";
  /** The block draws for either tab of its own. */
  const blockActive = () => recsActive() || likeActive();
  const announce = (text: string) => { announceTick = !announceTick; d.announce(announceTick ? `${text}\u200B` : text); };

  // ---- the cards ----
  type Rel = ResultRecord["releases"][number];
  // One detached element per key: the run finds the pressed card by its element, so every card needs its own (2026-09-10 night: one shared element put the cursor on the last card and Next had nowhere to go).
  const identities = new Map<string, HTMLElement>();
  const identityOf = (key: string): HTMLElement => { let el = identities.get(key); if (!el) { el = d.doc.createElement("div"); identities.set(key, el); } return el; };
  /** A recommendation card starts on its lead track (014). */
  const cardOf = (key: string, i: { type: "a" | "t"; id: number; bandId: number; artId: number; title: string; artist: string }): StoryCard => {
    const rel = releases.get(key);
    const first = rel ? leadTrack(rel, owned) : undefined;
    return { li: identityOf(key), key, type: i.type, tralbumId: i.id, bandId: i.bandId, art: null, storyType: "", fanId: 0, fanName: "", fanImage: null, supportedBy: null, supportedByHeader: null, playButton: null, featuredTrackId: first?.id ?? 0, collect: null, collectList: null, itemUrl: null, title: i.title || rel?.title || "", artist: i.artist || rel?.artist || "", artId: i.artId };
  };
  // 2026-11-20: a track rec reads heard by its album too, once its release is known.
  const heardRec = (key: string) => heardWithAlbum((k) => seen[k] !== undefined, key, releases.get(key)?.albumId);
  // 033: one scene filter for the list on screen; another list (For you, or another Like this list) starts with none on (AC-11).
  const sf = d.scenes ? sceneFilter({ load: d.scenes.load, render: () => queueMicrotask(render) }) : null;
  const sceneOn = (): boolean => sf !== null && d.scenes!.offered();
  let sceneList = "";
  const syncScenes = () => {
    if (!sceneOn()) return;
    const id = likeActive() ? `like/${likeRecord?.link.id ?? ""}` : "recs";
    if (id !== sceneList) { sceneList = id; sf!.reset(); }
    sf!.list(listed().filter((r) => r.item).map((r) => r.key));
  };
  const passes = (r: Rel): boolean => {
    if (!r.item || negatives.items.includes(r.key)) return false;
    if (sceneOn() && !sf!.keeps(r.key)) return false;
    // 019: the Like list has no chips (feature-spec Out of scope).
    if (likeActive()) return true;
    // The playing card stays until play moves on, as the feed's rule (the person, 2026-10-07); the playing-change listener re-renders.
    if (ui.unheard && heardRec(r.key) && !isPlaying(r.key)) return false;
    if (ui.albumsOnly && r.item.type !== "a") return false;
    if (ui.newToMe && !newToMe(r)) return false;
    if (ui.purchasable) { const rel = releases.get(r.key); if (rel && rel.purchasable === false) return false; }
    return true;
  };
  const listed = (): Rel[] => (likeActive() ? likeRecord?.releases ?? [] : record?.releases ?? []);
  const visibleReleases = () => { syncScenes(); return listed().filter(passes); };
  /** 033: the rail's Your scenes and the receipt's clause. */
  const sceneSlice = () => (sceneOn() && sf!.group() ? { scenes: sf!.group()!, onScene: (id: string, on: boolean) => sf!.press(id, on) } : {});
  const sceneSaid = (shown: number, of: number): string => { const c = sceneOn() ? sf!.clause(shown, of) : null; return c ? ` · ${c}` : ""; };
  const cards = (): StoryCard[] => visibleReleases().map((r) => cardOf(r.key, r.item!));
  /** The origin of the release cards: the Like list's, else For you's one code, New to me on or off (023 AC-6). */
  const releaseOrigin = (): string => (likeActive() ? likeOrigin(likeOrder.engine, likeOrder.order) : LOCAL_ORIGIN);
  const clearPending = () => { if (!pendingPlay) return; clearTimeout(pendingPlay.timer); pendingPlay = null; };
  const markPending = (key: string) => { clearPending(); pendingPlay = { key, timer: setTimeout(() => { pendingPlay = null; render(); }, 3_000) }; };
  /** Whether a card reads Pause: the pending one while a press waits on the player, else what the view plays. */
  const isPlaying = (key: string): boolean => (pendingPlay ? pendingPlay.key === key : playsCard(d.playing(), key));
  /** Play on the playing card pauses; on any other it starts, optimistically. */
  const pressPlay = (key: string, start: () => void) => {
    if (isPlaying(key)) { clearPending(); d.pause(); render(); return; }
    markPending(key); render(); start();
  };
  /** New to me: a release by a band the person has nothing from, owned or wished, and does not follow (2026-09-15; 023: a filter on the list, as on the phone). */
  const newToMe = (r: Rel): boolean => !(r.item?.bandId && (ownBands.has(r.item.bandId) || d.bandFollowed(r.item.bandId)));
  const shownItems = () => visibleReleases().slice(0, PAGE * page);

  const askReleases = () => {
    // Only while the tab is open and the switch on: a stored feed under the Feed tab asks Bandcamp for nothing (host-page review 2026-09-10 night).
    if (!blockActive()) return;
    // The cards the person looks at first get their details first: a build already running had left the top card reading
    // "Loading the details" for forty seconds behind fifty queued asks (the live pass, 2026-11-19).
    let nth = 0;
    for (const r of shownItems()) {
      const first = nth++ < FIRST_CARDS;
      if (!r.item) continue;
      // A future-dated release has no buyers yet: no list for it (host-page review 2026-09-14).
      if (!d.thumbsOf(r.key) && !askedThumbs.has(r.key) && askedThumbs.size < 120 && !(r.item.releasedAt !== undefined && r.item.releasedAt > now())) { askedThumbs.add(r.key); void d.enqueueCollectors({ type: r.item.type, tralbumId: r.item.id, bandId: r.item.bandId }).catch(() => undefined); }
      if ((releases.has(r.key) && !releases.get(r.key)?.stale) || asked.has(r.key) || asked.size >= 120) continue;
      asked.set(r.key, now());
      void d.enqueueRelease({ type: r.item.type, tralbumId: r.item.id, bandId: r.item.bandId, ...(first ? { first } : {}) }).catch(() => undefined);
    }
  };
  const loadReleases = async () => {
    const keys = new Set<string>();
    for (const r of shownItems()) keys.add(r.key);
    for (const k of keys) { if (releases.has(k)) continue; const rel = await d.getRelease(k).catch(() => null); if (rel) releases.set(k, rel); }
    if (pendingReleasePlay !== null) tryReleasePlay(pendingReleasePlay);
    render();
  };

  const wishItem = (r: Rel): WishlistItem | null => (r.item ? { fanId: d.fanId, itemId: r.item.id, itemType: r.item.type, bandId: r.item.bandId } : null);
  const releaseCard = (r: Rel): RecCardProps => {
    const i = r.item!; const rel = releases.get(r.key); const card = cardOf(r.key, i);
    // The count is Bandcamp's as last read, and 0 there means "not read yet", never a fact: the note then leaves it out.
    // Fans the reason counts as buyers of this very release are supporters too, so the count is never below them (the
    // live pass, 2026-11-19: "0 supporters" over six supporter photos, "68 supporters · 86 fans like you").
    const buyers = likeActive() ? r.neighbours : r.reason ? (r.reason.form === "walk" ? r.reason.fans : 0) : r.neighbours;
    const supporters = Math.max(i.supporters, buyers);
    const askedAt = asked.get(r.key); const failed = !rel && askedAt !== undefined && now() - askedAt > 10 * 60_000;
    const thumbs = d.thumbsOf(r.key)?.map((t) => ({ url: avatarUrl(t.imageId) ?? null, href: t.slug ? fanUrl(t.slug) : null, name: t.name }));
    const follow = i.bandId ? { on: bandFollows.get(i.bandId) ?? d.bandFollowed(i.bandId), busy: bandBusy.has(i.bandId), onToggle: (on: boolean) => { if (bandBusy.has(i.bandId)) return; bandBusy.add(i.bandId); render(); void d.followBand(i.bandId, on).then((res) => { if (res !== null) bandFollows.set(i.bandId, res); else announce(on ? "Could not follow this artist" : "Could not unfollow this artist"); }).catch(() => undefined).finally(() => { bandBusy.delete(i.bandId); render(); }); } } : undefined;
    const tags = rel?.tags?.flatMap((t) => { const url = tagUrl(t.slug); return url ? [{ name: t.name, url }] : []; });
    // A track recommendation has no list of its own: its cart control sits in the row (the person, 2026-09-10 night).
    const isTrack = i.type === "t";
    // What the player holds, playing or paused: the card's play control and chip follow it as the feed's do (tweak 2026-10-14).
    const cur = d.current?.() ?? d.playing();
    const paused = !pendingPlay && !isPlaying(r.key) && playsCard(cur, r.key);
    const cartState = (key: string): "idle" | "pending" | "incart" | "owned" | "unpurchasable" => (owned.has(key) ? "owned" : rel?.purchasable === false || rel?.price === 0 ? "unpurchasable" : d.cart.inCart(key) ? "incart" : d.cart.pending(key) ? "pending" : "idle");
    const track = isTrack && rel ? { price: rel.price, currency: rel.currency, state: cartState(r.key), onAdd: (amount?: number) => { if (!rel.price) return; void d.cart.add({ key: r.key, itemType: "t", itemId: i.id, bandId: i.bandId, unitPrice: Math.max(rel.price, amount ?? rel.price), currency: rel.currency }).then(() => render()).catch(() => undefined); } } : undefined;
    const extras = isTrack ? undefined : rel ? {
      artist: card.artist, tracks: rel.tracks.map((t) => ({ id: t.id, n: t.num, title: t.title, duration: t.duration, ...(t.price !== undefined ? { price: t.price } : {}) })), trackCount: rel.trackCount,
      currency: rel.currency, price: rel.price, albumTitle: card.title,
      cartState: (owned.has(r.key) ? "owned" : rel.purchasable === false || rel.price === 0 ? "unpurchasable" : d.cart.inCart(r.key) ? "incart" : d.cart.pending(r.key) ? "pending" : "idle") as "idle" | "pending" | "incart" | "owned" | "unpurchasable",
      onPlayTrack: (t: { id?: number | string }) => { const id = Number(t.id) || undefined; void d.play(id ? { ...card, featuredTrackId: id } : card, cards(), releaseOrigin(), id).catch(() => undefined); },
      // A track the person owns inside the album is marked owned, the whole album owned marks them all (tweak 2026-10-14).
      trackStates: Object.fromEntries(rel.tracks.map((t): [string, "idle" | "pending" | "incart" | "none" | "owned"] => { if (owned.has(`t${t.id}`) || owned.has(r.key)) return [String(t.id), "owned"]; if (t.price === 0) return [String(t.id), "none"]; const s = cartState(`t${t.id}`); return [String(t.id), s === "incart" || s === "pending" ? s : "idle"]; })),
      ...(cur && playsCard(cur, r.key) ? { playingTrackId: cur.trackId } : {}),
      onBuyTrack: (t: { id?: number | string; price?: number }, amount?: number) => { const id = Number(t.id); if (!id || !t.price) return; void d.cart.add({ key: `t${id}`, itemType: "t", itemId: id, bandId: i.bandId, unitPrice: Math.max(t.price, amount ?? t.price), currency: rel.currency }).then(() => render()).catch(() => undefined); },
    } : { loading: asked.has(r.key) && !failed, note: failed ? "Tracks could not load" : i.source === "band" && !asked.has(r.key) ? "Tracks and price load when played" : asked.has(r.key) ? undefined : asked.size >= 120 ? "Tracks load when played" : undefined };
    return {
      kind: "release", id: r.key, title: card.title || "Loading the details", artist: card.artist, artUrl: i.artId ? artUrl(i.artId, 5) ?? null : rel?.artId ? artUrl(rel.artId, 5) ?? null : null, itemUrl: rel?.pageUrl ?? d.releaseUrl?.(r.key) ?? null, artistUrl: rel?.pageUrl ? bandUrl(rel.pageUrl) ?? null : null,
      reason: likeActive() && likeRecord && r.reason?.form === "near" ? `Close to ${likeRecord.link.title} in Bandpass's model` : likeActive() && likeRecord && r.reason?.form !== "bought" ? likeReason(likeRecord.link, r.neighbours) : r.reason ? reasonText(r.reason) : reasonFor(r.neighbours, r.shared),
      story: r.reason?.form === "near" ? "near" as const : r.reason?.form === "tags" || (r.reason && r.reason.form !== "walk" && r.reason.form !== "local" && r.reason.fans === 0) ? "taste" as const : "fans" as const, ...(likeActive() && likeRecord?.link.title ? { seedTitle: likeRecord.link.title } : {}), ...(supporters ? { supporters } : {}),
      ...(thumbs ? { thumbs } : {}), ...(tags ? { tags } : {}), ...(track ? { track } : {}), ...(rel?.bandImageId ? { avatarUrl: avatarUrl(rel.bandImageId) ?? null } : {}), ...(follow ? { follow } : {}), askPrice: !(settings?.buyAtMinimum ?? true) && !rel?.setPrice,
      playing: isPlaying(r.key), paused, heard: d.heard?.(r.key) ?? false, wishlisted: wishlisted.has(r.key), wishlistBusy: wishBusy.has(r.key),
      // 027 AC-4: no More like this while Like this itself is not there.
      likeHref: likeOn() ? d.likeLinks?.href(d.doc, r.key) : undefined, onLikePress: () => { d.likeLinks?.press({ key: r.key, bandId: i.bandId }); },
      ...(d.markHeard ? { onMarkHeard: () => { d.markHeard!(r.key); } } : {}),
      extras,
      onPlay: () => {
        if (!isPlaying(r.key) && !rel) {
          // The per-visit cap left this one unasked: nothing would load, so say why (the card's own note reads "Tracks load when played").
          if (!asked.has(r.key) && asked.size >= 120) { announce("Bandpass has asked Bandcamp for as many releases as it will this visit"); return; }
          pendingReleasePlay = r.key; askReleases(); announce("Loading the tracks"); return;
        }
        // 014: a fresh start (not a resume of the card the player holds) is said aloud once the player names its track.
        startNote = !isPlaying(r.key) && !playsCard(d.current?.() ?? d.playing(), r.key) ? r.key : null;
        pressPlay(r.key, () => { void d.play(card, cards(), releaseOrigin()).catch(() => undefined); });
      },
      onWishlist: (on) => { const item = wishItem(r); if (!item || wishBusy.has(r.key)) return; wishBusy.add(r.key); render(); void d.wishlist(item, on).then((res) => { if (res.ok) { if (on) wishlisted.add(r.key); else wishlisted.delete(r.key); } else announce("Could not change the wishlist. Try again"); }).catch(() => undefined).finally(() => { wishBusy.delete(r.key); render(); }); },
      onNotForMe: () => { void notForMe({ item: r.key }); },
    };
  };
  const tryReleasePlay = (key: string) => {
    if (!releases.has(key)) return;
    pendingReleasePlay = null;
    const r = shownItems().find((x) => x.key === key);
    if (!r?.item) return;
    const card = cardOf(key, r.item);
    startNote = key;
    pressPlay(key, () => { void d.play(card, cards(), releaseOrigin()).catch(() => undefined); });
  };
  const notForMeButtons = (): HTMLButtonElement[] => shadow ? [...shadow.querySelectorAll<HTMLButtonElement>("button")].filter((b) => /not for me/i.test(b.textContent ?? "")) : [];
  const notForMe = async (n: { item: string }) => {
    const index = notForMeButtons().findIndex((b) => b === shadow?.activeElement);
    await addNegative(d.fanId, n, now()).catch(() => undefined);
    negatives = await readNegatives(d.fanId);
    undo = { label: "Release removed", run: async () => { await removeNegative(d.fanId, n, now()).catch(() => undefined); negatives = await readNegatives(d.fanId); undo = null; render(); announce("Restored"); } };
    render();
    const next = notForMeButtons(); const target = next[Math.min(Math.max(index, 0), next.length - 1)] ?? (shadow ? [...shadow.querySelectorAll<HTMLButtonElement>("button")].find((b) => /undo/i.test(b.textContent ?? "")) : undefined);
    try { target?.focus(); } catch { /* fine */ }
    announce("Removed. Undo in the rail");
  };

  // ---- the feed ----
  /** When and where the list was built, for the rail: the server's own line, or the time it was read. */
  const built = (): RecsControlsProps["built"] => (record ? { line: record.note ?? `Built ${ago(record.generatedAt, now())}` } : null);
  const onMore = (sentinel: HTMLElement | null) => { unobserve(); if (!sentinel) return; unobserve = observe(sentinel, () => { if (shownItems().length < visibleReleases().length) { page++; askReleases(); render(); void loadReleases(); } }); };
  const feedProps = (): RecommendFeedProps => {
    const all = visibleReleases(); const show = all.slice(0, PAGE * page);
    if (likeActive()) {
      // 027 slice C (AC-16): an engine press asks for another list: the column says so, and the list drawn is kept to come back if it cannot answer.
      if (ordering?.engine) return { cards: [], more: false, loading: false, empty: { text: LIKE_COPY.building }, onMore, width: HOST_STORY_COLUMN_WIDTH, accent: LIKE };
      // With no list (027 AC-6: none is kept, so there is none until one is asked for): what is being done, where the person is looking
      // (019 live pass; an ask of the server has no Cancel); else what came of the ask, with its one button; else the links to the last requests (AC-10), or 019's line.
      // 020 AC-17: the column says what the status line says; a seed already known (More like this, a link) has nothing to look up.
      const searching = !likeRecord && (likeBusy || waitingFor) ? { text: likeStatus ?? (asking || waitingFor ? LIKE_COPY.building : LIKE_COPY.lookingUp) } : null;
      const empty = searching ?? (!likeRecord ? column ?? { text: LIKE_COPY.nothing } : all.length === 0 ? { text: LIKE_COPY.allHidden } : undefined);
      const recents = !likeRecord && !searching && !column ? recentsProps() : undefined;
      return { cards: show.map(releaseCard), more: show.length < all.length, loading: false, ...(empty ? { empty } : {}), ...(recents ? { recents } : {}), onMore, width: HOST_STORY_COLUMN_WIDTH, accent: LIKE };
    }
    // 023 States: nothing kept yet (the read, its reason when it gave none, or the way to ask), or a list all filtered away (the phone's words).
    const empty = !record ? (genState === "running" ? { text: "Reading your list from the Bandpass server." } : { text: failedReason ?? "Your list is built each night on the Bandpass server.", action: { label: "Refresh list", onPress: build } })
      : all.length === 0 ? { text: "Nothing left in this list. It is rebuilt every night." }
      : undefined;
    return {
      cards: show.map(releaseCard), more: show.length < all.length, loading: genState === "running" && !record,
      ...(empty ? { empty } : {}),
      onMore, width: HOST_STORY_COLUMN_WIDTH, accent: RECS,
    };
  };
  // Bandcamp's own infinite scroll posts for older stories whenever the window is within a thousand pixels of the
  // document's end and draws its spinner while the request runs. With its list hidden that fires under our feed, so
  // while the tab is active the scroll event is stopped in the capture phase before the page's handler sees it: a
  // named takeover (BP-1 as amended), lifted the moment the list is restored. Our own paging watches the viewport, not the event.
  let stopScroll: ((e: Event) => void) | null = null;
  const takeScroll = () => { if (stopScroll) return; const win = d.doc.defaultView; if (!win) return; stopScroll = (e) => { if (e.target === d.doc || e.target === win) e.stopImmediatePropagation(); }; win.addEventListener("scroll", stopScroll, true); };
  const giveScroll = () => { if (!stopScroll) return; try { d.doc.defaultView?.removeEventListener("scroll", stopScroll, true); } catch { /* gone */ } stopScroll = null; };
  // Bandcamp's heading goes with its list (UX review 2026-09-10 night: it was labelling our cards), both restored exactly.
  const hideHost = () => { const list = findStoryList(d.doc); if (!list || hidden) return; const heading = findStoriesHeader(d.doc); hidden = { list, display: list.style.display || null, heading, headingDisplay: heading?.style.display || null }; list.style.display = "none"; if (heading) heading.style.display = "none"; takeScroll(); };
  const restoreHost = () => { giveScroll(); if (!hidden) return; if (hidden.display === null) hidden.list.style.removeProperty("display"); else hidden.list.style.display = hidden.display; if (hidden.heading) { if (hidden.headingDisplay === null) hidden.heading.style.removeProperty("display"); else hidden.heading.style.display = hidden.headingDisplay; } hidden = null; };
  const detach = () => { unobserve(); unobserve = () => undefined; try { root?.unmount(); } catch { /* stale */ } root = null; shadow = null; host?.remove(); host = null; removeFonts(); removeFonts = () => undefined; restoreHost(); };
  const attach = (): boolean => {
    const list = findStoryList(d.doc); if (!list?.parentElement) { debug("no story list; the feed stays absent"); return false; }
    for (const stale of d.doc.querySelectorAll(BLOCK_HOST_SELECTOR)) stale.remove();
    const el = d.doc.createElement("div");
    el.setAttribute("data-bandpass", "recommend");
    Object.assign(el.style, { display: "block", width: `${HOST_STORY_COLUMN_WIDTH}px`, maxWidth: "100%" });
    shadow = el.attachShadow({ mode: "closed" }); ownShadow(el, shadow);
    root = createRoot(shadow); host = el;
    removeFonts = registerFonts(d.doc, d.getURL);
    list.parentElement.insertBefore(el, list);
    hideHost();
    return true;
  };
  /** The page could not take our feed (no story list, a render that threw): back to the Feed tab, said aloud, rather than a moss rail over Bandcamp's stories (UX review 2026-09-10 night). */
  const fallBack = () => { if (ui.tab === "feed") return; const was = ui.tab; ui = { ...ui, tab: "feed" }; void writeUi(d.fanId, ui).catch(() => undefined); announce(was === "like" ? "Like this could not draw on this page" : "For you could not draw on this page"); d.onRailChange(); };
  /** 014 AC-3: each release card drawn, once per Build, origin, key and position (0-based, among the releases as drawn). */
  const shownLogged = new Set<string>();
  const logShown = () => {
    const builtAt = likeActive() ? likeRecord?.builtAt : record?.generatedAt;
    if (!d.impressions || builtAt === undefined) return;
    const origin = releaseOrigin(); const at = now(); const rows: Impression[] = [];
    let pos = 0;
    for (const r of shownItems()) {
      const id = `${builtAt}|${origin}|${r.key}|${pos}`;
      if (!shownLogged.has(id)) { shownLogged.add(id); rows.push([r.key, pos, at, origin, builtAt]); }
      pos++;
    }
    for (let k = 0; k < rows.length; k += 200) d.impressions(rows.slice(k, k + 200));
  };
  const render = () => {
    if (stopped) return;
    try {
      if (!blockActive()) { if (host) detach(); d.onRailChange(); return; }
      if (!host && !attach()) { fallBack(); return; }
      flushSync(() => root!.render(createElement(RecommendFeed, feedProps())));
      logShown();
      d.onRailChange();
    } catch (e) { debug(`render failed: ${(e as Error).name}`); try { detach(); } catch { /* nothing left */ } fallBack(); }
  };

  // ---- the rail ----
  /** Refresh list asks the server again; the list starts again from the first twenty. One read at a time. */
  const build = () => { if (genState === "running") return; page = 1; d.client.generate(d.fanId, FOR_YOU); };
  /** No list yet, or one read over half an hour ago: the tab asks the server on its own when opened (2026-09-10 evening). */
  const stale = () => !record || now() - record.generatedAt > 30 * 60_000;
  /** 023 tweak: the tab is drawn over a kept list: one quiet ask of the worker a draw. Nothing while not connected (the tab is not there), while a read runs, or with nothing kept. */
  const look = () => { if (recsActive() && record && genState !== "running") d.client.check?.(d.fanId); };
  // Leaving the Like tab ends its read: nothing on screen owns it there (host-page review); what was read still builds.
  const setUi = (patch: Partial<RecsUi>) => { if (patch.tab && patch.tab !== "like") readCtl?.abort(); ui = { ...ui, ...patch }; void writeUi(d.fanId, ui).catch(() => undefined); page = 1; render(); askReleases(); void loadReleases(); };
  // ---- 019: Like this ----
  const setLike = (status: string | null, error = false, quiet = false) => { likeStatus = status; likeError = error; if (status && !quiet) announce(status); render(); };
  /** A press is over, however it ended. */
  const endLike = () => { likeRun++; readCtl?.abort(); clearLikeTimer(); likeBusy = null; readCtl = null; };
  const clearLikeTimer = () => { if (likeTimer) { clearTimeout(likeTimer); likeTimer = null; } };
  // ---- 026 C1, 027 slice B: the order ----
  /** What an ask for a list carries: the remembered order, when it is not the engine's own. */
  const chosenOrder = (): { order?: LikeOrder } => (ui.likeOrder && ui.likeOrder !== "list" ? { order: ui.likeOrder } : {});
  const endOrdering = () => { if (ordering) { clearTimeout(ordering.timer); ordering = null; } };
  /** What a list says of its order: 026's line for Your taste, Blended's own, nothing for the engine's. */
  const orderSaid = (o: typeof likeOrder, aloud: boolean): string | null => {
    const count = o.scored !== undefined && o.of !== undefined ? `${o.scored.toLocaleString()} of ${o.of.toLocaleString()} scored` : null;
    if (o.order === "taste") return count ? (o.reversed ? `${TASTE.direction(true)}, ${count}` : TASTE.sorted(o.scored!, o.of!)) : TASTE.label;
    if (o.order === "blended") return count ? `${aloud ? BLENDED : "Blended"}, ${count}` : BLENDED;
    return aloud ? "List order" : null;
  };
  /** An order that could not answer: the list stays as it was, and the group says why, once. */
  const failOrder = (line: string) => { endOrdering(); orderFailed = line; announce(line); render(); };
  /** A press in the Order group. With a list on screen the worker re-cuts the answer it holds (or asks the server again when it holds none) and the list stays
      drawn until that lands; Your taste pressed again runs the other way, the other two pressed again do nothing. With no list it is the remembered choice alone. */
  const pressOrder = (id: string) => {
    const p = LikeOrderSchema.safeParse(id); if (!p.success || likeBusy || ordering) return;
    const order = p.data;
    if (!likeRecord) { if (order !== (ui.likeOrder ?? "list")) { ui = { ...ui, likeOrder: order }; void writeUi(d.fanId, ui).catch(() => undefined); orderFailed = null; render(); } return; }
    const again = order === likeOrder.order;
    if (again && order !== "taste") return;
    const reversed = again && !likeOrder.reversed;
    ui = { ...ui, likeOrder: order }; void writeUi(d.fanId, ui).catch(() => undefined);
    orderFailed = null;
    ordering = { timer: setTimeout(() => { if (ordering) failOrder(LIKE_CODES["server-away"]![0]); }, SERVER_WAIT_MS) };
    const link = likeRecord.link;
    d.client.like?.(d.fanId, seedOf(link), { id: link.id, seeds: link.seeds, ...(order !== "list" ? { order } : {}), ...(reversed ? { reversed } : {}), ...(likeOrder.engine === "near" ? { engine: "near" as const } : {}) });
    if (order !== "list") announce(TASTE.asking);
    render();
  };
  // ---- 027 slice C: Similar by ----
  /** Nearby albums could not answer a press: the kept list is drawn again with the mark on its engine, the sentence said once, and the remembered engine
      put back to the one drawn, so the next list is not asked of an engine that just failed. */
  const failEngine = (line: string) => {
    endOrdering(); engineNote = line;
    ui = { ...ui, likeEngine: likeOrder.engine }; void writeUi(d.fanId, ui).catch(() => undefined);
    announce(line); render();
  };
  /** A press in Similar by. With a list on screen the same record is asked again of the other engine, in the remembered order; with none it is the remembered choice alone. */
  const pressEngine = (id: string) => {
    const p = LikeEngineSchema.safeParse(id); if (!p.success || likeBusy || ordering) return;
    const engine = p.data;
    if (!likeRecord) { if (engine !== (ui.likeEngine ?? "walk")) { ui = { ...ui, likeEngine: engine }; void writeUi(d.fanId, ui).catch(() => undefined); engineNote = null; render(); } return; }
    if (engine === likeOrder.engine) return;
    ui = { ...ui, likeEngine: engine }; void writeUi(d.fanId, ui).catch(() => undefined);
    engineNote = null; orderFailed = null;
    ordering = { timer: setTimeout(() => { if (ordering) failEngine(LIKE_CODES["server-away"]![0]); }, SERVER_WAIT_MS), engine: true };
    const link = likeRecord.link;
    d.client.like?.(d.fanId, seedOf(link), { id: link.id, seeds: link.seeds, ...chosenOrder(), ...(engine === "near" ? { engine } : {}) });
    announce(LIKE_COPY.building); render();
  };
  const seedOf = (l: LikeLink): LikeSeed => ({ kind: l.kind, key: l.kind === "release" ? l.seeds[0]! : null, bandId: l.bandId, title: l.title, artist: l.artist });
  /** An ask came to nothing: the sentence, in the rail and in the column where the list would be, with Try again where asking again can come to something else. */
  const failAsk = (line: string, again: boolean, quiet = false) => {
    const a = asking; endLike();
    column = { text: line, ...(again && a ? { action: { label: LIKE_COPY.tryAgain, onPress: () => { if (!likeBusy) void connectedAsk(a.link, a.seed); } } } : {}) };
    setLike(line, true, quiet);
  };
  /** 020: the worker's word on an ask never came (it restarted, and held nothing): the server's own sentence, by this tab's clock. */
  const watchServer = () => { clearLikeTimer(); likeTimer = setTimeout(() => { likeTimer = null; if (likeBusy !== "build") return; failAsk(LIKE_CODES["server-away"]![0], true); }, SERVER_WAIT_MS); };
  /** 027: ask the worker for the list this link names. The record is on the device by now, so the address resolves; the worker asks the Bandpass
      server (or answers from its memory) and nobody else. `load`: the ask came from a load, which never reads Bandcamp (AC-8). */
  const ask = (link: LikeLink, seed: LikeSeed, load: boolean, quiet = false, engine: LikeEngine = ui.likeEngine ?? "walk") => {
    asking = { link, seed, load, engine }; likeRecord = null; column = null; thinNote = null; likeBusy = "build"; page = 1; endOrdering(); orderFailed = null; engineNote = null; watchServer();
    d.client.like?.(d.fanId, seed, { id: link.id, seeds: link.seeds, ...chosenOrder(), ...(engine === "near" ? { engine } : {}) });
    setLike(LIKE_COPY.building, false, quiet);
  };
  /** Try again: the same record asked again, once the connection is looked at; nothing is looked up or read a second time. */
  const connectedAsk = async (link: LikeLink, seed: LikeSeed) => {
    const conn = (await d.like?.connected?.().catch(() => false)) ?? false;
    if (stopped || likeBusy) return;
    if (conn !== true) { asking = { link, seed, load: false }; failAsk(LIKE_CODES["not-connected"]![0], true); return; }
    ask(link, seed, false);
  };
  /** 020 AC-9: the server knows the seed too little. The first page of its buyer list (three lists for an artist or label, none already kept), then one more ask with the ids; no fan page.
      A press reads it at once; after a load, only the press on Read who bought it does (027 AC-8). */
  const readThin = async () => {
    const a = asking; if (!a) return;
    const run = likeRun; const current = () => run === likeRun && !stopped && likeOn();
    clearLikeTimer(); column = null; likeBusy = "read"; const ctl = new AbortController(); readCtl = ctl; setLike(LIKE_COPY.thin);
    const res = await d.like!.read(a.seed, { signal: ctl.signal, upTo: "buyers" }).catch((): LikeReadResult => ({ stopped: "network", calls: 0 }));
    if (!current()) return;
    // A backoff, the band cap or a list of another shape: said in its own words, and the ask still goes, with no buyers (AC-17).
    thinNote = res.stopped === "rate-limited" ? LIKE_COPY.slow(res.waitMs ?? 30 * 60_000) : res.stopped === "band-cap" ? LIKE_COPY.bandCapOn : res.stopped === "changed" ? LIKE_COPY.buyersChanged : null;
    readCtl = null; likeBusy = "build"; watchServer();
    d.client.like?.(d.fanId, a.seed, { id: a.link.id, seeds: a.link.seeds, buyers: res.buyers ?? [], ...chosenOrder() });
    // The way back to "Finding similar…" is not announced: a press's first and last lines are.
    setLike(thinNote ?? LIKE_COPY.building, false, thinNote === null);
  };
  /** 027 AC-8: a thin seed on a load. The buyer lists already kept go with a second ask and Bandcamp is not called; with one missing, the line and its one button. */
  const thinOnLoad = async () => {
    const a = asking; if (!a) return;
    const run = likeRun;
    const buyers = (await d.like?.cachedBuyers?.(a.link.seeds).catch(() => null)) ?? null;
    if (run !== likeRun || stopped || asking !== a) return;
    if (buyers) { watchServer(); d.client.like?.(d.fanId, a.seed, { id: a.link.id, seeds: a.link.seeds, buyers, ...chosenOrder() }); return; }
    clearLikeTimer(); likeBusy = null;
    column = { text: LIKE_COPY.thinLoad, action: { label: LIKE_COPY.readBuyers, onPress: () => { if (!likeBusy) { asking = { ...a, load: false }; void readThin(); } } } };
    setLike(LIKE_COPY.thinLoad);
  };
  /** Find similar: parse on the device, one search call, the seed's keys (one discography call at most), the link's record, then the worker asks the server. */
  const findSimilar = async () => {
    if (likeBusy || !d.like) return;
    thinNote = null;
    const link = parseSeedLink(likeDraft);
    if (!link) { setLike(LIKE_COPY.notSeed, true); return; }
    const run = ++likeRun; const current = () => run === likeRun && !stopped && likeOn();
    likeBusy = "lookup"; render();
    try {
      // 020 AC-12: connecting or disconnecting takes effect here, at the press, before anything is asked of Bandcamp.
      // 027: not connected, or a token that no longer works: nothing is asked, of the server or of Bandcamp on its behalf; the sentence.
      const conn = (await d.like.connected?.().catch(() => false)) ?? false;
      if (!current()) return;
      if (conn !== true) { endLike(); setLike(LIKE_CODES["not-connected"]![0], true); return; }
      setLike(LIKE_COPY.lookingUp);
      const r = await d.like.lookup(link);
      if (!current()) return;
      if (!r.ok) { endLike(); setLike(r.failure.kind === "shape" ? LIKE_COPY.changed : r.failure.kind === "rate-limited" ? LIKE_COPY.slow(r.failure.retryAfterMs ?? 30 * 60_000) : LIKE_COPY.lookupFailed, true); return; }
      if (!r.value) { endLike(); setLike(link.kind === "b" ? LIKE_COPY.artistMiss : LIKE_COPY.miss, true); return; }
      const seed: LikeSeed = { kind: r.value.kind, key: r.value.key, bandId: r.value.bandId, title: r.value.title, artist: r.value.artist };
      // The keys to ask by. A press's first line is announced and its last; "Finding similar…" after "Looking it up…" is neither (AC-17).
      likeBusy = "read"; const ctl = new AbortController(); readCtl = ctl; asking = null; setLike(LIKE_COPY.building, false, true);
      const res = await d.like.read(seed, { signal: ctl.signal, upTo: "keys" });
      if (!current()) return;
      if (!res.keys?.length) {
        endLike();
        const line = res.stopped === "rate-limited" ? LIKE_COPY.slow(res.waitMs ?? 30 * 60_000) : res.stopped === "band-cap" ? LIKE_COPY.bandCap : res.stopped === "done" ? LIKE_COPY.noReleases : res.stopped === "cancelled" ? null : LIKE_COPY.lookupFailed;
        setLike(line, line !== null); return;
      }
      readCtl = null;
      // The record, with the ids the press resolved and no words of a release yet (the answer names it; an artist's or a label's name is this lookup's):
      // from here the address names this list, and a reload asks by the record alone.
      const record = await putLikeLink(d.fanId, { id: newLikeId(), seeds: res.keys, kind: seed.kind, bandId: seed.bandId, title: seed.kind === "release" ? "" : seed.title, artist: "" }, now());
      if (!current()) return;
      setHash(likeHash(record.id));
      ask(record, seed, false, true);
    } catch (e) { debug(`like failed: ${(e as Error).name}`); if (!current()) return; endLike(); setLike(LIKE_COPY.failed, true); }
  };
  /** 020 AC-18: where and when the list on screen was built: "Built on the server, 19 Nov" (the person, 2026-11-19, as the Recs tab does), "Last built 12 Nov"
      once its night is over three days old. */
  const likeNote = (): string | null => (likeRecord?.nightAt ? listNote({ built_at: likeRecord.nightAt, from_server: true }, now()) : null);
  const likeSlice = (): LikeControlsProps => ({
    draft: likeDraft, onDraft: (t) => { likeDraft = t.slice(0, 400); if (!likeBusy) { likeStatus = null; likeError = false; } d.onRailChange(); }, onSubmit: () => { void findSimilar(); }, status: likeStatus, tone: likeError ? "error" : null,
    note: likeNote(),
    // 027 slice C (AC-16): the mark is the engine the list drawn is from; with no list, the remembered choice. Both groups wait while a list is asked for.
    engines: LIKE_ENGINES, engine: likeRecord ? likeOrder.engine : ui.likeEngine ?? "walk", onEngine: pressEngine,
    engineGroup: { blocked: likeBusy !== null || ordering !== null, line: engineNote },
    hiddenCount: negatives.items.length, onClearHidden: () => { void clearNegatives(d.fanId).then(async () => { negatives = await readNegatives(d.fanId); render(); }); },
  });
  /** Reset ends whatever runs (the code review) and returns to the links view (027 AC-10): the fragment goes, the link stays among the recent ones. */
  const resetLike = () => {
    endLike(); stopWaiting(); endOrdering(); orderFailed = null; engineNote = null; asking = null; column = null; thinNote = null; likeDraft = ""; likeStatus = null; likeError = false; page = 1;
    likeRecord = null; setHash(""); render(); void reload();
  };
  // ---- 027 AC-10: the links view ----
  const stopWaiting = () => { if (waitingFor) { clearTimeout(waitingFor.timer); waitingFor = null; } };
  const endUndo = () => { if (cleared) { clearTimeout(cleared.timer); cleared = null; } };
  /** How long Undo is offered after Clear. */
  const UNDO_MS = 10_000;
  const clearLinks = () => {
    const was = links; if (!was.length) return;
    endUndo(); cleared = { was, timer: setTimeout(() => { cleared = null; render(); }, UNDO_MS) }; links = [];
    void writeLikeLinks(d.fanId, []).catch(() => undefined);
    render(); announce("Recent lists cleared. Undo in the list's place");
  };
  /** Undo puts back what Clear took; a request made since stays, on top. */
  const undoLinks = async () => {
    const back = cleared?.was; if (!back) return;
    endUndo();
    const since = await readLikeLinks(d.fanId); const have = new Set(since.map(likeSeedKey));
    links = [...since, ...back.filter((l) => !have.has(likeSeedKey(l)))];
    await writeLikeLinks(d.fanId, links).catch(() => undefined);
    render(); announce("Restored");
  };
  /** The rows are the requests whose answer named them; the address is this person's own feed with the list's id. */
  const recentsProps = (): LikeRecentsProps | undefined => {
    const slug = feedSlug(d.doc);
    const items = links.flatMap((l) => { const href = l.title ? likeHref(slug, l.id) : null; return href ? [{ id: l.id, title: l.title, ...(l.artist ? { artist: l.artist } : {}), at: l.at, href }] : []; });
    return items.length || cleared ? { items, now: now(), onClear: clearLinks, ...(cleared ? { undo: { onUndo: () => { void undoLinks(); } } } : {}) } : undefined;
  };
  /** 027 AC-7: a page opened with a fragment. An id this device wrote asks for its list; one it did not asks nothing and draws the links view, once the
      store has had `linkWaitMs` to show it (a press in another tab writes the record as the click navigates). */
  const openLink = (id: string) => {
    const link = links.find((l) => l.id === id);
    if (link) { stopWaiting(); ask(link, seedOf(link), true); return; }
    if (waitingFor) return;
    waitingFor = { id, timer: setTimeout(() => { waitingFor = null; setHash(""); render(); }, d.linkWaitMs ?? 2_000) };
    render();
  };

  const rail = (): RailSlice => {
    const active = recsActive();
    // 023 AC-1, 027 AC-4: a stored For you or Like this choice draws Bandcamp's feed while its tab is not offered, and comes back with the connection; with neither of our tabs there is no row.
    const tabs: RailSlice["tabs"] = on() && loaded && (recsOn() || likeOn()) ? { active: (ui.tab === "recs" && !recsOn()) || (ui.tab === "like" && !likeOn()) ? "feed" : ui.tab, recs: recsOn(), ...(likeOn() ? { like: true } : {}), onSwitch: (tab) => { if (tab === ui.tab || (tab === "recs" && !recsOn())) return;
      // The fragment names the Like tab's list: it leaves with the tab and comes back with it, so a reload opens the tab chosen (live pass 2026-11-19).
      setHash(tab === "like" && (likeRecord ?? asking) ? likeHash((likeRecord ?? asking)!.link.id) : "");
      setUi({ tab }); announce(tab === "recs" ? "For you" : tab === "like" ? "Like this" : "Bandcamp's feed"); if (tab === "recs" && stale()) build(); else if (tab === "recs") look(); } } : null;
    if (likeActive()) {
      const all = visibleReleases();
      return {
        tabs, recsActive: true, recs: null, like: likeSlice(), accent: LIKE,
        // While a search runs the line above the list names it; then the seed line of the list drawn.
        receipt: likeBusy && asking?.seed.title ? { message: `Finding music like ${asking.seed.title}`, accent: LIKE } : likeRecord ? { message: seedLine(likeRecord.link) + sceneSaid(all.length, listed().filter((r) => r.item).length), accent: LIKE } : null,
        ...sceneSlice(),
        applyLabel: "Find similar", applyDisabled: !likeDraft.trim() || likeBusy !== null,
        ...(undo ? { undo: { label: undo.label, onUndo: () => { void undo?.run(); } } } : {}),
        onApply: () => { void findSimilar(); }, onCancel: () => undefined, onReset: resetLike,
        filters: [], onFilter: () => undefined, newOnly: false, newCount: 0,
        shown: all.length, total: listed().filter((r) => r.item).length, dirty: false,
        // The mark is where the list is; with no list, the remembered choice (which the next list is asked in).
        orders: LIKE_ORDERS, order: likeRecord ? likeOrder.order : ui.likeOrder ?? "list", orderReversed: likeRecord !== null && likeOrder.reversed, onOrder: pressOrder,
        orderGroup: { blocked: likeBusy !== null || ordering !== null, line: ordering ? (!ordering.engine && ui.likeOrder && ui.likeOrder !== "list" ? TASTE.asking : null) : orderFailed ?? (likeRecord ? orderSaid(likeOrder, false) : null) },
      };
    }
    const all = active ? visibleReleases() : [];
    const count = (pred: (r: Rel) => boolean) => listed().filter((r) => r.item && !negatives.items.includes(r.key) && pred(r)).length;
    return {
      // The tabs appear once the stored tab, the connection and the list are read, so a switch never races the first load.
      tabs,
      recsActive: active, like: null,
      // 023 AC-3: the list's own lines. No source, no knob, nothing of the browser's graph: none of it shapes the server's list.
      recs: active ? { built: built(), ...(newer ? { newer: NEWER } : {}), state: genState === "running" ? "generating" : genState === "failed" ? "failed" : "idle", ...(failedReason ? { failedReason } : {}), hiddenCount: negatives.items.length, onClearHidden: () => { void clearNegatives(d.fanId).then(async () => { negatives = await readNegatives(d.fanId); render(); }); } } : null,
      accent: active ? RECS : null,
      receipt: active ? { message: RECEIPT_SERVER + sceneSaid(all.length, listed().filter((r) => r.item).length), accent: RECS } : null,
      ...(active ? sceneSlice() : {}),
      applyLabel: active ? "Refresh list" : "Rebuild feed",
      applyDisabled: active && genState === "running",
      ...(active && undo ? { undo: { label: undo.label, onUndo: () => { void undo?.run(); } } } : {}),
      onApply: build, onCancel: () => undefined, onReset: () => { setUi({ unheard: false, purchasable: false, albumsOnly: false, newToMe: false }); },
      filters: active ? [{ id: "purchasable", label: "Purchasable", count: count((r) => releases.get(r.key)?.purchasable !== false), on: ui.purchasable }, { id: "albumsOnly", label: "Albums only", count: count((r) => r.item!.type === "a"), on: ui.albumsOnly }, { id: "newToMe", label: "New to me", count: count(newToMe), on: ui.newToMe ?? false }] : [],
      onFilter: (id, on) => { if (id === "purchasable" || id === "albumsOnly" || id === "newToMe") setUi({ [id]: on }); },
      newOnly: ui.unheard, newCount: count((r) => !heardRec(r.key)), onNewOnly: (on: boolean) => setUi({ unheard: on }),
      // 023 tweak: a newer list ready fills Refresh list, as a changed order fills Rebuild feed.
      shown: all.length, total: listed().filter((r) => r.item).length, dirty: active && newer,
    };
  };

  // ---- subscriptions ----
  /** The For you record, the hidden list and the links. Never the list this page holds: that is `likeList`'s alone (027 AC-6). */
  const reload = async () => {
    record = await readResult(d.fanId);
    links = d.like ? await readLikeLinks(d.fanId) : [];
    negatives = await readNegatives(d.fanId);
    loaded = true;
    // A feed opened on a list's address (More like this, a link from the recent ones, a reload, Back): the Like tab, and the list asked for by its record.
    if (linkId && likeOn()) {
      const id = linkId; linkId = null;
      ui = { ...ui, tab: "like" }; void writeUi(d.fanId, ui).catch(() => undefined);
      openLink(id);
    } else if (waitingFor) openLink(waitingFor.id);
    // The pages read stay (2026-10-07): a build that finishes while the person is deep in the list must not collapse it to the first
    // page under them. Build pressed and a filter change reset the page themselves.
    render(); askReleases(); void loadReleases();
  };
  // A list read anywhere (this tab's Refresh list, another tab's) is the newest there is: the line goes.
  cleanups.push(onResultChanged(d.fanId, () => { newer = false; void reload(); }));
  if (d.client.onNewer) cleanups.push(d.client.onNewer((m) => { if (m.newer === newer || genState === "running") return; newer = m.newer; if (newer) announce(NEWER); render(); }));
  // A tab with a list, or asking for one, ignores the links key (two tabs are two lists, AC-9); the links view re-reads it, and a load waiting on its record finds it.
  if (d.like) cleanups.push(onLikeLinksChanged(d.fanId, () => { if (likeRecord || (asking && !waitingFor)) return; void reload(); }));
  if (d.client.onLikeState) cleanups.push(d.client.onLikeState((s) => {
    // 027 AC-15: the worker's word on a re-cut. A failure (it held no answer and the server gave none) leaves the list and says so; anything else is on its way.
    if (ordering && !asking && likeRecord && s.id === likeRecord.link.id) { if (s.state === "failed") { const code = s.reason ? LIKE_CODES[s.reason] : undefined; const line = code ? code[0] : LIKE_COPY.failed; if (ordering.engine) failEngine(line); else failOrder(line); } return; }
    // The worker speaks to the tab that asked, of the list it asked for; anything else (an ask this tab gave up on) is dropped.
    if (!asking || s.id !== asking.link.id || !likeBusy) return;
    if (s.state === "running") {
      // The server knows the seed too little: its buyer list is read, once: at a press, now; after a load, from what is kept or on a press.
      if (s.reason === "thin") { if (likeBusy !== "build") return; if (asking.load) void thinOnLoad(); else void readThin(); return; }
      if (likeBusy === "read") return;
      likeBusy = "build"; watchServer(); if (!likeStatus || likeStatus === LIKE_COPY.lookingUp) likeStatus = LIKE_COPY.building; render(); return;
    }
    if (s.state !== "failed") return;
    // AC-17: a load in a remembered Nearby albums that cannot answer asks the walk once and says why once, with that list; the choice stays remembered.
    if (asking.engine === "near" && (s.reason === "near-none" || s.reason === "near-seed")) {
      const a = asking; endLike(); ask(a.link, a.seed, a.load, true, "walk"); engineNote = LIKE_CODES[s.reason]![0]; render(); return;
    }
    const note = thinNote; thinNote = null;
    const code = s.reason ? LIKE_CODES[s.reason] : undefined;
    // A buyer list that could not be read is the truer line when nothing came of the ask; a failure the worker gave no code of ours for (it threw) is the plain sentence.
    const line = code ? (s.reason === "empty" && note ? note : code[0]) : LIKE_COPY.failed;
    failAsk(line, code ? code[1] : true, line === likeStatus);
  }));
  if (d.client.onLikeList) cleanups.push(d.client.onLikeList((m) => {
    // 027 AC-15: the re-cut of the list on screen. An order that could not answer comes back in the engine's order with its reason: that list is not
    // taken, and the one drawn stays as it was. Otherwise the same cards re-ordered, the pages read kept.
    if (ordering && !asking && likeRecord && m.id === likeRecord.link.id) {
      const engine = Boolean(ordering.engine);
      // An order press whose order could not answer: that list is not taken. An engine press takes its list (another list), with the order's reason if any.
      if (m.tasteWhy && !engine) { failOrder(TASTE.failed(m.tasteWhy)); return; }
      endOrdering(); orderFailed = engine && m.tasteWhy ? TASTE.failed(m.tasteWhy) : null;
      likeRecord = { ...likeRecord, releases: m.releases, builtAt: m.builtAt, ...(m.nightAt !== undefined ? { nightAt: m.nightAt } : {}) };
      likeOrder = { order: m.order ?? "list", reversed: m.reversed === true, engine: m.engine ?? "walk", ...(m.scored !== undefined && m.of !== undefined ? { scored: m.scored, of: m.of } : {}) };
      if (engine) page = 1;
      announce(engine ? "Found similar music" : orderSaid(likeOrder, true) ?? "List order"); render(); askReleases(); void loadReleases();
      return;
    }
    if (!asking || m.id !== asking.link.id) return;
    const a = asking; endLike(); thinNote = null; column = null; asking = null;
    // The seed's words are the answer's (AC-10); an artist's or a label's name is the lookup's, on the record since the press.
    const title = m.seed?.title ?? (a.link.title || a.seed.title); const artist = m.seed ? m.seed.artist ?? "" : a.link.artist || (a.seed.kind === "release" ? a.seed.artist : "");
    likeRecord = { link: { ...a.link, title, artist, ...(m.seed?.type ? { type: m.seed.type } : {}) }, releases: m.releases, builtAt: m.builtAt, ...(m.nightAt !== undefined ? { nightAt: m.nightAt } : {}) };
    // AC-17: a remembered order that could not answer draws the engine's and says so once, here.
    likeOrder = { order: m.order ?? "list", reversed: m.reversed === true, engine: m.engine ?? "walk", ...(m.scored !== undefined && m.of !== undefined ? { scored: m.scored, of: m.of } : {}) };
    orderFailed = m.tasteWhy ? TASTE.failed(m.tasteWhy) : null;
    if (m.seed) void nameLikeLink(d.fanId, a.link.id, { title: m.seed.title, artist: m.seed.artist ?? "" }).catch(() => undefined);
    likeStatus = null; likeError = false; page = 1;
    const said = [orderFailed, engineNote].filter(Boolean).join(" ");
    announce(said ? `Found similar music. ${said}` : "Found similar music"); render(); askReleases(); void loadReleases();
  }));
  /** Why the last read gave no list, in the worker's own fixed sentences ("No list yet…", "The server did not answer"). */
  let failedReason: string | undefined;
  cleanups.push(d.client.onState((s) => {
    genState = s.state;
    if (s.state === "running" || s.state === "done") newer = false;
    if (genTimer) { clearTimeout(genTimer); genTimer = null; }
    if (s.state === "running") { genTimer = setTimeout(() => { genTimer = null; if (genState === "running") { genState = "failed"; announce("Could not read the list; the previous one is kept"); render(); } }, 5 * 60_000); announce("Reading the list"); }
    if (s.state === "done") announce("List read");
    failedReason = s.state === "failed" ? s.reason : undefined;
    if (s.state === "failed") announce(s.reason ?? "Could not read the list; the previous one is kept");
    render();
  }));
  cleanups.push(d.onSeenChanged((s) => { seen = { ...heardAtLoad, ...s }; render(); }));
  if (d.onHeardChange) cleanups.push(d.onHeardChange(() => render()));
  if (d.onPlayingChange) cleanups.push(d.onPlayingChange(() => { if (pendingPlay && playsCard(d.playing(), pendingPlay.key)) clearPending(); sayStart(); render(); }));
  if (d.onReleasesChanged) cleanups.push(d.onReleasesChanged(() => { void loadReleases(); }));
  cleanups.push(d.onThumbsChanged(() => render()));
  // 027 AC-4: the connection went or came while the page is open. A list on screen stays, with its tab, until the next load, under one line;
  // otherwise the tab row is corrected quietly (the stored tab choice is left alone and comes back with the connection, as For you's does).
  if (d.onConnectedChange) cleanups.push(d.onConnectedChange((c) => {
    const drawn = likeActive() && likeRecord !== null;
    linked = c !== false;
    if (linked) lost = false;
    else if (drawn && !lost) { lost = true; setLike(LIKE_COPY.needsServer, true); return; }
    if (!likeOn()) readCtl?.abort();
    render();
  }));
  cleanups.push(onSettingsChanged((s) => { settings = s; if (!on() && ui.tab !== "feed") { ui = { ...ui, tab: "feed" }; readCtl?.abort(); } render(); }));
  void getSettings().then(async (s) => {
    settings = s; ui = await readUi(d.fanId); if (!on() || (ui.tab === "like" && !d.like)) ui = { ...ui, tab: "feed" };
    // 023 AC-1: before the tabs are drawn, so For you never appears and then leaves. Anything but a plain yes hides it.
    // 027 AC-4: the same read (the sync's own standing in storage, no call) says whether Like this is drawn; the row is then kept right by `onConnectedChange`.
    const conn = (await d.connected?.().catch(() => false)) ?? false;
    connected = conn === true; linked = conn !== false;
    try { const [h, s] = await Promise.all([readHeard(d.fanId), d.seen()]); heardAtLoad = h; seen = { ...h, ...s }; } catch { /* none */ }
    try { const { collection } = await import("../feed/collectionCache"); const c = await collection(d.fanId); if (c) { wishlisted = new Set(c.wishlisted); owned = new Set(c.owned); ownBands = new Set(Object.values(c.bandIds ?? {})); } } catch { /* none */ }
    await reload();
    // A page that opens on the tab draws the list as kept, however old, and asks nothing (live pass 2026-11-19); a press on
    // the tab or Refresh list asks. With nothing kept (a first open, or a list a removed source built, 023 AC-7) it asks once.
    if (recsActive() && !record) build(); else look();
  });

  return {
    rail, root: () => shadow,
    noteWishlisted: (key, on) => { if (on) wishlisted.add(key); else wishlisted.delete(key); render(); },
    stop: () => { stopped = true; sf?.stop(); readCtl?.abort(); clearLikeTimer(); stopWaiting(); endUndo(); endOrdering(); if (genTimer) clearTimeout(genTimer); clearPending(); for (const c of cleanups.splice(0)) { try { c(); } catch { /* best effort */ } } detach(); },
  };
}
