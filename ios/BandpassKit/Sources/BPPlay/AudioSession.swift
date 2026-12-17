import Foundation
#if os(iOS)
import AVFAudio

/// The system's audio session: category playback with the long-form route policy, taken when a play starts and never at launch, so opening the app does not stop another app's music.
@MainActor public final class SystemAudioSession: AudioSessionPort {
    private var notes: [NSObjectProtocol] = []
    public init() {}

    public func activate() {
        let s = AVAudioSession.sharedInstance()
        try? s.setCategory(.playback, mode: .default, policy: .longFormAudio)
        try? s.setActive(true)
    }

    /// A call pauses (and plays again only when the system says so), unplugged headphones pause, a media services reset rebuilds the engine.
    public func observe(_ player: Player) {
        let nc = NotificationCenter.default, session = AVAudioSession.sharedInstance()
        notes.append(nc.addObserver(forName: AVAudioSession.interruptionNotification, object: session, queue: .main) { n in
            let type = (n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt).flatMap(AVAudioSession.InterruptionType.init)
            let options = AVAudioSession.InterruptionOptions(rawValue: n.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0)
            MainActor.assumeIsolated { player.interruption(began: type == .began, shouldResume: options.contains(.shouldResume)) }
        })
        notes.append(nc.addObserver(forName: AVAudioSession.routeChangeNotification, object: session, queue: .main) { n in
            let why = (n.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt).flatMap(AVAudioSession.RouteChangeReason.init)
            if why == .oldDeviceUnavailable { MainActor.assumeIsolated { player.routeLost() } }
        })
        notes.append(nc.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: session, queue: .main) { _ in
            MainActor.assumeIsolated { player.mediaServicesReset() }
        })
    }
}
#else
import AppKit

/// The Mac has no audio session to take: a play only plays. Going to sleep pauses, and waking plays nothing (039 AC-12).
@MainActor public final class SystemAudioSession: AudioSessionPort {
    private var notes: [NSObjectProtocol] = []
    private let center: NotificationCenter
    public init(center: NotificationCenter = NSWorkspace.shared.notificationCenter) { self.center = center }
    public func activate() {}
    public func observe(_ player: Player) {
        notes.append(center.addObserver(forName: NSWorkspace.willSleepNotification, object: nil, queue: .main) { _ in MainActor.assumeIsolated { player.routeLost() } })
    }
}
#endif
