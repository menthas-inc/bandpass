import Foundation
import Testing
import AVFoundation
import BPModel
@testable import BPPlay

/// One real pass on the Mac: two short generated WAV files through a real AVQueuePlayer at volume 0, the second starting by itself.
@Suite(.serialized, .timeLimit(.minutes(1))) @MainActor struct RealEngineTests {
    /// Half a second of silence, 8 kHz, 16-bit mono.
    static func wav(_ dir: URL, _ name: String, seconds: Double = 1.0) throws -> URL {
        let n = Int(8000 * seconds), bytes = n * 2
        var d = Data()
        func u32(_ v: Int) { var x = UInt32(v).littleEndian; d.append(Data(bytes: &x, count: 4)) }
        func u16(_ v: Int) { var x = UInt16(v).littleEndian; d.append(Data(bytes: &x, count: 2)) }
        d.append("RIFF".data(using: .ascii)!); u32(36 + bytes); d.append("WAVEfmt ".data(using: .ascii)!)
        u32(16); u16(1); u16(1); u32(8000); u32(16000); u16(2); u16(16)
        d.append("data".data(using: .ascii)!); u32(bytes); d.append(Data(count: bytes))
        let url = dir.appendingPathComponent(name)
        try d.write(to: url)
        return url
    }

    @Test func theSecondTrackStartsByItselfAndTheLastEndsTheQueue() async throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("bpplay-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: dir) }
        let files: [Int64: URL] = [1: try Self.wav(dir, "1.wav"), 2: try Self.wav(dir, "2.wav")]
        let listens = Log<Listen>()
        let ports = PlayerPorts(resolve: { r, _ in files[r.trackId]!.absoluteString }, plays: { _ in 0 }, putPlays: { _ in }, heard: { _ in }, listen: { listens.add($0) },
                                dropListens: { _ in }, syncNow: {}, queue: { nil }, putQueue: { _ in }, session: FakeSession())
        let player = Player(ports: ports, makeEngine: { AVEngine(volume: 0) }, timers: SystemTimers())
        player.play([ref(1), ref(2)], source: "test")
        #expect(await until { player.playing && player.index == 0 })
        #expect(await until(timeout: 10) { player.index == 1 && player.playing })      // by itself: nobody pressed next
        #expect(await until(timeout: 10) { !player.wantsToPlay && !player.playing })   // the last one ended the queue
        #expect(player.index == 1)
        await player.idle()
        #expect(listens.count == 0 || listens.all.allSatisfy { $0.outcome == "ended" })
    }
}
