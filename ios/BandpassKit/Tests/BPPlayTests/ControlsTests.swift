import Foundation
import Observation
import Testing
import BPModel
@testable import BPPlay

/// 038 B1: what the screens press and read, through the protocol a remote will also fill.
@Suite(.timeLimit(.minutes(1))) @MainActor struct ControlsTests {
    @Test func clearKeepsThePlayingTrackItsPlaceAndItsSound() async {
        let r = Rig()
        await r.start((1...5).map { ref(Int64($0), release: Int64($0)) }, at: 2)
        r.sounding()
        let loads = r.askedTracks.count
        let out: any PlayerControls = r.player
        out.clear()
        await r.idle()
        #expect(out.queue.map(\.trackId) == [3] && out.index == 0 && out.current?.trackId == 3)
        #expect(out.playing && out.wantsToPlay && r.engine.playRequested)
        #expect(r.askedTracks.count == loads)                  // the playing track is not asked again
    }

    @Test func addLandsBehindEarlierAdds() async {
        let r = Rig()
        await r.start([ref(1, release: 1), ref(2, release: 2)])
        let out: any PlayerControls = r.player
        out.add([ref(7, release: 7)]); out.add([ref(8, release: 8)])
        #expect(out.queue.map(\.trackId) == [1, 7, 8, 2])
        #expect(out.queue.map(\.queued) == [false, true, true, false])
    }

    @Test func theScreensRedrawOnAChangeReadThroughTheProtocol() async {
        let r = Rig()
        await r.start([ref(1)])
        let out: any PlayerControls = r.player
        let fired = Box(0)
        func watch(_ read: @escaping () -> Void) { withObservationTracking(read) { fired.value += 1 } }
        watch { _ = out.playing }
        r.sounding()
        #expect(fired.value == 1)
        watch { _ = out.progress.seconds }
        r.player.seek(to: 12)
        #expect(fired.value == 2)
    }
}
