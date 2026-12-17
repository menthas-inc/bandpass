import BPModel
import Foundation
import Testing
@testable import BPData

/// Spec 030 AC-5: the night's fans to follow are kept on the phone with the list, so they are there offline and after a restart.
struct FanPicksTests {
    let dir = tempDir()
    var file: URL { dir.appendingPathComponent("fans.json") }
    let two = [FanPick(fanId: 10, username: "ann-1", name: "Ann B", before: 12, perYear: 30, imageId: 3920, bought: 1248), FanPick(fanId: 14, username: "cy", name: "cy", before: 0, perYear: 0)]

    @Test func keptAcrossARestartAndAnEmptyListForgetsThem() async {
        #expect(await FanPicks(file: file).list == [])
        await FanPicks(file: file).replace(two)
        #expect(await FanPicks(file: file).list == two)
        let p = FanPicks(file: file); await p.replace([]); #expect(await p.list == []); #expect(await FanPicks(file: file).list == [])
    }

    @Test func aFileOfAnotherShapeIsNone() async throws {
        try "{not json".write(to: file, atomically: true, encoding: .utf8); #expect(await FanPicks(file: file).list == [])
        try #"[{"fanId":"x"}]"#.write(to: file, atomically: true, encoding: .utf8); #expect(await FanPicks(file: file).list == [])
    }
}

/// Spec 034 AC-1 and AC-5: what the phone keeps for Radio: how often each was started, and the server's answers.
struct RadioKeptTests {
    @Test func startsAreCountedMostFirstThenTheLastStarted() async {
        let db = memoryDb()
        for (id, at) in [(7, 1), (8, 2), (7, 3), (9, 4)] as [(Int64, Int64)] { await db.scenePlays.count(id, at) }
        #expect(await first(db.scenePlays.all()) == [ScenePlay(sceneId: 7, plays: 2, lastAt: 3), ScenePlay(sceneId: 9, plays: 1, lastAt: 4), ScenePlay(sceneId: 8, plays: 1, lastAt: 2)])
    }

    @Test func anAnswerIsKeptWholeUnderItsHeadAndForgotten() async throws {
        let dir = tempDir(), file = dir.appendingPathComponent("scenes.txt")
        let kept = KeptAnswer(file: file)
        #expect(await kept.read() == nil)
        await kept.keep("\"1-2-ab\"", "{\"a\":\n1}")
        let again = try #require(await KeptAnswer(file: file).read())
        #expect(again.head == "\"1-2-ab\"" && again.text == "{\"a\":\n1}")
        await kept.keep("", "x"); let bare = try #require(await kept.read()); #expect(bare.head == "" && bare.text == "x")
        try "no head".write(to: file, atomically: true, encoding: .utf8); #expect(await kept.read() == nil)   // another shape is none
        await kept.forget(); #expect(await kept.read() == nil); #expect(try FileManager.default.contentsOfDirectory(atPath: dir.path).isEmpty)
    }
}

/// AC-11: the chosen order, range and filters are remembered across launches.
struct SettingsTests {
    @Test func theSelectionIsRemembered() async throws {
        let file = tempDir().appendingPathComponent("settings.json")
        let chosen = Selection(order: .supporters, reversed: true, range: .week, notOwned: true, fansOff: [5, 6], otherOff: true)
        await Settings(file: file, box: PlainBox()).selection(chosen)
        #expect(await first(Settings(file: file, box: PlainBox()).selection()) == chosen)
    }

    // The person's call after S1 (2026-11-02): a week, not everything held.
    @Test func theFeedOpensOnTheLastSevenDaysIncludingASelectionSavedBeforeTheChange() throws {
        #expect(Selection().range == .week)
        // Slice B never wrote the default range, so a saved selection takes the new one.
        #expect(try JSONDecoder().decode(Selection.self, from: Data(#"{"order":"Supporters"}"#.utf8)).range == .week)
    }

    /// Not Android's, which has no test for it: what DATA-22 says is kept, and that the sealed token never rests as text.
    @Test func theSyncTokenRestsSealedAndBackgroundDefaultsOn() async throws {
        let file = tempDir().appendingPathComponent("settings.json")
        let s = Settings(file: file, box: PlainBox())
        #expect(await s.prefsNow() == Prefs(background: true, refreshedAt: 0))
        #expect(await s.syncStore.token() == nil)
        #expect(await s.syncStore.connect(token: "secret-token", state: SyncState(fanId: 9)))
        #expect(await s.syncStore.token() == "secret-token")
        #expect(await s.syncStore.state()?.fanId == 9)
        let text = try String(contentsOf: file, encoding: .utf8)
        #expect(!text.contains("secret-token"))
        #expect(await Settings(file: file, box: PlainBox()).syncStore.token() == "secret-token")
        await s.syncStore.clear()
        #expect(await s.syncStore.token() == nil)
        #expect(await s.syncStore.state() == nil)
        await s.syncStore.save(SyncState(fanId: 9))   // with no token there is nothing to keep a standing for
        #expect(await s.syncStore.state() == nil)
        #expect(!(try String(contentsOf: file, encoding: .utf8)).contains("syncState"))
        let refusing = Settings(box: RefusingBox())
        #expect(await refusing.syncStore.connect(token: "t", state: SyncState(fanId: 1)) == false)
        #expect(await refusing.syncStore.state() == nil)
    }

    @Test func aStreamStaysQuietWhenAWriteChangesNothingItShows() async {
        let s = Settings(box: PlainBox())
        let w = Watch(await s.prefs())
        #expect(await w.until(1))
        await s.set { _ in Prefs(background: true) }          // the default again
        await w.settle()
        #expect(w.log.count == 1)
        await s.refreshed(7)
        #expect(await w.until(2)); #expect(w.log.all.last == Prefs(background: true, refreshedAt: 7))
    }

    @Test func aValueIsAnStreamThatAnswersNowAndAgainWhenItChanges() async {
        let s = Settings(box: PlainBox())
        var it = await s.prefs().makeAsyncIterator()
        #expect(await it.next() == Prefs())
        await s.set { _ in Prefs(background: false) }
        #expect(await it.next() == Prefs(background: false))
        await s.refreshed(5)
        #expect(await it.next() == Prefs(background: false, refreshedAt: 5))
    }
}
struct RefusingBox: TokenBox {
    func seal(_ token: String) -> String? { nil }
    func open(_ sealed: String) -> String? { nil }
}

/// Spec 036 AC-8 (StartSettingsTest.kt): "Albums start on", one choice a list, kept across restarts and apart from the filters; one setting for the radios.
struct StartSettingsTests {
    let file = tempDir().appendingPathComponent("settings.json")
    func settings() -> Settings { Settings(file: file, box: PlainBox()) }

    @Test func eachListKeepsItsOwnChoiceAndStartsWhereItsDefaultIs() async {
        let before = await first(settings().starts())
        #expect(before[.like] == .fit); #expect(before[.forYou] == .taste); #expect(before[.artist] == .featured)
        await settings().start(.feed, .first); await settings().start(.like, .featured)
        let after = await first(settings().starts())                                          // a new Settings: across a restart
        #expect(after[.feed] == .first); #expect(after[.like] == .featured); #expect(after[.owned] == .featured); #expect(after[.forYou] == .taste)
        // The filters' own writes leave the choice alone.
        await settings().selection(Selection(unheardOnly: true)); await settings().recSelection(RecSelection())
        #expect(await first(settings().starts())[.feed] == .first)
        // A choice a list does not offer (Best fit on For you) reads as its default.
        await settings().start(.forYou, .fit); #expect(await first(settings().starts())[.forYou] == .taste)
    }

    /// "Never chosen" is told from "chose Featured"; both show Featured.
    @Test func aListNeverChosenOnIsToldFromOneThatChoseTheDefault() async {
        #expect(await first(settings().chosen()) == [])
        await settings().start(.artist, .featured)
        #expect(await first(settings().chosen()) == [.artist])
        #expect(await first(settings().starts())[.artist] == .featured); #expect(await first(settings().starts())[.fan] == .featured)
    }

    @Test func theRadiosHaveOneSettingAndItsDefaultIsDefault() async {
        #expect(await first(settings().radioStart()) == .default)
        await settings().radioStart(.close)
        #expect(await first(settings().radioStart()) == .close)
    }
}

/// Spec 038 AC-24: the switch and the id a device makes for itself.
struct DevicesSettingsTests {
    let file = tempDir().appendingPathComponent("settings.json")
    func settings() -> Settings { Settings(file: file, box: PlainBox()) }

    @Test func theSwitchDefaultsToTheBuildsAndIsKept() async {
        #expect(await first(settings().devices()) == Settings.devicesDefault)
        await settings().devices(!Settings.devicesDefault)
        #expect(await first(settings().devices()) == !Settings.devicesDefault)
    }

    @Test func theIdIsMadeOnceAndKeptAcrossRestarts() async {
        let id = await settings().deviceId()
        #expect(UUID(uuidString: id) != nil && id == id.lowercased())
        #expect(await settings().deviceId() == id)
        #expect(await Settings(box: PlainBox()).deviceId() != id)
    }
}
