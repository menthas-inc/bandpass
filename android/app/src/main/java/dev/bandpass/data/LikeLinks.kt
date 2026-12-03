package dev.bandpass.data

import androidx.room.withTransaction
import dev.bandpass.feed.LikeSeed
import kotlinx.coroutines.flow.Flow

/**
 * Spec 027 (AC-10, AC-11): the last twenty Like this requests made on this phone, as links: a name and a time, and what to
 * ask the server by when one is opened. Kept on the phone only, never synced; nothing of an answer but its words for the seed.
 */
class LikeLinks(private val db: Db, private val now: () -> Long = System::currentTimeMillis) {
    private val dao = db.likes()

    /** What Home counts and the Recent lists screen draws: the records an answer has named, newest first. */
    val listed: Flow<List<LikeLink>> = dao.listed()

    suspend fun one(id: String): LikeLink? = dao.one(id)

    /**
     * A press: the seed's record goes to the top. One asked before keeps its id and its words, so it stays listed while the
     * server is asked again. [id]: the screen already open for it (a link, looked up after its screen opened), which the
     * record takes. A release has no words until an answer names it; an artist's or a label's name is the phone's own.
     */
    suspend fun asked(seed: LikeSeed, id: String? = null): String = db.withTransaction {
        val keys = seed.seeds.joinToString(",") { (type, item) -> "$type$item" }
        val old = dao.same(seed.band, keys)
        val set = seed.band > 0
        val row = LikeLink(id ?: old?.id ?: newId(), keys, if (set) "b" else seed.seeds.firstOrNull()?.first.orEmpty(), seed.band,
            if (set) seed.title else old?.title.orEmpty(), if (set) "" else old?.artist.orEmpty(), now())
        if (old != null && old.id != row.id) dao.drop(old.id)
        dao.put(row); dao.trim(KEEP)
        row.id
    }

    /** An answer landed: the words that name the record from here on. */
    suspend fun named(id: String, title: String, artist: String) = dao.name(id, title, artist)

    companion object {
        const val KEEP = 20
        private val KEY = Regex("([at])(\\d{1,16})")
        /** Sixteen hex characters, as the web's link ids are. */
        fun newId(): String = ByteArray(8).also { java.security.SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
        /** What a record asks the server by, under its own words. */
        fun seed(link: LikeLink): LikeSeed =
            LikeSeed(link.title, link.artist, link.seeds.split(',').mapNotNull { k -> KEY.matchEntire(k)?.let { it.groupValues[1] to it.groupValues[2].toLong() } }, link.bandId)
    }
}
