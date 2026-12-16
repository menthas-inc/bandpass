package dev.bandpass.play

import android.net.Uri
import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Reply
import dev.bandpass.feed.Picks
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Spec 036 A6: the track an album plays: the pick if it streams, else the featured, else the first; never a skip for a pick. */
@RunWith(RobolectricTestRunner::class)
class TrackPickTest {
    private val key = "streaming" + "_url"
    private fun media(id: Long) = "https://t4.bcbits.com/stream/x/mp3-128/$id?p=0&ts=1&t=abc"
    /** An album of tracks 5 (number 1), 6, 7 (number 3); [off]: tracks that do not stream. */
    private fun album(off: Set<Long> = emptySet(), limit: Int = 0): String {
        val ts = listOf(5L to 1, 6L to 2, 7L to 3).joinToString(",") { (id, n) ->
            """{"track_id":$id,"title":"track $id","track_num":$n,"duration":60,"is_streamable":${id !in off}${if (id in off) "" else ",\"$key\":{\"mp3-128\":\"${media(id)}\"}"}}"""
        }
        return """{"id":3,"type":"a","streaming_limit":$limit,"featured_track_id":6,"tracks":[$ts]}"""
    }
    private val lead = TrackRef(7, "a", 3, 6, "t", "x", lead = true, how = "featured")
    private fun resolver(body: String, plays: Map<Long, Int> = emptyMap(), told: MutableList<Triple<Long, String, String>> = ArrayList()): Resolver {
        val call: Call = { Got.Ok(Reply(0, 200, "application/json", body = body)) }
        return Resolver(call, plays = { plays[it] ?: 0 }).also { r -> r.served = { _, s, title -> told += Triple(s.id, s.how, title) } }
    }

    @Test fun aPickThatStreamsIsServedAndSaysSo() = runTest {
        val told = ArrayList<Triple<Long, String, String>>()
        assertEquals(media(7), resolver(album(), told = told).url(lead.copy(pick = 7, how = "fit")))
        assertEquals(listOf(Triple(7L, "fit", "track 7")), told)
    }

    /** AC-3: not in the release, or not streamed: the featured track; no pick is a reason to skip. */
    @Test fun aPickNotInTheReleaseOrNotStreamedPlaysTheFeaturedTrack() = runTest {
        val told = ArrayList<Triple<Long, String, String>>()
        assertEquals(media(6), resolver(album(), told = told).url(lead.copy(pick = 99, how = "fit")))
        assertEquals(media(6), resolver(album(off = setOf(7)), told = told).url(lead.copy(pick = 7, how = "taste")))
        assertEquals(listOf(Triple(6L, "featured", "track 6"), Triple(6L, "featured", "track 6")), told)
    }

    @Test fun whenTheFeaturedTrackDoesNotStreamEitherTheFirstThatDoesPlays() = runTest {
        val told = ArrayList<Triple<Long, String, String>>()
        assertEquals(media(5), resolver(album(off = setOf(6, 7)), told = told).url(lead.copy(pick = 7, how = "fit")))
        assertEquals(listOf(Triple(5L, "first", "track 5")), told)
        assertTrue(runCatching { resolver(album(off = setOf(5, 6, 7))).url(lead.copy(pick = 7)) }.exceptionOrNull() is java.io.IOException)   // nothing streams: the release's own failure
    }

    @Test fun firstIsTheLowestNumberedTrackThatPlays() = runTest {
        assertEquals(media(5), resolver(album()).url(lead.copy(pick = TrackRef.FIRST, how = "first")))
        val told = ArrayList<Triple<Long, String, String>>()
        assertEquals(media(6), resolver(album(off = setOf(5)), told = told).url(lead.copy(pick = TrackRef.FIRST, how = "first")))
        assertTrue(told.isEmpty())                                                  // the first that plays is the featured track the item already names
    }

    /** The free-plays check is of the track served: a used-up pick is passed over, not a skip. */
    @Test fun theFreePlaysCheckReadsTheServedTrack() = runTest {
        assertEquals(media(6), resolver(album(limit = 3), plays = mapOf(7L to 3)).url(lead.copy(pick = 7, how = "fit")))
        assertEquals(media(7), resolver(album(limit = 3), plays = mapOf(6L to 3)).url(lead.copy(pick = 7, how = "fit")))
        assertTrue(runCatching { resolver(album(limit = 3), plays = mapOf(5L to 3, 6L to 3, 7L to 3)).url(lead.copy(pick = 7)) }.exceptionOrNull() is PlayLimitReached)
    }

    /** Review 2: a source opened again for the play under way is the same track; a new play of the album goes through the choice and the limit. */
    @Test fun aReopenedSourceIsTheTrackServedAndANewPlayIsChosenAgain() = runTest {
        val plays = mutableMapOf(7L to 2)
        val r = resolver(album(limit = 3), plays = plays); val ref = lead.copy(pick = 7, how = "fit")
        assertEquals(media(7), r.url(ref))
        plays[7] = 3                                                                        // the play counted when it sounded: the limit is reached
        assertTrue(runCatching { r.url(ref) }.exceptionOrNull() is PlayLimitReached)       // the same track, failing as it did before, not the featured one
        plays[7] = 2; assertEquals(media(7), r.url(ref))
        r.forget(ref); plays[7] = 3
        assertEquals(media(6), r.url(ref))                                                  // a new play: the normal choice, the used-up pick passed over
    }

    /** A list's lead names the album as its title; the track's title goes in and the album's name stays as the album. */
    @Test fun theTrackTitleGoesInAndTheAlbumsNameStaysAsTheAlbum() {
        val item = PlaybackService.itemOf(lead.copy(title = "The Mirror", album = "", artist = "Various"))
        val once = PlaybackService.adoptedMetadata(item.mediaMetadata, Picks.Served(7, "fit"), "Track seven")
        assertEquals("Track seven", once.title.toString()); assertEquals("The Mirror", once.albumTitle.toString())
        val twice = PlaybackService.adoptedMetadata(once, Picks.Served(5, "first"), "Track five")
        assertEquals("Track five", twice.title.toString()); assertEquals("The Mirror", twice.albumTitle.toString())       // never a track title as the album
        val r = PlaybackService.refOf(item.buildUpon().setMediaMetadata(twice).build())!!
        assertEquals(5L, r.trackId); assertEquals("The Mirror", r.album); assertEquals("first", r.how)
        // A track pressed by hand, or no title to put in, keeps its own album.
        val hand = PlaybackService.itemOf(lead.copy(lead = false, title = "t", album = "Alb"))
        assertEquals("Alb", PlaybackService.adoptedMetadata(hand.mediaMetadata, Picks.Served(5, "first"), "x").albumTitle.toString())
    }

    @Test fun anItemIsRenamedAtTheCurrentPositionOnwardNotTheFirstCopy() {
        val ids = listOf("x", "y", "x", "z")
        assertEquals(2, Picks.adoptAt(ids, 2, "x")); assertEquals(2, Picks.adoptAt(ids, 1, "x")); assertEquals(0, Picks.adoptAt(ids, 0, "x"))
        assertNull(Picks.adoptAt(ids, 3, "x")); assertNull(Picks.adoptAt(ids, 0, "q"))
    }

    /** AC-7: a track chosen by hand is never moved: no pick, and the release is read as today. */
    @Test fun aTrackPressedByHandIsNeverMoved() = runTest {
        val told = ArrayList<Triple<Long, String, String>>()
        val hand = TrackRef(7, "a", 3, 7, "t", "x")
        assertEquals(media(7), resolver(album(), told = told).url(hand))
        assertTrue(told.isEmpty())
        // One that does not stream fails as before, rather than moving to another.
        assertTrue(runCatching { resolver(album(off = setOf(7))).url(hand) }.exceptionOrNull() is java.io.IOException)
        // The lists' own rule: only the lead of an album takes a start; a track sold on its own and a hand-made ref do not.
        val picks = mapOf("a3" to 7L)
        assertEquals(hand, Picks.lead(hand, "fit", picks))
        val single = lead.copy(type = "t")
        assertEquals(single, Picks.lead(single, "first", picks))
        assertEquals(7L, Picks.lead(lead, "fit", picks).pick)
    }

    @Test fun theStartRidesInTheItemAndComesBackThroughTheKeptQueue() {
        val r = lead.copy(pick = 7, how = "fit")
        assertEquals(r.copy(title = "", artist = "", artId = 0, lead = false), TrackRef.parse(Uri.parse(r.uri))!!.copy(lead = false))
        assertEquals(TrackRef.FIRST, TrackRef.parse(Uri.parse(lead.copy(pick = TrackRef.FIRST, how = "first").uri))!!.pick)
        assertEquals("bandpass://track/7/a/3/6", lead.uri)                        // no pick, the address of today
        assertEquals(r, PlaybackService.refOf(PlaybackService.itemOf(r)))
        // A word that is not one of the six, or a pick that is not a track, is no pick.
        assertEquals(0L, TrackRef.parse(Uri.parse("bandpass://track/7/a/3/6?pick=abc&how=fit"))!!.pick)
        assertEquals("", TrackRef.parse(Uri.parse("bandpass://track/7/a/3/6?pick=7&how=Ava%27s+radio"))!!.how)
    }

    /** What plays is what the player, the heard mark, the saved queue and the listen row show. */
    @Test fun theServedTrackIsTheOneTheItemAndTheListenRowSay() {
        val r = lead.copy(pick = 7, how = "fit")
        val item = PlaybackService.itemOf(r)
        val played = item.buildUpon().setMediaMetadata(item.mediaMetadata.buildUpon().setTitle("track 6").setExtras(android.os.Bundle(item.mediaMetadata.extras).apply { putLong("played", 6); putString("how", "featured") }).build()).build()
        val ref = PlaybackService.refOf(played)!!
        assertEquals(listOf(6L, "track 6", "featured", 0L), listOf(ref.trackId, ref.title, ref.how, ref.pick))
        assertEquals(item.mediaId, played.mediaId)                                // the same item: nothing reloads
        assertEquals(setOf("t6", "a3"), PlayRules.heardKeys(ref))
        assertEquals("featured", PlayRules.listen(ref, heard = true, seconds = 9, ended = true, at = 1)!!.how)
        assertEquals(ref, SavedQueue.decode(SavedQueue("s", listOf(ref), 0, 0).encode())!!.items[0])
        assertEquals(null, PlayRules.listen(TrackRef(7, "a", 3, 5), heard = true, seconds = 9, ended = true, at = 1)!!.how)   // by hand: no word
    }

    /** AC-5: a surface that plays the rest of an album starts it at the pick, the tracks before it not played. */
    @Test fun anAlbumPlaysOnFromThePickAndNotFromBefore() {
        val all = listOf(5L, 6L, 7L, 8L).map { TrackRef(7, "a", 3, it, "t$it", "x") }
        assertEquals(listOf(7L, 8L), Picks.from(all, lead.copy(pick = 7, how = "fit")).map { it.trackId })
        assertEquals(listOf("fit", ""), Picks.from(all, lead.copy(pick = 7, how = "fit")).map { it.how })
        assertEquals(listOf(6L, 7L, 8L), Picks.from(all, lead).map { it.trackId })                       // featured
        assertEquals(listOf(5L, 6L, 7L, 8L), Picks.from(all, lead.copy(pick = TrackRef.FIRST)).map { it.trackId })
        assertEquals(listOf(6L, 7L, 8L), Picks.from(all, lead.copy(pick = 99, how = "fit")).map { it.trackId })   // a pick that is not there: the featured
        assertEquals(listOf(5L, 6L, 7L, 8L), Picks.from(all, lead.copy(trackId = 99)).map { it.trackId })
    }

    /** AC-8: until the person has chosen, an artist's Play all starts the first release at its first track; once chosen, Featured included, the choice applies. */
    @Test fun anArtistsFirstReleaseStartsAtItsFirstTrackUntilTheChoiceIsMade() {
        val all = listOf(5L, 6L, 7L).map { TrackRef(7, "a", 3, it, "t$it", "x") }
        assertEquals(listOf(5L, 6L, 7L), Picks.playFrom(all, lead, chosen = false).map { it.trackId })
        assertEquals(listOf(6L, 7L), Picks.playFrom(all, lead, chosen = true).map { it.trackId })
        assertEquals(listOf(7L), Picks.playFrom(all, lead.copy(pick = 7, how = "fit"), chosen = true).map { it.trackId })
    }

    /** Doubt 2: a same-URI replacement of the playing item is an in-place update in media3 1.11.1 (ProgressiveMediaSource.canUpdateMediaItem), not a reload. */
    @Test fun aMetadataOnlyReplacementOfTheItemCanBeUpdatedInPlace() {
        val item = PlaybackService.itemOf(lead.copy(pick = 7, how = "fit"))
        val source = androidx.media3.exoplayer.source.ProgressiveMediaSource.Factory(androidx.media3.datasource.DefaultDataSource.Factory(androidx.test.core.app.ApplicationProvider.getApplicationContext())).createMediaSource(item)
        val replaced = item.buildUpon().setMediaMetadata(item.mediaMetadata.buildUpon().setTitle("track 7").setExtras(android.os.Bundle().apply { putLong("played", 7) }).build()).build()
        assertTrue(source.canUpdateMediaItem(replaced))
        assertTrue(!source.canUpdateMediaItem(item.buildUpon().setUri("bandpass://track/7/a/3/7").build()))     // another address is a reload
    }
}
