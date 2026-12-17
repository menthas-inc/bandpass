import Foundation
import BPModel
@testable import BPPlay

/// The server's three routes, held in a test's hand: events go in with `emit`, and what the device posted or pressed is read back.
final class FakeRemote: RemoteTransport, @unchecked Sendable {
    let posts = Log<RemotePost>(), presses = Log<RemoteDo>(), pressIds = Log<String>()
    let reply = Box<RemoteReply?>(nil), pressReply = Box<RemoteReply>(.ok())
    /// The server's clock as a post is taken; a `reply` set by the test answers in its place.
    let now = Box<Int64>(0)
    /// While set, a post waits here before it is answered.
    let hold = Box<Gate?>(nil), pressHold = Box<Gate?>(nil)
    let opens = Box(0)
    private let lock = NSLock()
    private var streams: [AsyncStream<RemoteEvent>.Continuation] = []

    func live() -> AsyncStream<RemoteEvent> {
        let (s, c) = AsyncStream<RemoteEvent>.makeStream()
        lock.lock(); streams.append(c); lock.unlock(); opens.value += 1
        return s
    }
    func emit(_ e: RemoteEvent) { lock.lock(); let c = streams.last; lock.unlock(); c?.yield(e) }
    func close() { lock.lock(); let c = streams.last; lock.unlock(); c?.finish() }
    func post(_ post: RemotePost) async -> RemoteReply {
        posts.add(post)
        let at = now.value
        if let g = hold.value { _ = await g.wait() }
        return reply.value ?? .ok(now: at)
    }
    func press(id: String, _ press: RemoteDo) async -> RemoteReply {
        presses.add(press); pressIds.add(id)
        if let g = pressHold.value { _ = await g.wait() }
        return pressReply.value
    }
}

/// A device on fakes: a player, a link on the rig's clock, and the server's events as the test sends them.
@MainActor final class Lane {
    let r: Rig
    let net = FakeRemote()
    let said = Log<String>()
    let link: RemoteLink
    /// The server's clock is ahead of the device's own by a fixed amount: only the difference between the two moves matter (AC-8).
    let ahead: Int64 = 5_000_000

    init(restoring: QueueRow? = nil) {
        r = Rig(restoring: restoring)
        let t = r.timers
        link = RemoteLink(player: r.player, timers: t, mono: { t.now })
        link.say = { [said] in said.add($0) }
    }
    /// Until nothing more is posted: the posts hop off the main actor and back, so a fixed number of turns is not a bound.
    func quiet() async {
        net.now.value = ahead + Int64(r.timers.now * 1000)
        var last = -1, same = 0
        while same < 4 {
            let n = net.posts.count + net.presses.count
            same = n == last ? same + 1 : 0; last = n
            await settle(60); try? await Task.sleep(for: .milliseconds(3))
        }
    }
    func event(_ b: RemoteEvent.Body, late: Double = 0) -> RemoteEvent { RemoteEvent(now: ahead + Int64((r.timers.now - late) * 1000), b) }
    func send(_ b: RemoteEvent.Body, late: Double = 0) async { net.emit(event(b, late: late)); await quiet() }
    func connect() async { link.connect(net); await quiet() }
    /// Connected, and the server says this device is the player.
    func asPlayer() async { await connect(); var s = RemoteState(player: "iPhone"); s.you = true; await send(.state(s)) }
    func asRemote(of name: String = "Pixel 9", queue: [TrackRef] = [ref(1), ref(2), ref(3)], index: Int = 0, sounding: Bool = true, positionMs: Int = 41_000) async {
        await connect(); await send(.state(Lane.state(name, queue: queue, index: index, positionMs: positionMs, sounding: sounding)))
    }
    func press(_ id: String, _ d: RemoteDo, late: Double = 0) async { await send(.press(id: id, from: "Mac", d), late: late) }

    static func state(_ name: String, queue: [TrackRef]? = nil, index: Int = 0, positionMs: Int = 0, sounding: Bool = true, v: Int = 1, ageMs: Int = 0, quiet: Bool = false, did: String? = nil) -> RemoteState {
        var s = RemoteState(player: name)
        s.queue = queue; s.index = index; s.positionMs = positionMs; s.sounding = sounding; s.v = v; s.ageMs = ageMs; s.quiet = quiet; s.did = did; s.durationMs = 200_000
        return s
    }
}
