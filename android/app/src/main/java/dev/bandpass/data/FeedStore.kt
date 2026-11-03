package dev.bandpass.data

import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Collectors
import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Feed
import dev.bandpass.bandcamp.FeedPage
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Releases
import dev.bandpass.bandcamp.Story
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

data class RefreshResult(val failure: Failure? = null, val added: Int = 0, val busy: Boolean = false)

/**
 * The person's feed kept on the phone and grown (feature spec item 5, AC-6; impl-spec, the refresh's stop rule).
 * A refresh walks from the newest story back until it reaches the stories already held, appends new items, and reads
 * release details and buyers for the new items only. Gaps it leaves are separate runs, filled by [load].
 */
class FeedStore(private val db: Db, private val clock: () -> Long = System::currentTimeMillis) {
    private val feed = db.feed()
    private val cache = db.cache()

    /**
     * Every held story's release and buyers, in the background, until none is missing or a refusal stops it (the person,
     * 2026-11-03: every order and filter without a wait). No lock: a refresh runs beside it, and a claim keeps the two off the same story.
     */
    suspend fun backfill(call: Call): Failure? = enrich(call)

    suspend fun refresh(call: Call, fanId: Long, cap: Int = CAP): RefreshResult = locked {
        val budget = Budget(call, cap)
        val now = clock() / 1000
        val runs = feed.runs()
        val newest = runs.firstOrNull()
        var added = 0
        // From the top: stop on meeting the newest held run; with nothing held yet this is the first fill.
        walk(budget.call, fanId, olderThan = now, above = null, below = newest, floor = if (newest == null) now - FIRST_FILL else null)
            .also { added += it.added; if (it.failure != null) return@locked it }
        // The first fill resumes across runs until it holds thirty days.
        val lowest = feed.runs().lastOrNull()
        if (lowest != null && lowest.oldest > now - FIRST_FILL) {
            walk(budget.call, fanId, olderThan = lowest.oldest, above = lowest, below = null, floor = now - FIRST_FILL)
                .also { added += it.added; if (it.failure != null && it.failure != Failure.Spent) return@locked it }
        }
        enrich(budget.call).let { RefreshResult(it, added) }.also { trim() }
    }

    /** "Load": walk the gap below [gapBelow] until it meets the next run down. */
    suspend fun load(call: Call, fanId: Long, gapBelow: FeedRun, cap: Int = CAP): RefreshResult = locked {
        val budget = Budget(call, cap)
        val below = feed.runs().firstOrNull { it.newest < gapBelow.oldest }
        val r = walk(budget.call, fanId, olderThan = gapBelow.oldest, above = gapBelow, below = below, floor = null)
        if (r.failure != null && r.failure != Failure.Spent) r else RefreshResult(enrich(budget.call), r.added).also { trim() }
    }

    /** The range reaching past what is held (AC-10): back from the oldest held run to [until], at the pace [call] keeps. */
    suspend fun reach(call: Call, fanId: Long, until: Long, cap: Int = PERSON_CAP, progress: (done: Long, of: Long) -> Unit = { _, _ -> }): RefreshResult = locked {
        val budget = Budget(call, cap)
        val lowest = feed.runs().lastOrNull()
        if (lowest != null && lowest.oldest <= until) return@locked RefreshResult()
        val r = walk(budget.call, fanId, olderThan = lowest?.oldest ?: (clock() / 1000), above = lowest, below = null, floor = until, progress = progress)
        if (r.failure != null && r.failure != Failure.Spent) r else RefreshResult(enrich(budget.call), r.added).also { trim() }
    }

    /** Rebuild feed (AC-10): read again from the newest page down to [floor]; held stories change nothing, missing ones land. */
    suspend fun rebuild(call: Call, fanId: Long, floor: Long, cap: Int = PERSON_CAP, progress: (done: Long, of: Long) -> Unit = { _, _ -> }): RefreshResult = locked {
        val budget = Budget(call, cap)
        val r = walk(budget.call, fanId, olderThan = clock() / 1000, above = null, below = null, floor = floor, progress = progress)
        if (r.failure != null && r.failure != Failure.Spent) r else RefreshResult(enrich(budget.call), r.added).also { trim() }
    }

    private suspend fun walk(
        call: Call, fanId: Long, olderThan: Long, above: FeedRun?, below: FeedRun?, floor: Long?,
        progress: (done: Long, of: Long) -> Unit = { _, _ -> },
    ): RefreshResult {
        var cursor = olderThan
        var top: Long? = null
        var bottom: Long? = null
        var merged = false
        var added = 0
        var failure: Failure? = null
        try {
            while (true) {
                val page = when (val p = Feed.older(call, fanId, cursor)) { is Got.Fail -> { failure = p.failure; break }; is Got.Ok -> p.value }
                if (page.stories.isEmpty()) break
                val crossing = floor != null && page.oldest < floor
                val kept = if (crossing) page.copy(stories = page.stories.filter { it.date >= floor!! }) else page
                val held = feed.heldStories(kept.stories.map(::storyKey)).toSet()
                added += apply(kept, held)
                top = top ?: page.newest
                bottom = if (crossing) floor else page.oldest
                if (floor != null) progress((olderThan - bottom!!).coerceAtLeast(0), (olderThan - floor).coerceAtLeast(0))
                // Met the run below: its stories are what this page ends on.
                if (below != null && page.oldest <= below.newest && page.stories.takeLast(MEET).all { storyKey(it) in held }) { merged = true; break }
                if (crossing) break
                cursor = page.oldest
            }
        } finally {
            // A Stop (cancellation) still records what landed as a held run, so the stop rule and the gap line stay true.
            withContext(NonCancellable) {
                if (top != null) {
                    var run = above?.copy(oldest = minOf(above.oldest, bottom!!)) ?: FeedRun(newest = top!!, oldest = bottom!!)
                    if (merged && below != null) { run = run.copy(newest = maxOf(run.newest, below.newest), oldest = minOf(run.oldest, below.oldest)); if (run.id != below.id) feed.deleteRun(below.id) }
                    feed.upsertRun(if (merged && below != null && above == null) run.copy(id = below.id) else run)
                    mergeRuns()
                }
            }
        }
        return RefreshResult(failure, added)
    }

    /** Runs that touch or overlap are one run (a Rebuild over held runs, a reach into the first fill). */
    private suspend fun mergeRuns() {
        val runs = feed.runs() // newest first
        var current = runs.firstOrNull() ?: return
        for (next in runs.drop(1)) {
            if (next.newest >= current.oldest) {
                current = current.copy(oldest = minOf(current.oldest, next.oldest), newest = maxOf(current.newest, next.newest))
                feed.deleteRun(next.id); feed.upsertRun(current)
            } else current = next
        }
    }

    /** New stories become new items or freshen held ones; held stories change nothing. Returns how many items are new. */
    private suspend fun apply(page: FeedPage, held: Set<String>): Int {
        val fresh = page.stories.filter { storyKey(it) !in held }
        if (fresh.isEmpty()) return 0
        val existing = feed.items(fresh.map { it.key }.distinct()).associateBy { it.key }
        val out = LinkedHashMap<String, FeedItem>()
        for (s in fresh) {
            val before = out[s.key] ?: existing[s.key]
            val shown = page.thumbs[s.key].orEmpty()
            val fans = (listOfNotNull(s.fanId.takeIf { it > 0 }) + shown.map { it.fanId } + before?.fans?.split(',')?.mapNotNull(String::toLongOrNull).orEmpty()).distinct()
            val thumbs = (shown.map { "${it.fanId}:${it.imageId}" } + before?.thumbs?.split(',')?.filter { it.isNotEmpty() }.orEmpty()).distinct().take(6)
            out[s.key] = (before ?: item(s)).copy(
                newestStoryDate = maxOf(before?.newestStoryDate ?: 0, s.date),
                kinds = ((before?.kinds?.split(',')?.filter { it.isNotEmpty() } ?: emptyList()) + s.kind).distinct().joinToString(","),
                fans = fans.joinToString(","), thumbs = thumbs.joinToString(","),
                storyFans = (before?.storyFans?.split(',')?.filter { it.isNotEmpty() }.orEmpty() + listOfNotNull(s.fanId.takeIf { it > 0 }?.toString())).distinct().joinToString(","),
                supporters = maxOf(before?.supporters ?: 0, s.supporters),
            )
        }
        feed.upsert(out.values.toList())
        feed.putFans(fresh.mapNotNull { st -> page.fans[st.fanId]?.let { Fan(st.fanId, it.name, it.imageId) } }.distinctBy { it.fanId })
        feed.addStories(fresh.map { FeedStory(storyKey(it), it.key, it.date) })
        return out.keys.count { it !in existing }
    }

    private fun item(s: Story) = FeedItem(
        key = s.key, type = s.itemType, itemId = s.itemId, bandId = s.bandId, albumId = s.albumId, title = s.title, artist = s.artist,
        artId = s.artId, featuredTrackId = s.featuredTrackId, price = s.price, currency = s.currency, purchasable = s.purchasable,
        preorder = s.preorder, supporters = s.supporters, streamableTracks = s.streamableTracks, newestStoryDate = s.date,
        kinds = "", fans = "", thumbs = "",
    )

    /** Release details and buyers for items not read yet, newest first, until the budget or a refusal stops it. */
    private suspend fun enrich(call: Call): Failure? {
        while (true) {
            val batch = mutableListOf<FeedItem>()
            for (i in feed.unenriched(40)) { if (batch.size == 10) break; if (claimed.add(i.key)) batch += i }
            if (batch.isEmpty()) return null
            try { for (it in batch) {
                var ok = true
                when (val release = Releases.fetch(call, it.type, it.itemId, it.bandId)) {
                    is Got.Ok -> when (val r = Releases.parse(release.value)) {
                        is Got.Ok -> cache.putRelease(ReleaseRow(it.key, json.encodeToString(r.value), clock()))
                        is Got.Fail -> ok = false
                    }
                    is Got.Fail -> if (stops(release.failure)) { if (release.failure is Failure.Http) feed.failedEnrich(it.key, MOST_TRIES); return release.failure } else ok = release.failure == Failure.Http(404)
                }
                when (val buyers = Collectors.fetch(call, it.type, it.itemId)) {
                    is Got.Ok -> cache.putBuyers(BuyersRow(it.key, buyers.value.fanIds.joinToString(","), buyers.value.complete, clock()))
                    is Got.Fail -> if (stops(buyers.failure)) { if (buyers.failure is Failure.Http) feed.failedEnrich(it.key, MOST_TRIES); return buyers.failure } else ok = ok && buyers.failure == Failure.Http(404)
                }
                // A 404 is final; anything else is tried again on later runs, three times in all (the extension's rule).
                if (ok) feed.markEnriched(it.key) else feed.failedEnrich(it.key, MOST_TRIES)
            } } finally { batch.forEach { claimed.remove(it.key) } }
        }
    }

    /** A refusal or a spent budget stops the run; a 404 or a changed shape is this item's alone. */
    private fun stops(f: Failure) = !(f is Failure.Http && f.status < 500) && f != Failure.Shape

    private suspend fun trim() {
        val over = feed.count() - RETAIN
        if (over > 0) { feed.dropOldest(over); feed.dropOrphanStories() }
        // Other fans' names live only as long as a held item's story names them (security review, slice B).
        val named = feed.storyFanLists().flatMap { it.split(',') }.mapNotNull(String::toLongOrNull).toSet()
        feed.fanIds().filter { it !in named }.chunked(500).forEach { feed.dropFans(it) }
    }

    private suspend inline fun locked(block: () -> RefreshResult): RefreshResult {
        if (!lock.tryLock()) return RefreshResult(busy = true)
        return try { block() } finally { lock.unlock() }
    }

    private class Budget(private val inner: Call, private val cap: Int) {
        private var used = 0
        val call: Call = { r -> if (used >= cap) Got.Fail(Failure.Spent) else { used++; inner(r) } }
    }

    companion object {
        const val CAP = 150
        /** A person's range walk or Rebuild: bigger than a background run's, still bounded. */
        const val PERSON_CAP = 1_000
        const val RETAIN = 20_000
        private const val MEET = 10
        private const val MOST_TRIES = 3
        private const val DAY = 86_400L
        private const val FIRST_FILL = 30 * DAY
        private val json = Json
        /** One refresh at a time, whoever starts it (the worker, an open). */
        private val lock = Mutex()
        /** Stories a refresh or the backfill is reading right now. */
        private val claimed: MutableSet<String> = java.util.concurrent.ConcurrentHashMap.newKeySet()
        fun storyKey(s: Story) = "${s.key}:${s.date}:${s.kind}"
    }
}
