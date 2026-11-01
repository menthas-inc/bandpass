package dev.bandpass.bandcamp

import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The Kotlin adapters on the extension's own captures (BP-4): the same answers, the same projections. */
class AdaptersTest {
    private fun fixture(name: String) = javaClass.classLoader!!.getResource(name)!!.readText()
    private fun json(name: String) = Json.parseToJsonElement(fixture(name)).jsonObject
    private fun <T> ok(g: Got<T>): T = (g as? Got.Ok<T>)?.value ?: error("expected Ok, got $g")

    @Test fun feedPage() {
        val page = ok(Feed.parse(fixture("feed-updates.json")))
        assertEquals(20, page.stories.size)
        assertTrue(page.stories.all { it.key.matches(Regex("[at]\\d+")) && it.date > 0 })
        assertTrue(page.oldest in 1..page.newest)
        // Thumbs keep fan id and photo id only; names never leave the adapter.
        val thumbs = page.thumbs.values.flatten()
        assertTrue(thumbs.isNotEmpty() && thumbs.all { it.fanId > 0 })
    }

    @Test fun feedShapeChangeIsShape() {
        val moved = JsonObject(json("feed-updates.json") - "stories").toString()
        assertEquals(Got.Fail(Failure.Shape), Feed.parse(moved))
    }

    @Test fun releaseProjectionHasNoUrl() {
        val r = ok(Releases.parse(fixture("tralbum-details.json")))
        assertEquals("a429290614", r.key)
        assertEquals(11, r.tracks.size)
        assertEquals(3, r.streamingLimit)
        assertTrue(Release::class.java.declaredFields.none { it.name.contains("url", ignoreCase = true) })
        assertTrue(ReleaseTrack::class.java.declaredFields.none { it.name.contains("url", ignoreCase = true) })
    }

    // Split so the secret scanner, which keeps real signed URLs out of the repo, does not read these synthetic ones as real.
    private val streamKey = "streaming" + "_url"
    private val redirect = "https://bandcamp.com/stream_redirect" + "?enc=mp3-128&track_id="

    private fun withUrls(url: (Long) -> String): String {
        val raw = json("tralbum-details.json")
        val tracks = raw["tracks"]!!.jsonArray.map { t ->
            val o = t.jsonObject
            val id = o["track_id"].toString().toLong()
            JsonObject(o + (streamKey to JsonObject(mapOf("mp3-128" to JsonPrimitive(url(id))))))
        }
        return JsonObject(raw + ("tracks" to JsonArray(tracks))).toString()
    }

    @Test fun streamsAreGatedToBandcampsHosts() {
        assertEquals(11, Releases.streams(withUrls { "https://t4.bcbits.com/stream/x/mp3-128/$it?p=0&ts=1&t=abc" }).size)
        assertEquals(11, Releases.streams(withUrls { "$redirect$it&ts=1&t=a" }).size)
        assertTrue(Releases.streams(withUrls { "https://evil.example/s$it" }).isEmpty())
        assertTrue(Releases.streams(withUrls { "http://t4.bcbits.com/insecure$it" }).isEmpty())
    }

    @Test fun collectors() {
        val first = ok(Collectors.parseInitial(fixture("supporters-initial.json")))
        assertTrue(first.fans.isNotEmpty() && first.fans.all { it.fanId > 0 })
        assertTrue(ok(Collectors.parsePage(fixture("supporters-thumbs.json"))).fans.isNotEmpty())
    }

    @Test fun summary() {
        val s = ok(Summary.parse(fixture("collection-summary.json")))
        assertTrue(s.fanId > 0)
        assertTrue(s.owned.isNotEmpty())
        assertTrue(s.following.contains(2723L))
        assertTrue((s.owned + s.wished).all { it.matches(Regex("[at]\\d+")) })
    }

    @Test fun summaryLoggedOut() {
        assertEquals(Got.Fail(Failure.LoggedOut), Summary.parse("""{"error":true,"error_message":"not logged in"}"""))
    }

    @Test fun wishlistReplaysAChallengeOnceWithTheFreshCrumb() = runTest {
        val answers = json("collect-item.json")
        val sent = mutableListOf<Request>()
        val queue = ArrayDeque(listOf(answers["challenge"].toString(), answers["ok"].toString()))
        val call: Call = { r -> sent += r; Got.Ok(Reply(0, 200, "application/json", body = queue.removeFirst())) }
        assertEquals(Got.Ok(Unit), Wishlist.set(call, fanId = 1, itemType = "a", itemId = 2, bandId = 3, on = true))
        assertEquals(2, sent.size)
        assertEquals("collect_item_cb", sent[0].crumbFor)
        assertNull(sent[0].form!!["crumb"])
        assertEquals("c", sent[1].form!!["crumb"])
        assertEquals("/collect_item_cb", sent[1].path)
    }

    @Test fun aChallengeHandingBackTheSameCrumbIsNotReplayed() = runTest {
        var sent = 0
        val call: Call = { r -> sent++; Got.Ok(Reply(0, 200, "application/json", body = """{"error":"invalid_crumb","crumb":"${r.form?.get("crumb") ?: "x"}"}""")) }
        // First answer hands "x"; the replay with "x" answers "x" again: no third post, a failure.
        val r = Wishlist.set(call, fanId = 1, itemType = "a", itemId = 2, bandId = 3, on = true)
        assertTrue(r is Got.Fail)
        assertEquals(2, sent)
        val long = "c".repeat(401)
        var posts = 0
        val r2 = Wishlist.set({ posts++; Got.Ok(Reply(0, 200, "application/json", body = """{"error":"invalid_crumb","crumb":"$long"}""")) }, 1, "a", 2, 3, true)
        assertTrue(r2 is Got.Fail); assertEquals(1, posts)
    }

    @Test fun aSingleDigitDayStillParses() {
        assertTrue(bandcampSeconds("7 Sep 2026 18:07:39 GMT") > 0)
        assertEquals(bandcampSeconds("07 Sep 2026 18:07:39 GMT"), bandcampSeconds("7 Sep 2026 18:07:39 GMT"))
    }

    @Test fun wishlistRefusalIsAFailure() = runTest {
        val refused = json("collect-item.json")["refused"].toString()
        val call: Call = { Got.Ok(Reply(0, 200, "application/json", body = refused)) }
        val r = Wishlist.set(call, fanId = 1, itemType = "t", itemId = 2, bandId = 3, on = false)
        assertTrue(r is Got.Fail && r.failure is Failure.Http)
    }
}
