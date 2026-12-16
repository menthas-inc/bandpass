import BPModel
import Foundation
import Synchronization
@testable import BPData

/// A list a closure running anywhere can add to.
final class Log<T: Sendable>: Sendable {
    private let m = Mutex<[T]>([])
    func add(_ x: T) { m.withLock { $0.append(x) } }
    var all: [T] { m.withLock { $0 } }
    var count: Int { all.count }
    func clear() { m.withLock { $0 = [] } }
}

/// A number a closure running anywhere can count with; `next` answers the value it had.
final class Counter: Sendable {
    private let m: Mutex<Int>
    init(_ start: Int = 0) { m = Mutex(start) }
    @discardableResult func next() -> Int { m.withLock { let v = $0; $0 += 1; return v } }
    var value: Int { m.withLock { $0 } }
}

/// A value a test changes between calls and a closure reads.
final class Cell<T: Sendable>: Sendable {
    private let m: Mutex<T>
    init(_ v: T) { m = Mutex(v) }
    var value: T { get { m.withLock { $0 } } set { m.withLock { $0 = newValue } } }
}

/// What a stream answers first: the state now.
func first<T: Sendable>(_ s: AsyncStream<T>) async -> T {
    var it = s.makeAsyncIterator()
    return await it.next()!
}

func memoryDb() -> Database { try! Database() }

func tempDir() -> URL {
    let u = FileManager.default.temporaryDirectory.appendingPathComponent("bpdata-" + UUID().uuidString)
    try! FileManager.default.createDirectory(at: u, withIntermediateDirectories: true)
    return u
}

/// The checkout: env BANDPASS_REPO, else up from this file.
func repoRoot(file: String = #filePath) -> URL {
    if let e = ProcessInfo.processInfo.environment["BANDPASS_REPO"] { return URL(fileURLWithPath: e) }
    var u = URL(fileURLWithPath: file)
    while u.path != "/" { u.deleteLastPathComponent(); if FileManager.default.fileExists(atPath: u.appendingPathComponent("android/app/schemas").path) { return u } }
    return u
}

/// A token box that seals nothing: enough for the settings tests.
struct PlainBox: TokenBox {
    func seal(_ token: String) -> String? { "sealed:" + token.reversed() }
    func open(_ sealed: String) -> String? { sealed.hasPrefix("sealed:") ? String(sealed.dropFirst(7).reversed()) : nil }
}

/// The reply a Bandcamp adapter reads, for the fakes: an HTTP 200 with a JSON body.
func ok(_ body: String) -> Got<Reply> { .ok(Reply(id: 0, status: 200, type: "application/json", body: body)) }

/// A stream read in the background, for what must or must not arrive.
final class Watch<T: Sendable>: Sendable {
    let log = Log<T>()
    private let task: Task<Void, Never>
    init(_ s: AsyncStream<T>) { let l = log; task = Task { for await v in s { l.add(v) } } }
    /// Waits, bounded, until `n` answers have come.
    func until(_ n: Int) async -> Bool { for _ in 0..<400 { if log.count >= n { return true }; try? await Task.sleep(for: .milliseconds(5)) }; return false }
    /// Gives a stream that must stay quiet time to speak.
    func settle() async { try? await Task.sleep(for: .milliseconds(150)) }
    deinit { task.cancel() }
}
