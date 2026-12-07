package dev.bandpass.feed

/** What the list ranking reads of an item. [supporters] is -1 when the list itself does not say. */
interface Rankable { val key: String; val type: String; val albumId: Long; val supporters: Int; val purchasable: Boolean
    /** Private or hidden on the fan's Bandcamp page. */
    val hidden: Boolean get() = false }

enum class ListOrder { Position, Supporters, Following, /** Spec 026: the fan's own score. */ Taste, /** One shuffle a [ListSelection.seed]. */ Random }
data class ListSelection(
    val order: ListOrder = ListOrder.Position, val reversed: Boolean = false,
    val albumsOnly: Boolean = false, val purchasable: Boolean = false, val notOwned: Boolean = false, val unheardOnly: Boolean = false,
    /** Only what the fan keeps private or hidden (the person, 2026-12-05). */
    val hiddenOnly: Boolean = false,
    /** Which shuffle Random shows. */
    val seed: Long = 0,
)
data class Known(val owned: Set<String> = emptySet(), val heard: Set<String> = emptySet(), val followedFans: Set<Long> = emptySet(), val buyers: Map<String, List<Long>> = emptyMap(),
    /** Spec 026: the fan's scores by taste key, as held in memory. */
    val taste: Map<String, Int> = emptyMap(),
    /** Spec 033: the scenes on, kept by taste key; the other filters' counts are over the whole list. */
    val scenes: SceneOn = SceneOn())
data class ListCounts(val albums: Int, val purchasable: Int, val notOwned: Int, val unheard: Int, val hidden: Int = 0)
data class ListRanked<T>(val items: List<T>, val total: Int, val counts: ListCounts, val following: Map<String, Int>, val unknown: Int)

/** src/collection/rank.ts: an unknown value sorts after the known ones in either direction; ties keep the list's own order. */
object ListRanking {
    fun <T : Rankable> rank(items: List<T>, sel: ListSelection, known: Known): ListRanked<T> {
        val following = HashMap<String, Int>()
        for (i in items) {
            val own = known.buyers[i.key] ?: continue
            // 003's rule: a track's buyers are its own and its album's.
            val album = if (i.type == "t" && i.albumId > 0) known.buyers["a${i.albumId}"].orEmpty() else emptyList()
            following[i.key] = (own + album).toSet().count { it in known.followedFans }
        }
        fun value(i: T): Int? = when (sel.order) {
            ListOrder.Position -> 0
            ListOrder.Supporters -> i.supporters.takeIf { it >= 0 } ?: known.buyers[i.key]?.size
            ListOrder.Following -> following[i.key]
            ListOrder.Taste -> known.taste[Taste.key(i.key, i.type, i.albumId)]
            // A stable mix of the item and the seed: the same shuffle until Random is chosen again.
            ListOrder.Random -> java.util.SplittableRandom(i.key.hashCode().toLong() xor sel.seed).nextInt()
        }
        val dir = if (sel.reversed) -1 else 1
        val kept = items.withIndex().filter { (_, i) ->
            !(sel.albumsOnly && i.type != "a") && !(sel.purchasable && !i.purchasable) && !(sel.notOwned && i.key in known.owned) && !(sel.unheardOnly && Ranking.heard(i.key, i.albumId, known.heard)) && !(sel.hiddenOnly && !i.hidden) &&
                known.scenes.keeps(Taste.key(i.key, i.type, i.albumId))
        }
        val sorted = if (sel.order == ListOrder.Position) (if (sel.reversed) kept.reversed() else kept) else kept.sortedWith { a, b ->
            val va = value(a.value); val vb = value(b.value)
            when {
                (va == null) != (vb == null) -> if (va == null) 1 else -1
                else -> (dir * (vb ?: 0).compareTo(va ?: 0)).takeIf { it != 0 } ?: a.index.compareTo(b.index)
            }
        }
        val counts = ListCounts(
            albums = items.count { it.type == "a" }, purchasable = items.count { it.purchasable },
            notOwned = items.count { it.key !in known.owned }, unheard = items.count { !Ranking.heard(it.key, it.albumId, known.heard) }, hidden = items.count { it.hidden },
        )
        return ListRanked(sorted.map { it.value }, items.size, counts, following, items.count { value(it) == null })
    }
}
