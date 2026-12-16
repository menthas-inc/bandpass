package dev.bandpass.feed

import dev.bandpass.data.RecRow
import kotlin.random.Random

/** Spec 032: one named scene of the atlas, as GET /scenes/names gives it. [tier] 1: one label, one artist or a catch-all.
 *  Spec 034: [place], where the server's sort puts it; [mixed], a catch-all. */
data class SceneEntry(val id: Long, val name: String, val sentence: String, val aliases: List<String>, val tier: Int, val size: Long,
    val place: Place = Kinds.place("", ""), val mixed: Boolean = false) {
    fun hit(own: MyScene?) = SceneHit(id, name, sentence, own != null, own?.count ?: 0, place)
    internal val named = Scenes.words("$name ${aliases.joinToString(" ")}")
    internal val told = Scenes.words(sentence)
}
data class SceneIndex(val builtAt: Long, val scenes: List<SceneEntry>)
/** One of the fan's own scenes, the night's cut (GET /scenes v2): [count] of their albums sit there. */
data class MyScene(val id: Long, val name: String, val count: Int)
data class SceneHit(val id: Long, val name: String, val sentence: String, val mine: Boolean, val count: Int = 0, val place: Place = Kinds.place("", ""))
/** A scene's radio list in the server's order, most bought first. */
/** [released]: a row's release date by its key, where the server had one (the phone sorts by it). */
data class SceneRadio(val id: Long, val name: String, val rows: List<RecRow>, val released: Map<String, Long> = emptyMap())

/** A scene's list, sorted on the phone: the server's own order (most supporters), newest first, or shuffled. */
enum class SceneOrder(val label: String) { Supporters("Most supporters"), Newest("Newest"), Random("Random") }

object Scenes {
    const val MAX = 50
    const val PLAY = 200
    private val SPLIT = Regex("[^a-z0-9]+")

    fun words(s: String): List<String> = s.lowercase().split(SPLIT).filter { it.isNotEmpty() }

    /**
     * AC-2 to AC-4: with no words, the fan's own scenes in the night's order. Otherwise every query word must start some word
     * of the scene's name, sentence or search words, in any order; the fan's own first, then name-or-alias matches before
     * sentence-only ones, then ordinary before one-label and catch-all scenes, then the larger; at most [MAX].
     */
    fun search(index: List<SceneEntry>, mine: List<MyScene>, query: String): List<SceneHit> {
        val q = words(query)
        val byId = index.associateBy { it.id }
        fun matches(of: List<String>) = q.all { w -> of.any { it.startsWith(w) } }
        val own = own(index, mine.filter { m -> q.isEmpty() || matches(byId[m.id]?.let { it.named + it.told + words(m.name) } ?: words(m.name)) })
        if (q.isEmpty()) return own.take(MAX)
        val ownIds = mine.mapTo(HashSet()) { it.id }
        val others = index.filter { it.id !in ownIds }.mapNotNull { e -> when { matches(e.named) -> e to 0; matches(e.named + e.told) -> e to 1; else -> null } }
            .sortedWith(compareBy({ it.second }, { it.first.tier }, { -it.first.size }, { it.first.id }))
            .map { (e) -> e.hit(null) }
        return (own + others).take(MAX)
    }

    /** Spec 034 AC-1: whether a press on [key] starts a play, which counts, or only pauses or resumes the release already [playing]. [waiting]: a press still waits for its sound. */
    fun starts(key: String, playing: String?, waiting: Boolean): Boolean = key != playing || waiting

    /** Spec 034 AC-1: the radios started most, most first, with how often. One the atlas no longer has is left out. */
    fun usual(index: List<SceneEntry>, mine: List<MyScene>, plays: List<dev.bandpass.data.ScenePlay>, most: Int = 12): List<Pair<SceneHit, Int>> {
        val byId = index.associateBy { it.id }; val own = mine.associateBy { it.id }
        return plays.sortedWith(compareBy({ -it.plays }, { -it.lastAt })).mapNotNull { p -> byId[p.sceneId]?.let { it.hit(own[it.id]) to p.plays } }.take(most)
    }

    /** Every one of the fan's own, in the night's order: most of their albums first. */
    fun own(index: List<SceneEntry>, mine: List<MyScene>): List<SceneHit> {
        val byId = index.associateBy { it.id }
        return mine.map { byId[it.id]?.hit(it)?.copy(name = it.name) ?: SceneHit(it.id, it.name, "", true, it.count) }
    }

    /** The names are here and the fan's own radios are not. */
    const val OWN_AWAY = "Your own radios couldn't load"
    const val LOADING = "Finding radios…"
    const val NOT_YET = "Radios are being built. They arrive after the next night."
    const val NONE_OWN = "Your own radios arrive after the night that reads your purchases."
    const val AWAY = "Couldn't load radios"
    const val NOTHING = "Nothing in this radio to play."

    /** AC-9: the Radio screen's one line. [atlas]: false when the server has none, null while asked; [mine] null while asked.
     *  Nothing matching is the list's own placeholder, not this line. */
    fun line(atlas: Boolean?, mine: List<MyScene>?, query: String, hits: Int): String? = when {
        atlas == false -> NOT_YET
        atlas == null -> LOADING
        words(query).isNotEmpty() || mine == null -> null
        mine.isEmpty() -> NONE_OWN
        else -> null
    }

    /** AC-7, AC-9: a scene's list as the list screen stands it. [list]: null while asked; [drawable]: its rows that can play. */
    fun standing(list: SceneRadio?, failed: Boolean, sentence: String, drawable: Int): RecStanding = when {
        failed -> RecStanding(AWAY, list = drawable > 0, retry = true)
        list == null -> RecStanding(null, list = false)
        drawable == 0 -> RecStanding(NOTHING, list = false)
        else -> RecStanding(sentence.ifEmpty { null }, list = true)
    }

    /** AC-6: what Play on a scene plays: rows that can play, none in Not for me, shuffled, at most [PLAY]. Owned stay in. */
    /** [seed]: one order a press of Random; the same seed gives the same order, so the list does not reshuffle as it redraws. */
    fun order(rows: List<RecRow>, order: SceneOrder, released: Map<String, Long>, seed: Int): List<RecRow> = when (order) {
        SceneOrder.Supporters -> rows
        SceneOrder.Newest -> rows.sortedByDescending { released[it.key] ?: Long.MIN_VALUE }     // stable: undated keep the server's order, last
        SceneOrder.Random -> rows.shuffled(Random(seed))
    }

    fun playable(rows: List<RecRow>, owned: Set<String> = emptySet(), random: Random = Random): List<RecRow> {
        val (have, rest) = rows.filter { it.drawable }.partition { it.key in owned }
        // Owned stay in, after the rest: a scene's most bought are the ones the fan most likely has (the lead review).
        return (rest.shuffled(random) + have.shuffled(random)).take(PLAY)
    }
}
