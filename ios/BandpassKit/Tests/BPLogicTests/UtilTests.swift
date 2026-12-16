import Foundation
import Testing
import BPModel
@testable import BPLogic

/// The shared generators and the hash, against the JDK's own numbers, and the small state machines that have no Kotlin test of their own.
@Suite struct UtilTests {
    @Test func theJavaHashIsTheJdks() {
        #expect(javaHashCode("hello") == 99_162_322); #expect(javaHashCode("a12") == 94_786)
        #expect(javaHashCode("") == 0)
        #expect(javaHashCode("Polygonwanaland Polygonwanaland Polygonwanaland") == javaHashCode("Polygonwanaland Polygonwanaland Polygonwanaland"))
    }

    @Test func splitMixIsTheReferenceStream() {
        var g = SplitMix64(seed: 0)
        #expect([g.next(), g.next(), g.next()] == [0xE220_A839_7B1D_CDAF, 0x6E78_9E6A_A1B9_65F4, 0x06C4_5D18_8009_454F])
    }

    /// Values printed by `java.util.SplittableRandom` on JDK 21: the lists' Random order is the Android one.
    @Test func theListsRandomIsJavasSplittableRandom() {
        #expect(splittableFirstInt(0) == 821_115_357)
        #expect(splittableFirstInt(7 ^ Int64(javaHashCode("a12"))) == 712_773_687)
    }

    @Test func theCommaGroupingIsFixedWhateverTheLocale() {
        #expect([grouped(0), grouped(999), grouped(1_000), grouped(1_696), grouped(1_234_567), grouped(-12_345)] == ["0", "999", "1,000", "1,696", "1,234,567", "-12,345"])
    }

    @Test func theSyncLinesAreTheExtensionsWords() {
        let now: Int64 = 1_800_000_000_000
        #expect(SyncLines.statusLine(nil, waiting: 0, now: now) == "Not connected")
        #expect(SyncLines.statusLine(SyncState(fanId: 1, syncedAt: now - 5_000), waiting: 0, now: now) == "Synced just now")
        #expect(SyncLines.statusLine(SyncState(fanId: 1, syncedAt: now - 5 * 60_000), waiting: 0, now: now) == "Synced 5 min ago")
        #expect(SyncLines.statusLine(SyncState(fanId: 1, syncedAt: now - 3 * 3_600_000), waiting: 0, now: now) == "Synced 3 h ago")
        #expect(SyncLines.statusLine(SyncState(fanId: 1), waiting: 0, now: now) == "First sync running")
        #expect(SyncLines.statusLine(SyncState(fanId: 1, error: SyncState.unreachable), waiting: 2, now: now) == "2 changes waiting. Cannot reach the server.")
        #expect(SyncLines.statusLine(SyncState(fanId: 1, error: SyncState.unreachable), waiting: 1, now: now, online: false) == "1 change waiting. No connection.")
        #expect(SyncLines.listNote(0, kept: false, now: now) == nil); #expect(SyncLines.listNote(0, kept: true, now: now) == "The server did not answer")
        let utc = TimeZone(identifier: "UTC")!
        #expect(SyncLines.listNote(now - 4 * 86_400_000, kept: false, now: now, zone: utc) == "Last built 11 Jan")
        #expect(SyncLines.listNote(now - 86_400_000, kept: false, now: now, zone: utc) == nil)
    }

    @Test func aScenesChoiceKeepsItsPlacesAndEndsOnNoServer() {
        let mine = [MyScene(id: 1, name: "One", count: 3), MyScene(id: 2, name: "Two", count: 2)]
        let cuts = ["a1": 1, "a2": 1, "a3": 2]
        var c = ScenesChoice()
        var r = c.resolve(mine: mine, cuts: cuts, keys: ["a1", "a2", "a3"])
        #expect(r.on == SceneOn()); #expect(r.group?.rows.map(\.id) == ["s1", "s2"])
        c.press("s2")
        r = c.resolve(mine: mine, cuts: cuts, keys: ["a1", "a2", "a3"])
        #expect(r.on == SceneOn(cuts: cuts, on: ["s2"])); #expect(r.group?.rows.map(\.on) == [false, true])
        c.none(); #expect(c.on.isEmpty)
        c.took(TasteNote(line: Taste.notBuilt))
        #expect(c.resolve(mine: mine, cuts: cuts, keys: ["a1"]).group == nil)
        var fresh = ScenesChoice()
        #expect(fresh.resolve(mine: [], cuts: cuts, keys: ["a1"]).group == nil)
    }

    // ---- PLAY-30 ----
    func rel(_ id: Int64, tracks: Int = 2) -> Release {
        Release(key: "a\(id)", type: "a", id: id, albumId: id, bandId: 7, title: "R\(id)", artist: "A", label: "", artId: 1, bandImageId: 0, releaseDate: 0,
                tracks: (0..<tracks).map { ReleaseTrack(id: id * 10 + Int64($0), title: "T", duration: 1, num: $0 + 1, streamable: true) }, featuredTrackId: id * 10 + 1, streamingLimit: 0, price: nil, currency: nil, purchasable: true, preorder: false)
    }
    func band(_ id: Int64) -> BandRelease { BandRelease(key: "a\(id)", type: "a", id: id, title: "R\(id)", artist: "A", artId: 1, bandId: 7, releasedAt: id) }

    @Test func playAllStartsOnTheFirstReadableReleaseAndAppendsTheRestsLeads() async {
        let started = Box<([TrackRef], String, TrackRef?)?>(nil), appended = Box<[TrackRef]>([]), reads = Box<[Int64]>([])
        let out = await PlayAll.run((1...4).map(band), origin: Origins.band, read: { r in
            reads.update { $0.append(r.id) }
            return r.id == 1 ? .ok(rel(1, tracks: 0)) : r.id == 3 ? .fail(.shape) : .ok(rel(r.id))   // 1 has no track to play, 3 cannot be read
        }, start: { refs, key, lead in started.value = (refs, key, lead) }, append: { t in appended.update { $0.append(t) } })
        #expect(out == .started(key: "a2"))
        // 036 AC-5: the first release's own lead comes with it, for a start that plays on from the pick.
        #expect(started.value?.2?.trackId == 21 && started.value?.2?.lead == true)
        #expect(started.value?.0.map(\.trackId) == [20, 21]); #expect(started.value?.0.allSatisfy { $0.origin == "band" } == true)
        #expect(appended.value.map(\.trackId) == [41]); #expect(appended.value.allSatisfy { $0.lead && $0.origin == "band" })   // 3 is skipped
    }

    @Test func playAllStopsOnNoConnectionAndAPauseAndSaysWhy() async {
        for f in [Failure.network, .rateLimited, .paused(until: 9, why: .own)] {
            let reads = Box(0)
            let out = await PlayAll.run((1...5).map(band), origin: "band", read: { _ in reads.update { $0 += 1 }; return .fail(f) }, start: { _, _, _ in }, append: { _ in })
            #expect(out == .failed(f)); #expect(reads.value == 1)
        }
        let all = Box(0)
        #expect(await PlayAll.run((1...30).map(band), origin: "band", read: { _ in all.update { $0 += 1 }; return .fail(.shape) }, start: { _, _, _ in }, append: { _ in }) == .failed(.shape))
        #expect(all.value == PlayAll.limit)                                                  // at most twenty detail reads a press
    }
}
