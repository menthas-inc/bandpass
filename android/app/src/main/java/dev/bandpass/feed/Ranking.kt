package dev.bandpass.feed

import dev.bandpass.data.FeedItem
import kotlinx.serialization.Serializable

/** The desktop's orders (src/feed/selectionStore.ts, less Fans like you): each runs both ways. */
enum class Order(val label: String, val forward: String, val backward: String) {
    Newest("Newest first", "Newest first", "Oldest first"),
    Following("Bought by fans you follow", "Fans you follow, most first", "Fans you follow, fewest first"),
    Supporters("Supporters", "Supporters, most first", "Supporters, fewest first"),
    Released("Release date", "Release date, newest first", "Release date, oldest first"),
    /** Spec 026: the fan's own score for each item, from the Bandpass server. */
    Taste("Your taste", "Closest to your taste first", "Furthest from your taste first"),
    Random("Random", "Random", "Random"),
}

/** Feature spec item 4: 24h · 7d · 30d · All. */
enum class Range(val label: String, val seconds: Long) { Day("24h", 86_400), Week("7d", 7 * 86_400), Month("30d", 30 * 86_400), All("All", 0) }

/** What the person chose on the feed, remembered across launches (AC-11). The default is the last week (the person's call after S1). */
@Serializable
data class Selection(
    val order: Order = Order.Newest, val reversed: Boolean = false, val range: Range = Range.Week,
    val unheardOnly: Boolean = false, val releasesOnly: Boolean = false, val notOwned: Boolean = false,
    val purchasable: Boolean = false, val albumsOnly: Boolean = false,
    val fansOff: Set<Long> = emptySet(), val otherOff: Boolean = false,
    /** Which shuffle Random shows. */
    val seed: Long = 0,
) {
    val filtered get() = unheardOnly || releasesOnly || notOwned || purchasable || albumsOnly || fansOff.isNotEmpty() || otherOff
    fun clearFilters() = copy(unheardOnly = false, releasesOnly = false, notOwned = false, purchasable = false, albumsOnly = false, fansOff = emptySet(), otherOff = false)
}

/** What the stores know about the held items: the ranking reads, never fetches. */
data class Facts(
    val nowSeconds: Long,
    val owned: Set<String> = emptySet(),
    val heard: Set<String> = emptySet(),
    val followedFans: Set<Long> = emptySet(),
    /** Buyer lists by item key, present only once the item's own list is stored. */
    val buyers: Map<String, List<Long>> = emptyMap(),
    /** Release dates (unix seconds) by item key, from the release cache. */
    val releaseDates: Map<String, Long> = emptyMap(),
    /** The item key now playing: Unheard only never hides it. */
    val playing: String? = null,
    /** Spec 021: the releases in Not for me. They leave the feed whatever the filters say, and count nowhere. */
    val hidden: Set<String> = emptySet(),
    /** Spec 026: the fan's scores by taste key ([Taste.key]), as held in memory; empty until asked for. */
    val taste: Map<String, Int> = emptyMap(),
    /** Spec 033: the scenes on, kept by taste key. */
    val scenes: SceneOn = SceneOn(),
)

data class FanRow(val id: Long, val count: Int, val on: Boolean)
/** How many items each filter would keep on its own: the count on its switch and chip. */
data class Counts(val unheard: Int, val releases: Int, val notOwned: Int, val purchasable: Int, val albums: Int)

data class Ranked(
    val items: List<FeedItem>, val total: Int, val counts: Counts,
    val fans: List<FanRow>, val otherFans: Int, val otherCount: Int,
    /** Followed-fan counts by item key, where the item's buyer list is known. */
    val following: Map<String, Int>,
    val unknownLists: Int, val unknownDates: Int, val olderHidden: Int,
)

/** src/feed/ranking.ts for items rather than cards: the store already keeps one entry per item. */
object Ranking {
    // shortcut: rows held before v2 have no story fans; their first fan stands in when a fan story brought them; gone once those items age out.
    fun storyFans(i: FeedItem): List<Long> = (i.storyFans.ifEmpty { if (i.kinds.split(',').any { it == "fp" || it == "np" }) i.fans.substringBefore(',') else "" })
        .split(',').mapNotNull(String::toLongOrNull).filter { it > 0 }

    /** Spec 021 AC-10: an item is hidden when it is in Not for me, or when it is a track whose album is. */
    fun hides(i: FeedItem, hidden: Set<String>) = i.key in hidden || (i.type == "t" && i.albumId > 0 && "a${i.albumId}" in hidden)
    /** The shared contract: an item reads heard when it was, or when its album was (another track of it heard, or the album itself). */
    fun heard(key: String, albumId: Long, heard: Set<String>) = key in heard || (albumId > 0 && "a$albumId" in heard)

    fun rank(held: List<FeedItem>, sel: Selection, facts: Facts, fanCut: Int = 20): Ranked {
        val items = if (facts.hidden.isEmpty()) held else held.filterNot { hides(it, facts.hidden) }
        val position = items.withIndex().associate { it.value.key to it.index }

        val following = HashMap<String, Int>()
        for (i in items) {
            val own = facts.buyers[i.key] ?: continue
            val album = if (i.type == "t" && i.albumId > 0) facts.buyers["a${i.albumId}"].orEmpty() else emptyList()
            following[i.key] = (own + album).toSet().count { it in facts.followedFans }
        }
        fun released(i: FeedItem) = facts.releaseDates[i.key] ?: if (i.type == "t" && i.albumId > 0) facts.releaseDates["a${i.albumId}"] else null
        val supporters = { i: FeedItem -> maxOf(i.supporters, facts.buyers[i.key]?.size ?: 0).toLong() }

        // dir reverses the term alone: what is unknown stays last and ties stay by position (the desktop, 2026-10-07).
        val dir = if (sel.reversed) -1 else 1
        fun known(f: (FeedItem) -> Long?) = Comparator<FeedItem> { a, b ->
            val fa = f(a); val fb = f(b)
            when {
                (fa != null) != (fb != null) -> if (fa != null) -1 else 1
                else -> dir * (fb ?: 0).compareTo(fa ?: 0)
            }
        }
        // Drawn per item, not by shuffling the list: a story arriving leaves the rest where they are.
        val shuffle = if (sel.order == Order.Random) items.associate { it.key to kotlin.random.Random(sel.seed xor it.key.hashCode().toLong()).nextLong() } else emptyMap()
        val comparator = when (sel.order) {
            Order.Newest -> known { it.newestStoryDate }
            Order.Supporters -> known(supporters)
            Order.Following -> known { following[it.key]?.toLong() }
            Order.Released -> known(::released)
            Order.Taste -> known { facts.taste[Taste.key(it.key, it.type, it.albumId)]?.toLong() }
            Order.Random -> known { shuffle[it.key] }
        }.thenBy { position.getValue(it.key) }

        // Who bought: the fans whose stories brought the items, ranked by how many.
        val counted = HashMap<Long, Int>()
        for (i in items) for (f in storyFans(i).toSet()) counted[f] = (counted[f] ?: 0) + 1
        val rankedFans = counted.entries.sortedWith(compareByDescending<Map.Entry<Long, Int>> { it.value }.thenBy { it.key })
        val top = rankedFans.take(fanCut)
        val tail = rankedFans.drop(fanCut)
        val topIds = top.map { it.key }.toSet()

        val floor = if (sel.range == Range.All) Long.MIN_VALUE else facts.nowSeconds - sel.range.seconds
        var older = 0
        val kept = items.filter { i ->
            val wasHeard = heard(i.key, i.albumId, facts.heard) && i.key != facts.playing
            val fans = storyFans(i)
            // A fan's switch hides an item only when every fan whose story brought it is off; a release story is no fan's.
            val fansHide = fans.isNotEmpty() && fans.all { it in sel.fansOff || (sel.otherOff && it !in topIds) }
            val tooOld = i.newestStoryDate < floor
            if (tooOld) older++
            !tooOld && !(sel.unheardOnly && wasHeard) && !(sel.releasesOnly && "nr" !in i.kinds.split(',')) &&
                !(sel.notOwned && i.key in facts.owned) && !(sel.purchasable && !i.purchasable) && !(sel.albumsOnly && i.type != "a") && !fansHide &&
                facts.scenes.keeps(Taste.key(i.key, i.type, i.albumId))
        }
        val counts = Counts(
            unheard = items.count { !heard(it.key, it.albumId, facts.heard) || it.key == facts.playing },
            releases = items.count { "nr" in it.kinds.split(',') },
            notOwned = items.count { it.key !in facts.owned },
            purchasable = items.count { it.purchasable },
            albums = items.count { it.type == "a" },
        )
        return Ranked(
            items = kept.sortedWith(comparator), total = items.size, counts = counts,
            fans = top.map { FanRow(it.key, it.value, it.key !in sel.fansOff) }, otherFans = tail.size, otherCount = tail.sumOf { it.value },
            following = following, unknownLists = items.count { it.key !in facts.buyers },
            unknownDates = items.count { released(it) == null }, olderHidden = older,
        )
    }
}
