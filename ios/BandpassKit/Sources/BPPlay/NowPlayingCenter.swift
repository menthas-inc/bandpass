import Foundation
import MediaPlayer
import Observation
import BPModel
import BPLogic
#if canImport(UIKit)
import UIKit
#else
import AppKit
#endif

/// What the lock screen's controls call.
public struct RemoteHandlers {
    public var play: () -> Void, pause: () -> Void, toggle: () -> Void, next: () -> Void, previous: () -> Void
    public var seek: (Double) -> Void
    public init(play: @escaping () -> Void, pause: @escaping () -> Void, toggle: @escaping () -> Void, next: @escaping () -> Void, previous: @escaping () -> Void, seek: @escaping (Double) -> Void) {
        self.play = play; self.pause = pause; self.toggle = toggle; self.next = next; self.previous = previous; self.seek = seek
    }
}

/// MPNowPlayingInfoCenter and MPRemoteCommandCenter behind a port, so the tests read what the lock screen would show.
public protocol NowPlayingSink: AnyObject {
    func publish(_ info: [String: Any]?, playing: Bool)
    func install(_ handlers: RemoteHandlers)
    /// Whether the system's controls act on this app at all (039 AC-50).
    func enable(_ on: Bool)
}

/// Title, artist, album, cover, length, place and rate on the lock screen, kept right on every play, pause, seek and stall.
/// The lock screen is Apple's own player alone: only play, pause, toggle, next, previous and seek are on.
public final class NowPlayingCenter {
    private let player: Player
    private let sink: any NowPlayingSink
    private let loadArt: @Sendable (URL) async -> Data?
    private var artFor: Int64?
    public var on = true { didSet { if on != oldValue { sink.enable(on); refresh() } } }
    private var art: Data?

    public init(player: Player, sink: any NowPlayingSink, artwork: @escaping @Sendable (URL) async -> Data?) {
        self.player = player; self.sink = sink; self.loadArt = artwork
        sink.install(RemoteHandlers(play: { player.play() }, pause: { player.pause() }, toggle: { player.toggle() }, next: { player.next() }, previous: { player.previous() },
                                    seek: { player.seek(to: $0) }))
        player.onChange { [weak self] in self?.refresh() }
        refresh()
    }

    private func refresh() {
        guard on, let ref = player.current else { artFor = nil; art = nil; sink.publish(nil, playing: false); return }
        if artFor != ref.trackId {
            artFor = ref.trackId; art = nil
            if let url = TrackRef.artUrl(ref.artId).flatMap(URL.init(string:)) {
                let id = ref.trackId, load = loadArt
                Task { @MainActor [weak self] in
                    guard let data = await load(url), let self, self.artFor == id else { return }
                    self.art = data; self.refresh()
                }
            }
        }
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: ref.title, MPMediaItemPropertyArtist: ref.artist, MPMediaItemPropertyAlbumTitle: ref.album,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: player.position(),
            MPNowPlayingInfoPropertyPlaybackRate: player.playing ? 1.0 : 0.0,
            MPNowPlayingInfoPropertyDefaultPlaybackRate: 1.0,
        ]
        if let d = player.duration() { info[MPMediaItemPropertyPlaybackDuration] = d }
        if let art, let work = Self.artwork(art) { info[MPMediaItemPropertyArtwork] = work }
        sink.publish(info, playing: player.playing)
    }

    private static func artwork(_ data: Data) -> MPMediaItemArtwork? {
        #if canImport(UIKit)
        guard let image = UIImage(data: data) else { return nil }
        return MPMediaItemArtwork(boundsSize: image.size) { @Sendable _ in UIImage(data: data) ?? image }
        #else
        guard let image = NSImage(data: data) else { return nil }
        return MPMediaItemArtwork(boundsSize: image.size) { @Sendable _ in NSImage(data: data) ?? image }
        #endif
    }
}

/// The system's lock screen and remote controls.
public final class SystemNowPlaying: NowPlayingSink {
    public init() {}

    public func publish(_ info: [String: Any]?, playing: Bool) {
        let c = MPNowPlayingInfoCenter.default()
        c.nowPlayingInfo = info
        c.playbackState = info == nil ? .stopped : (playing ? .playing : .paused)
    }

    public func enable(_ on: Bool) {
        let rc = MPRemoteCommandCenter.shared()
        for c in [rc.playCommand, rc.pauseCommand, rc.togglePlayPauseCommand, rc.nextTrackCommand, rc.previousTrackCommand, rc.changePlaybackPositionCommand] { c.isEnabled = on }
    }

    public func install(_ h: RemoteHandlers) {
        let rc = MPRemoteCommandCenter.shared()
        // The handlers arrive on the main thread; the closures are the app's own and stay there.
        func on(_ c: MPRemoteCommand, _ f: @escaping @MainActor () -> Void) {
            c.isEnabled = true
            c.addTarget { @Sendable _ in Task { @MainActor in f() }; return .success }
        }
        on(rc.playCommand) { h.play() }
        on(rc.pauseCommand) { h.pause() }
        on(rc.togglePlayPauseCommand) { h.toggle() }
        on(rc.nextTrackCommand) { h.next() }
        on(rc.previousTrackCommand) { h.previous() }
        rc.changePlaybackPositionCommand.isEnabled = true
        rc.changePlaybackPositionCommand.addTarget { @Sendable e in
            guard let e = e as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
            let t = e.positionTime
            Task { @MainActor in h.seek(t) }
            return .success
        }
        // Nothing else on the lock screen: the heart and the playlists are the car's.
        for c in [rc.skipForwardCommand, rc.skipBackwardCommand, rc.seekForwardCommand, rc.seekBackwardCommand, rc.likeCommand, rc.dislikeCommand, rc.bookmarkCommand,
                  rc.ratingCommand, rc.changeRepeatModeCommand, rc.changeShuffleModeCommand, rc.changePlaybackRateCommand, rc.enableLanguageOptionCommand, rc.disableLanguageOptionCommand] {
            c.isEnabled = false
        }
    }
}

/// The heart and the top three playlists as the car's Now Playing buttons: their state and their presses. The lock screen has none of it.
@Observable public final class CarControls {
    public private(set) var heart: HeartState = .off
    /// At most three, as `NowPlaying.visible` has it.
    public private(set) var slots: [NowPlayingSlot] = []
    public var heartOn: Bool { if case .on = heart { true } else if case .pending(on: true) = heart { true } else { false } }

    /// The playing track can be hearted: there is one, and it is not a guest's (037 AC-3).
    public private(set) var hasHeart = false

    @ObservationIgnored private let player: Player
    @ObservationIgnored private let hearts: Hearts
    @ObservationIgnored private let call: Call
    @ObservationIgnored private let slotStream: (TrackRef) -> AsyncStream<[NowPlayingSlot]>
    @ObservationIgnored private let toggleSlot: @Sendable (String, TrackRef) async -> Void
    @ObservationIgnored private var followed: TrackRef?
    @ObservationIgnored private var heartTask: Task<Void, Never>?
    @ObservationIgnored private var slotTask: Task<Void, Never>?

    /// `slots`: the top three playlists and whether each holds the track (topThree with holding). `toggleSlot`: a playlist's toggle of the playing track.
    public init(player: Player, hearts: Hearts, call: @escaping Call, slots: @escaping (TrackRef) -> AsyncStream<[NowPlayingSlot]>, toggleSlot: @escaping @Sendable (String, TrackRef) async -> Void) {
        self.player = player; self.hearts = hearts; self.call = call; self.slotStream = slots; self.toggleSlot = toggleSlot
        player.onChange { [weak self] in self?.follow() }
        follow()
    }

    private func follow() {
        let ref = player.current
        guard ref?.trackId != followed?.trackId else { return }
        followed = ref
        heartTask?.cancel(); slotTask?.cancel()
        heart = .off; slots = []
        hasHeart = ref.map(player.kept) ?? false
        guard let ref, hasHeart else { return }
        let key = "t\(ref.trackId)", hearts = hearts, stream = slotStream(ref)
        // A late answer for the track before must not draw over the new one.
        heartTask = Task { [weak self] in for await s in hearts.state(key) { guard let self, self.followed?.trackId == ref.trackId else { return }; self.heart = s } }
        slotTask = Task { [weak self] in for await l in stream { guard let self, self.followed?.trackId == ref.trackId else { return }; self.slots = NowPlaying.visible(l) } }
    }

    /// The heart is the playing track's.
    public func pressHeart() async {
        guard let ref = followed, hasHeart else { return }
        _ = await hearts.toggle(call, HeartItem(key: "t\(ref.trackId)", type: "t", id: ref.trackId, bandId: ref.bandId))
    }

    /// Slot `i` of the three shown toggles the playing track in that playlist.
    public func pressSlot(_ i: Int) async {
        guard let ref = followed, slots.indices.contains(i) else { return }
        await toggleSlot(slots[i].id, ref)
    }
}
