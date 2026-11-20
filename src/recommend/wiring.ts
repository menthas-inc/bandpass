// The recommendations feed on the feed page (009, 2026-09-10 rework): while its tab is active,
// Bandcamp's story list is hidden (one inline style, restored exactly) and our own feed sits in
// its place in a closed root, twenty cards a page as the person scrolls, releases and people
// interleaved, every card with the accent's edge. The rail's tabs, controls and footer action
// come from here and the feed wiring composes them by tab. Errors stay inside (BP-1).
import { FANS_ORIGIN, MODEL_VERSION, NEW_TO_ME_ORIGIN, originOf, type Impression } from "./metrics";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { LIKE, RECS } from "@kit/theme";
import { ago, RecommendFeed, type RecCardProps, type FanCardProps, type RecommendFeedProps, type RecsControlsProps, type LikeControlsProps, type Accent } from "@kit/Recommend/Recommend";
import { registerFonts } from "../fonts";
import { findStoriesHeader, findStoryList, HOST_STORY_COLUMN_WIDTH, type StoryCard } from "../host/feed";
import { avatarUrl, fanUrl, type FanFollowOutcome, type FanFollowTarget } from "../host/fan";
import { bandUrl, tagUrl, type Release, type ReleaseTrack } from "../host/release";
import type { SupporterThumb } from "../feed/supportersPreview";
import type { Result } from "../host/http";
import type { WishlistItem } from "../host/wishlist";
import { artUrl, type GenerateSettings, type LikeSeed, type WorkerToFeed } from "../messages";
import { parseSeedLink, type SeedHit, type SeedLink } from "../host/search";
import { likeHash, likeHref, readLikeLink } from "../host/likeLink";
import type { LikeReadResult, LikeReadUpTo } from "./likeRead";
import { listNote } from "../sync/note";
import type { AddResult } from "../player/cartFlow";
import { playsCard, type PlayingCard } from "../player/run";
import { SCHEDULER } from "../scheduler/config";
import { getSettings, onSettingsChanged, type Settings } from "../storage/settings";
import type { Seen } from "../feed/seenStore";
import type { PassProgress } from "./pass";
import { addNegative, clearLike, clearNegatives, DEFAULT_UI, onLikeChanged, readLikes, seedId, type LikeRecord, describeProgress, describeWaiting, onResultChanged, readDriverState, readNegatives, readResult, readUi, removeNegative, writeUi, type DriverState, type RecsUi, type ResultRecord, readPassProgress } from "./stores";
import { ownShadow } from "../player/shortcuts";
import { heardWithAlbum } from "../feed/heardStore";

export const BLOCK_HOST_SELECTOR = '[data-bandpass="recommend"]';
type GenerateState = Extract<WorkerToFeed, { type: "generateState" }>;
type LikeState = Extract<WorkerToFeed, { type: "likeState" }>;
const PAGE = 20;
/** 019: Like this's words (feature-spec AC-6, AC-7, AC-12, AC-13, States). */
const LIKE_COPY = {
  notSeed: "Paste a link to an album, a track, an artist or a label.", miss: "Bandcamp's search did not find that page.", artistMiss: "Bandcamp's search did not find that artist. Paste one of their release links.",
  changed: "Bandcamp's search changed; Like this cannot look links up until Bandpass is updated.", lookingUp: "Looking it up…", reading: "Reading fans who bought it", building: "Finding similar…",
  empty: "Not enough fans who bought this are in Bandpass's data yet.", allHidden: "Everything similar is already yours or hidden.", nothing: "Paste a link to find music like it.",
  recsRunning: "A Recs build is running.", likeRunning: "Finding similar in Like this.", failed: "Finding similar failed. The previous list is kept.", lookupFailed: "Could not look it up. Try again.",
  band: "Band limit reached for today · built from what Bandpass has", slow: (ms: number) => `Bandcamp asked Bandpass to slow down · resumes in ${Math.max(1, Math.ceil(ms / 60_000))} min`,
  /** 020 (feature-spec AC-14, AC-17, AC-18, States). */
  thin: "This one is new to Bandpass. Reading who bought it…", buyersChanged: "Bandcamp's buyer list changed; Like this cannot read who bought this until Bandpass is updated.", bandCap: "Band limit reached for today", bandCapOn: "Band limit reached for today · asking with what Bandpass has", noReleases: "Bandcamp lists no releases for this artist or label. Paste one of their release links.",
  useBrowser: "Use this browser instead", usingBrowser: "Using this browser's own data.", builtHere: "Built here, not on the server.", fromBrowser: " · from this browser",
};
/** 020 AC-14: the worker's codes, each a sentence of ours (never the server's words); `true` where the browser's own walk is another way. */
const LIKE_CODES: Record<string, readonly [string, boolean]> = {
  "server-away": ["The server did not answer.", true], "not-connected": ["This device is no longer connected. Check Sync on the options page.", true],
  "too-many": ["Too many requests just now. Try again in a minute.", true], "no-data": ["No data yet. The server builds it overnight.", true],
  busy: ["A Find similar is already running.", false], empty: [LIKE_COPY.empty, false], "all-yours": [LIKE_COPY.allHidden, false],
};
/** 020: how long this tab waits for the worker's word on a server ask (the ask itself gives up at five seconds). */
const SERVER_WAIT_MS = 20_000;
const seedLine = (s: LikeSeed): string => (s.kind === "release" ? `Like ${s.title} by ${s.artist}` : `Like ${s.title}`);
const likeReason = (s: LikeSeed, n: number): string => `Bought by ${n > 0 ? `${n.toLocaleString()} ${n === 1 ? "fan" : "fans"}` : "fans"} who bought ${s.kind === "release" ? "" : "from "}${s.title}`;
/** The receipt above "Fan Activity" while the tab is active, in the Feed tab's own mount and frame, with the moss edge (the person's copy, 2026-09-10 night). */
const RECEIPT = "Everything on this page was generated by a model trained only on your activity and in your browser. No data ever leaves your device or is used in anything other than your recommendations.";
/** The server's list (What: Local, spec 006) is not made in this browser: the receipt says where it was made (live check 2026-11-19). */
const RECEIPT_SERVER = "Built on the Bandpass server from purchases fans have made public on Bandcamp, yours among them. Your Bandcamp sign-in never leaves this browser.";

export interface RecommendDeps {
  doc: Document; fanId: number; getURL(p: string): string; now?(): number;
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
  /** How long after the footer turns between its action and Cancel a press is not taken; 600 ms when absent. */
  swapGuardMs?: number;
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
  follow(target: FanFollowTarget, on: boolean): Promise<Result<FanFollowOutcome>>;
  client: { generate(fanId: number, s: GenerateSettings, followedBands?: number[]): void; cancel(): void; onState(cb: (s: GenerateState) => void): () => void; read(kind: "counts"): Promise<{ counts?: { fans: number; items: number; bands?: number } } | null>; openOptions(): void;
    /** 019; 020: the keys to ask the server by, a thin seed's buyers, or Use this browser instead. */ like?(fanId: number, like: LikeSeed, o?: { seeds?: string[]; buyers?: number[]; source?: "browser" }): void; cancelLike?(): void; onLikeState?(cb: (s: LikeState) => void): () => void };
  /** 019: Like this's lookup (`src/host/search.ts`) and seed read (`likeRead.ts`); without them the tab is not drawn. */
  like?: { lookup(link: SeedLink): Promise<Result<SeedHit | null>>; read(seed: LikeSeed, o: { signal: AbortSignal; report(done: number, of: number): void; /** 020: stop at the keys to ask by, or at the buyers of a thin seed. */ upTo?: LikeReadUpTo }): Promise<LikeReadResult>;
    /** 020 AC-12: whether this device asks the server (the sync is connected as this fan); absent or false, 019 as it is; `refused`, the token no longer works and nothing is asked. */ connected?(): Promise<boolean | "refused"> };
  announce(text: string): void;
  /** The rail re-renders (its tabs, controls and footer come from `rail()`). */
  onRailChange(): void;
  collecting(): PassProgress | null; onCollecting(cb: () => void): () => void;
  /** 2026-09-15: a fan card's "Load 20 more", one page at the page's own size with its cursor, under the scheduler (`fanMore.ts`); null when not now or failed. */
  fanPage?(fanId: number, cursor: string | null): Promise<{ items: Array<{ key: string; type: "a" | "t"; id: number; bandId: number; artId: number; title: string; artist: string }>; token: string | null; more: boolean } | null>;
  /** 010: the band phase's day: the last discography call, the count, and whether the cap stopped it. */
  bandStatus?(): Promise<{ lastAt: number | null; oldestAt: number | null; today: number; capped: boolean }>;
  /** 010: the bands the person follows as the page knows them, for Generate. */
  followedBands?(): number[];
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
  tabs: { active: "feed" | "recs" | "like"; like?: boolean; onSwitch: (tab: "feed" | "recs" | "like") => void } | null;
  /** The block's tab is active: Recs or (019) Like this. */
  recsActive: boolean;
  recs: RecsControlsProps | null;
  /** 019: Like this's controls while its tab is active. */
  like: LikeControlsProps | null;
  accent: Accent | null;
  applyLabel: "Rebuild feed" | "Build feed" | "Find similar";
  /** Build feed is always live (2026-09-10 night) unless Like this is running (019 AC-8); Find similar needs a link. */
  applyDisabled: boolean;
  /** The rail's own undo row while a card was just removed (UX review 2026-09-10 night: the feed's slot was off-screen for a card low in the list). */
  undo?: { label: string; onUndo: () => void };
  /** What the feed wiring's receipt mount draws above the heading while the tab is active; null in the Feed tab (its own receipt then). */
  receipt: { message: string; accent: Accent } | null;
  scanning?: { label: string; done: number; of: number };
  onApply: () => void; onCancel: () => void; onReset: () => void;
  filters: Array<{ id: string; label: string; count?: number; on?: boolean }>;
  onFilter: (id: string, on: boolean) => void;
  /** Unheard only; absent on Like this, which has no chips (019 live pass: the switch was drawn there, dead). */
  newOnly: boolean; newCount: number; onNewOnly?: (on: boolean) => void;
  shown: number; total: number; dirty: boolean;
}
export interface RecommendHandle { rail(): RailSlice; root(): ShadowRoot | null; stop(): void; /** The bar's own heart changed a release's wishlist state: the card's control follows (2026-09-10 night). */ noteWishlisted(key: string, on: boolean): void }

const DEFAULT_SETTINGS: GenerateSettings = { what: "albums", taste: 1, seed: "all" };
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
/** 015: the What choices; Local only in the development build, which alone may reach the laptop's service. */
export const whatOptions = (dev: boolean): Array<{ value: GenerateSettings["what"]; label: string }> =>
  [{ value: "albums", label: "Albums" }, { value: "labels", label: "Labels" }, { value: "fans", label: "Fans" }, ...(dev ? [{ value: "local" as const, label: "Local" }] : [])];
/** How many cards at the top of a list ask for their details ahead of the queue. */
const FIRST_CARDS = 3;
/** A Recs build's three steps, as the worker counts them (live pass 2026-11-19: a build showed no count of its own). */
const BUILD_STEPS = ["Reading what Bandpass holds", "Ranking", "Saving the list"];
export function reasonText(r: { form: "band" | "label"; name: string; fans: number } | { form: "walk"; fans: number } | { form: "tags"; items: number } | { form: "local"; text: string } | { form: "bought"; fans?: number; of?: number }): string {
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
  }
}
export function reasonFor(neighbours: number, shared: number): string { return `${neighbours} ${neighbours === 1 ? "fan who owns" : "fans who own"} ${shared} of yours`; }

/** 014 AC-10: the track an album card starts on: of its playable tracks the person does not own, the most fans' own buys, then Bandcamp's
    featured track, then the lowest number; with every playable track owned, the featured track, then the lowest number. */
export function leadTrack(rel: Pick<Release, "tracks" | "featuredTrackId">, buyers: ReadonlyArray<readonly [number, number]> | undefined, owned: ReadonlySet<string>): ReleaseTrack | undefined {
  const playable = rel.tracks.filter((t) => t.streamable !== false);
  const open = playable.filter((t) => !owned.has(`t${t.id}`));
  const n = new Map(open.length ? buyers ?? [] : []); const f = rel.featuredTrackId;
  return [...(open.length ? open : playable)].sort((a, b) => (n.get(b.id) ?? 0) - (n.get(a.id) ?? 0) || Number(b.id === f) - Number(a.id === f) || a.num - b.num)[0] ?? rel.tracks[0];
}

export function startRecommend(d: RecommendDeps): RecommendHandle {
  const now = d.now ?? Date.now;
  // The footer's one button is the list's action or Cancel by turns. A press that lands just after the turn was aimed at
  // the other one, so it is not taken (the live pass, 2026-11-19: the first press of a session was a coin toss).
  // Each tab's footer keeps its own turn, and both are noted on every draw whichever tab is up, so a build ending while
  // the other tab is shown is not taken for a turn at the moment the person comes back (code review).
  const footers = { recs: { cancels: false, at: -Infinity }, like: { cancels: false, at: -Infinity } };
  const turn = (f: { cancels: boolean; at: number }, cancels: boolean) => { if (cancels !== f.cancels) { f.cancels = cancels; f.at = now(); } };
  const settled = (f: { at: number }) => now() - f.at >= (d.swapGuardMs ?? 600);
  const observe = d.observe ?? defaultObserve;
  const cleanups: Array<() => void> = [];
  let settings: Settings | null = null;
  let ui: RecsUi = DEFAULT_UI;
  let record: ResultRecord | null = null;
  /** 019: Like this: the stored list, the field's draft (never stored), the status line, what runs, the read's count. */
  let likeRecord: LikeRecord | null = null; let likeDraft = ""; let likeStatus: string | null = null;
  let likeBusy: "lookup" | "read" | "build" | null = null; let readCtl: AbortController | null = null; let readProgress: { done: number; of: number } | null = null;
  /** The seed being found, for the seed line before its list lands; a failure's status reads as one; each press a run, so a Reset or a later press makes an older continuation stop (review 2026-11-10). */
  let pendingSeed: LikeSeed | null = null; let likeError = false; let likeRun = 0; let likeTimer: ReturnType<typeof setTimeout> | null = null;
  /** 020: where the press in flight asks (the server, read at each press; the browser by the button; null: 019's own); the keys it asked by; the seed Use this browser
      instead is offered for; why a thin seed's buyer list could not be read; the last press found the server away (the kept list's line says so). */
  let via: "server" | "browser" | null = null; let serverSeeds: string[] = []; let offer: LikeSeed | null = null; let thinNote: string | null = null; let serverAway = false;
  let negatives: { items: string[]; fans: number[] } = { items: [], fans: [] };
  let seen: Seen = {};
  let wishlisted = new Set<string>(); let owned = new Set<string>();
  /** The bands the person buys from (the collection summary's band ids), for the New to me filter (2026-09-15). */
  let ownBands = new Set<number>();
  const releases = new Map<string, Release & { stale?: boolean }>();
  let genState: GenerateState["state"] | "idle" = "idle"; let progress: { done: number; of: number } | undefined;
  let panelSettings: GenerateSettings = DEFAULT_SETTINGS;
  let counts: { fans: number; items: number; bands?: number } | null = null;
  let driver: DriverState | null = null;
  let passProgress: Awaited<ReturnType<typeof readPassProgress>> = null;
  let undo: { label: string; run: () => Promise<void> } | null = null;
  const following = new Map<number, { on: boolean; busy: boolean; error?: string }>();
  const wishBusy = new Set<string>();
  const asked = new Map<string, number>();
  const askedThumbs = new Set<string>();
  const bandFollows = new Map<number, boolean>(); const bandBusy = new Set<number>();
  let page = 1; let pendingFanPlay: number | null = null;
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
  let linkSeed: LikeSeed | null = d.like ? readLikeLink(d.doc.defaultView?.location.hash ?? "") : null;
  /** The seed of this tab's own Like list (2026-11-17): the fragment's, else the newest when the tab first reads; null after Reset. */
  let likeKey: string | null | undefined = linkSeed ? seedId(linkSeed) : undefined;
  const setHash = (hash: string) => { try { const l = d.doc.defaultView?.location; if (l) d.doc.defaultView!.history.replaceState(null, "", l.pathname + l.search + hash); } catch { /* the page keeps it */ } };

  const on = () => Boolean(settings?.enabled && settings.recommend);
  const recsActive = () => on() && ui.tab === "recs";
  const likeOn = () => on() && Boolean(d.like);
  const likeActive = () => likeOn() && ui.tab === "like";
  /** The block draws for either tab of its own. */
  const blockActive = () => recsActive() || likeActive();
  const announce = (text: string) => { announceTick = !announceTick; d.announce(announceTick ? `${text}\u200B` : text); };

  // ---- the cards ----
  type Rel = ResultRecord["releases"][number]; type Fan = ResultRecord["fans"][number];
  // One detached element per key: the run finds the pressed card by its element, so every card needs its own (2026-09-10 night: one shared element put the cursor on the last card and Next had nowhere to go).
  const identities = new Map<string, HTMLElement>();
  const identityOf = (key: string): HTMLElement => { let el = identities.get(key); if (!el) { el = d.doc.createElement("div"); identities.set(key, el); } return el; };
  /** `lead` (014): a recommendation card starts on its lead track; a fan card's row on track 1, as before. */
  const cardOf = (key: string, i: { type: "a" | "t"; id: number; bandId: number; artId: number; title: string; artist: string }, lead?: { trackBuyers?: Array<[number, number]> }): StoryCard => {
    const rel = releases.get(key);
    const first = rel ? (lead ? leadTrack(rel, lead.trackBuyers, owned) : rel.tracks[0]) : undefined;
    return { li: identityOf(key), key, type: i.type, tralbumId: i.id, bandId: i.bandId, art: null, storyType: "", fanId: 0, fanName: "", fanImage: null, supportedBy: null, supportedByHeader: null, playButton: null, featuredTrackId: first?.id ?? 0, collect: null, collectList: null, itemUrl: null, title: i.title || rel?.title || "", artist: i.artist || rel?.artist || "", artId: i.artId };
  };
  // 2026-11-20: a track rec reads heard by its album too, once its release is known.
  const heardRec = (key: string) => heardWithAlbum((k) => seen[k] !== undefined, key, releases.get(key)?.albumId);
  const passes = (r: Rel): boolean => {
    if (!r.item || negatives.items.includes(r.key)) return false;
    // 019: the Like list has no chips (feature-spec Out of scope).
    if (likeActive()) return true;
    // The playing card stays until play moves on, as the feed's rule (the person, 2026-10-07); the playing-change listener re-renders.
    if (ui.unheard && heardRec(r.key) && !isPlaying(r.key)) return false;
    if (ui.albumsOnly && r.item.type !== "a") return false;
    // On the Build's own New to me list too: the follows (and bands bought since the Build) are only known here.
    if (ui.newToMe && !newToMe(r)) return false;
    if (ui.purchasable) { const rel = releases.get(r.key); if (rel && rel.purchasable === false) return false; }
    return true;
  };
  /** 014 AC-8: with Albums, New to me draws the Build's own walk list; a record from before it has none and the chip filters. */
  const ownNewList = () => Boolean(!likeActive() && ui.newToMe && record?.settings.what === "albums" && record.newToMe);
  const listed = (): Rel[] => (likeActive() ? likeRecord?.releases ?? [] : ownNewList() ? record!.newToMe! : record?.releases ?? []);
  const visibleReleases = () => listed().filter(passes);
  const visibleFans = () => (likeActive() ? [] : (record?.fans ?? []).filter((f) => !negatives.fans.includes(f.fanId)));
  /** Releases and people interleaved: a person after every fourth release, while both last. */
  const mixed = (): Array<{ kind: "release"; r: Rel } | { kind: "fan"; f: Fan }> => {
    const rs = visibleReleases(), fs = visibleFans(); const out: Array<{ kind: "release"; r: Rel } | { kind: "fan"; f: Fan }> = [];
    let ri = 0, fi = 0;
    while (ri < rs.length || fi < fs.length) {
      for (let k = 0; k < 4 && ri < rs.length; k++) out.push({ kind: "release", r: rs[ri++]! });
      if (fi < fs.length) out.push({ kind: "fan", f: fs[fi++]! });
    }
    return out;
  };
  const cards = (): StoryCard[] => visibleReleases().map((r) => cardOf(r.key, r.item!, r));
  /** 012: the source the release cards came from, as the record says. */
  const releaseOrigin = (): string => (likeActive() ? (likeRecord?.source === "server" && likeRecord.version) || `like@${MODEL_VERSION}` : ownNewList() ? NEW_TO_ME_ORIGIN : originOf(record?.settings.what ?? "albums"));
  const clearPending = () => { if (!pendingPlay) return; clearTimeout(pendingPlay.timer); pendingPlay = null; };
  const markPending = (key: string) => { clearPending(); pendingPlay = { key, timer: setTimeout(() => { pendingPlay = null; render(); }, 3_000) }; };
  /** Whether a card reads Pause: the pending one while a press waits on the player, else what the view plays. */
  const isPlaying = (key: string): boolean => (pendingPlay ? pendingPlay.key === key : playsCard(d.playing(), key));
  /** Play on the playing card pauses; on any other it starts, optimistically. */
  const pressPlay = (key: string, start: () => void) => {
    if (isPlaying(key)) { clearPending(); d.pause(); render(); return; }
    markPending(key); render(); start();
  };
  /** New to me: a release by a band the person neither buys from nor follows (2026-09-15, the person's ask). */
  const newToMe = (r: Rel): boolean => !(r.item?.bandId && (ownBands.has(r.item.bandId) || d.bandFollowed(r.item.bandId)));
  const shownItems = () => mixed().slice(0, PAGE * page);

  const askReleases = () => {
    // Only while the tab is open and the switch on: a stored feed under the Feed tab asks Bandcamp for nothing (host-page review 2026-09-10 night).
    if (!blockActive()) return;
    // The cards the person looks at first get their details first: a build already running had left the top card reading
    // "Loading the details" for forty seconds behind fifty queued asks (the live pass, 2026-11-19).
    let nth = 0;
    for (const it of shownItems()) {
      if (it.kind !== "release") continue;
      const r = it.r; const first = nth++ < FIRST_CARDS;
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
    for (const it of shownItems()) { if (it.kind === "release") keys.add(it.r.key); else for (const i of itemsOf(it.f)) keys.add(i.key); }
    for (const k of keys) { if (releases.has(k)) continue; const rel = await d.getRelease(k).catch(() => null); if (rel) releases.set(k, rel); }
    if (pendingFanPlay !== null) tryFanPlay(pendingFanPlay);
    if (pendingReleasePlay !== null) tryReleasePlay(pendingReleasePlay);
    if (cartWanted.size) settleCartWanted();
    render();
  };

  const wishItem = (r: Rel): WishlistItem | null => (r.item ? { fanId: d.fanId, itemId: r.item.id, itemType: r.item.type, bandId: r.item.bandId } : null);
  const releaseCard = (r: Rel): RecCardProps => {
    const i = r.item!; const rel = releases.get(r.key); const card = cardOf(r.key, i, r);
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
      reason: likeActive() && likeRecord && r.reason?.form !== "bought" ? likeReason(likeRecord.seed, r.neighbours) : r.reason ? reasonText(r.reason) : reasonFor(r.neighbours, r.shared), story: r.reason?.form === "tags" || (r.reason && r.reason.form !== "walk" && r.reason.form !== "local" && r.reason.fans === 0) ? "taste" as const : "fans" as const, ...(likeActive() && likeRecord ? { seedTitle: likeRecord.seed.title } : {}), ...(supporters ? { supporters } : {}),
      ...(thumbs ? { thumbs } : {}), ...(tags ? { tags } : {}), ...(track ? { track } : {}), ...(rel?.bandImageId ? { avatarUrl: avatarUrl(rel.bandImageId) ?? null } : {}), ...(follow ? { follow } : {}), askPrice: !(settings?.buyAtMinimum ?? true) && !rel?.setPrice,
      playing: isPlaying(r.key), paused, heard: d.heard?.(r.key) ?? false, wishlisted: wishlisted.has(r.key), wishlistBusy: wishBusy.has(r.key),
      likeHref: likeHref(d.doc, { key: r.key, bandId: i.bandId, title: card.title, artist: card.artist }) ?? undefined,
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
  /** A person's run: their known purchases whose releases are cached, in their order. */
  const tryReleasePlay = (key: string) => {
    if (!releases.has(key)) return;
    pendingReleasePlay = null;
    const it = shownItems().find((x) => x.kind === "release" && x.r.key === key);
    if (!it || it.kind !== "release" || !it.r.item) return;
    const card = cardOf(key, it.r.item, it.r);
    startNote = key;
    pressPlay(key, () => { void d.play(card, cards(), releaseOrigin()).catch(() => undefined); });
  };
  /** Their known purchases as a run, loaded or not: the player resolves each at its turn (2026-09-10 night: "20 of their tracks"). */
  const fanRun = (f: Fan): StoryCard[] => itemsOf(f).map((i) => cardOf(i.key, i));
  const tryFanPlay = (fanId: number) => {
    const f = visibleFans().find((x) => x.fanId === fanId); if (!f) { pendingFanPlay = null; return; }
    const run = fanRun(f);
    if (!run.length) return;
    pendingFanPlay = null;
    markPending(run[0]!.key);
    void d.play(run[0]!, run, FANS_ORIGIN).catch(() => undefined);
  };
  /** 010: "6 of your labels and 14 of your bands · 3,918 items", a zero term dropped; 009's line where the record has no counts. */
  const fanLine = (f: Fan): string => {
    const parts = [f.labels ? `${f.labels} of your ${f.labels === 1 ? "label" : "labels"}` : null, f.bands ? `${f.bands} of your ${f.bands === 1 ? "artist" : "artists"}` : null].filter((x): x is string => x !== null);
    const head = parts.length ? `buys from ${parts.join(" and ")}` : `owns ${f.shared} of yours`;
    const common = parts.length && f.shared ? ` · ${f.shared} in common` : "";
    return f.total !== undefined ? `${head}${common} · ${f.total.toLocaleString()} items` : `${head}${common}`;
  };
  /** Purchases loaded past the record's twenty, per fan, this page session (2026-09-15); and whether the last page said there is no more. */
  const moreItems = new Map<number, Fan["items"]>();
  const moreEnded = new Set<number>();
  const moreBusy = new Set<number>();
  /** The page's own cursor after the last page loaded, per fan; none before the first press. */
  const moreToken = new Map<number, string>();
  const itemsOf = (f: Fan): Fan["items"] => [...f.items, ...(moreItems.get(f.fanId) ?? [])];
  /** A row's cart pressed before its price is known (2026-09-15 evening): the release is asked and the add follows the landing. */
  const cartWanted = new Map<string, number>();
  const CART_WAIT_MS = 10 * 60_000;
  const cartWaiting = (key: string): boolean => { const at = cartWanted.get(key); if (at === undefined) return false; if (now() - at > CART_WAIT_MS) { cartWanted.delete(key); return false; } return true; };
  /** The row's price picker, as on the bar: the person holds the amount. */
  let picking: { key: string; index: number; fanId: number; amount: number; min: number; currency?: string } | null = null;
  const addRow = (i: Fan["items"][number], rel: Release, amount?: number) => {
    if (!rel.price) return;
    void d.cart.add({ key: i.key, itemType: i.type, itemId: i.id, bandId: i.bandId, unitPrice: Math.max(rel.price, amount ?? rel.price), currency: rel.currency }).then(() => render()).catch(() => undefined);
  };
  const pressCart = (f: Fan, index: number) => {
    const i = itemsOf(f)[index]; if (!i) return;
    const rel = releases.get(i.key);
    if (!rel) {
      if (cartWaiting(i.key)) return;
      cartWanted.set(i.key, now());
      // A second press after the wait ran out asks again (UX review 2026-09-15: a row must not sit busy for good).
      if (!asked.has(i.key) || now() - (asked.get(i.key) ?? 0) > CART_WAIT_MS) { asked.set(i.key, now()); void d.enqueueRelease({ type: i.type, tralbumId: i.id, bandId: i.bandId }).catch(() => undefined); }
      render(); return;
    }
    if (!rel.price || owned.has(i.key) || rel.purchasable === false || d.cart.inCart(i.key) || d.cart.pending(i.key)) return;
    if (!(settings?.buyAtMinimum ?? true) && !rel.setPrice) { picking = { key: i.key, index, fanId: f.fanId, amount: rel.price, min: rel.price, currency: rel.currency }; render(); return; }
    addRow(i, rel);
  };
  /** Releases that landed for a waiting cart press: add at the minimum, or open the picker when the person asks for a price. */
  const settleCartWanted = () => {
    for (const it of shownItems()) {
      if (it.kind !== "fan") continue;
      itemsOf(it.f).forEach((i, index) => {
        if (!cartWanted.has(i.key)) return;
        const rel = releases.get(i.key); if (!rel) return;
        cartWanted.delete(i.key);
        // The same guard as a press with the release in hand (security review 2026-09-15).
        if (!rel.price || owned.has(i.key) || rel.purchasable === false || d.cart.inCart(i.key) || d.cart.pending(i.key)) { if (!rel.price) announce("No price for this one"); return; }
        if (!(settings?.buyAtMinimum ?? true) && !rel.setPrice) { picking = { key: i.key, index, fanId: it.f.fanId, amount: rel.price, min: rel.price, currency: rel.currency }; return; }
        addRow(i, rel);
      });
    }
  };
  const rowCartState = (i: Fan["items"][number]): "idle" | "pending" | "incart" | "unavailable" => {
    const rel = releases.get(i.key);
    if (owned.has(i.key) || rel?.purchasable === false || (rel && !rel.price)) return "unavailable"; // no price, or a zero minimum (2026-10-08)
    if (d.cart.inCart(i.key)) return "incart";
    if (d.cart.pending(i.key) || cartWaiting(i.key)) return "pending";
    return "idle";
  };
  const fanCard = (f: Fan): FanCardProps => {
    const st = following.get(f.fanId) ?? { on: false, busy: false };
    const playing = itemsOf(f).some((i) => isPlaying(i.key));
    return {
      kind: "fan", id: f.fanId, url: f.slug ? fanUrl(f.slug) : null, label: f.slug ?? "A fan", avatarUrl: f.imageId ? avatarUrl(f.imageId) ?? null : null,
      sharedLine: fanLine(f),
      ...(f.unowned > 0 ? { unownedLine: `${f.unowned} recent ${f.unowned === 1 ? "purchase" : "purchases"} you don't own` } : {}),
      count: f.items.length, playing,
      items: itemsOf(f).map((i) => ({ id: i.key, title: i.title || "Loading the details", artist: i.artist, album: i.type === "a", owned: owned.has(i.key), playing: isPlaying(i.key), wishlisted: wishlisted.has(i.key), wishlistBusy: wishBusy.has(i.key), cartState: rowCartState(i) })),
      pricing: picking && picking.fanId === f.fanId ? { index: picking.index, amount: picking.amount, min: picking.min, currency: picking.currency, onChange: (amount: number) => { if (picking) picking = { ...picking, amount }; render(); }, onCancel: () => { picking = null; render(); }, onConfirm: () => { const p = picking; picking = null; render(); const i = p ? itemsOf(f)[p.index] : undefined; const rel = i ? releases.get(i.key) : undefined; if (p && i && rel && i.key === p.key) addRow(i, rel, p.amount); } } : null,
      onWishlistItem: (index: number, on: boolean) => { const i = itemsOf(f)[index]; if (!i || wishBusy.has(i.key)) return; const item: WishlistItem = { fanId: d.fanId, itemId: i.id, itemType: i.type, bandId: i.bandId }; wishBusy.add(i.key); render(); void d.wishlist(item, on).then((res) => { if (res.ok) { if (on) wishlisted.add(i.key); else wishlisted.delete(i.key); } else announce("Could not change the wishlist. Try again"); }).catch(() => undefined).finally(() => { wishBusy.delete(i.key); render(); }); },
      onCartItem: (index: number) => pressCart(f, index),
      canMore: Boolean(d.fanPage) && !moreEnded.has(f.fanId) && itemsOf(f).length < 100 && f.items.length >= 20, moreBusy: moreBusy.has(f.fanId),
      onPlayItem: (index: number) => { const run = fanRun(f); const card = run[index]; if (!card) return; pressPlay(card.key, () => { void d.play(card, run, FANS_ORIGIN).catch(() => undefined); }); },
      onMore: () => {
        if (!d.fanPage || moreBusy.has(f.fanId)) return;
        moreBusy.add(f.fanId); render();
        // The page's own paging (host-page review 2026-09-15): the first press asks the page the record knows for its token and follows
        // it once; a later press follows the last token. At most two calls a press, a hundred items a fan.
        const known = () => new Set(itemsOf(f).map((i) => i.key));
        const append = (items: NonNullable<Awaited<ReturnType<NonNullable<typeof d.fanPage>>>>["items"]) => {
          const have = known();
          const extra = items.filter((i) => !have.has(i.key)).map((i) => ({ key: i.key, type: i.type, id: i.id, bandId: i.bandId, artId: i.artId, title: i.title, artist: i.artist }));
          moreItems.set(f.fanId, [...(moreItems.get(f.fanId) ?? []), ...extra].slice(0, 100 - f.items.length));
          return extra.length;
        };
        void (async () => {
          const first = await d.fanPage!(f.fanId, moreToken.get(f.fanId) ?? null);
          if (!first) { announce("Could not load more"); return; }
          let added = append(first.items); let more = first.more; if (first.token) moreToken.set(f.fanId, first.token);
          if (added === 0 && more && first.token) {
            const second = await d.fanPage!(f.fanId, first.token);
            if (second) { added += append(second.items); more = second.more; if (second.token) moreToken.set(f.fanId, second.token); }
          }
          if (!more || itemsOf(f).length >= 100) moreEnded.add(f.fanId);
        })().catch(() => { announce("Could not load more"); }).finally(() => { moreBusy.delete(f.fanId); render(); });
      },
      following: st.on, followBusy: st.busy, ...(st.error ? { followError: st.error } : {}),
      onPlay: () => {
        if (!f.items.length) return;
        if (playing) { clearPending(); d.pause(); render(); return; }
        const run = fanRun(f);
        if (run.length) { pressPlay(run[0]!.key, () => { void d.play(run[0]!, run, FANS_ORIGIN).catch(() => undefined); }); return; }
        pendingFanPlay = f.fanId;
        for (const i of f.items) { if (!asked.has(i.key) && asked.size < 120) { asked.set(i.key, now()); void d.enqueueRelease({ type: i.type, tralbumId: i.id, bandId: i.bandId }).catch(() => undefined); } }
        announce("Loading their purchases");
      },
      onFollow: (on) => { if (st.busy) return; following.set(f.fanId, { on, busy: true }); render(); void d.follow({ fanId: d.fanId, followId: f.fanId }, on).then((res) => {
        if (!res.ok) { following.set(f.fanId, { on: !on, busy: false, error: "Could not follow. Try again" }); announce("Could not follow. Try again"); return; }
        const error = res.value.refused ? (res.value.refused === "read_only" ? "Fans are currently read only; try again later" : "Could not follow. Try again") : undefined;
        following.set(f.fanId, { on: res.value.following, busy: false, ...(error ? { error } : {}) });
        if (error) announce(error);
      }).catch(() => { following.set(f.fanId, { on: !on, busy: false, error: "Could not follow. Try again" }); announce("Could not follow. Try again"); }).finally(render); },
      onNotForMe: () => { void notForMe({ fan: f.fanId }); },
    };
  };
  const notForMeButtons = (): HTMLButtonElement[] => shadow ? [...shadow.querySelectorAll<HTMLButtonElement>("button")].filter((b) => /not for me/i.test(b.textContent ?? "")) : [];
  const notForMe = async (n: { item: string } | { fan: number }) => {
    const index = notForMeButtons().findIndex((b) => b === shadow?.activeElement);
    await addNegative(d.fanId, n, now()).catch(() => undefined);
    negatives = await readNegatives(d.fanId);
    undo = { label: "item" in n ? "Release removed" : "Fan removed", run: async () => { await removeNegative(d.fanId, n, now()).catch(() => undefined); negatives = await readNegatives(d.fanId); undo = null; render(); announce("Restored"); } };
    render();
    const next = notForMeButtons(); const target = next[Math.min(Math.max(index, 0), next.length - 1)] ?? (shadow ? [...shadow.querySelectorAll<HTMLButtonElement>("button")].find((b) => /undo/i.test(b.textContent ?? "")) : undefined);
    try { target?.focus(); } catch { /* fine */ }
    announce("Removed. Undo in the rail");
  };

  // ---- the feed ----
  /** What the feed was built from, for the rail (2026-09-10 evening: nothing sits above the cards). */
  const built = (): RecsControlsProps["built"] => {
    if (!record) return null;
    // The person's call (2026-09-10): the built line says only when; the graph's size and the settings are the rail's own rows.
    return { line: record.note ?? `Built ${ago(record.generatedAt, now())}`, fans: record.graph.fans, early: record.settings.what !== "local" && record.graph.fans < SCHEDULER.recommendEarlyFans, earlyFans: SCHEDULER.recommendEarlyFans };
  };
  const onMore = (sentinel: HTMLElement | null) => { unobserve(); if (!sentinel) return; unobserve = observe(sentinel, () => { if (shownItems().length < mixed().length) { page++; askReleases(); render(); void loadReleases(); } }); };
  const feedProps = (): RecommendFeedProps => {
    const all = mixed(); const show = all.slice(0, PAGE * page);
    if (likeActive()) {
      // The hub never stores an empty list (an empty walk keeps the previous one and says so in the status), so an empty page means hidden.
      // While a first search runs the page says what it does, with Cancel, where the person is looking (019 live pass).
      // 020 AC-17: the column says what the status line says; a seed already known (More like this) has nothing to look up.
      const searching = !likeRecord && likeBusy ? { text: likeStatus ?? (pendingSeed ? LIKE_COPY.building : LIKE_COPY.lookingUp), ...(likeBusy !== "lookup" && via === null ? { action: { label: "Cancel", onPress: () => cancelLike() } } : {}) } : null;
      const empty = searching ?? (!likeRecord ? { text: LIKE_COPY.nothing } : all.length === 0 ? { text: LIKE_COPY.allHidden } : undefined);
      return { cards: show.map((it) => (it.kind === "release" ? releaseCard(it.r) : fanCard(it.f))), more: show.length < all.length, loading: false, ...(empty ? { empty } : {}), onMore, width: HOST_STORY_COLUMN_WIDTH, accent: LIKE };
    }
    const empty = !record ? { text: genState === "running" ? "Building your feed from what fans like you are buying." : "Press Build feed to see what fans like you are buying.", ...(genState === "running" ? {} : { action: { label: "Build feed", onPress: build } }) }
      : all.length === 0 ? { text: record.graph.fans >= SCHEDULER.recommendEarlyFans ? "Nothing new to recommend. Try a wider taste, or clear the hidden list." : record.graph.fans === 0 ? "Nothing to recommend yet. Bandpass has no fans in its graph." : `Nothing to recommend yet. Bandpass has ${record.graph.fans.toLocaleString()} fans of the ${SCHEDULER.recommendEarlyFans} it needs.` }
      : undefined;
    return {
      cards: show.map((it) => (it.kind === "release" ? releaseCard(it.r) : fanCard(it.f))), more: show.length < all.length, loading: genState === "running" && !record,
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
  const fallBack = () => { if (ui.tab === "feed") return; const was = ui.tab; ui = { ...ui, tab: "feed" }; void writeUi(d.fanId, ui).catch(() => undefined); announce(was === "like" ? "Like this could not draw on this page" : "Recommendations could not draw on this page"); d.onRailChange(); };
  /** 014 AC-3: each release card drawn, once per Build, origin, key and position (0-based, among the releases as drawn). */
  const shownLogged = new Set<string>();
  const logShown = () => {
    const builtAt = likeActive() ? likeRecord?.builtAt : record?.generatedAt;
    if (!d.impressions || builtAt === undefined) return;
    const origin = releaseOrigin(); const at = now(); const rows: Impression[] = [];
    let pos = 0;
    for (const it of shownItems()) {
      if (it.kind !== "release") continue;
      const id = `${builtAt}|${origin}|${it.r.key}|${pos}`;
      if (!shownLogged.has(id)) { shownLogged.add(id); rows.push([it.r.key, pos, at, origin, builtAt]); }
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
  /** The settings differ from the ones the feed was built with (or there is no feed); the slice reports it, nothing gates on it. */
  const dirty = () => !record || record.settings.what !== panelSettings.what || record.settings.taste !== panelSettings.taste || record.settings.seed !== panelSettings.seed;
  /** Build feed is always live (the person, 2026-09-10 night): every press rebuilds on the graph as it is now, with a fresh held-out sample, and the feed starts again from the first twenty. */
  const build = () => { if (genState === "running") return; if (likeBusy && via !== "server") { announce(LIKE_COPY.likeRunning); return; } page = 1; d.client.generate(d.fanId, panelSettings, d.followedBands?.()); };
  /** No feed yet, or one older than half an hour: the tab builds on its own when opened (2026-09-10 evening). */
  const stale = () => !record || now() - record.generatedAt > 30 * 60_000;
  // Leaving the Like tab ends its read: nothing on screen owns it there (host-page review); what was read still builds.
  const setUi = (patch: Partial<RecsUi>) => { if (patch.tab && patch.tab !== "like") readCtl?.abort(); ui = { ...ui, ...patch }; void writeUi(d.fanId, ui).catch(() => undefined); page = 1; render(); askReleases(); void loadReleases(); };
  // ---- 019: Like this ----
  const setLike = (status: string | null, error = false, quiet = false) => { likeStatus = status; likeError = error; if (status && !quiet) announce(status); render(); };
  /** A press is over, however it ended. */
  const endLike = () => { likeRun++; readCtl?.abort(); clearLikeTimer(); likeBusy = null; pendingSeed = null; via = null; readCtl = null; readProgress = null; };
  const clearLikeTimer = () => { if (likeTimer) { clearTimeout(likeTimer); likeTimer = null; } };
  /** The worker's answer never came (its port died with no reset): the tab is freed after five minutes, as Build feed is. */
  const watchLike = () => { clearLikeTimer(); likeTimer = setTimeout(() => { likeTimer = null; if (likeBusy !== "build") return; likeBusy = null; pendingSeed = null; setLike(LIKE_COPY.failed, true); }, 5 * 60_000); };
  /** 020: the worker's word on a server ask never came (it restarted, and held nothing): the server's own sentence, by this tab's clock. */
  const watchServer = () => { clearLikeTimer(); likeTimer = setTimeout(() => { likeTimer = null; if (via !== "server" || likeBusy !== "build") return; offer = pendingSeed; serverAway = true; endLike(); setLike(LIKE_CODES["server-away"]![0], true); }, SERVER_WAIT_MS); };
  /** 020: a connected device. The seed's keys (one discography call at most), then the worker asks the server; no buyer list and no fan page is read. */
  const askServer = async (seed: LikeSeed, current: () => boolean, said: boolean) => {
    // A press's first line is announced and its last; "Finding similar…" after "Looking it up…" is neither (AC-17).
    likeBusy = "read"; readProgress = null; const ctl = new AbortController(); readCtl = ctl; setLike(LIKE_COPY.building, false, said);
    const res = await d.like!.read(seed, { signal: ctl.signal, report: () => undefined, upTo: "keys" });
    if (!current()) return;
    if (!res.keys?.length) {
      endLike();
      const line = res.stopped === "rate-limited" ? LIKE_COPY.slow(res.waitMs ?? 30 * 60_000) : res.stopped === "band-cap" ? LIKE_COPY.bandCap : res.stopped === "done" ? LIKE_COPY.noReleases : res.stopped === "cancelled" ? null : LIKE_COPY.lookupFailed;
      setLike(line, line !== null); return;
    }
    readCtl = null; serverSeeds = res.keys; likeBusy = "build"; page = 1; watchServer(); render();
    d.client.like?.(d.fanId, seed, { seeds: res.keys });
  };
  /** 020 AC-9: the server knows the seed too little. The first page of its buyer list (three lists for an artist or label, none already kept), then one more ask with the ids; no fan page. */
  const readThin = async (seed: LikeSeed) => {
    const run = likeRun; const current = () => run === likeRun && !stopped && likeOn();
    clearLikeTimer(); likeBusy = "read"; const ctl = new AbortController(); readCtl = ctl; setLike(LIKE_COPY.thin);
    const res = await d.like!.read(seed, { signal: ctl.signal, report: () => undefined, upTo: "buyers" }).catch((): LikeReadResult => ({ stopped: "network", calls: 0 }));
    if (!current()) return;
    // A backoff, the band cap or a list of another shape: said in its own words, and the ask still goes, with no buyers (AC-17).
    thinNote = res.stopped === "rate-limited" ? LIKE_COPY.slow(res.waitMs ?? 30 * 60_000) : res.stopped === "band-cap" ? LIKE_COPY.bandCapOn : res.stopped === "changed" ? LIKE_COPY.buyersChanged : null;
    readCtl = null; likeBusy = "build"; watchServer();
    d.client.like?.(d.fanId, seed, { seeds: serverSeeds, buyers: res.buyers ?? [] });
    // The way back to "Finding similar…" is not announced: a press's first and last lines are.
    setLike(thinNote ?? LIKE_COPY.building, false, thinNote === null);
  };
  /** 020 AC-14: the browser's own walk for the seed the server could not answer for, over the graph as it stands: no read, no count, no Cancel. */
  /** False when the walk did not start: the button stays, and focus stays on it. */
  const useBrowser = (): boolean => {
    const seed = offer; if (!seed || likeBusy) return false;
    if (genState === "running") { setLike(LIKE_COPY.recsRunning, true); return false; }
    offer = null; serverAway = false; pendingSeed = seed; via = "browser"; likeBusy = "build"; page = 1; watchLike();
    d.client.like?.(d.fanId, seed, { source: "browser" });
    setLike(LIKE_COPY.usingBrowser);
    return true;
  };
  /** Find similar: parse on the device, one search call, the read when the graph barely knows the seed, then the worker's walk. */
  /** `given` (2026-11-17): a seed from a More like this link, already known, so no search. */
  const findSimilar = async (given?: LikeSeed) => {
    if (likeBusy || !d.like) return;
    // A new press: the last one's offer and its reasons go with it, whatever this one comes to.
    offer = null; serverAway = false; thinNote = null;
    const link = given ? null : parseSeedLink(likeDraft);
    if (!given && !link) { setLike(LIKE_COPY.notSeed, true); return; }
    const run = ++likeRun; const current = () => run === likeRun && !stopped && likeOn();
    likeBusy = "lookup"; if (given) pendingSeed = given; render();
    try {
      // 020 AC-12: connecting or disconnecting takes effect here, at the press, before anything is asked of Bandcamp.
      const conn = (await d.like.connected?.().catch(() => false)) ?? false;
      if (!current()) return;
      const serverOn = conn !== false; via = serverOn ? "server" : null;
      // AC-19: only the browser's own walk shares the model with a Recs build.
      if (!serverOn && genState === "running") { endLike(); setLike(LIKE_COPY.recsRunning, true); return; }
      if (link) setLike(LIKE_COPY.lookingUp);
      let seed: LikeSeed;
      if (given) seed = given;
      else {
        const r = await d.like.lookup(link!);
        if (!current()) return;
        if (!r.ok) { endLike(); setLike(r.failure.kind === "shape" ? LIKE_COPY.changed : r.failure.kind === "rate-limited" ? LIKE_COPY.slow(r.failure.retryAfterMs ?? 30 * 60_000) : LIKE_COPY.lookupFailed, true); return; }
        if (!r.value) { endLike(); setLike(link!.kind === "b" ? LIKE_COPY.artistMiss : LIKE_COPY.miss, true); return; }
        seed = { kind: r.value.kind, key: r.value.key, bandId: r.value.bandId, title: r.value.title, artist: r.value.artist };
      }
      pendingSeed = seed;
      // A refused token: nothing is asked of the server, nor of Bandcamp on its behalf; the browser's own walk is still a press away.
      if (conn === "refused") { endLike(); offer = seed; setLike(LIKE_CODES["not-connected"]![0], true); return; }
      if (serverOn) { await askServer(seed, current, link !== null); return; }
      // The status says "reading" only once the read has a plan: a warm seed goes straight to the build (UX review).
      likeBusy = "read"; readProgress = null; const ctl = new AbortController(); readCtl = ctl; render();
      const res = await d.like.read(seed, { signal: ctl.signal, report: (done, of) => { if (!current()) return; readProgress = { done, of }; likeStatus = `${LIKE_COPY.reading} · ${done} of ${of}`; likeError = false; render(); } });
      if (readCtl === ctl) readCtl = null;
      readProgress = null;
      if (!current()) return;
      // Cancel, a backoff, the band cap or a moved page still build from what was read (AC-12).
      const note = res.stopped === "rate-limited" ? LIKE_COPY.slow(res.waitMs ?? 30 * 60_000) : res.stopped === "band-cap" ? LIKE_COPY.band : null;
      likeBusy = "build"; page = 1; watchLike();
      d.client.like?.(d.fanId, seed);
      setLike(note ?? LIKE_COPY.building);
    } catch (e) { debug(`like failed: ${(e as Error).name}`); if (!current()) return; endLike(); setLike(LIKE_COPY.failed, true); }
  };
  /** 020 AC-18: where and when the list on screen was built: the button's list says so; the server's says "Built on the server, 19 Nov" (the person, 2026-11-19, as
      the Recs tab does), "Last built 12 Nov" once its night is over three days old, and that the
      server did not answer a later press (006's words) once the status line no longer says it itself: never the same sentence twice, one over the other. */
  const likeNote = (): string | null => (!likeRecord ? null : likeRecord.source === "browser" ? LIKE_COPY.builtHere : likeRecord.source === "server" && likeRecord.nightAt ? listNote({ built_at: likeRecord.nightAt, from_server: true, ...(serverAway && likeStatus !== LIKE_CODES["server-away"]![0] ? { from_cache: true } : {}) }, now()) : null);
  const likeSlice = (): LikeControlsProps => ({
    draft: likeDraft, onDraft: (t) => { likeDraft = t.slice(0, 400); if (!likeBusy) { likeStatus = null; likeError = false; offer = null; } d.onRailChange(); }, onSubmit: () => { void findSimilar(); }, status: likeStatus, tone: likeError ? "error" : null,
    ...(offer && !likeBusy && likeStatus ? { action: { label: LIKE_COPY.useBrowser, onPress: useBrowser } } : {}), note: likeNote(),
    hiddenCount: negatives.items.length, onClearHidden: () => { void clearNegatives(d.fanId).then(async () => { negatives = await readNegatives(d.fanId); render(); }); },
  });
  /** Reset ends whatever runs: the read, or the worker's build (the code review); an older continuation sees its run is over. */
  const resetLike = () => {
    likeRun++; readCtl?.abort(); if (likeBusy === "build" && via !== "server") d.client.cancelLike?.(); endLike(); offer = null; serverAway = false; thinNote = null; likeDraft = ""; likeStatus = null; likeError = false; page = 1;
    if (likeKey) void clearLike(d.fanId, likeKey).catch(() => undefined);
    likeKey = null; likeRecord = null; setHash(""); render();
  };
  /** Cancel while reading builds from what was read (AC-12); while the worker builds, it stops the build. */
  const cancelLike = () => { if (readCtl) readCtl.abort(); else if (likeBusy === "build") d.client.cancelLike?.(); };

  const rail = (): RailSlice => {
    const active = recsActive();
    // Cancel is 019's own, for the walk this tab can stop. An ask of the server cannot be recalled (the person, 2026-11-19: no
    // Cancel there), and the button's walk has none (020 AC-14), so the footer never turns under the focus the press handed it.
    const walking = likeBusy === "build" && via === null;
    turn(footers.recs, genState === "running"); turn(footers.like, walking || (likeBusy === "read" && readProgress !== null));
    const tabs: RailSlice["tabs"] = on() && loaded ? { active: ui.tab, ...(likeOn() ? { like: true } : {}), onSwitch: (tab) => { if (tab === ui.tab) return;
      // The fragment names the Like tab's list: it leaves with the tab and comes back with it, so a reload opens the tab chosen (live pass 2026-11-19).
      setHash(tab === "like" && likeRecord ? likeHash(likeRecord.seed) : "");
      setUi({ tab }); announce(tab === "recs" ? "Recommendations" : tab === "like" ? "Like this" : "Bandcamp's feed"); if (tab === "recs") { refreshDriver(); refreshStatus(); readCounts(); if (stale()) build(); } } } : null;
    if (likeActive()) {
      const all = mixed();
      return {
        tabs, recsActive: true, recs: null, like: likeSlice(), accent: LIKE,
        // While a search runs the line above the list names it, with the read's count; then the seed line of the list drawn.
        receipt: pendingSeed ? { message: `Finding music like ${pendingSeed.title}${readProgress ? ` · ${readProgress.done} of ${readProgress.of}` : ""}`, accent: LIKE } : likeRecord ? { message: `${seedLine(likeRecord.seed)}${likeRecord.source === "browser" ? LIKE_COPY.fromBrowser : ""}`, accent: LIKE } : null,
        // Never greyed for a Recs build: the press reads the connection and says so itself where the two cannot run together (AC-19).
        applyLabel: "Find similar", applyDisabled: !likeDraft.trim() || likeBusy !== null,
        ...(undo ? { undo: { label: undo.label, onUndo: () => { void undo?.run(); } } } : {}),
        ...(likeBusy === "read" && readProgress ? { scanning: { label: LIKE_COPY.reading, done: readProgress.done, of: readProgress.of } } : walking ? { scanning: { label: "Finding similar", done: 0, of: 1 } } : {}),
        onApply: () => { if (settled(footers.like)) void findSimilar(); }, onCancel: () => { if (settled(footers.like)) cancelLike(); }, onReset: resetLike,
        filters: [], onFilter: () => undefined, newOnly: false, newCount: 0,
        shown: all.length, total: listed().filter((r) => r.item).length, dirty: false,
      };
    }
    const all = active ? mixed() : [];
    const count = (pred: (r: Rel) => boolean, list = listed()) => list.filter((r) => r.item && !negatives.items.includes(r.key) && pred(r)).length;
    // 014: the chip counts what it would draw: the Build's own list under Albums.
    const newList = record?.settings.what === "albums" && record.newToMe ? record.newToMe : record?.releases ?? [];
    const fansList = record?.settings.what === "fans";
    return {
      // The tabs appear once the stored tab and the feed are read, so a switch never races the first load.
      tabs,
      recsActive: active, like: null,
      recs: active ? { whatOptions: whatOptions(import.meta.env.DEV), built: built(), settings: panelSettings, explore: settings?.recommendExplore ?? "normal", graph: counts ? { ...counts, ...(record?.graph.labels !== undefined ? { labels: record.graph.labels } : {}) } : null, bandsLine, failedReason, collecting: settings?.background ? (describeProgress(d.collecting() ?? passProgress) ?? describeWaiting(driver) ?? false) : "collecting needs Background fetching on", state: genState === "running" ? "generating" : genState === "done" ? "done" : genState === "failed" ? "failed" : "idle", ...(genState === "running" && progress && progress.of === 3 ? { step: `${BUILD_STEPS[progress.done] ?? BUILD_STEPS[2]} · ${Math.min(progress.done + 1, 3)} of 3` } : {}), hiddenCount: negatives.items.length + negatives.fans.length, onChange: (s) => { panelSettings = s; d.onRailChange(); }, onOpenOptions: () => d.client.openOptions(), onClearHidden: () => { void clearNegatives(d.fanId).then(async () => { negatives = await readNegatives(d.fanId); render(); }); } } : null,
      accent: active ? RECS : null,
      receipt: active ? { message: record?.settings.what === "local" ? RECEIPT_SERVER : RECEIPT, accent: RECS } : null,
      applyLabel: active ? "Build feed" : "Rebuild feed",
      applyDisabled: active && likeBusy !== null && via !== "server",
      ...(active && undo ? { undo: { label: undo.label, onUndo: () => { void undo?.run(); } } } : {}),
      ...(active && genState === "running" ? { scanning: { label: (progress?.of === 3 ? BUILD_STEPS[progress.done] : undefined) ?? "Building", done: progress?.done ?? 0, of: progress?.of ?? 1 } } : {}),
      onApply: () => { if (settled(footers.recs)) build(); }, onCancel: () => { if (settled(footers.recs)) d.client.cancel(); }, onReset: () => { panelSettings = DEFAULT_SETTINGS; setUi({ unheard: false, purchasable: false, albumsOnly: false, newToMe: false }); },
      // A Fans list is people, not releases: Unheard only and the chips would read 0 and do nothing (live pass 2026-11-19).
      filters: active && !fansList ? [{ id: "purchasable", label: "Purchasable", count: count((r) => releases.get(r.key)?.purchasable !== false), on: ui.purchasable }, { id: "albumsOnly", label: "Albums only", count: count((r) => r.item!.type === "a"), on: ui.albumsOnly }, { id: "newToMe", label: "New to me", count: count(newToMe, newList), on: ui.newToMe ?? false }] : [],
      onFilter: (id, on) => { if (id === "purchasable" || id === "albumsOnly" || id === "newToMe") setUi({ [id]: on }); },
      newOnly: ui.unheard, newCount: count((r) => !heardRec(r.key)), ...(fansList ? {} : { onNewOnly: (on: boolean) => setUi({ unheard: on }) }),
      shown: all.length, total: listed().filter((r) => r.item).length + (record?.fans.length ?? 0), dirty: dirty(),
    };
  };

  // ---- subscriptions ----
  const reload = async () => {
    record = await readResult(d.fanId);
    const likes = d.like ? await readLikes(d.fanId) : [];
    if (likeKey === undefined) likeKey = likes[0] ? seedId(likes[0].seed) : null;
    likeRecord = likes.find((r) => seedId(r.seed) === likeKey) ?? null;
    if (record) panelSettings = record.settings;
    negatives = await readNegatives(d.fanId);
    loaded = true;
    // A feed opened from More like this (2026-11-17): the Like tab, the fragment's seed found at once unless its list is
    // already kept (a reload, Back), so the fragment stays.
    if (linkSeed && likeOn()) {
      const seed = linkSeed; linkSeed = null;
      ui = { ...ui, tab: "like" }; void writeUi(d.fanId, ui).catch(() => undefined);
      if (!likeRecord) void findSimilar(seed);
    }
    // The pages read stay (2026-10-07): a build that finishes while the person is deep in the list must not collapse it to the first
    // page under them. Build pressed and a filter change reset the page themselves.
    render(); askReleases(); void loadReleases();
  };
  cleanups.push(onResultChanged(d.fanId, () => { void reload(); }));
  if (d.like) cleanups.push(onLikeChanged(d.fanId, () => { void reload(); }));
  if (d.client.onLikeState) cleanups.push(d.client.onLikeState((s) => {
    // 020: a server ask names its seed, and is the business of the tab that asked alone. Any other tab reads the list when
    // it lands and shows, says and reads nothing else of it; a tab waiting on the server likewise lets the browser's walk of another tab pass.
    const own = via === "server" && pendingSeed !== null && s.seed === seedId(pendingSeed);
    if ((s.seed !== undefined || via === "server") && !own) { if (s.state === "done") void reload(); return; }
    if (s.state === "running") {
      // The server knows the seed too little: its buyer list is read, once.
      if (s.reason === "thin") { if (likeBusy === "build") void readThin(pendingSeed!); return; }
      if (likeBusy === "read" && via === "server") return;
      likeBusy = "build"; if (via === "server") watchServer(); else watchLike(); if (!likeStatus || likeStatus.startsWith(LIKE_COPY.reading) || likeStatus === LIKE_COPY.lookingUp) likeStatus = LIKE_COPY.building; render(); return;
    }
    const mine = pendingSeed; const note = thinNote; endLike(); thinNote = null;
    const code = s.state === "failed" && s.reason ? LIKE_CODES[s.reason] : undefined;
    if (code) {
      // The browser's own walk is offered to the tab that asked; a buyer list that could not be read is the truer line when nothing came of the ask.
      offer = code[1] ? mine : null; serverAway = s.reason === "server-away";
      const line = s.reason === "empty" && note ? note : code[0];
      setLike(line, true, line === likeStatus); return;
    }
    // Another tab's list lands too: only the tab that searched moves to it.
    if (s.state === "done") { likeStatus = null; likeError = false; offer = null; serverAway = false; if (mine) { likeKey = seedId(mine); setHash(likeHash(mine)); page = 1; announce("Found similar music"); } void reload(); return; }
    setLike(s.state === "refused" ? LIKE_COPY.recsRunning : s.state === "failed" ? LIKE_COPY.failed : null, s.state !== "cancelled");
  }));
  cleanups.push(d.client.onState((s) => {
    genState = s.state; progress = s.progress;
    if (genTimer) { clearTimeout(genTimer); genTimer = null; }
    if (s.state === "running") genTimer = setTimeout(() => { genTimer = null; if (genState === "running") { genState = "failed"; announce("Could not build the feed; the previous one is kept"); render(); } }, 5 * 60_000);
    if (s.state === "running" && !s.progress?.done) announce("Building the feed");
    if (s.state === "done") announce("Feed built");
    // The reason is a schema path: diagnostics only (UX review 2026-09-15; the rail says "Could not build. Try again").
    failedReason = undefined;
    if (s.state === "failed") announce("Could not build the feed; the previous one is kept");
    if (s.state === "cancelled") announce("Build cancelled");
    render();
  }));
  const refreshDriver = () => { void readDriverState().then((st) => { driver = st; d.onRailChange(); }).catch(() => undefined); };
  /** The shared pass record's progress, so the counts move in every tab, not only the one running the pass (2026-09-10 night: the person read a still count as a stuck pass). */
  /** The graph's size for the status row, once per page (2026-09-10 night: the row read "Nothing collected yet" over a built feed when the page opened in this tab). */
  const readCounts = () => { if (counts) return; void d.client.read("counts").then((a) => { counts = a?.counts ?? counts; d.onRailChange(); }).catch(() => undefined); };
  let bandsLine: string | undefined;
  let failedReason: string | undefined;
  /** 010: "Bands last asked 2 h ago", the first-run state, or the cap; from the shared scheduler state. */
  const describeBands = (b: { lastAt: number | null; oldestAt: number | null; today: number; capped: boolean }): string => {
    // The window rolls: the cap frees when the oldest call in it ages out (UX review 2026-09-14).
    if (b.capped) { const h = Math.max(1, Math.ceil((24 * 3_600_000 - (now() - (b.oldestAt ?? b.lastAt ?? now()))) / 3_600_000)); return `Band limit reached for today · resumes in ${h} h`; }
    if (b.lastAt === null) return "No band asked yet · reasons improve after the next pass";
    return `Bands last asked ${ago(b.lastAt, now())}`;
  };
  const refreshStatus = () => { void Promise.all([readPassProgress(now()), d.bandStatus?.() ?? Promise.resolve(null)]).then(([p, b]) => { passProgress = p; if (b) bandsLine = describeBands(b); d.onRailChange(); }).catch(() => undefined); };
  refreshStatus();
  cleanups.push(d.onCollecting(() => { refreshDriver(); }));
  { const t = setInterval(refreshDriver, 60_000); cleanups.push(() => clearInterval(t)); }
  { const t = setInterval(() => { if (recsActive()) refreshStatus(); }, 3_000); cleanups.push(() => clearInterval(t)); }
  cleanups.push(d.onSeenChanged((s) => { seen = s; render(); }));
  if (d.onHeardChange) cleanups.push(d.onHeardChange(() => render()));
  if (d.onPlayingChange) cleanups.push(d.onPlayingChange(() => { if (pendingPlay && playsCard(d.playing(), pendingPlay.key)) clearPending(); sayStart(); render(); }));
  if (d.onReleasesChanged) cleanups.push(d.onReleasesChanged(() => { void loadReleases(); }));
  cleanups.push(d.onThumbsChanged(() => render()));
  cleanups.push(onSettingsChanged((s) => { settings = s; if (!on() && ui.tab !== "feed") { ui = { ...ui, tab: "feed" }; readCtl?.abort(); } render(); }));
  void getSettings().then(async (s) => {
    settings = s; ui = await readUi(d.fanId); if (!on() || (ui.tab === "like" && !d.like)) ui = { ...ui, tab: "feed" };
    try { seen = await d.seen(); } catch { /* none */ }
    try { const { collection } = await import("../feed/collectionCache"); const c = await collection(d.fanId); if (c) { wishlisted = new Set(c.wishlisted); owned = new Set(c.owned); ownBands = new Set(Object.values(c.bandIds ?? {})); for (const id of c.following) following.set(id, { on: true, busy: false }); } } catch { /* none */ }
    await reload();
    // A page that opens on the Recs tab draws what is stored and builds nothing: a minute of fetches nobody pressed for
    // (live pass 2026-11-19). A press on the tab, or Build feed, still builds a stale list.
    refreshDriver(); if (recsActive()) { refreshStatus(); readCounts(); }
  });

  return {
    rail, root: () => shadow,
    noteWishlisted: (key, on) => { if (on) wishlisted.add(key); else wishlisted.delete(key); render(); },
    stop: () => { stopped = true; readCtl?.abort(); clearLikeTimer(); if (genTimer) clearTimeout(genTimer); clearPending(); for (const c of cleanups.splice(0)) { try { c(); } catch { /* best effort */ } } detach(); },
  };
}
