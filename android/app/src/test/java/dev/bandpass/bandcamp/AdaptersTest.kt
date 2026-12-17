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
        // The stories' own fans, named for Who bought (018 B3): name and photo only.
        assertTrue(page.fans.isNotEmpty() && page.fans.values.all { it.name == "Fan Name" })
        assertTrue(page.stories.filter { it.fanId > 0 }.all { it.fanId in page.fans })
    }

    @Test fun feedShapeChangeIsShape() {
        val moved = JsonObject(json("feed-updates.json") - "stories").toString()
        assertEquals(Got.Fail(Failure.Shape), Feed.parse(moved))
    }

    @Test fun releaseProjectionHasNoUrl() {
        val r = ok(Releases.parse(fixture("tralbum-details.json")))
        assertEquals("a429290614", r.key)
        assertEquals(11, r.tracks.size)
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

    /** 021: the band of each owned or wished item, for New to me. A key the summary gives no band for has none, and still counts as owned. */
    @Test fun summaryBands() {
        assertEquals(646263048L, ok(Summary.parse(fixture("collection-summary.json"))).bands["t828154290"])
        val s = ok(Summary.parse("""{"fan_id":3,"collection_summary":{"tralbum_lookup":{"a1":{"item_type":"a","item_id":1,"band_id":7,"purchased":"x"},"a2":{"item_type":"a","item_id":2,"band_id":null,"purchased":"x"},"a3":{"item_type":"a","item_id":3}}}}"""))
        assertEquals(mapOf("a1" to 7L), s.bands)
        assertEquals(setOf("a1", "a2"), s.owned); assertEquals(setOf("a3"), s.wished)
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

    // ---- Slice B (018 B2) ----

    @Test fun ownedAndWishlistPagesKeepOnlyWhatMayShowAndPageFromTheLastItemsOwnToken() {
        val page = ok(Collections.parse(json("fan-collection-100.json")["ok"].toString()))
        // Private and hidden are kept with their flag (the person, 2026-12-05); subscriber-only is dropped; the hostile row keeps catalogue fields only.
        assertEquals(9, page.items.size)
        assertEquals(1, page.dropped)
        assertEquals(listOf("a9999999901", "a9999999902"), page.items.filter { it.hidden }.map { it.key })
        assertTrue(page.more)
        // Bandcamp's last_token points at the twentieth item; the next page starts from the last row's own (013).
        assertEquals("1758999991:9999999904:a::", page.next)
        val first = page.items.first()
        assertEquals("a81363616", first.key)
        assertEquals(11, first.trackCount)
        assertEquals(57, first.supporters)
        assertEquals(20.0, first.price!!, 0.0)
        assertEquals("EUR", first.currency)
        assertTrue(first.added > 0 && first.purchasable && !first.preorder)
        assertEquals("t", page.items[4].type)
    }

    /** A token starts with the purchase second, so an owned row's date is `purchased`; the fixture's hand-added rows have `added` 28 Sep and `purchased` 16 Sep. */
    @Test fun anItemsDateIsWhenItWasPurchasedElseWhenItWasAdded() {
        val page = ok(Collections.parse(json("fan-collection-100.json")["ok"].toString()))
        assertEquals(1789516800L, page.items.first { it.key == "a9999999901" }.added)
        assertEquals(1790553600L, page.items.first { it.key == "a81363616" }.added)           // purchased and added agree
        val wish = """{"items":[{"tralbum_id":5,"tralbum_type":"a","band_id":1,"added":"28 Sep 2026 00:00:00 GMT"}],"more_available":false}"""
        assertEquals(1790553600L, ok(Collections.parse(wish)).items.single().added)           // a wishlist row has no purchase
    }

    @Test fun aCollectionErrorEnvelopeIsEmptyAndAMovedShapeIsShape() {
        // The two shapes of the shared fixture fan-collection-items.json, which left with the web's collection pass (027 slice 0).
        // A 200 with {"error":true} is what a lapsed session answers: never an empty list (host-page review, slice B).
        assertEquals(Got.Fail(Failure.LoggedOut), Collections.parse("""{"error":true,"error_message":"fan not found"}"""))
        assertEquals(Got.Fail(Failure.Shape), Collections.parse("""{"items":"nope"}"""))
    }

    @Test fun aPrivateItemIsKeptFlaggedAndAMoreWithNoCursorIsShape() {
        val priv = """{"items":[{"tralbum_id":1,"tralbum_type":"a","band_id":7,"is_private":true,"token":"1700000000:1:a::"}],"more_available":true,"last_token":null}"""
        val page = ok(Collections.parse(priv))
        assertTrue(page.more && page.items.single().hidden && page.next == "1700000000:1:a::")
        val lost = """{"items":[{"tralbum_id":1,"tralbum_type":"a","band_id":7,"is_private":false,"token":"opaque"}],"more_available":true,"last_token":"opaque"}"""
        assertEquals(Got.Fail(Failure.Shape), Collections.parse(lost))
        assertEquals(Got.Fail(Failure.Shape), Following.parse("""{"followeers":[{"band_id":1,"token":"x y"}],"more_available":true,"last_token":"x y"}"""))
    }

    @Test fun aCollectionReadAsksAHundredFromTheClockThenFromTheCursor() = runTest {
        val sent = mutableListOf<Request>()
        val call: Call = { r -> sent += r; Got.Ok(Reply(0, 200, "application/json", body = json("fan-collection-100.json")["ok"].toString())) }
        Collections.fetch(call, Collections.Kind.Wishlist, fanId = 7, cursor = null, nowMs = 1_790_000_000_000)
        Collections.fetch(call, Collections.Kind.Owned, fanId = 7, cursor = "1758999991:9999999904:a::", nowMs = 0)
        assertEquals("/api/fancollection/1/wishlist_items", sent[0].path)
        assertEquals("/api/fancollection/1/collection_items", sent[1].path)
        assertEquals("1790000000::a::", sent[0].json!!["older_than_token"]!!.toString().trim('"'))
        assertEquals("100", sent[0].json!!["count"].toString())
        assertEquals("1758999991:9999999904:a::", sent[1].json!!["older_than_token"]!!.toString().trim('"'))
    }

    @Test fun followingKeepsBandsWithAnIdAndPagesUntilNoMore() {
        val fx = json("following-bands.json")
        val page = ok(Following.parse(fx["ok"].toString()))
        assertEquals(listOf(1000000001L, 1000000002L, 1000000003L), page.bands.map { it.bandId })
        assertEquals("Artist One", page.bands[0].name)
        assertEquals(41000001L, page.bands[0].imageId)
        assertEquals(bandcampSeconds("05 Sep 2026 23:20:25 GMT"), page.bands[0].followedAt)
        assertEquals(0L, page.bands[2].followedAt) // an unparsed date sorts last, never fails the page
        assertEquals("", page.bands[2].name)
        assertTrue(page.more)
        // The last row's own token, not last_token (013's rule on the same endpoint family).
        assertEquals("1700000000:1000000003", page.next)
        val last = ok(Following.parse(fx["last"].toString()))
        assertTrue(!last.more && last.bands.isEmpty())
        assertEquals(Got.Fail(Failure.Shape), Following.parse(fx["moved"].toString()))
    }

    // ---- B1: the live captures of 2026-11-03, logged in through the engine, scrubbed ----

    @Test fun aLiveFollowListPagesFromItsLastRowsOwnTokenWithNoOverlap() {
        val fx = json("following-bands.json")
        val first = ok(Following.parse(fx["captured"].toString()))
        assertTrue(first.more)
        assertTrue(first.bands.all { it.bandId > 0 && it.name.isNotEmpty() && it.followedAt > 0 })
        // The live answer at count 100: last_token is the last row's own token, and the next page asked with it starts after it.
        assertEquals(fx["captured"]!!.jsonObject["last_token"]!!.toString().trim('"'), first.next)
        val second = ok(Following.parse(fx["capturedNext"].toString()))
        assertTrue(second.bands.none { b -> first.bands.any { it.bandId == b.bandId } })
    }

    // The person, 2026-11-03: what kind of thing each row is.
    // A track's own details may name its album only on the track row.
    @Test fun aTrackKnowsItsAlbumFromItsOwnRow() {
        assertEquals(9L, ok(Releases.parse("""{"id":5,"type":"t","tracks":[{"track_id":5,"album_id":9}]}""")).albumId)
        assertEquals(0L, ok(Releases.parse("""{"id":5,"type":"t","tracks":[{"track_id":5}]}""")).albumId)
        assertEquals(9L, ok(Releases.parse("""{"id":9,"type":"a","tracks":[{"track_id":5}]}""")).albumId)
    }

    @Test fun aReleasesPagesAreHttpsOnly() {
        val body = """{"id":9,"type":"a","bandcamp_url":"https://artist.bandcamp.com/album/x","tracks":[{"track_id":1,"track_url":"https://artist.bandcamp.com/track/y"},{"track_id":2,"track_url":"javascript:alert(1)"}]}"""
        assertEquals(Pages("https://artist.bandcamp.com/album/x", mapOf(1L to "https://artist.bandcamp.com/track/y")), Releases.pages(body))
    }

    @Test fun aCollectionItemNamesItsKind() {
        fun item(id: Int, type: String, extra: String) = """{"tralbum_id":$id,"tralbum_type":"$type","band_id":7,"is_private":false,"token":"1700000000:$id:a::"$extra}"""
        val body = """{"items":[${item(1, "a", "")},${item(2, "t", "")},${item(3, "a", ""","is_subscription_item":true""")},${item(4, "a", ""","item_type":"package"""")}],"more_available":false}"""
        assertEquals(listOf("Album", "Track", "Subscription", "Package"), ok(Collections.parse(body)).items.map { it.kind })
    }

    @Test fun aLiveWishlistPageParsesAndEndsAtItsLastRow() {
        val page = ok(Collections.parse(json("wishlist-items.json")["captured"].toString()))
        assertTrue(page.items.isNotEmpty())
        assertTrue(page.items.all { it.id > 0 && it.bandId > 0 && it.title.isNotEmpty() && (it.type == "a" || it.type == "t") })
        assertEquals(false, page.more)
    }

    @Test fun aLiveSearchKeepsArtistsAlbumsAndTracks() {
        val hits = ok(Search.parse(json("search-autocomplete.json")["captured"].toString()))
        assertEquals(setOf(Search.Kind.Artist, Search.Kind.Album, Search.Kind.Track), hits.map { it.kind }.toSet())
        assertTrue(hits.all { it.bandId > 0 && it.name.isNotEmpty() })
        assertTrue(hits.filter { it.kind == Search.Kind.Track }.all { it.albumId > 0 })
    }

    @Test fun anArtistsDiscographyIsNewestFirstWithItsLocationAndPhoto() {
        val b = ok(Bands.parse(fixture("band-details.json"), bandId = 1349082205))
        assertEquals(Bands.Kind.Artist, b.kind)
        assertTrue(b.roster.isEmpty())
        val dated = b.releases.map { it.releasedAt }.filter { it > 0 }
        assertEquals(dated.sortedDescending(), dated)
        assertTrue(b.releases.none { it.type != "a" && it.type != "t" }) // merch dropped
        assertEquals(0L, b.releases.last().releasedAt) // undated last
        assertTrue(b.releases.all { it.bandId > 0 })
    }

    @Test fun aLabelHasItsRosterAndEachEntryKeepsItsArtistsBand() {
        val b = ok(Bands.parse(fixture("band-details-label.json"), bandId = 1096119241))
        assertEquals(Bands.Kind.Label, b.kind)
        assertEquals(3, b.roster.size)
        assertEquals(378956343L, b.releases.first().bandId)
        assertEquals(25, b.releases.size) // the whole discography, not the extension's last twenty
    }

    @Test fun anUnknownBandIsGoneAndAnotherBandsAnswerIsShape() {
        assertEquals(Got.Fail(Failure.Http(404)), Bands.parse(fixture("band-details-404.json"), bandId = 1))
        assertEquals(Got.Fail(Failure.Shape), Bands.parse(fixture("band-details.json"), bandId = 1))
    }

    @Test fun searchKeepsBandsLabelsAlbumsAndTracksAndDropsFans() {
        val fx = json("search-autocomplete.json")
        val hits = ok(Search.parse(fx["ok"].toString()))
        assertEquals(listOf(Search.Kind.Label, Search.Kind.Artist, Search.Kind.Album, Search.Kind.Track, Search.Kind.Track, Search.Kind.Album), hits.map { it.kind }) // the last album came with 019's fixture (f6239cf)
        assertEquals(2000000001L, hits[0].bandId) // a band hit's id is its band id
        assertEquals(51000001L, hits[0].imageId)
        assertEquals(2000000002L, hits[2].bandId)
        assertEquals(4000000001L, hits[3].artId)
        assertEquals(3000000001L, hits[3].albumId)
        assertEquals(0L, hits[4].albumId)
        assertTrue(ok(Search.parse(fx["empty"].toString())).isEmpty())
        assertEquals(Got.Fail(Failure.Shape), Search.parse(fx["moved"].toString()))
    }

    @Test fun searchSendsTheFilterAndTheFanAndAtMostFifty() = runTest {
        val sent = mutableListOf<Request>()
        val call: Call = { r -> sent += r; Got.Ok(Reply(0, 200, "application/json", body = json("search-autocomplete.json")["ok"].toString())) }
        Search.fetch(call, "four tet", Search.Filter.Labels, fanId = 9)
        val body = sent.single().json!!
        assertEquals("/api/bcsearch_public_api/1/autocomplete_elastic", sent.single().path)
        assertEquals("POST", sent.single().method)
        assertEquals("\"four tet\"", body["search_text"].toString())
        assertEquals("\"b\"", body["search_filter"].toString()) // labels are bands marked is_label, filtered on our side
        assertEquals("9", body["fan_id"].toString())
        assertEquals("false", body["full_page"].toString())
        val labels = ok(Search.fetch(call, "x", Search.Filter.Labels, 9))
        assertTrue(labels.all { it.kind == Search.Kind.Label })
    }
}
