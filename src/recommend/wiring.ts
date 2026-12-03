// The recommendations feed on the feed page (009, 2026-09-10 rework; 023: one list, For you, the server's): while its tab is active,
// Bandcamp's story list is hidden (one inline style, restored exactly) and our own feed sits in
// its place in a closed root, twenty cards a page as the person scrolls, every card with the
// accent's edge (027: the person cards went with the browser's graph). The rail's tabs, controls and footer action
// come from here and the feed wiring composes them by tab. Errors stay inside (BP-1).
import { LOCAL_ORIGIN, MODEL_VERSION, type Impression } from "./metrics";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { LIKE, RECS } from "@kit/theme";
import { ago, RecommendFeed, type RecCardProps, type RecommendFeedProps, type RecsControlsProps, type LikeControlsProps, type Accent } from "@kit/Recommend/Recommend";
import { registerFonts } from "../fonts";
import { findStoriesHeader, findStoryList, HOST_STORY_COLUMN_WIDTH, type StoryCard } from "../host/feed";
import { avatarUrl, fanUrl } from "../host/fan";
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
import { getSettings, onSettingsChanged, type Settings } from "../storage/settings";
import type { Seen } from "../feed/seenStore";
import { addNegative, clearLike, clearNegatives, DEFAULT_UI, onLikeChanged, readLikes, seedId, type LikeRecord, onResultChanged, readNegatives, readResult, readUi, removeNegative, writeUi, type RecsUi, type ResultRecord } from "./stores";
import { ownShadow } from "../player/shortcuts";
import { heardWithAlbum } from "../feed/heardStore";

export const BLOCK_HOST_SELECTOR = '[data-bandpass="recommend"]';
type GenerateState = Extract<WorkerToFeed, { type: "generateState" }>;
type LikeState = Extract<WorkerToFeed, { type: "likeState" }>;
const PAGE = 20;
/** 019: Like this's words (feature-spec AC-6, AC-7, AC-12, AC-13, States). */
const LIKE_COPY = {
  notSeed: "Paste a link to an album, a track, an artist or a label.", miss: "Bandcamp's search did not find that page.", artistMiss: "Bandcamp's search did not find that artist. Paste one of their release links.",
  changed: "Bandcamp's search changed; Like this cannot look links up until Bandpass is updated.", lookingUp: "Looking it up…", building: "Finding similar…",
  empty: "Not enough fans who bought this are in Bandpass's data yet.", allHidden: "Everything similar is already yours or hidden.", nothing: "Paste a link to find music like it.",
  failed: "Finding similar failed. The previous list is kept.", lookupFailed: "Could not look it up. Try again.",
  slow: (ms: number) => `Bandcamp asked Bandpass to slow down · resumes in ${Math.max(1, Math.ceil(ms / 60_000))} min`,
  /** 020 (feature-spec AC-14, AC-17, AC-18, States). */
  thin: "This one is new to Bandpass. Reading who bought it…", buyersChanged: "Bandcamp's buyer list changed; Like this cannot read who bought this until Bandpass is updated.", bandCap: "Band limit reached for today", bandCapOn: "Band limit reached for today · asking with what Bandpass has", noReleases: "Bandcamp lists no releases for this artist or label. Paste one of their release links.",
  /** 027 AC-4, States: every failure's one button, and the line a list keeps when the connection goes mid-visit. */
  tryAgain: "Try again", needsServer: "Like this needs the Bandpass server.",
};
/** 020 AC-14: the worker's codes, each a sentence of ours (never the server's words); `true` where asking again can come to something else (027: Try again, the only button). */
const LIKE_CODES: Record<string, readonly [string, boolean]> = {
  "server-away": ["The server did not answer.", true], "not-connected": ["This device is no longer connected. Check Sync on the options page.", true],
  "too-many": ["Too many requests just now. Try again in a minute.", true], "no-data": ["No data yet. The server builds it overnight.", true],
  busy: ["A Find similar is already running.", true], empty: [LIKE_COPY.empty, false], "all-yours": [LIKE_COPY.allHidden, false],
};
/** 020: how long this tab waits for the worker's word on a server ask (the ask itself gives up at five seconds). */
const SERVER_WAIT_MS = 20_000;
const seedLine = (s: LikeSeed): string => (s.kind === "release" ? `Like ${s.title} by ${s.artist}` : `Like ${s.title}`);
const likeReason = (s: LikeSeed, n: number): string => `Bought by ${n > 0 ? `${n.toLocaleString()} ${n === 1 ? "fan" : "fans"}` : "fans"} who bought ${s.kind === "release" ? "" : "from "}${s.title}`;
/** The receipt above "Fan Activity" while the For you tab is active, in the Feed tab's own mount and frame, with the moss edge: the list is not made in this browser, and the receipt says where it was (live check 2026-11-19). */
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
    /** 020: the keys to ask the server by, and a thin seed's buyers. */ like?(fanId: number, like: LikeSeed, o: { seeds: string[]; buyers?: number[] }): void; onLikeState?(cb: (s: LikeState) => void): () => void };
  /** 019: Like this's lookup (`src/host/search.ts`) and seed read (`likeRead.ts`); without them the tab is not drawn. */
  like?: { lookup(link: SeedLink): Promise<Result<SeedHit | null>>; read(seed: LikeSeed, o: { signal: AbortSignal; /** Stop at the keys to ask by, or at the buyers of a thin seed. */ upTo: LikeReadUpTo }): Promise<LikeReadResult>;
    /** 020 AC-12: the sync's standing, read again at each press: anything but `true` (not connected, or a token that no longer works) and nothing is asked, of the server or of Bandcamp. */ connected?(): Promise<boolean | "refused"> };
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
  /** Unheard only; absent on Like this, which has no chips (019 live pass: the switch was drawn there, dead). */
  newOnly: boolean; newCount: number; onNewOnly?: (on: boolean) => void;
  shown: number; total: number; dirty: boolean;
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
  /** 019: Like this: the stored list, the field's draft (never stored), the status line, what runs. */
  let likeRecord: LikeRecord | null = null; let likeDraft = ""; let likeStatus: string | null = null;
  let likeBusy: "lookup" | "read" | "build" | null = null; let readCtl: AbortController | null = null;
  /** The seed being found, for the seed line before its list lands; a failure's status reads as one; each press a run, so a Reset or a later press makes an older continuation stop (review 2026-11-10). */
  let pendingSeed: LikeSeed | null = null; let likeError = false; let likeRun = 0; let likeTimer: ReturnType<typeof setTimeout> | null = null;
  /** 020: the keys the press in flight asked by; what Try again asks again (027: the failed press's own seed, or the draft when it never got one);
      why a thin seed's buyer list could not be read; the last press found the server away (the kept list's line says so). */
  let serverSeeds: string[] = []; let retry: { seed?: LikeSeed } | null = null; let thinNote: string | null = null; let serverAway = false;
  let negatives: { items: string[]; fans: number[] } = { items: [], fans: [] };
  let seen: Seen = {};
  let wishlisted = new Set<string>(); let owned = new Set<string>();
  /** The bands the person buys from (the collection summary's band ids), for the New to me filter (2026-09-15). */
  let ownBands = new Set<number>();
  const releases = new Map<string, Release & { stale?: boolean }>();
  let genState: GenerateState["state"] | "idle" = "idle";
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
  let linkSeed: LikeSeed | null = d.like ? readLikeLink(d.doc.defaultView?.location.hash ?? "") : null;
  /** The seed of this tab's own Like list (2026-11-17): the fragment's, else the newest when the tab first reads; null after Reset. */
  let likeKey: string | null | undefined = linkSeed ? seedId(linkSeed) : undefined;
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
  const passes = (r: Rel): boolean => {
    if (!r.item || negatives.items.includes(r.key)) return false;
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
  const visibleReleases = () => listed().filter(passes);
  const cards = (): StoryCard[] => visibleReleases().map((r) => cardOf(r.key, r.item!));
  /** The origin of the release cards: the Like list's, else For you's one code, New to me on or off (023 AC-6). */
  const releaseOrigin = (): string => (likeActive() ? likeRecord?.version || `like@${MODEL_VERSION}` : LOCAL_ORIGIN);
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
      reason: likeActive() && likeRecord && r.reason?.form !== "bought" ? likeReason(likeRecord.seed, r.neighbours) : r.reason ? reasonText(r.reason) : reasonFor(r.neighbours, r.shared), story: r.reason?.form === "tags" || (r.reason && r.reason.form !== "walk" && r.reason.form !== "local" && r.reason.fans === 0) ? "taste" as const : "fans" as const, ...(likeActive() && likeRecord ? { seedTitle: likeRecord.seed.title } : {}), ...(supporters ? { supporters } : {}),
      ...(thumbs ? { thumbs } : {}), ...(tags ? { tags } : {}), ...(track ? { track } : {}), ...(rel?.bandImageId ? { avatarUrl: avatarUrl(rel.bandImageId) ?? null } : {}), ...(follow ? { follow } : {}), askPrice: !(settings?.buyAtMinimum ?? true) && !rel?.setPrice,
      playing: isPlaying(r.key), paused, heard: d.heard?.(r.key) ?? false, wishlisted: wishlisted.has(r.key), wishlistBusy: wishBusy.has(r.key),
      // 027 AC-4: no More like this while Like this itself is not there.
      likeHref: likeOn() ? likeHref(d.doc, { key: r.key, bandId: i.bandId, title: card.title, artist: card.artist }) ?? undefined : undefined,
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
      // The hub never stores an empty list (an empty walk keeps the previous one and says so in the status), so an empty page means hidden.
      // While a first search runs the page says what it does, where the person is looking (019 live pass); an ask of the server has no Cancel.
      // 020 AC-17: the column says what the status line says; a seed already known (More like this) has nothing to look up.
      const searching = !likeRecord && likeBusy ? { text: likeStatus ?? (pendingSeed ? LIKE_COPY.building : LIKE_COPY.lookingUp) } : null;
      const empty = searching ?? (!likeRecord ? { text: LIKE_COPY.nothing } : all.length === 0 ? { text: LIKE_COPY.allHidden } : undefined);
      return { cards: show.map(releaseCard), more: show.length < all.length, loading: false, ...(empty ? { empty } : {}), onMore, width: HOST_STORY_COLUMN_WIDTH, accent: LIKE };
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
  // Leaving the Like tab ends its read: nothing on screen owns it there (host-page review); what was read still builds.
  const setUi = (patch: Partial<RecsUi>) => { if (patch.tab && patch.tab !== "like") readCtl?.abort(); ui = { ...ui, ...patch }; void writeUi(d.fanId, ui).catch(() => undefined); page = 1; render(); askReleases(); void loadReleases(); };
  // ---- 019: Like this ----
  const setLike = (status: string | null, error = false, quiet = false) => { likeStatus = status; likeError = error; if (status && !quiet) announce(status); render(); };
  /** A press is over, however it ended. */
  const endLike = () => { likeRun++; readCtl?.abort(); clearLikeTimer(); likeBusy = null; pendingSeed = null; readCtl = null; };
  const clearLikeTimer = () => { if (likeTimer) { clearTimeout(likeTimer); likeTimer = null; } };
  /** 020: the worker's word on a server ask never came (it restarted, and held nothing): the server's own sentence, by this tab's clock. */
  const watchServer = () => { clearLikeTimer(); likeTimer = setTimeout(() => { likeTimer = null; if (likeBusy !== "build") return; retry = pendingSeed ? { seed: pendingSeed } : {}; serverAway = true; endLike(); setLike(LIKE_CODES["server-away"]![0], true); }, SERVER_WAIT_MS); };
  /** 020: a connected device. The seed's keys (one discography call at most), then the worker asks the server; no buyer list and no fan page is read. */
  const askServer = async (seed: LikeSeed, current: () => boolean, said: boolean) => {
    // A press's first line is announced and its last; "Finding similar…" after "Looking it up…" is neither (AC-17).
    likeBusy = "read"; const ctl = new AbortController(); readCtl = ctl; setLike(LIKE_COPY.building, false, said);
    const res = await d.like!.read(seed, { signal: ctl.signal, upTo: "keys" });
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
    const res = await d.like!.read(seed, { signal: ctl.signal, upTo: "buyers" }).catch((): LikeReadResult => ({ stopped: "network", calls: 0 }));
    if (!current()) return;
    // A backoff, the band cap or a list of another shape: said in its own words, and the ask still goes, with no buyers (AC-17).
    thinNote = res.stopped === "rate-limited" ? LIKE_COPY.slow(res.waitMs ?? 30 * 60_000) : res.stopped === "band-cap" ? LIKE_COPY.bandCapOn : res.stopped === "changed" ? LIKE_COPY.buyersChanged : null;
    readCtl = null; likeBusy = "build"; watchServer();
    d.client.like?.(d.fanId, seed, { seeds: serverSeeds, buyers: res.buyers ?? [] });
    // The way back to "Finding similar…" is not announced: a press's first and last lines are.
    setLike(thinNote ?? LIKE_COPY.building, false, thinNote === null);
  };
  /** 027: Try again, every failure's one button: the same seed asked again (no second search), or the draft when the press never got as far as a seed.
      False when the press was not taken: the button stays, and focus stays on it. */
  const tryAgain = (): boolean => {
    const again = retry; if (!again || likeBusy) return false;
    void findSimilar(again.seed);
    return true;
  };
  /** Find similar: parse on the device, one search call, the seed's keys, then the worker asks the server. */
  /** `given` (2026-11-17): a seed from a More like this link or a Try again, already known, so no search. */
  const findSimilar = async (given?: LikeSeed) => {
    if (likeBusy || !d.like) return;
    // A new press: the last one's Try again and its reasons go with it, whatever this one comes to.
    retry = null; serverAway = false; thinNote = null;
    const link = given ? null : parseSeedLink(likeDraft);
    if (!given && !link) { setLike(LIKE_COPY.notSeed, true); return; }
    const run = ++likeRun; const current = () => run === likeRun && !stopped && likeOn();
    likeBusy = "lookup"; if (given) pendingSeed = given; render();
    try {
      // 020 AC-12: connecting or disconnecting takes effect here, at the press, before anything is asked of Bandcamp.
      // 027: not connected, or a token that no longer works: nothing is asked, of the server or of Bandcamp on its behalf; the sentence, and Try again.
      const conn = (await d.like.connected?.().catch(() => false)) ?? false;
      if (!current()) return;
      if (conn !== true) { endLike(); retry = given ? { seed: given } : {}; setLike(LIKE_CODES["not-connected"]![0], true); return; }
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
      await askServer(seed, current, link !== null);
    } catch (e) { debug(`like failed: ${(e as Error).name}`); if (!current()) return; endLike(); setLike(LIKE_COPY.failed, true); }
  };
  /** 020 AC-18: where and when the list on screen was built: "Built on the server, 19 Nov" (the person, 2026-11-19, as the Recs tab does), "Last built 12 Nov"
      once its night is over three days old, and that the server did not answer a later press (006's words) once the status line no longer says it itself:
      never the same sentence twice, one over the other. */
  const likeNote = (): string | null => (likeRecord?.nightAt ? listNote({ built_at: likeRecord.nightAt, from_server: true, ...(serverAway && likeStatus !== LIKE_CODES["server-away"]![0] ? { from_cache: true } : {}) }, now()) : null);
  const likeSlice = (): LikeControlsProps => ({
    draft: likeDraft, onDraft: (t) => { likeDraft = t.slice(0, 400); if (!likeBusy) { likeStatus = null; likeError = false; retry = null; } d.onRailChange(); }, onSubmit: () => { void findSimilar(); }, status: likeStatus, tone: likeError ? "error" : null,
    ...(retry && !likeBusy && likeStatus ? { action: { label: LIKE_COPY.tryAgain, onPress: tryAgain } } : {}), note: likeNote(),
    hiddenCount: negatives.items.length, onClearHidden: () => { void clearNegatives(d.fanId).then(async () => { negatives = await readNegatives(d.fanId); render(); }); },
  });
  /** Reset ends whatever runs (the code review): an older continuation sees its run is over, and the worker's answer, if one still comes, is not this tab's. */
  const resetLike = () => {
    endLike(); retry = null; serverAway = false; thinNote = null; likeDraft = ""; likeStatus = null; likeError = false; page = 1;
    if (likeKey) void clearLike(d.fanId, likeKey).catch(() => undefined);
    likeKey = null; likeRecord = null; setHash(""); render();
  };

  const rail = (): RailSlice => {
    const active = recsActive();
    // 023 AC-1, 027 AC-4: a stored For you or Like this choice draws Bandcamp's feed while its tab is not offered, and comes back with the connection; with neither of our tabs there is no row.
    const tabs: RailSlice["tabs"] = on() && loaded && (recsOn() || likeOn()) ? { active: (ui.tab === "recs" && !recsOn()) || (ui.tab === "like" && !likeOn()) ? "feed" : ui.tab, recs: recsOn(), ...(likeOn() ? { like: true } : {}), onSwitch: (tab) => { if (tab === ui.tab || (tab === "recs" && !recsOn())) return;
      // The fragment names the Like tab's list: it leaves with the tab and comes back with it, so a reload opens the tab chosen (live pass 2026-11-19).
      setHash(tab === "like" && likeRecord ? likeHash(likeRecord.seed) : "");
      setUi({ tab }); announce(tab === "recs" ? "For you" : tab === "like" ? "Like this" : "Bandcamp's feed"); if (tab === "recs" && stale()) build(); } } : null;
    if (likeActive()) {
      const all = visibleReleases();
      return {
        tabs, recsActive: true, recs: null, like: likeSlice(), accent: LIKE,
        // While a search runs the line above the list names it; then the seed line of the list drawn.
        receipt: pendingSeed ? { message: `Finding music like ${pendingSeed.title}`, accent: LIKE } : likeRecord ? { message: seedLine(likeRecord.seed), accent: LIKE } : null,
        applyLabel: "Find similar", applyDisabled: !likeDraft.trim() || likeBusy !== null,
        ...(undo ? { undo: { label: undo.label, onUndo: () => { void undo?.run(); } } } : {}),
        onApply: () => { void findSimilar(); }, onCancel: () => undefined, onReset: resetLike,
        filters: [], onFilter: () => undefined, newOnly: false, newCount: 0,
        shown: all.length, total: listed().filter((r) => r.item).length, dirty: false,
      };
    }
    const all = active ? visibleReleases() : [];
    const count = (pred: (r: Rel) => boolean) => listed().filter((r) => r.item && !negatives.items.includes(r.key) && pred(r)).length;
    return {
      // The tabs appear once the stored tab, the connection and the list are read, so a switch never races the first load.
      tabs,
      recsActive: active, like: null,
      // 023 AC-3: the list's own lines. No source, no knob, nothing of the browser's graph: none of it shapes the server's list.
      recs: active ? { built: built(), state: genState === "running" ? "generating" : genState === "failed" ? "failed" : "idle", ...(failedReason ? { failedReason } : {}), hiddenCount: negatives.items.length, onClearHidden: () => { void clearNegatives(d.fanId).then(async () => { negatives = await readNegatives(d.fanId); render(); }); } } : null,
      accent: active ? RECS : null,
      receipt: active ? { message: RECEIPT_SERVER, accent: RECS } : null,
      applyLabel: active ? "Refresh list" : "Rebuild feed",
      applyDisabled: active && genState === "running",
      ...(active && undo ? { undo: { label: undo.label, onUndo: () => { void undo?.run(); } } } : {}),
      onApply: build, onCancel: () => undefined, onReset: () => { setUi({ unheard: false, purchasable: false, albumsOnly: false, newToMe: false }); },
      filters: active ? [{ id: "purchasable", label: "Purchasable", count: count((r) => releases.get(r.key)?.purchasable !== false), on: ui.purchasable }, { id: "albumsOnly", label: "Albums only", count: count((r) => r.item!.type === "a"), on: ui.albumsOnly }, { id: "newToMe", label: "New to me", count: count(newToMe), on: ui.newToMe ?? false }] : [],
      onFilter: (id, on) => { if (id === "purchasable" || id === "albumsOnly" || id === "newToMe") setUi({ [id]: on }); },
      newOnly: ui.unheard, newCount: count((r) => !heardRec(r.key)), onNewOnly: (on: boolean) => setUi({ unheard: on }),
      shown: all.length, total: listed().filter((r) => r.item).length, dirty: false,
    };
  };

  // ---- subscriptions ----
  const reload = async () => {
    record = await readResult(d.fanId);
    const likes = d.like ? await readLikes(d.fanId) : [];
    if (likeKey === undefined) likeKey = likes[0] ? seedId(likes[0].seed) : null;
    likeRecord = likes.find((r) => seedId(r.seed) === likeKey) ?? null;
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
    // 020: an ask names its seed, and is the business of the tab that asked alone. Any other tab reads the list when it lands and
    // shows, says and reads nothing else of it.
    const own = pendingSeed !== null && s.seed === seedId(pendingSeed);
    if (!own) { if (s.state === "done") void reload(); return; }
    if (s.state === "running") {
      // The server knows the seed too little: its buyer list is read, once.
      if (s.reason === "thin") { if (likeBusy === "build") void readThin(pendingSeed!); return; }
      if (likeBusy === "read") return;
      likeBusy = "build"; watchServer(); if (!likeStatus || likeStatus === LIKE_COPY.lookingUp) likeStatus = LIKE_COPY.building; render(); return;
    }
    const mine = pendingSeed!; const note = thinNote; endLike(); thinNote = null;
    const code = s.state === "failed" && s.reason ? LIKE_CODES[s.reason] : undefined;
    if (code) {
      // Try again asks for the same seed; a buyer list that could not be read is the truer line when nothing came of the ask.
      retry = code[1] ? { seed: mine } : null; serverAway = s.reason === "server-away";
      const line = s.reason === "empty" && note ? note : code[0];
      setLike(line, true, line === likeStatus); return;
    }
    if (s.state === "done") { likeStatus = null; likeError = false; retry = null; serverAway = false; likeKey = seedId(mine); setHash(likeHash(mine)); page = 1; announce("Found similar music"); void reload(); return; }
    // A failure the worker gave no code of ours for (it threw): the plain sentence, and Try again.
    retry = { seed: mine }; setLike(LIKE_COPY.failed, true);
  }));
  /** Why the last read gave no list, in the worker's own fixed sentences ("No list yet…", "The server did not answer"). */
  let failedReason: string | undefined;
  cleanups.push(d.client.onState((s) => {
    genState = s.state;
    if (genTimer) { clearTimeout(genTimer); genTimer = null; }
    if (s.state === "running") { genTimer = setTimeout(() => { genTimer = null; if (genState === "running") { genState = "failed"; announce("Could not read the list; the previous one is kept"); render(); } }, 5 * 60_000); announce("Reading the list"); }
    if (s.state === "done") announce("List read");
    failedReason = s.state === "failed" ? s.reason : undefined;
    if (s.state === "failed") announce(s.reason ?? "Could not read the list; the previous one is kept");
    render();
  }));
  cleanups.push(d.onSeenChanged((s) => { seen = s; render(); }));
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
    try { seen = await d.seen(); } catch { /* none */ }
    try { const { collection } = await import("../feed/collectionCache"); const c = await collection(d.fanId); if (c) { wishlisted = new Set(c.wishlisted); owned = new Set(c.owned); ownBands = new Set(Object.values(c.bandIds ?? {})); } } catch { /* none */ }
    await reload();
    // A page that opens on the tab draws the list as kept, however old, and asks nothing (live pass 2026-11-19); a press on
    // the tab or Refresh list asks. With nothing kept (a first open, or a list a removed source built, 023 AC-7) it asks once.
    if (recsActive() && !record) build();
  });

  return {
    rail, root: () => shadow,
    noteWishlisted: (key, on) => { if (on) wishlisted.add(key); else wishlisted.delete(key); render(); },
    stop: () => { stopped = true; readCtl?.abort(); clearLikeTimer(); if (genTimer) clearTimeout(genTimer); clearPending(); for (const c of cleanups.splice(0)) { try { c(); } catch { /* best effort */ } } detach(); },
  };
}
