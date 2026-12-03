// Every message and port between Bandpass's own contexts, validated on both ends.
// Stream URLs exist only in the feed and offscreen port schemas; the views the bar
// and the popup receive have no URL field at all (BP-3, 004 AC-16).
import * as z from "zod/mini";

export const PAGE_STATE = "bandpass/page-state" as const;

export const PageStateRequest = z.strictObject({ type: z.literal(PAGE_STATE) });
export type PageStateRequest = z.infer<typeof PageStateRequest>;

export const PageState = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("feed"), stories: z.number().check(z.int(), z.minimum(0), z.maximum(100_000)), mounted: z.boolean() }),
  z.object({ kind: z.literal("feed-unreadable") }),
  z.object({ kind: z.literal("bandcamp") }),
]);
export type PageState = z.infer<typeof PageState>;

// ---- 004: the player ----

export const PORT_FEED = "bandpass/feed" as const;
export const PORT_OFFSCREEN = "bandpass/offscreen" as const;
export const PORT_POPUP = "bandpass/popup" as const;
/** Any bandcamp.com page's watcher: it only ever says "Bandcamp's player started". */
export const PORT_HOST = "bandpass/host" as const;

const Id = z.number().check(z.int(), z.minimum(0), z.maximum(2 ** 53));
const Short = z.string().check(z.maxLength(400));
const ItemType = z.union([z.literal("a"), z.literal("t")]);
/** A story key: `t123` or `a123` (a queued track carries its track's). */
export const StoryKey = z.string().check(z.regex(/^[at]\d{1,16}$/), z.maxLength(24));
/** A stream is either on Bandcamp's CDN or Bandcamp's own signed redirect to it (what the mobile release call hands out); the schema is the gate, not the caller. */
const StreamUrl = z.string().check(z.regex(/^https:\/\/([a-z0-9-]+\.bcbits\.com\/[^\s"'<>]*|bandcamp\.com\/stream_redirect\?[^\s"'<>]*)$/), z.maxLength(2_000));

export const Stream = z.object({ trackId: Id, url: StreamUrl });
export type Stream = z.infer<typeof Stream>;

/** 012: where a play came from: an algorithm and its version ("albums@012.1"), or a surface ("feed"). */
export const Origin = z.string().check(z.regex(/^[a-z0-9@._-]{1,40}$/));
export const QueueItem = z.object({ trackId: Id, albumId: Id, bandId: Id, title: Short, artist: Short, artId: Id, duration: z.number().check(z.minimum(0)), num: Id, /** False when Bandcamp streams no audio for it (a pre-order's, an unavailable one): the drawer draws it disabled (2026-10-07). */ streamable: z.optional(z.boolean()), /** The track's own price, for the cart button (2026-09-08). */ price: z.optional(z.number().check(z.minimum(0))), /** The list it was queued from, for the listen log (2026-12-01); the run's own items carry the run's. */ origin: z.optional(Origin) });
export type QueueItem = z.infer<typeof QueueItem>;

export const RunItem = z.object({ key: z.string().check(z.regex(/^[at]\d{1,16}$/)), type: ItemType, id: Id, bandId: Id, featuredTrackId: Id, title: Short, artist: Short, artId: Id });
export type RunItem = z.infer<typeof RunItem>;
/** A run card as the queue list shows it: what comes next after the explicit queue (2026-09-08). */
export const RunPreview = z.object({ key: StoryKey, type: ItemType, title: Short, artist: Short, artId: Id });
export type RunPreview = z.infer<typeof RunPreview>;

/** What is loaded: the track, its release for the drawer and for continuation. No URL field exists. */
export const Current = z.object({
  storyKey: StoryKey, trackId: Id, albumId: Id, bandId: Id, title: Short, artist: Short, album: Short, artId: Id, duration: z.number().check(z.minimum(0)), num: Id,
  tracks: z.array(QueueItem).check(z.maxLength(100)),
  /** Bandcamp's free plays per track for this release; 0 when unlimited. */
  streamingLimit: z.optional(Id),
  label: z.optional(Short),
  year: z.optional(Id),
  /** The release behind the track: its type, price (the minimum when name-your-price), currency and purchasability, for the cart (2026-09-08). */
  releaseType: z.optional(ItemType),
  price: z.optional(z.number().check(z.minimum(0))),
  currency: z.optional(z.string().check(z.regex(/^[A-Z]{3}$/))),
  purchasable: z.optional(z.boolean()),
  /** A fixed price (Bandcamp's `is_set_price`): the cart posts it as is, no picker (2026-09-14 evening). */
  setPrice: z.optional(z.boolean()),
  /** A queued track's own list (2026-12-01); absent for an item of the run. */
  origin: z.optional(Origin),
});
export type Current = z.infer<typeof Current>;

export const PlayerRecord = z.object({
  version: z.literal(1),
  fanId: Id,
  /** `expand`: the run walks every track of each release (the grids, 005); absent or false, one track per card. `featured` (the feed,
      2026-11-10): an expanded run whose cards start on their featured track, a track card inside its album. */
  run: z.nullable(z.object({ items: z.array(RunItem).check(z.maxLength(800)), cursor: Id, expand: z.optional(z.boolean()), featured: z.optional(z.boolean()), /** 012: the algorithm that listed the run, for the per-algorithm metrics. */ origin: z.optional(Origin) })),
  /** Story keys already played in this run (through the queue or in order), so nothing replays after a restart. */
  played: z.optional(z.array(StoryKey).check(z.maxLength(1_000))),
  /** Bandpass plays per track, to honour Bandcamp's free-play limit the way its own player does. Local only. */
  plays: z.optional(z.record(z.string(), Id)),
  queue: z.array(QueueItem).check(z.maxLength(200)),
  /** The last tracks played, oldest first, for the queue list's "previous five" (2026-09-08). */
  history: z.optional(z.array(QueueItem).check(z.maxLength(20))),
  current: z.nullable(Current),
  position: z.number().check(z.minimum(0)),
  playing: z.boolean(),
  restored: z.boolean(),
  updatedAt: z.number(),
});
export type PlayerRecord = z.infer<typeof PlayerRecord>;

export const PlayerCommand = z.discriminatedUnion("command", [
  z.object({ command: z.literal("pause") }),
  z.object({ command: z.literal("resume") }),
  z.object({ command: z.literal("next") }),
  z.object({ command: z.literal("prev") }),
  z.object({ command: z.literal("seek"), position: z.number().check(z.minimum(0)) }),
  z.object({ command: z.literal("queue"), item: QueueItem }),
  z.object({ command: z.literal("dequeue"), index: Id }),
  z.object({ command: z.literal("clear") }),
  z.object({ command: z.literal("shuffle") }),
  z.object({ command: z.literal("playQueued"), index: Id }),
  z.object({ command: z.literal("playTrack"), trackId: Id }),
  /** The shortcuts (2026-09-09): the run's cursor moves by one card and that card is asked for. */
  z.object({ command: z.literal("runStep"), delta: z.union([z.literal(1), z.literal(-1)]) }),
  /** The volume, 0 to 1, global to Bandpass (2026-09-09): every tab's bar follows and it survives navigation and restarts. */
  z.object({ command: z.literal("volume"), level: z.number() }),
  /** Drop an upcoming run card from this run (the queue list's remove on a run row). */
  z.object({ command: z.literal("skipRun"), key: StoryKey }),
  /** Jump the run to one of its cards. */
  z.object({ command: z.literal("playRun"), key: StoryKey }),
  z.object({ command: z.literal("stop") }),
  /** The album drawer open (on) or closed (off): the current album's remaining tracks ahead of the run while it is open (2026-09-14). */
]);
export type PlayerCommand = z.infer<typeof PlayerCommand>;

/** What the bar renders. Position ticks arrive as `position` messages between full views. */
export const PlayerView = z.object({
  current: z.nullable(Current), position: z.number(), duration: z.number(), buffered: z.number(), playing: z.boolean(),
  busy: z.boolean(), restored: z.boolean(), needsFeed: z.boolean(), note: z.nullable(Short),
  queue: z.array(QueueItem), run: z.nullable(z.object({ length: Id, cursor: Id, expand: z.optional(z.boolean()) })),
  /** The last five played, oldest first, and the run cards after the explicit queue (2026-09-08). */
  history: z.array(QueueItem), upcoming: z.array(RunPreview),
  /** 0 to 1 (2026-09-09); absent from an older worker's view and read as 1. */
  volume: z.optional(z.number().check(z.minimum(0), z.maximum(1))),
});
export type PlayerView = z.infer<typeof PlayerView>;

export const PopupView = z.object({ title: Short, artist: Short, artId: Id, playing: z.boolean(), needsFeed: z.boolean() });
export type PopupView = z.infer<typeof PopupView>;

// 009 recommendations: the listen log's row, the settings and the result (027: the graph's rows and the model's snapshot are gone).
export const ListenRowSchema = z.object({ id: z.optional(z.number()), key: StoryKey, at: z.number(), seconds: z.number().check(z.minimum(0)), outcome: z.union([z.literal("ended"), z.literal("skipped")]), /** 012: the algorithm whose list the play came from. */ origin: z.optional(Origin), followed: z.optional(z.union([z.literal("wishlist"), z.literal("purchase"), z.literal("none")])), checkedAt: z.optional(z.number()), track: z.optional(Id), album: z.optional(Id), duration: z.optional(Id) });
/** 023: one list, the server's nightly one ("For you"). The name stays on the stored record so a list a removed source built (Albums, Labels, Fans) fails the schema and reads as absent. */
export const GenerateSettingsSchema = z.object({ what: z.literal("local") });
export type GenerateSettings = z.infer<typeof GenerateSettingsSchema>;
/** 010: why a card is there, by source; the name bounded at 120. */
export const ReasonSchema = z.union([
  z.object({ form: z.union([z.literal("band"), z.literal("label")]), name: z.string().check(z.maxLength(120)), fans: Id }),
  z.object({ form: z.literal("walk"), fans: Id }),
  z.object({ form: z.literal("tags"), items: Id }),
  /** 015: the laptop's model's own words, as it wrote them. */
  z.object({ form: z.literal("local"), text: z.string().check(z.maxLength(120)) }),
  /** 020: the server's Like list: `fans` of the `of` buyers looked at bought this too; neither on a list walked from supplied buyers. */
  z.object({ form: z.literal("bought"), fans: z.optional(Id), of: z.optional(Id) }),
  /** 027 slice C: close to the seed in the candidate model (Nearby albums); no count. */
  z.object({ form: z.literal("near") }),
]);
/** 014: a randomised slot, kept so Build records written before 023 still read; no slot is written now. */
export const SlotSchema = z.object({ pos: Id.check(z.maximum(1_000)), shown: StoryKey, other: StoryKey, coin: z.union([z.literal(0), z.literal(1)]) });
/** 014: a drawn card: key, 0-based position, time, the list's origin, the Build's time. */
export const ImpressionSchema = z.tuple([StoryKey, Id.check(z.maximum(1_000)), z.number(), Origin, z.number()]);
/** 019: a Like this seed as the tab resolved it: ids, a kind, the title and artist for the seed line; never the pasted address. Named `like`, never `seed` (Generate's window). */
export const LikeSeedSchema = z.strictObject({ kind: z.enum(["release", "band", "label"]), key: z.nullable(StoryKey), bandId: Id, title: Short, artist: Short });
export type LikeSeed = z.infer<typeof LikeSeedSchema>;
/** 027: a Like this list's id, the fragment of its address and the name of its link record on this device: sixteen hex, never a word of the seed. */
export const LikeId = z.string().check(z.regex(/^[0-9a-f]{16}$/));
/** 027 AC-14 (026 AC-8): the order a Like this list is drawn in: the engine's own, the engine's and the fan's taste fused by rank, or taste alone. */
export const LikeOrderSchema = z.enum(["list", "blended", "taste"]);
export type LikeOrder = z.infer<typeof LikeOrderSchema>;
/** 027 slice C (AC-16): which engine a Like this list is asked of: Fans also bought (the walk) or Nearby albums. */
export const LikeEngineSchema = z.enum(["walk", "near"]);
export type LikeEngine = z.infer<typeof LikeEngineSchema>;
/** A list's entry as a card draws it (the For you record's and a Like list's): ids, a score, a reason and the item's catalogue fields, as text. Moved here from the stores (027), which import it. */
export const ReleaseEntrySchema = z.object({ key: StoryKey, score: z.number(), neighbours: Id, shared: Id, /** 010 */ bandId: z.optional(Id), reason: z.optional(ReasonSchema), /** The item's catalogue fields, so a card draws without a call (AC-6); absent when nothing held them. */ item: z.optional(z.object({ type: ItemType, id: Id, bandId: Id, artId: Id, title: Short, artist: Short, supporters: Id, /** 010: from a band's discography, no release call yet: buyability unknown. */ source: z.optional(z.literal("band")), /** 010: a future date gets no buyer list. */ releasedAt: z.optional(z.number()) })) });
export type ReleaseEntry = z.infer<typeof ReleaseEntrySchema>;
/** 027 A1: the seed as the server's answer named it: what it is (the album a track was folded into) and its words, 300 characters each; drawn as text. */
export const LikeSeedWordsSchema = z.object({ type: z.optional(ItemType), title: z.string().check(z.minLength(1), z.maxLength(300)), artist: z.optional(z.string().check(z.maxLength(300))) });
export const GenerateState = z.union([z.literal("running"), z.literal("done"), z.literal("failed"), z.literal("cancelled")]);
/** The offscreen document's one reason: audio (004). The model worker's left with the browser's walk (027). */
export const OFFSCREEN_REASONS = ["AUDIO_PLAYBACK"] as const;

// Feed tab -> worker
export const FeedToWorker = z.discriminatedUnion("type", [
  z.object({ type: z.literal("hello"), fanId: Id }),
  z.object({ type: z.literal("play"), fanId: Id, run: z.array(RunItem).check(z.maxLength(800)), cursor: Id, current: Current, streams: z.array(Stream).check(z.maxLength(100)), expand: z.optional(z.boolean()), featured: z.optional(z.boolean()), /** 012 */ origin: z.optional(Origin) }),
  z.object({ type: z.literal("item"), key: StoryKey, current: Current, streams: z.array(Stream).check(z.maxLength(100)), startTrackId: Id }),
  /** A track pressed in a single track's album drawer (2026-09-09): the album's release replaces the current under the same story key; the run and its cursor stay. */
  z.object({ type: z.literal("playIn"), current: Current, streams: z.array(Stream).check(z.maxLength(100)), startTrackId: Id }),
  /** A single track's album, loaded for the drawer (bug 2026-10-06): the worker learns its tracks so the open drawer can queue the rest; no play. Streams only when freshly fetched. */
  z.object({ type: z.literal("album"), current: Current, streams: z.optional(z.array(Stream).check(z.maxLength(100))) }),
  z.object({ type: z.literal("itemFailed"), key: StoryKey, reason: z.union([z.literal("not-streamable"), z.literal("failed")]) }),
  z.object({ type: z.literal("command"), command: PlayerCommand }),
  z.object({ type: z.literal("hostPlaying") }),
  /** 023: read the server's list for this fan. */
  z.object({ type: z.literal("generate"), fanId: Id, settings: GenerateSettingsSchema }),
  /** 023 tweak (2026-12-03): the For you tab is drawn over a kept list: does the server have a newer one? One read of the list; the kept one is not replaced. */
  z.object({ type: z.literal("recsCheck"), fanId: Id }),
  /** 020: Find similar, asked of the Bandpass server. `seeds` are the keys to ask by (the release, or a band's twenty newest); `buyers` follow a thin answer
      (fan ids from the public buyer list, empty when it could not be read). 027: the browser's own walk is gone, and `source` with it. */
  z.object({ type: z.literal("like"), fanId: Id, /** 027: the list's id; the worker's states and its list name it back. */ id: LikeId, like: LikeSeedSchema, seeds: z.array(StoryKey).check(z.minLength(1), z.maxLength(20)), buyers: z.optional(z.array(Id).check(z.maxLength(200))),
    /** 027 AC-14: the order to cut the answer in (absent: the engine's own); `reversed` is Your taste's other direction and nothing else's. */ order: z.optional(LikeOrderSchema), reversed: z.optional(z.boolean()),
    /** 027 slice C: the engine to ask; absent, the walk. */ engine: z.optional(LikeEngineSchema) }),
  z.object({ type: z.literal("forget") }),
  /** 014: the cards a feed tab drew, for the worker to log (one writer for the metrics). */
  z.object({ type: z.literal("impressions"), fanId: Id, rows: z.array(ImpressionSchema).check(z.maxLength(200)) }),
  /** 009: a content script cannot open the options page itself; the worker does. */
  z.object({ type: z.literal("openOptions") }),
]);
export type FeedToWorker = z.infer<typeof FeedToWorker>;

// Worker -> feed tab
export const WorkerToFeed = z.discriminatedUnion("type", [
  z.object({ type: z.literal("state"), view: PlayerView }),
  z.object({ type: z.literal("position"), position: z.number(), buffered: z.number(), duration: z.number() }),
  /** `inAlbum`: a track answers as its album, from that track (a featured run, 2026-11-10). */
  z.object({ type: z.literal("needItem"), key: StoryKey, itemType: ItemType, id: Id, bandId: Id, startTrackId: Id, inAlbum: z.optional(z.boolean()) }),
  z.object({ type: z.literal("generateState"), state: GenerateState, progress: z.optional(z.object({ done: Id, of: Id })), /** 2026-09-15: why a build failed, a path and a code. */ reason: z.optional(z.string().check(z.maxLength(200))) }),
  z.object({ type: z.literal("forgotten"), bytes: z.number() }),
  /** 023 tweak (2026-12-03): the answer to `recsCheck`, to the tab that asked; nothing is posted when the worker could not tell. */
  z.object({ type: z.literal("recsNewer"), newer: z.boolean() }),
  /** 019: Find similar's own state, so the Recs tab never announces it. 027: posted to the tab that asked alone, naming the list's id. */
  z.object({ type: z.literal("likeState"), state: GenerateState, reason: z.optional(z.string().check(z.maxLength(200))), id: LikeId }),
  /** 027 AC-6: a list, to the page that asked for it and kept nowhere: at most 200 releases, the seed's words as the server's answer named them (none for an
      artist's or a label's), when it was made and the night it was read from. 027 AC-14: the order it is in (absent: the engine's own) and, for an order that reads the fan's taste, how many of
      the items kept had a score; `tasteWhy` when that order could not answer, and the list is then in the engine's order. Counts and codes, never a score. */
  z.object({ type: z.literal("likeList"), id: LikeId, releases: z.array(ReleaseEntrySchema).check(z.maxLength(200)), seed: z.optional(LikeSeedWordsSchema), builtAt: z.number(), nightAt: z.optional(z.number()),
    order: z.optional(LikeOrderSchema), reversed: z.optional(z.boolean()), scored: z.optional(z.number().check(z.int(), z.minimum(0), z.maximum(500))), of: z.optional(z.number().check(z.int(), z.minimum(0), z.maximum(500))),
    tasteWhy: z.optional(z.enum(["not-connected", "none", "away", "too-many"])),
    /** 027 slice C: the engine the list is from. */ engine: z.optional(LikeEngineSchema) }),
]);
export type WorkerToFeed = z.infer<typeof WorkerToFeed>;

// Worker -> offscreen
export const WorkerToOffscreen = z.discriminatedUnion("type", [
  z.object({ type: z.literal("load"), stream: Stream, startAt: z.number().check(z.minimum(0)), autoplay: z.boolean(), metadata: z.object({ title: Short, artist: Short, album: Short, artId: Id }) }),
  z.object({ type: z.literal("pause") }),
  z.object({ type: z.literal("resume") }),
  z.object({ type: z.literal("seek"), position: z.number().check(z.minimum(0)) }),
  z.object({ type: z.literal("unload") }),
  z.object({ type: z.literal("volume"), level: z.number().check(z.minimum(0), z.maximum(1)) }),
]);
export type WorkerToOffscreen = z.infer<typeof WorkerToOffscreen>;

// Offscreen -> worker
export const OffscreenToWorker = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ready") }),
  z.object({ type: z.literal("tick"), position: z.number(), buffered: z.number(), duration: z.number(), /** 2026-11-20: seconds sounded since the load, the seen mark's own count. */ played: z.optional(z.number()) }),
  z.object({ type: z.literal("playing"), playing: z.boolean() }),
  z.object({ type: z.literal("ended") }),
  z.object({ type: z.literal("error"), kind: z.union([z.literal("network"), z.literal("decode"), z.literal("aborted"), z.literal("other")]) }),
  z.object({ type: z.literal("playedSeen") }),
  z.object({ type: z.literal("mediaKey"), command: z.union([z.literal("pause"), z.literal("resume"), z.literal("next"), z.literal("prev")]) }),
]);
export type OffscreenToWorker = z.infer<typeof OffscreenToWorker>;

// Popup <-> worker
// Any bandcamp.com page -> worker
export const HostToWorker = z.discriminatedUnion("type", [z.object({ type: z.literal("hostPlaying") })]);
export type HostToWorker = z.infer<typeof HostToWorker>;

export const PopupToWorker = z.discriminatedUnion("type", [
  z.object({ type: z.literal("subscribe") }),
  z.object({ type: z.literal("command"), command: z.union([z.literal("pause"), z.literal("resume")]) }),
  /** 009 AC-5: Forget collected data, after the popup's inline confirmation. */
  z.object({ type: z.literal("forget") }),
]);
export type PopupToWorker = z.infer<typeof PopupToWorker>;
export const WorkerToPopup = z.discriminatedUnion("type", [
  z.object({ type: z.literal("state"), view: z.nullable(PopupView) }),
  z.object({ type: z.literal("forgotten"), bytes: z.number() }),
]);
export type WorkerToPopup = z.infer<typeof WorkerToPopup>;

/** 006: the options page to the worker (a one-shot message, src/sync/wire.ts). The token crosses here once and is never broadcast. */
export const SyncToWorker = z.discriminatedUnion("type", [
  z.object({ type: z.literal("sync/connect"), token: z.string().check(z.maxLength(120)) }),
  z.object({ type: z.literal("sync/disconnect") }),
]);
export type SyncToWorker = z.infer<typeof SyncToWorker>;

/** Bandcamp's image host, from an art id; the only way an art URL is ever built. */
export function artUrl(artId: number, size: 3 | 5 | 16 = 3): string | undefined {
  return Number.isInteger(artId) && artId > 0 ? `https://f4.bcbits.com/img/a${artId}_${size}.jpg` : undefined;
}
