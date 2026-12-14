package dev.bandpass.ui

import dev.bandpass.bandcamp.Release
import dev.bandpass.data.FeedItem
import dev.bandpass.data.ReleaseRow
import kotlinx.serialization.json.Json
import dev.bandpass.data.FeedRun
import dev.bandpass.feed.Counts
import dev.bandpass.feed.Facts
import dev.bandpass.feed.FanRow
import dev.bandpass.feed.Order
import dev.bandpass.feed.Ranking
import dev.bandpass.feed.Selection

/** A feed row's story line (feature spec item 4): a new release, or buyers with the fans the person follows first. */
data class StoryLine(val newRelease: Boolean, val avatars: List<String>, val supporters: Int, val youFollow: Int) {
    // shortcut: buyer names are not kept, so the line counts instead of naming ("Mina Park and 6 others"); upgrade with a names column if the live pass misses them.
    val text: String get() = if (newRelease) "New release" else buildString {
        append(if (supporters == 1) "1 supporter" else "$supporters supporters")
        // Its own line, rather than wrapping wherever the width falls (the person, 2026-11-03).
        if (youFollow > 0) append("\n$youFollow you follow")
    }
}

sealed interface FeedEntry {
    data class Row(val item: FeedItem, val line: StoryLine, val heard: Boolean) : FeedEntry
    /** "Older stories not loaded · Load": the gap below [run] (AC-6). */
    data class Gap(val run: FeedRun) : FeedEntry
}

/** The feed as the screen draws it: ranked, gaps placed, counts for the chips, Who bought and the result line. */
data class FeedView(val entries: List<FeedEntry>, val shown: Int, val total: Int, val counts: Counts, val fans: List<FanRow>, val otherFans: Int, val otherCount: Int)

object FeedModel {
    fun avatar(imageId: Long) = if (imageId > 0) "https://f4.bcbits.com/img/${imageId.toString().padStart(10, '0')}_42.jpg" else null

    /** A track on an album opens the album, the track highlighted. */
    fun albumRoute(i: FeedItem): String =
        if (i.type == "t" && i.albumId > 0) "album/a/${i.albumId}/${i.bandId}?track=${i.itemId}" else "album/${i.type}/${i.itemId}/${i.bandId}?track=${i.featuredTrackId}"

    fun line(item: FeedItem, following: Set<Long>): StoryLine {
        val fans = item.fans.split(',').mapNotNull(String::toLongOrNull)
        val thumbs = item.thumbs.split(',').mapNotNull { t -> t.split(':').takeIf { it.size == 2 }?.let { it[0].toLongOrNull() to (it[1].toLongOrNull() ?: 0) } }
        // Followed fans first among the avatars, as the desktop's supporter row does.
        val ordered = thumbs.sortedByDescending { it.first in following }.mapNotNull { avatar(it.second) }.take(3)
        val supporters = maxOf(item.supporters, fans.size)
        return StoryLine(newRelease = "nr" in item.kinds.split(',') && fans.isEmpty(), avatars = ordered, supporters = supporters, youFollow = fans.count { it in following })
    }

    fun view(items: List<FeedItem>, runs: List<FeedRun>, sel: Selection, facts: Facts): FeedView {
        val r = Ranking.rank(items, sel, facts)
        val entries = mutableListOf<FeedEntry>()
        // A gap sits below every run but the oldest, and only where rows are in story order, newest first.
        val gaps = if (sel.order == Order.Newest && !sel.reversed) runs.dropLast(1).toMutableList() else mutableListOf()
        for (i in r.items) {
            while (gaps.isNotEmpty() && i.newestStoryDate < gaps.first().oldest) entries += FeedEntry.Gap(gaps.removeAt(0))
            entries += FeedEntry.Row(i, line(i, facts.followedFans), Ranking.heard(i.key, i.albumId, facts.heard))
        }
        return FeedView(entries, r.items.size, r.total, r.counts, r.fans, r.otherFans, r.otherCount)
    }

    // shortcut: decodes every held release for the release-date order; upgrade to a column if 20,000 rows make the order slow to show.
    fun releaseDates(rows: List<ReleaseRow>): Map<String, Long> = rows.mapNotNull { r ->
        runCatching { json.decodeFromString(Release.serializer(), r.projection).releaseDate }.getOrNull()?.takeIf { it > 0 }?.let { r.key to it }
    }.toMap()
    private val json = Json { ignoreUnknownKeys = true }

    /** What the feed's line says once a refresh lands after it was said, the background job's included. */
    fun landed(status: Status): Status = if (status == Status.Loading) status else Status.Ready

    /** "Updated 12 min ago" (AC-7). */
    fun age(refreshedAt: Long, now: Long, refreshing: Boolean = false): String {
        if (refreshing) return "Refreshing…"
        if (refreshedAt <= 0) return "Not updated yet"
        val min = (now - refreshedAt) / 60_000
        return when {
            min < 1 -> "Updated just now"
            min < 60 -> "Updated $min min ago"
            min < 24 * 60 -> "Updated ${min / 60} h ago"
            else -> "Updated ${min / (24 * 60)} d ago"
        }
    }
}

/** What a screen shows besides its data (feature spec item 22, AC-34). */
sealed interface Status {
    data object Ready : Status
    data object Loading : Status
    data object Failed : Status
    data class Paused(val until: Long, val why: dev.bandpass.bandcamp.Pause = dev.bandpass.bandcamp.Pause.Limit) : Status
    /** No connection; [slow]: the phone has one, but it did not answer in time. */
    data class NoConnection(val slow: Boolean) : Status
    data object Changed : Status
    data object Lapsed : Status
}
