package dev.bandpass.feed

import kotlin.random.Random

/** Spec 034: one of the sixteen kinds of radio. [hue]: the colour of its covers, in degrees round the wheel, as far apart as sixteen go. */
data class Kind(val name: String, val group: String, val hue: Int)

/** Where a radio sits in the tree: its kind, then its subgroup. */
data class Place(val kind: Kind, val sub: String)

/** One subgroup of a kind as its page lists it: how many radios, and those drawn. */
data class SubView(val name: String, val count: Int, val hits: List<SceneHit>)
/** A kind's page. [own], how many of it are the fan's; [subs] are its chips, the largest first, whichever is on; [sections], what is drawn under Yours. */
data class KindView(val count: Int, val own: Int, val subs: List<Pair<String, Int>>, val yours: List<SceneHit>, val sections: List<SubView>)
/** A kind in its group's page and on Radio: how many radios, and the first of them. */
data class KindRow(val kind: Kind, val count: Int, val hits: List<SceneHit>)

/**
 * Spec 034: Radio as a tree: group, kind, subgroup, radio. The server's sort says where each radio sits; one it does not know
 * (the atlas rebuilt) is in Experimental until it is sorted (AC-3). Catch-alls are found by search and in Your radios, never here.
 */
object Kinds {
    val GROUPS = listOf("Dance", "Listening")
    val ALL = listOf(
        Kind("House", "Dance", 35), Kind("Minimal", "Dance", 245), Kind("Techno & electro", "Dance", 270), Kind("Disco & funk", "Dance", 85),
        Kind("Trance & rave", "Dance", 355), Kind("Jungle & D&B", "Dance", 135), Kind("Bass & garage", "Dance", 200), Kind("Club", "Dance", 313),
        Kind("Chill", "Listening", 180), Kind("Ambient", "Listening", 222), Kind("Jazz & soul", "Listening", 60), Kind("Hip-hop & beats", "Listening", 108),
        Kind("Rock, indie & folk", "Listening", 10), Kind("Global & reggae", "Listening", 158), Kind("Synth & vapor", "Listening", 335), Kind("Experimental", "Listening", 292),
    )
    private val byName = ALL.associateBy { it.name }
    private val UNSORTED = Place(byName.getValue("Experimental"), "Leftfield")

    fun place(kind: String, sub: String): Place = byName[kind]?.let { Place(it, sub) } ?: UNSORTED

    /** The order radios are listed in: ordinary before one-label ones, then the larger. */
    private val ORDER = compareBy<SceneEntry>({ it.tier }, { -it.size }, { it.id })

    /** The fan's own radios of a kind, as a chip beside its subgroups. No subgroup has this name. */
    const val YOURS = "Yours"

    /** A kind's page, whole or narrowed to one [sub] or to [YOURS]: two radios a section, or all of the one chosen. The fan's own stand apart, first. */
    fun page(index: List<SceneEntry>, mine: List<MyScene>, kind: Kind, sub: String?, each: Int = 2): KindView {
        val here = index.filter { !it.mixed && it.place.kind == kind }
        val bySub = here.groupBy { it.place.sub }
        val subs = bySub.map { (name, of) -> name to of.size }.sortedWith(compareBy({ -it.second }, { it.first }))
        val own = mine.associateBy { it.id }
        val ids = here.associateBy { it.id }
        val yours = mine.mapNotNull { m -> ids[m.id]?.hit(m) }
        val sections = subs.filter { sub == null || it.first == sub }.map { (name, n) ->
            val rest = bySub.getValue(name).filter { it.id !in own }.sortedWith(ORDER)
            SubView(name, n, (if (sub == null) rest.take(each) else rest).map { it.hit(null) })
        }.filter { it.hits.isNotEmpty() }
        return KindView(here.size, yours.size, subs, when (sub) { null -> yours.take(each); YOURS -> yours; else -> yours.filter { it.place.sub == sub } }, sections)
    }

    /** Every kind of [group] with its count and its first [each] radios, the fan's own first. */
    fun rows(index: List<SceneEntry>, mine: List<MyScene>, group: String, each: Int = 8): List<KindRow> {
        val own = mine.associateBy { it.id }
        val by = index.filter { !it.mixed }.groupBy { it.place.kind }
        return ALL.filter { it.group == group }.map { k ->
            val here = by[k].orEmpty()
            KindRow(k, here.size, here.sortedWith(compareBy<SceneEntry> { -(own[it.id]?.count ?: 0) }.then(ORDER)).take(each).map { it.hit(own[it.id]) })
        }
    }

    const val DISCOVER = 3

    /** AC-2: three at random, a kind each, none the fan's own, none [played], no catch-all and no single label's. */
    fun discover(index: List<SceneEntry>, mine: List<MyScene>, played: Set<Long>, random: Random = Random): List<Long> {
        val own = mine.mapTo(HashSet()) { it.id }
        return index.filter { !it.mixed && it.tier == 0 && it.id !in own && it.id !in played }.shuffled(random).distinctBy { it.place.kind }.take(DISCOVER).map { it.id }
    }
}
