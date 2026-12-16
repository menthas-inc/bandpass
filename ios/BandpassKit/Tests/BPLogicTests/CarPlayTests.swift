import Foundation
import Testing
import BPModel
@testable import BPLogic

/// CarPlayTest.kt: what a play request from a controller turns into (AC-3, AC-31; code review, slice C).
@Suite struct CarPlayTests {
    let ref = TrackRef(bandId: 7, type: "a", tralbumId: 100, trackId: 5, title: "Open", artist: "Tirzah")
    func search(_ q: String) -> CarNode { CarNode(id: "", searchQuery: q) }
    var treePress: CarNode { CarNode(id: "\(ref.uri)?in=owned") }
    var fromTheApp: CarNode { CarNode.of(ref) }

    @Test func aLapsedSessionRefusesEveryNewPlay() {
        #expect(CarPlay.decide(lapsed: true, mayBrowse: true, [fromTheApp]) == .refuse)
        #expect(CarPlay.decide(lapsed: true, mayBrowse: true, [search("four tet")]) == .refuse)
    }

    @Test func aVoiceAskSearchesAndAnEmptyOneResumes() {
        #expect(CarPlay.decide(lapsed: false, mayBrowse: true, [search("four tet")]) == .search("four tet"))
        #expect(CarPlay.decide(lapsed: false, mayBrowse: true, [search("")]) == .resume)
        #expect(CarPlay.decide(lapsed: false, mayBrowse: true, [search("  ")]) == .resume)
    }

    @Test func aPressInTheTreeExpandsAndTheAppsOwnItemsPlayAsGiven() {
        #expect(CarPlay.decide(lapsed: false, mayBrowse: true, [treePress]) == .expand(treePress.id))
        #expect(CarPlay.decide(lapsed: false, mayBrowse: true, [fromTheApp]) == .asGiven)
        #expect(CarPlay.decide(lapsed: false, mayBrowse: true, [fromTheApp, treePress]) == .asGiven)
        // A titled item from the tree is still one of ours to play as given.
        var titled = treePress; titled.title = "x"
        #expect(CarPlay.decide(lapsed: false, mayBrowse: true, [titled]) == .asGiven)
    }

    @Test func aControllerThatMayNotBrowseNeverMakesUsSearchOrRead() {
        // A trusted third party must not drive Bandcamp calls on the person's session (host-page review).
        #expect(CarPlay.decide(lapsed: false, mayBrowse: false, [search("four tet")]) == .asGiven)
        #expect(CarPlay.decide(lapsed: false, mayBrowse: false, [treePress]) == .asGiven)
    }

    /// NowPlaying's slot names (LOCK-03): "Add to <name>" or "In <name>", at most three, by a numbered command.
    @Test func aPlaylistSlotNamesItselfByWhetherItHoldsTheTrack() {
        #expect(NowPlaying.slotName(NowPlayingSlot(id: "p", name: "Road trip", holds: false)) == "Add to Road trip")
        #expect(NowPlaying.slotName(NowPlayingSlot(id: "p", name: "Road trip", holds: true)) == "In Road trip")
        #expect([NowPlaying.slotOf("dev.bandpass.PLAYLIST_0"), NowPlaying.slotOf("dev.bandpass.PLAYLIST_2"), NowPlaying.slotOf("dev.bandpass.PLAYLIST_3"), NowPlaying.slotOf("dev.bandpass.HEART"), NowPlaying.slotOf("PLAYLIST_1")] == [0, 2, nil, nil, nil])
        #expect(NowPlaying.visible((0..<5).map { NowPlayingSlot(id: "\($0)", name: "n\($0)", holds: false) }).count == 3)
    }
}
