/// Spec 038: what crosses the wire between a fan's devices, as values. BPSync reads and writes them (RemoteWire), BPPlay acts on them (RemoteLink).

/// A press a remote sends and the player does (the closed list, AC-28).
public enum RemoteDo: Sendable, Equatable {
    case play, pause, next, previous, retry, yield
    case albumStep(Int), seek(ms: Int)
    case jump(v: Int, at: Int), remove(v: Int, at: Int), move(v: Int, from: Int, to: Int), clear(v: Int)
    case start(SavedQueue), album([TrackRef], source: String), add([TrackRef], next: Bool)
}

/// One event of the held stream. `now` is the server's clock, which a device never compares with its own wall clock (AC-8).
public struct RemoteEvent: Sendable, Equatable {
    public enum Body: Sendable, Equatable {
        case state(RemoteState), press(id: String, from: String, RemoteDo), watched(Bool), lost(to: String), beat
    }
    public var now: Int64
    public var body: Body
    public init(now: Int64, _ body: Body) { self.now = now; self.body = body }
}

/// The player as the server holds it, for a device that is not the player. `player` nil: none (`was` when the role just ended, `fresh` while the server has been up under a minute).
public struct RemoteState: Sendable, Equatable {
    public var player: String?, was: String?
    public var you = false, fresh = false, quiet = false
    public var v = 0, index = 0, positionMs = 0, ageMs = 0, durationMs = 0
    /// Only when `v` is new to this connection, with the line that says where it came from.
    public var queue: [TrackRef]?
    public var source = ""
    public var sounding = false, starting = false
    public var note = ""
    /// The press this answers, refused when `no`; a yield's answer also carries what the move takes along.
    public var did: String?
    public var no = false
    public var plays = 0, playedS = 0, heard = false
    public init(player: String? = nil) { self.player = player }
}

/// What the player posts: its state, or `end`.
public struct RemotePost: Sendable, Equatable {
    public var claim = false, end = false
    public var v = 0, index = 0, positionMs = 0, durationMs = 0
    public var queue: [TrackRef]?
    public var source = ""
    public var sounding = false, starting = false
    public var note = ""
    public var did: String?
    public var no = false
    public var plays = 0, playedS = 0, heard = false
    public init() {}
}

public enum RemoteReply: Sendable, Equatable {
    /// `now` is the server's clock, to set an answer against the stream's events: the two come on different connections.
    case ok(now: Int64 = 0)
    /// Another device is the player.
    case conflict(player: String?)
    /// Refused, or the server could not be reached.
    case failed
}

/// The server's three routes. The real one is BPSync's; a test's is a fake.
public protocol RemoteTransport: Sendable {
    /// The held stream; it ends when the connection does.
    func live() -> AsyncStream<RemoteEvent>
    func post(_ post: RemotePost) async -> RemoteReply
    func press(id: String, _ press: RemoteDo) async -> RemoteReply
}
