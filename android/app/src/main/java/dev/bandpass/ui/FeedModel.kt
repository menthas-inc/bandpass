package dev.bandpass.ui

import dev.bandpass.data.FeedItem
import dev.bandpass.data.FeedRun
import dev.bandpass.data.Prefs

/** A feed row's story line (feature spec item 4): a new release, or buyers with the fans the person follows first. */
data class StoryLine(val newRelease: Boolean, val avatars: List<String>, val supporters: Int, val youFollow: Int) {
    // shortcut: buyer names are not kept, so the line counts instead of naming ("Mina Park and 6 others"); upgrade with a names column if the live pass misses them.
    val text: String get() = if (newRelease) "New release" else buildString {
        append(if (supporters == 1) "1 supporter" else "$supporters supporters")
        if (youFollow > 0) append(" · $youFollow you follow")
    }
}

sealed interface FeedEntry {
    data class Row(val item: FeedItem, val line: StoryLine, val heard: Boolean) : FeedEntry
    /** "Older stories not loaded · Load": the gap below [run] (AC-6). */
    data class Gap(val run: FeedRun) : FeedEntry
}

/** The feed as the screen draws it: filters applied, gaps placed, counts for the chips and the result line. */
data class FeedView(val entries: List<FeedEntry>, val shown: Int, val total: Int, val unheardCount: Int, val albumsCount: Int)

object FeedModel {
    fun avatar(imageId: Long) = if (imageId > 0) "https://f4.bcbits.com/img/${imageId.toString().padStart(10, '0')}_42.jpg" else null

    fun line(item: FeedItem, following: Set<Long>): StoryLine {
        val fans = item.fans.split(',').mapNotNull(String::toLongOrNull)
        val thumbs = item.thumbs.split(',').mapNotNull { t -> t.split(':').takeIf { it.size == 2 }?.let { it[0].toLongOrNull() to (it[1].toLongOrNull() ?: 0) } }
        // Followed fans first among the avatars, as the desktop's supporter row does.
        val ordered = thumbs.sortedByDescending { it.first in following }.mapNotNull { avatar(it.second) }.take(3)
        val supporters = maxOf(item.supporters, fans.size)
        return StoryLine(newRelease = "nr" in item.kinds.split(',') && fans.isEmpty(), avatars = ordered, supporters = supporters, youFollow = fans.count { it in following })
    }

    fun view(items: List<FeedItem>, runs: List<FeedRun>, heard: Set<String>, following: Set<Long>, prefs: Prefs): FeedView {
        fun keep(i: FeedItem) = (!prefs.unheardOnly || i.key !in heard) && (!prefs.albumsOnly || i.type == "a")
        val kept = items.filter(::keep)
        val entries = mutableListOf<FeedEntry>()
        val gaps = runs.dropLast(1).toMutableList() // a gap sits below every run but the oldest
        for (i in kept) {
            while (gaps.isNotEmpty() && i.newestStoryDate < gaps.first().oldest) entries += FeedEntry.Gap(gaps.removeAt(0))
            entries += FeedEntry.Row(i, line(i, following), i.key in heard)
        }
        return FeedView(entries, kept.size, items.size, items.count { it.key !in heard }, items.count { it.type == "a" })
    }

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
    data class Paused(val until: Long) : Status
    data object Changed : Status
    data object Lapsed : Status
}
