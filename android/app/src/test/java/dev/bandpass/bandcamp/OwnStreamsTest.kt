package dev.bandpass.bandcamp

import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The owner's streams of one purchase (research/fan/FAN_REFERENCE.md, "The owner's stream and files", 2026-12-17).
 * The bodies are HAND-MADE from that section, with made-up ids, titles and hosts: not a capture.
 */
class OwnStreamsTest {
    // Split so the repo's secret scanner does not read a synthetic signed URL as real.
    private fun v0(id: Int) = "https://t4.bcbits.com/stream/x/mp3-v0/$id?p=0&ts=1&t=" + "abc"
    private fun track(id: Int, n: Int, url: String? = v0(id), kind: String = "mp3-v0") =
        """{"id":$id,"title":"Song $n","artist":"Band","track_number":$n,"duration":61.5,"file":${if (url == null) "null" else """{"$kind":"$url"}"""}}"""
    private fun item(type: String, id: Int) = """{"tralbum_type":"$type","tralbum_id":$id,"band_id":7,"item_title":"x","added":"01 Dec 2026 10:00:00 GMT","token":"1796119200:$id:$type::"}"""
    private val body = """{"items":[${item("a", 5)},${item("t", 9)}],"more_available":false,
        "tracklists":{"a5":[${track(51, 1)},${track(52, 2)},${track(53, 3, kind = "mp3-128")},${track(54, 4, url = "http://evil.example/x.mp3")}],"t9":[${track(9, 1)}]}}"""

    private fun <T> ok(g: Got<T>): T = (g as? Got.Ok<T>)?.value ?: error("expected Ok, got $g")

    @Test fun anAlbumsEveryTrackWithItsV0Url() {
        val r = ok(Collections.parseOwn(body, "a5"))
        assertEquals(listOf(51L, 52L, 53L, 54L), r.tracks.map { it.id })
        assertEquals(listOf(1, 2, 3, 4), r.tracks.map { it.num })
        assertEquals("Song 2", r.tracks[1].title); assertEquals(61.5, r.tracks[1].duration, 0.0)
        // Only mp3-v0, only Bandcamp's hosts: a 128 file or an off-host URL is no stream.
        assertEquals(mapOf(51L to v0(51), 52L to v0(52)), r.streams)
    }

    @Test fun aTrackBoughtAloneIsItsOwnItem() {
        assertEquals(mapOf(9L to v0(9)), ok(Collections.parseOwn(body, "t9")).streams)
    }

    /** A record bought with its download is an album by its key, with its tracks under the package's own number (21 of the person's 22, 2026-12-17; the other has no tracks). */
    @Test fun aPackagesTracksAreUnderItsOwnNumber() {
        fun pkg(album: Int, id: Int) = item("a", album).replace("{", "{\"item_type\":\"package\",\"item_id\":$id,")
        val two = """{"items":[${pkg(6, 78)},${pkg(5, 77)},${pkg(4, 76)}],"tracklists":{"p78":[${track(61, 1)}],"p77":[${track(51, 1)},${track(52, 2)}]}}"""
        assertEquals(mapOf(51L to v0(51), 52L to v0(52)), ok(Collections.parseOwn(two, "a5")).streams)
        assertEquals(Got.Fail(Failure.Shape), Collections.parseOwn(two, "a4"))
    }

    @Test fun anItemOrTracklistNotInTheAnswerIsAShapeFailure() {
        assertEquals(Got.Fail(Failure.Shape), Collections.parseOwn(body, "a6"))
        val noList = body.replace("\"t9\":[${track(9, 1)}]", "\"t8\":[]")
        assertEquals(Got.Fail(Failure.Shape), Collections.parseOwn(noList, "t9"))
        assertEquals(Got.Fail(Failure.Shape), Collections.parseOwn("""{"items":[]}""", "a5"))
    }

    @Test fun aLapsedSessionIsLoggedOut() {
        assertEquals(Got.Fail(Failure.LoggedOut), Collections.parseOwn("""{"error":true}""", "a5"))
    }

    @Test fun theAskIsTheSecondAfterThePurchaseForAsManyAsShareIt() = runTest {
        val asked = mutableListOf<Request>()
        val call: Call = { r -> asked += r; Got.Ok(Reply(0, 200, "application/json", body = body)) }
        assertTrue(Collections.fetchOwn(call, Owned(fanId = 42, key = "a5", at = 1796119199, same = 2, cached = false)) is Got.Ok)
        val r = asked.single()
        assertEquals("/api/fancollection/1/collection_items", r.path); assertEquals("POST", r.method)
        val j = r.json!!.jsonObject
        assertEquals("1796119200::a::", j["older_than_token"]!!.jsonPrimitive.content)
        assertEquals(42, j["fan_id"]!!.jsonPrimitive.int); assertEquals(2, j["count"]!!.jsonPrimitive.int)
    }

    @Test fun theCountIsAtLeastOneAndAtMostAHundred() = runTest {
        val counts = mutableListOf<Int>()
        val call: Call = { r -> counts += r.json!!.jsonObject["count"]!!.jsonPrimitive.int; Got.Ok(Reply(0, 200, "application/json", body = body)) }
        Collections.fetchOwn(call, Owned(1, "a5", 5, same = 0, cached = false)); Collections.fetchOwn(call, Owned(1, "a5", 5, same = 500, cached = false))
        assertEquals(listOf(1, 100), counts)
    }
}
