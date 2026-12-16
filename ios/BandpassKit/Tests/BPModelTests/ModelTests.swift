import Foundation
import Testing
import BPModel

// Ported from android/app/src/test: QueueStoreTest, MediaItemsTest, AdaptersTest (bandcampSeconds), plus the lenient JSON rule (impl-spec 4).

@Suite struct TrackRefTests {
    /// Spec 036 (MediaItemsTest): a pick and its word ride in the uri, and a bare ref is the old uri.
    @Test func aPickAndItsWordRideInTheUriAndAnOldSavedQueueDecodes() throws {
        var r = TrackRef(bandId: 7, type: "a", tralbumId: 3, trackId: 6, lead: true)
        #expect(r.uri == "bandpass://track/7/a/3/6")
        r.pick = 9; r.how = "fit"
        #expect(r.uri == "bandpass://track/7/a/3/6?pick=9&how=fit"); #expect(TrackRef.parse(r.uri)?.pick == 9); #expect(TrackRef.parse(r.uri)?.how == "fit")
        r.pick = TrackRef.first; r.how = "first"
        #expect(TrackRef.parse(r.uri)?.pick == TrackRef.first)
        #expect(TrackRef.parse("bandpass://track/7/a/3/6?pick=-5&how=fit")?.pick == 0)       // not a track
        #expect(TrackRef.parse("bandpass://track/7/a/3/6?pick=9&how=luck")?.how == "")       // not one of the words
        // A saved queue from before has neither key; it reads as no pick.
        let old = Data(#"{"bandId":7,"type":"a","tralbumId":3,"trackId":6}"#.utf8)
        let d = try JSONDecoder().decode(TrackRef.self, from: old)
        #expect(d.pick == 0 && d.how == "")
        #expect(try JSONDecoder().decode(TrackRef.self, from: JSONEncoder().encode(r)) == r)
    }

    @Test func uriRoundTripsAndOnlyOursParse() {
        let r = TrackRef(bandId: 7, type: "a", tralbumId: 3, trackId: 5)
        #expect(r.uri == "bandpass://track/7/a/3/5")
        #expect(TrackRef.parse(r.uri) == r)
        #expect(TrackRef.parse("https://example.org/x.mp3") == nil)
        #expect(TrackRef.parse("bandpass://track/7/x/3/5") == nil)
        #expect(TrackRef.parse("bandpass://track/7/a/3") == nil)
        #expect(TrackRef.parse("bandpass://track/7/a/3/q") == nil)
        #expect(TrackRef.parse("bandpass://other/7/a/3/5") == nil)
    }

    @Test func releaseKeyArtUrlAndRadio() {
        let r = TrackRef(bandId: 7, type: "t", tralbumId: 3, trackId: 5, scene: 0, sceneName: "UK bass")
        #expect(r.releaseKey == "t3")
        #expect(TrackRef.artUrl(9) == "https://f4.bcbits.com/img/a9_10.jpg")
        #expect(TrackRef.artUrl(9, size: 5) == "https://f4.bcbits.com/img/a9_5.jpg")
        #expect(TrackRef.artUrl(0) == nil)
        var q = r; q.queued = true
        var none = r; none.scene = -1
        #expect([r.radio, q.radio, none.radio] == [0, nil, nil])
    }

    @Test func savedQueueRoundTripsAndAnOlderOneStillReads() {
        let q = SavedQueue(source: "Your feed", items: [TrackRef(bandId: 7, type: "a", tralbumId: 3, trackId: 5, title: "One", artist: "Band", artId: 9),
                                                         TrackRef(bandId: 8, type: "t", tralbumId: 6, trackId: 6, title: "Two", artist: "Other", artId: 10)], index: 1, positionMs: 42_000)
        #expect(SavedQueue.decode(q.encode()) == q)
        #expect(!q.encode().contains("http"))
        let old = SavedQueue.decode(#"{"source":"Playing from your feed","items":[{"bandId":7,"type":"a","tralbumId":3,"trackId":5}],"index":0,"positionMs":0}"#)
        #expect(old?.items.first?.origin == "")
        #expect(old?.items.first?.scene == -1)
        var withOrigin = q; withOrigin.items = q.items.map { var r = $0; r.origin = Origins.forYou; return r }
        #expect(SavedQueue.decode(withOrigin.encode())?.items.first?.origin == Origins.forYou)
        #expect(SavedQueue.decode("not json") == nil)
    }
}

@Suite struct BandcampHelpersTests {
    @Test func aSingleDigitDayStillParses() {
        #expect(bandcampSeconds("7 Sep 2026 18:07:39 GMT") == 1_788_804_459)
        #expect(bandcampSeconds("07 Sep 2026 18:07:39 GMT") == bandcampSeconds("7 Sep 2026 18:07:39 GMT"))
        #expect(bandcampSeconds("05 Sep 2026 23:20:25 GMT") == 1_788_650_425)
    }
    @Test func anythingElseIsZero() {
        #expect(bandcampSeconds(nil) == 0)
        #expect(bandcampSeconds("") == 0)
        #expect(bandcampSeconds("yesterday") == 0)
        #expect(bandcampSeconds("07 Foo 2026 18:07:39 GMT") == 0)
    }
    @Test func keys() {
        #expect(itemKey("a", 12) == "a12")
        #expect(isItemKey("a12") && isItemKey("t1"))
        #expect(!isItemKey("a") && !isItemKey("x12") && !isItemKey("a1b") && !isItemKey("") && !isItemKey("a-1"))
    }
    @Test func gotBodyAndThen() {
        #expect(Got<Reply>.ok(Reply(id: 0, status: 200, body: "x")).body() == .ok("x"))
        #expect(Got<Reply>.ok(Reply(id: 0, status: 404)).body() == .fail(.http(status: 404)))
        #expect(Got<Reply>.fail(.network).body() == .fail(.network))
        #expect(Got<Int>.ok(2).then { Got<Int>.ok($0 * 2) } == .ok(4))
        #expect(Got<Int>.fail(.shape).then { Got<Int>.ok($0) } == .fail(.shape))
    }
}

@Suite struct LenientJSONTests {
    struct Row: Equatable, Sendable { var id: Int64; var name: String; var price: Double?; var n: Int }
    func row(_ body: String) -> Got<Row> {
        decode(body) { v in
            guard let id = v["id"]?.int64 else { return nil }
            return Row(id: id, name: v["name"]?.string ?? "", price: v["price"]?.double, n: v["n"]?.int ?? 0)
        }
    }
    @Test func unknownFieldsAreIgnoredAndWrongTypedOptionalsTakeTheirDefault() {
        #expect(row(#"{"id":3,"name":"x","extra":[1,2],"price":9,"n":4}"#) == .ok(Row(id: 3, name: "x", price: 9, n: 4)))
        #expect(row(#"{"id":3,"name":null,"price":"free","n":"4"}"#) == .ok(Row(id: 3, name: "", price: nil, n: 0)))
    }
    @Test func aMissingRequiredFieldOrNotJSONIsShape() {
        #expect(row(#"{"name":"x"}"#) == .fail(.shape))
        #expect(row(#"{"id":"3"}"#) == .fail(.shape))
        #expect(row("<html>challenge</html>") == .fail(.shape))
    }
    @Test func numbersKeepTheirKind() {
        let v = JSONValue(parsing: #"{"a":9007199254740993,"b":1.5,"c":true,"d":[1,null]}"#)!
        #expect(v["a"]?.int64 == 9_007_199_254_740_993)
        #expect(v["b"]?.int64 == nil && v["b"]?.double == 1.5)
        #expect(v["c"]?.bool == true && v["c"]?.int64 == nil)
        #expect(v["d"]?.array?[1].isNull == true)
    }
    @Test func requestJSONEncodesAsObject() throws {
        let r = Request("/x", method: "POST", json: ["fan_id": 1, "older_than_token": "5::a::", "count": 100])
        let back = try JSONDecoder().decode(Request.self, from: JSONEncoder().encode(r))
        #expect(back == r)
        #expect(r.json?.jsonString == #"{"count":100,"fan_id":1,"older_than_token":"5::a::"}"#)
    }
    @Test func persistedCodableTypesTolerateMissingAndWrongTypedFields() throws {
        let s = try JSONDecoder().decode(Selection.self, from: Data(#"{"order":"Gone","range":"Month","reversed":"yes","fansOff":[3]}"#.utf8))
        #expect(s == Selection(range: .month, fansOff: [3]))
        #expect(Selection().range == .week && FeedRange.all.seconds == 0)
        let sync = try JSONDecoder().decode(SyncState.self, from: Data(#"{"fanId":4,"heardSeq":"x"}"#.utf8))
        #expect(sync == SyncState(fanId: 4))
        #expect(throws: (any Error).self) { try JSONDecoder().decode(SyncState.self, from: Data("{}".utf8)) }
    }
}

@Suite struct SmallMembersTests {
    @Test func likeSeedWording() {
        let seed = LikeSeed.release(type: "t", id: 5, albumId: 9, title: "Song", artist: "Band", album: "Record")
        #expect(seed.seeds == [LikeSeed.SeedKey("a", 9)] && seed.heading == "Like Record by Band")
        #expect(seed.named(title: "R", artist: "B", what: "a").heading == "Like the album R by B")
        #expect(LikeSeed(title: "", artist: "", seeds: []).heading == "Like this")
    }
    @Test func recRowAndView() {
        let a = RecRow(rank: 0, albumId: 4, bandId: 1, title: "t", artist: "a", artId: 0, trackId: 7, reason: "", isNew: false)
        let t = RecRow(rank: 1, albumId: 0, bandId: 1, title: "t", artist: "a", artId: 0, trackId: 7, reason: "", isNew: false)
        #expect(a.key == "a4" && t.key == "t7" && a.drawable)
        let none = RecView(rows: [], total: 0, drawable: 0, counts: RecCounts(unheard: 0, newToMe: 0, newOnly: 0))
        #expect(none.empty == .noList)
    }
    @Test func storyLineText() {
        #expect(StoryLine(newRelease: false, avatars: [], supporters: 1, youFollow: 2).text == "1 supporter\n2 you follow")
        #expect(StoryLine(newRelease: true, avatars: [], supporters: 9, youFollow: 0).text == "New release")
    }
}

@Test func aNumberPastInt64IsNotAnId() {
    let v = JSONValue(parsing: "{\"big\":18446744073709551615,\"id\":9007199254740993}")
    #expect(v?["big"]?.int64 == nil && v?["id"]?.int64 == 9_007_199_254_740_993)
}
