import Foundation
import Testing
import BPModel
import BPSync
@testable import BPPlay

/// 038 B5 against the server's own code: two links with fake engines over `HttpRemote`. Skipped unless REMOTE_PORT and REMOTE_TOKEN name a local `createApp`
/// (the scratchpad's real-server.mjs starts one with a test fan; nothing here reaches a real server).
@Suite(.timeLimit(.minutes(2)), .enabled(if: ProcessInfo.processInfo.environment["REMOTE_PORT"] != nil)) @MainActor struct RemoteRealServerTests {
    private func until(_ what: String, _ f: () -> Bool) async {
        for _ in 0..<400 { if f() { return }; try? await Task.sleep(for: .milliseconds(20)) }
        Issue.record("never: \(what)")
    }
    private func device(_ name: String, _ env: [String: String]) -> (Rig, RemoteLink) {
        let r = Rig(), t = r.timers
        let link = RemoteLink(player: r.player, timers: t, mono: { t.now })
        link.connect(HttpRemote(base: "http://127.0.0.1:\(env["REMOTE_PORT"] ?? "")", token: { env["REMOTE_TOKEN"] }, device: UUID().uuidString.lowercased(), name: name))
        return (r, link)
    }

    @Test func startPauseStartAnotherSwitchHereAndTheOldPlayerIsLost() async {
        let env = ProcessInfo.processInfo.environment
        let (a, la) = device("iPhone", env), (b, lb) = device("Mac", env)
        await until("both heard the server") { la.settled && lb.settled && la.connected }
        await a.start([ref(1), ref(2), ref(3)], source: "S"); a.sounding()
        await until("B is the remote of A with its queue") { lb.role == .remote("iPhone") && lb.remote.queue.map(\.trackId) == [1, 2, 3] }
        #expect(la.role == .player)

        lb.remote.pause()
        await until("A paused from B") { !a.player.wantsToPlay }
        #expect(a.player.wantsToPlay == false)

        lb.remote.play([ref(4), ref(5)], source: "Mac's")
        await until("A started B's queue") { a.player.queue.map(\.trackId) == [4, 5] && a.player.wantsToPlay }
        await until("B shows it") { lb.remote.queue.map(\.trackId) == [4, 5] }
        #expect(b.player.queue.isEmpty)                                                         // B's own player was never asked

        await lb.takeHere()
        #expect(lb.role == .player && b.player.queue.map(\.trackId) == [4, 5] && b.player.wantsToPlay)
        await until("A lost the role") { la.role == .remote("Mac") }
        #expect(!a.player.wantsToPlay && a.listens.count == 0)
    }
}
