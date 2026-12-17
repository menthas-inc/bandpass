import BPModel

/// 038: what the screens read and press, so a remote player can stand where the device's own one does. `Player` is the device's; the lock screen, the car and the audio session stay on it.
public protocol PlayerControls: AnyObject {
    var index: Int { get }
    var source: String { get }
    var wantsToPlay: Bool { get }
    var playing: Bool { get }
    var starting: Bool { get }
    var note: String? { get }
    var progress: Player.Progress { get }
    var queue: [TrackRef] { get }
    var current: TrackRef? { get }

    func play(_ refs: [TrackRef], source: String, start: Int)
    func insertAlbum(_ refs: [TrackRef], source: String)
    /// Behind the adds before it, after the playing item; the place is the player's own to work out.
    func add(_ refs: [TrackRef])
    func append(_ refs: [TrackRef])
    func remove(at i: Int)
    func move(from: Int, to: Int)
    /// The playing track stays, with its place and its sound; what is before and after it goes.
    func clear()
    func jump(to i: Int)
    func seek(to seconds: Double)
    func play()
    func pause()
    func toggle()
    func next()
    func previous()
    func albumStep(_ delta: Int)
    func retry()
}

extension PlayerControls {
    public func play(_ refs: [TrackRef], source: String) { play(refs, source: source, start: 0) }
}

extension Player: PlayerControls {
    public func add(_ refs: [TrackRef]) { playNext(refs) }
}
