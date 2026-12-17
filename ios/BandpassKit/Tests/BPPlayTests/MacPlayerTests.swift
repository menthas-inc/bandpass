import Foundation
import Testing
import BPModel
@testable import BPPlay
#if os(macOS)
import AppKit
#endif

/// 039: the Mac's volume and sleep.
@Suite(.timeLimit(.minutes(1))) @MainActor struct MacPlayerTests {
    @Test func theVolumeIsClampedAndSurvivesATrackChangeAndAReset() async {
        let r = Rig()
        r.player.volume = 0.4
        #expect(r.engine.volume == 0.4 && r.player.volume == 0.4)
        r.player.volume = 3; #expect(r.player.volume == 1 && r.engine.volume == 1)
        r.player.volume = -1; #expect(r.player.volume == 0)
        r.player.volume = 0.25
        await r.start([ref(1), ref(2)]); r.sounding()
        r.player.next(); await r.idle()
        #expect(r.engine.volume == 0.25)
        r.player.mediaServicesReset(); await r.idle()
        #expect(r.engines == 2 && r.engine.volume == 0.25 && r.player.volume == 0.25)
    }

    #if os(macOS)
    @Test func sleepPausesAndWakingPlaysNothing() async {
        let r = Rig(), center = NotificationCenter()
        let session = SystemAudioSession(center: center)
        session.observe(r.player)
        await r.start([ref(1), ref(2)]); r.sounding()
        center.post(name: NSWorkspace.willSleepNotification, object: nil)
        #expect(await until { !r.player.wantsToPlay })
        #expect(!r.engine.playRequested)
        center.post(name: NSWorkspace.didWakeNotification, object: nil)
        await r.idle()
        #expect(!r.player.wantsToPlay && !r.engine.playRequested)
    }
    #endif
}
