package dev.bandpass.feed

/** Spec 033: what a ranker keeps for the scenes on: a value, so a screen's `remember` keys compare it. */
data class SceneOn(val cuts: Map<String, Int> = emptyMap(), val on: Set<String> = emptySet()) {
    fun keeps(key: String): Boolean = SceneFilter.keeps(key, cuts, on)
}

/** One toggle of the group: a scene (`s<node>`) or [SceneFilter.NONE], with its count over the list. */
data class SceneRow(val id: String, val label: String, val count: Int, val on: Boolean)
/** The rows drawn, in their order, and how many more are folded under More scenes. */
data class SceneGroup(val rows: List<SceneRow>, val more: Int)

/**
 * Spec 033: the scene filter on one list, the web's rules (`src/scenes/filter.ts`). Pure: the cuts (each taste key's scene,
 * 0 for under none of the fan's scenes) come from a [TasteScores] asking `POST /scenes/album`; the screen holds what is on,
 * the drawn order and whether More was pressed, for the list on screen and nowhere else.
 */
object SceneFilter {
    const val NONE = "none"
    private const val DRAWN = 8

    /** Nothing on keeps all; a key with no answer is kept; an album under none only with Not in your scenes on; a track under none always (its album may be unnamed). */
    fun keeps(key: String, cuts: Map<String, Int>, on: Set<String>): Boolean {
        if (on.isEmpty()) return true
        val c = cuts[key] ?: return true
        return if (c > 0) "s$c" in on else key.startsWith("t") || NONE in on
    }

    /**
     * The group over [keys], and the drawn order to keep for the next call: a scene drawn keeps its place as the list grows,
     * a new one joins after, largest first, ties in the fan's order. Null when nothing is answered, the fan has no scenes,
     * or every album is under none.
     */
    fun rows(mine: List<MyScene>, cuts: Map<String, Int>, keys: List<String>, on: Set<String>, order: List<String>, expanded: Boolean): Pair<SceneGroup?, List<String>> {
        if (mine.isEmpty() || keys.none { it in cuts }) return null to order
        val by = HashMap<String, Int>(); var none = 0
        for (k in keys) { val c = cuts[k] ?: continue; if (c > 0) by.merge("s$c", 1, Int::plus) else if (k.startsWith("a")) none++ }
        val names = mine.associate { "s${it.id}" to it.name }
        val fresh = mine.map { "s${it.id}" }.filter { it in by && it !in order }.sortedByDescending { by[it] }
        val next = order + fresh
        if (next.isEmpty() && NONE !in on) return null to next
        val shown = if (expanded) next else next.filterIndexed { i, id -> i < DRAWN || id in on }
        val rows = shown.map { SceneRow(it, names[it] ?: "", by[it] ?: 0, it in on) } +
            (if (none > 0 || NONE in on) listOf(SceneRow(NONE, "Not in your scenes", none, NONE in on)) else emptyList())
        return SceneGroup(rows, next.size - shown.size) to next
    }

    /** "18 of 60 in Dub techno", or null with none on (AC-9). */
    fun clause(kept: Int, of: Int, on: Set<String>, mine: List<MyScene>): String? {
        if (on.isEmpty()) return null
        val scenes = on.filter { it != NONE }
        val where = when (scenes.size) { 0 -> "not in your scenes"; 1 -> "in ${mine.firstOrNull { "s${it.id}" == scenes[0] }?.name ?: ""}"; else -> "in ${scenes.size} scenes" }
        return "%,d of %,d %s%s".format(kept, of, where, if (scenes.isNotEmpty() && NONE in on) ", or none of yours" else "")
    }
}
