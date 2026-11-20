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

export const QueueItem = z.object({ trackId: Id, albumId: Id, bandId: Id, title: Short, artist: Short, artId: Id, duration: z.number().check(z.minimum(0)), num: Id, /** False when Bandcamp streams no audio for it (a pre-order's, an unavailable one): the drawer draws it disabled (2026-10-07). */ streamable: z.optional(z.boolean()), /** The track's own price, for the cart button (2026-09-08). */ price: z.optional(z.number().check(z.minimum(0))) });
export type QueueItem = z.infer<typeof QueueItem>;

/** 012: where a play came from: an algorithm and its version ("albums@012.1"), or a surface ("feed"). */
export const Origin = z.string().check(z.regex(/^[a-z0-9@._-]{1,40}$/));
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

// 009 recommendations: the graph rows the pass writes, the snapshot the model reads, the settings and the result.
const Slug = z.string().check(z.regex(/^[a-z0-9_.-]{1,64}$/i));
const Month = z.nullable(z.number().check(z.int(), z.minimum(190001), z.maximum(299912)));
/** 012: "explore" is a fan read for the graph's breadth, evicted last. */
/** 013: `opened`, a fan whose page the person opened and read for sorting (the newest hundred only). */
const FanSource = z.union([z.literal("buyers"), z.literal("followed"), z.literal("explore"), z.literal("opened"), /** 019: read for a Like this seed */ z.literal("like")]);
/** 012: an item's album, label and genre, when Bandcamp's collection answer said. */
const Facets = { albumId: z.optional(Id), labelId: z.optional(Id), labelName: z.optional(Short), genreId: z.optional(Id) };
export const FanRowSchema = z.object({ fanId: Id, /** Known from a supporter thumb or a follow list; a fan reached by id alone has none yet. */ slug: z.optional(Slug), /** The fan's photo id from the same lists (2026-09-10 night); the person card's avatar. */ imageId: z.optional(Id), fetchedAt: z.number(), items: z.array(z.object({ key: StoryKey, month: Month })).check(z.maxLength(100)), shared: z.number().check(z.minimum(0)), source: FanSource, total: z.optional(Id) });
export const ItemRowSchema = z.object({ key: StoryKey, type: ItemType, id: Id, bandId: Id, artId: Id, title: Short, artist: Short, supporters: Id, releasedAt: z.optional(z.number()), seenAt: z.number(), /** 010: a row from a band's discography, no buyer list yet. */ source: z.optional(z.literal("band")), ...Facets, /** 012: the person's own item. */ own: z.optional(z.literal(true)) });
/** 012: the fans a close fan follows, ids only. */
export const FollowsRowSchema = z.object({ fanId: Id, ids: z.array(Id).check(z.maxLength(100)), fetchedAt: z.number() });
export const FetchRowSchema = z.object({ fanId: Id, fetchedAt: z.number(), state: z.union([z.literal("ok"), z.literal("nodata")]) });
export const ListenRowSchema = z.object({ id: z.optional(z.number()), key: StoryKey, at: z.number(), seconds: z.number().check(z.minimum(0)), outcome: z.union([z.literal("ended"), z.literal("skipped")]), /** 012: the algorithm whose list the play came from. */ origin: z.optional(Origin), followed: z.optional(z.union([z.literal("wishlist"), z.literal("purchase"), z.literal("none")])), checkedAt: z.optional(z.number()), track: z.optional(Id), album: z.optional(Id), duration: z.optional(Id) });
/** 009 (2026-09-10 rework): the seed window also bounds Recent; the feed pages twenty at a time, so no count. */
/** 012: three separate sources, no Both (the person's call, 2026-10-14). */
export const GenerateSettingsSchema = z.object({ what: z.union([z.literal("albums"), z.literal("labels"), z.literal("fans"), /** 015, development build only */ z.literal("local")]), taste: z.union([z.literal(0), z.literal(1), z.literal(2)]), seed: z.union([z.literal("all"), z.literal("30d"), z.literal("90d")]) });
export type GenerateSettings = z.infer<typeof GenerateSettingsSchema>;
/** 010: a band record as the snapshot carries it (AC-14): an integer id, a kind from the enum, a bounded name, release keys of the story form; nothing else. */
export const BandRecordSchema = z.strictObject({ id: Id, name: Short, kind: z.enum(["artist", "label", "unknown"]), releases: z.array(z.strictObject({ key: StoryKey, releasedAt: z.nullable(z.number()) })).check(z.maxLength(20)) });
export type BandRecord = z.infer<typeof BandRecordSchema>;
export const SnapshotSchema = z.object({
  fanId: Id, owned: z.array(StoryKey).check(z.maxLength(50_000)), purchasedAt: z.record(z.string(), z.number()), wished: z.array(StoryKey).check(z.maxLength(50_000)), followed: z.array(Id).check(z.maxLength(50_000)),
  negatives: z.object({ items: z.array(StoryKey).check(z.maxLength(2_000)), fans: z.array(Id).check(z.maxLength(2_000)) }),
  buyers: z.record(z.string(), z.array(Id).check(z.maxLength(5_000))),
  /** A list's full length where `buyers` carries only the fans the graph holds a page for (every non-seed list, 2026-09-14), so popularity is unchanged by the trimming. */
  buyerCounts: z.optional(z.record(z.string(), Id)),
  fans: z.array(z.object({ fanId: Id, slug: z.optional(Slug), items: z.array(z.object({ key: StoryKey, month: Month })), total: z.optional(Id) })).check(z.maxLength(20_000)),
  /** 012: titles and artists only for the person's own items (the model reads them nowhere else). */
  items: z.record(z.string(), z.object({ key: StoryKey, type: ItemType, id: Id, bandId: Id, artId: Id, title: z.optional(Short), artist: z.optional(Short), supporters: Id, releasedAt: z.optional(z.number()), ...Facets })),
  /** 010: the person's keys → seller band id; label ids and tags for cached releases; the cached discographies; the followed bands the page knows. */
  bandIds: z.optional(z.record(z.string(), Id)),
  labels: z.optional(z.record(z.string(), Id)),
  tags: z.optional(z.record(z.string(), z.array(z.string().check(z.maxLength(64))).check(z.maxLength(20)))),
  bands: z.optional(z.record(z.string(), BandRecordSchema)),
  followedBands: z.optional(z.array(Id).check(z.maxLength(5_000))),
  /** 012: close fans' follow ids, by fan id. */
  follows: z.optional(z.record(z.string(), z.array(Id).check(z.maxLength(100)))),
});
export type SnapshotMessage = z.infer<typeof SnapshotSchema>;
/** 010: why a card is there, by source; the name bounded at 120. */
export const ReasonSchema = z.union([
  z.object({ form: z.union([z.literal("band"), z.literal("label")]), name: z.string().check(z.maxLength(120)), fans: Id }),
  z.object({ form: z.literal("walk"), fans: Id }),
  z.object({ form: z.literal("tags"), items: Id }),
  /** 015: the laptop's model's own words, as it wrote them. */
  z.object({ form: z.literal("local"), text: z.string().check(z.maxLength(120)) }),
  /** 020: the server's Like list: `fans` of the `of` buyers looked at bought this too; neither on a list walked from supplied buyers. */
  z.object({ form: z.literal("bought"), fans: z.optional(Id), of: z.optional(Id) }),
]);
/** 012: one population's figures: cases, recall at 20 and 100, nDCG at 20, recall@20's standard error, the share of targets reached at all. */
const MetricSchema = z.object({ cases: Id, recall20: z.number(), recall100: z.number(), ndcg20: z.number(), se20: z.number(), reached: z.number() });
/** 012: the learned model's score: the test fans, the closest of them, the person (trained on), the training cases, the weights. */
export const ModelScoreSchema = z.object({ model: z.union([z.literal("albums"), z.literal("labels")]), test: MetricSchema, close: z.nullable(MetricSchema), person: z.nullable(MetricSchema), train: Id, weights: z.array(z.object({ name: z.string().check(z.maxLength(20)), w: z.number() })).check(z.maxLength(16)) });
export type ModelScore = z.infer<typeof ModelScoreSchema>;
/** 014: an album's tracks with the fans in the graph who bought them on their own, most first. */
export const TrackBuyersSchema = z.array(z.tuple([Id, Id])).check(z.maxLength(5));
const ReleaseRecSchema = z.object({ key: StoryKey, score: z.number(), neighbours: Id, shared: Id, bandId: z.optional(Id), reason: z.optional(ReasonSchema), /** 012: a track to draw an album by when the album itself was never seen. */ via: z.optional(StoryKey), /** 014 */ trackBuyers: z.optional(TrackBuyersSchema) });
/** 014: a randomised slot: at `pos`, a coin (1: 012's album, 0: the fused order's) chose `shown` over `other`. */
export const SlotSchema = z.object({ pos: Id.check(z.maximum(1_000)), shown: StoryKey, other: StoryKey, coin: z.union([z.literal(0), z.literal(1)]) });
/** 014: a drawn card: key, 0-based position, time, the list's origin, the Build's time. */
export const ImpressionSchema = z.tuple([StoryKey, Id.check(z.maximum(1_000)), z.number(), Origin, z.number()]);
/** 019: a Like this seed as the tab resolved it: ids, a kind, the title and artist for the seed line; never the pasted address. Named `like`, never `seed` (Generate's window). */
export const LikeSeedSchema = z.strictObject({ kind: z.enum(["release", "band", "label"]), key: z.nullable(StoryKey), bandId: Id, title: Short, artist: Short });
export type LikeSeed = z.infer<typeof LikeSeedSchema>;
/** 019: one similar release: its score, the reached fans who bought it, the album's tracks by their own buyers (the lead track). */
export const LikeReleaseSchema = z.object({ key: StoryKey, score: z.number(), fans: Id, bandId: z.optional(Id), trackBuyers: z.optional(TrackBuyersSchema) });
export const GenerateResultSchema = z.object({
  releases: z.array(ReleaseRecSchema).check(z.maxLength(200)),
  /** 014: New to me's own list (Albums). */
  newToMe: z.optional(z.array(ReleaseRecSchema).check(z.maxLength(200))),
  slots: z.optional(z.array(SlotSchema).check(z.maxLength(10))),
  fans: z.array(z.object({ fanId: Id, slug: z.optional(Slug), score: z.number(), shared: Id, total: z.optional(Id), unowned: Id, /** The fan's page items, for the person card's run. */ items: z.array(StoryKey).check(z.maxLength(20)), labels: z.optional(Id), bands: z.optional(Id) })).check(z.maxLength(100)),
  score: z.nullable(ModelScoreSchema),
  graph: z.object({ fans: Id, items: Id }),
  /** 010: the bands fans like you buy from, by weight. */
  neighbourBands: z.optional(z.array(z.object({ bandId: Id, weight: z.number() })).check(z.maxLength(2_000))),
});
export type GenerateResultMessage = z.infer<typeof GenerateResultSchema>;
export const GenerateState = z.union([z.literal("running"), z.literal("done"), z.literal("failed"), z.literal("cancelled")]);
/** The offscreen document's reasons: audio since 004, the model worker since 009 (a reason, not a permission). */
export const OFFSCREEN_REASONS = ["AUDIO_PLAYBACK", "WORKERS"] as const;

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
  // 009: the pass writes the graph through the worker (a content script sees the host's IndexedDB, not ours); the block asks for a Generate.
  z.object({ type: z.literal("graphWrite"), /** 013: the logged-in fan; a fan row with this id is refused. */ viewerId: z.optional(Id), fans: z.optional(z.array(FanRowSchema).check(z.maxLength(50))), /** Photo ids seen in a buyer or follow list, patched onto the rows already in the graph (2026-09-10 night). */ fanImages: z.optional(z.array(z.object({ fanId: Id, imageId: Id })).check(z.maxLength(500))), items: z.optional(z.array(ItemRowSchema).check(z.maxLength(200))), fetch: z.optional(FetchRowSchema), /** The Exploration level's cap: fans beyond it go, lowest shared first (AC-3). */ fanCap: z.optional(Id), /** 012 */ follows: z.optional(z.array(FollowsRowSchema).check(z.maxLength(10))) }),
  z.object({ type: z.literal("graphRead"), kind: z.union([z.literal("fetchStates"), z.literal("fans"), z.literal("counts"), z.literal("bands")]), requestId: Id }),
  z.object({ type: z.literal("generate"), fanId: Id, settings: GenerateSettingsSchema, /** 010: the bands the person follows as the page knows them. */ followedBands: z.optional(z.array(Id).check(z.maxLength(5_000))) }),
  z.object({ type: z.literal("cancelGenerate") }),
  /** 019: Find similar, after the tab resolved the link and read what it needed. */
  /** 020, a connected device: `seeds` are the keys to ask the server by (the release, or a band's twenty newest); `buyers` follow a thin answer
      (fan ids from the public buyer list, empty when it could not be read); `source: "browser"` is Use this browser instead. */
  z.object({ type: z.literal("like"), fanId: Id, like: LikeSeedSchema, seeds: z.optional(z.array(StoryKey).check(z.maxLength(20))), buyers: z.optional(z.array(Id).check(z.maxLength(200))), source: z.optional(z.literal("browser")) }),
  z.object({ type: z.literal("cancelLike") }),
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
  // 009
  z.object({ type: z.literal("graph"), requestId: Id, fetchStates: z.optional(z.array(FetchRowSchema)), fans: z.optional(z.array(z.object({ fanId: Id, shared: z.number(), fetchedAt: z.number(), source: FanSource }))), counts: z.optional(z.object({ fans: Id, items: Id, /** 010: cached discographies held. */ bands: z.optional(Id) })), /** 010: the bands fans like you buy from, by weight. */ bands: z.optional(z.array(z.object({ bandId: Id, weight: z.number() })).check(z.maxLength(200))) }),
  z.object({ type: z.literal("generateState"), state: GenerateState, progress: z.optional(z.object({ done: Id, of: Id })), /** 2026-09-15: why a build failed, a path and a code. */ reason: z.optional(z.string().check(z.maxLength(200))) }),
  z.object({ type: z.literal("forgotten"), bytes: z.number() }),
  /** 019: Find similar's own state, so the Recs tab never announces it; `refused` while a Recs Build runs. */
  z.object({ type: z.literal("likeState"), state: z.union([GenerateState, z.literal("refused")]), reason: z.optional(z.string().check(z.maxLength(200))), /** 020: a server ask names its seed (a key, or `kind:bandId`), so only the tab that asked acts on it. */ seed: z.optional(z.string().check(z.maxLength(40))) }),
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
  // 009: the model worker lives in the offscreen document.
  z.object({ type: z.literal("model"), command: z.union([z.literal("generate"), z.literal("cancel"), /** 019 */ z.literal("like")]), snapshot: z.optional(SnapshotSchema), settings: z.optional(GenerateSettingsSchema), now: z.optional(z.number()), seed: z.optional(z.number()), like: z.optional(LikeSeedSchema) }),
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
  // 009
  z.object({ type: z.literal("modelProgress"), done: Id, of: Id }),
  z.object({ type: z.literal("modelResult"), result: GenerateResultSchema }),
  /** 019 */
  z.object({ type: z.literal("likeResult"), releases: z.array(LikeReleaseSchema).check(z.maxLength(200)), graph: z.object({ fans: Id, items: Id }) }),
  z.object({ type: z.literal("modelError"), /** 2026-09-15: where it failed, a path and a code, never content. */ reason: z.optional(z.string().check(z.maxLength(200))) }),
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
