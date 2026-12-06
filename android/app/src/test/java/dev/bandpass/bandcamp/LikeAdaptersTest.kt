package dev.bandpass.bandcamp

import java.io.File
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Spec 020 slice B (AC-23, AC-24; BP-4): a shared or pasted Bandcamp link resolved through the search adapter by the
 * result's own address, and a thin seed's buyer list read one page deep. The fixture is the extension's
 * (src/host/__fixtures__/search-autocomplete.json), and the cases are src/host/search.test.ts's.
 */
class LikeAdaptersTest {
    private fun fixture(name: String) = javaClass.classLoader!!.getResource(name)!!.readText()
    private val fx = Json.parseToJsonElement(fixture("search-autocomplete.json")).jsonObject
    private fun hits(part: String) = (Search.parse(fx[part].toString()) as Got.Ok).value
    private fun reply(part: String) = Got.Ok(Reply(0, 200, "application/json", body = fx[part].toString()))

    @Test fun aResultKeepsItsOwnAddressAsHostAndPath() {
        val ok = hits("ok")
        assertEquals(Address("labelone.bandcamp.com", ""), ok.first { it.kind == Search.Kind.Label }.address)
        assertEquals(Address("artisttwo.bandcamp.com", "/album/album-one"), ok.first { it.id == 3000000001L }.address)                 // a bare path
        assertEquals(Address("music.artistthree.com", "/album/album-three"), ok.first { it.id == 3000000004L }.address)                // an absolute one, on the artist's own domain
        val live = hits("captured")
        assertEquals(Address("fourtet.bandcamp.com", "/album/parallel"), live.first { it.id == 3301158852L }.address)
        assertEquals(Address("xkalay.com", "/track/spiral-2-the-other-side"), live.first { it.id == 3915593408L }.address)
        assertTrue(live.all { it.address != null })
    }

    @Test fun onlyAReleaseAnArtistOrALabelAddressIsALink() {
        assertEquals(SeedLink("a", "fourtet.bandcamp.com", "/album/sixteen-oceans", "sixteen oceans"), Search.link("https://fourtet.bandcamp.com/album/sixteen-oceans"))
        assertEquals(SeedLink("t", "bicep.bandcamp.com", "/track/opal-four-tet-remix-2", "opal four tet remix 2"), Search.link(" https://Bicep.bandcamp.com/track/Opal-Four-Tet-Remix-2/ "))
        assertEquals(SeedLink("a", "fourtet.bandcamp.com", "/album/parallel", "parallel"), Search.link("https://fourtet.bandcamp.com/album/parallel?from=fanpub_fnb#t3"))
        assertEquals(SeedLink("b", "fourtet.bandcamp.com", "", "fourtet"), Search.link("https://fourtet.bandcamp.com/music"))
        assertEquals(SeedLink("b", "x-kalay.bandcamp.com", "", "x-kalay"), Search.link("http://x-kalay.bandcamp.com"))
        assertEquals(SeedLink("a", "music.artistthree.com", "/album/album-three", "album three"), Search.link("https://music.artistthree.com/album/album-three"))
        assertEquals(SeedLink("b", "music.artistthree.com", "", "artistthree"), Search.link("https://music.artistthree.com/"))
        for (no in listOf(
            "https://bandcamp.com/somefan", "https://bandcamp.com/somefan/feed", "https://bandcamp.com/search?q=burial", "https://www.bandcamp.com/",
            "https://fourtet.bandcamp.com/merch", "https://fourtet.bandcamp.com/album/a/b", "https://user:pw@fourtet.bandcamp.com/album/x", "https://fourtet.bandcamp.com:8443/album/x",
            "ftp://fourtet.bandcamp.com/album/x", "intent://fourtet.bandcamp.com/album/x", "fourtet.bandcamp.com/album/x", "sixteen oceans", "", "https://a.b.bandcamp.com/",
            "https://fourtet.bandcamp.com/album/" + "x".repeat(400),
        )) assertNull(no, Search.link(no))
    }

    /** S6's must-not: never a different release of the same name. */
    @Test fun aLinkIsAcceptedOnlyWhenAResultsOwnAddressEqualsItHostAndPath() {
        val live = hits("captured")
        fun match(url: String) = Search.match(Search.link(url)!!, live)?.id
        assertEquals(3301158852L, match("https://fourtet.bandcamp.com/album/parallel"))
        assertNull(match("https://fourtet.bandcamp.com/album/parallel-2"))                       // the same artist, another page
        assertNull(match("https://someoneelse.bandcamp.com/album/parallel"))                     // the same name on another artist's page
        assertNull(match("https://fourtet.bandcamp.com/track/parallel"))                         // a track's link is never an album's row
        assertEquals(3437273216L, match("https://fourtet.bandcamp.com/music"))
        assertNull(match("https://fourtet2.bandcamp.com"))
        // An artist on their own domain answers with it for their bandcamp subdomain (bug 2026-11-10); the path must still match,
        // and a path on another subdomain is not this release.
        assertEquals(3272020696L, match("https://x-kalay.bandcamp.com/album/spiral-2-the-other-side"))
        assertEquals(3915593408L, match("https://x-kalay.bandcamp.com/track/spiral-2-the-other-side"))
        assertEquals(1865430809L, Search.match(Search.link("https://x-kalay.bandcamp.com/music")!!, live + hits("ok"))?.bandId)
        assertNull(match("https://fourtet.bandcamp.com/track/spiral-2-the-other-side"))
        assertEquals(3000000004L, Search.match(Search.link("https://music.artistthree.com/album/album-three")!!, hits("ok"))?.id)
    }

    @Test fun sharedTextIsCutToTwoKilobytesAndOnlyItsLinkIsTaken() {
        assertEquals("/album/parallel", Search.shared("Parallel, by Four Tet\nhttps://fourtet.bandcamp.com/album/parallel?from=x.")?.path)
        assertEquals("/album/parallel", Search.shared("(https://fourtet.bandcamp.com/album/parallel)")?.path)
        assertEquals("b", Search.shared("listen: https://fourtet.bandcamp.com !")?.kind)
        // The first address that is one; a fan's page before it is passed over.
        assertEquals("/track/x", Search.shared("https://bandcamp.com/somefan https://a.bandcamp.com/track/x https://b.bandcamp.com/album/y")?.path)
        for (no in listOf("hello", "", "https://bandcamp.com/somefan", "see fourtet.bandcamp.com/album/parallel", "javascript:alert(1)")) assertNull(no, Search.shared(no))
        assertEquals("/album/b", Search.shared("x".repeat(2000) + " https://a.bandcamp.com/album/b")?.path)
        assertNull(Search.shared("x".repeat(2048) + " https://a.bandcamp.com/album/b"))             // past the cut: never read
    }

    @Test fun theLookupAsksAtMostThreeTimesWithNoFanAndStopsAtTheRow() = runTest {
        val sent = mutableListOf<Request>()
        var answers = listOf("captured")
        val call: Call = { r -> sent += r; reply(answers[minOf(sent.size - 1, answers.lastIndex)]) }
        fun asked() = sent.map { it.json!!["search_text"].toString().trim('"') to it.json!!["search_filter"].toString().trim('"') }
        val one = Search.lookup(call, Search.link("https://fourtet.bandcamp.com/album/sixteen-oceans")!!) as Got.Ok
        assertEquals(3104888983L, one.value?.id)
        assertEquals(listOf("sixteen oceans" to "a"), asked())
        assertEquals("null", sent.single().json!!["fan_id"].toString())                         // a lookup does not join the person's search profile
        assertEquals("/api/bcsearch_public_api/1/autocomplete_elastic", sent.single().path); assertEquals("POST", sent.single().method)
        // A common slug: once more with the artist's words, then the artist's words alone (bugs 2026-11-10, 2026-11-17).
        sent.clear(); answers = listOf("empty", "empty", "widened")
        val hit = (Search.lookup(call, Search.link("https://pi-pi-pi.bandcamp.com/track/meadow")!!) as Got.Ok).value!!
        assertEquals(listOf("meadow" to "t", "meadow pi pi pi" to "t", "pi pi pi" to "t"), asked())
        assertEquals(2967876637L, hit.albumId)                                                   // the track's album is what is asked by
        sent.clear(); answers = listOf("empty")
        assertEquals(Got.Ok(null), Search.lookup(call, Search.link("https://nobody.bandcamp.com/album/nothing")!!)); assertEquals(3, sent.size)
        sent.clear()
        assertEquals(Got.Ok(null), Search.lookup(call, Search.link("https://nobody.bandcamp.com/music")!!)); assertEquals(1, sent.size)   // an artist: their name is the only text
        sent.clear(); answers = listOf("moved")
        assertEquals(Got.Fail(Failure.Shape), Search.lookup(call, Search.link("https://a.bandcamp.com/album/b")!!)); assertEquals(1, sent.size)
        sent.clear()
        val paused: Call = { r -> sent += r; Got.Fail(Failure.Paused(5)) }
        assertEquals(Got.Fail(Failure.Paused(5)), Search.lookup(paused, Search.link("https://a.bandcamp.com/album/b")!!)); assertEquals(1, sent.size)
    }

    @Test fun aThinSeedsBuyerListIsOnePageAndTheSlowOrdersIsStillTwo() = runTest {
        val sent = mutableListOf<Request>()
        val call: Call = { r -> sent += r; Got.Ok(Reply(0, 200, "application/json", body = fixture(if (r.path.endsWith("/initial")) "supporters-initial.json" else "supporters-thumbs.json"))) }
        val first = (Collectors.parseInitial(fixture("supporters-initial.json")) as Got.Ok).value
        assertTrue("the fixture's first page says there is more", first.more && first.token != null)
        val one = (Collectors.fetch(call, "a", 5, pages = 1) as Got.Ok).value
        assertEquals(listOf("/api/tralbumcollectors/2/initial"), sent.map { it.path })
        assertEquals(first.fans.map { it.fanId }.distinct(), one.fanIds); assertFalse(one.complete)
        sent.clear(); Collectors.fetch(call, "a", 5)
        assertEquals(2, sent.size)
    }

    /** AC-23: shared text, and (amended 2026-12-05) one View filter for *.bandcamp.com's release and artist pages, unverified. */
    @Test fun theManifestTakesSharedTextAndBandcampsOwnLinksOnly() {
        val xml = File("src/main/AndroidManifest.xml").readText()
        val main = Regex("<activity android:name=\"\\.MainActivity\"[\\s\\S]*?</activity>").find(xml)!!.value
        val filters = Regex("<intent-filter[\\s\\S]*?</intent-filter>").findAll(main).map { it.value }.toList()
        val send = filters.single { "android.intent.action.SEND\"" in it }
        assertTrue("android.intent.category.DEFAULT" in send); assertTrue("android:mimeType=\"text/plain\"" in send)
        assertFalse("android:scheme" in send); assertFalse("android:host" in send)
        val view = filters.single { "android.intent.action.VIEW\"" in it }
        assertEquals(listOf("*.bandcamp.com"), Regex("android:host=\"([^\"]*)\"").findAll(xml).map { it.groupValues[1] }.toList())
        assertTrue("android.intent.category.BROWSABLE" in view); assertFalse("autoVerify" in xml); assertFalse("android:pathPattern" in view)
        assertEquals(listOf("/album/", "/track/"), Regex("android:pathPrefix=\"([^\"]*)\"").findAll(view).map { it.groupValues[1] }.toList())
        assertFalse("SEND_MULTIPLE" in xml)
    }
}
