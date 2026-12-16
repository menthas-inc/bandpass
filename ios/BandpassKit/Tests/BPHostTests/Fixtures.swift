import Foundation
import BPModel

/// The extension's own captures, read from the repo (src/host/__fixtures__), never copied: env BANDPASS_REPO, else walking up from this file.
enum Fixtures {
    static let dir: URL = {
        let fm = FileManager.default
        var roots: [URL] = []
        if let e = ProcessInfo.processInfo.environment["BANDPASS_REPO"] { roots.append(URL(fileURLWithPath: e)) }
        var up = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
        while up.path != "/" { roots.append(up); up = up.deletingLastPathComponent() }
        for r in roots {
            let d = r.appending(path: "src/host/__fixtures__")
            if fm.fileExists(atPath: d.appending(path: "collection-summary.json").path) { return d }
        }
        fatalError("src/host/__fixtures__ not found")
    }()

    static func text(_ name: String) -> String { (try? String(contentsOf: dir.appending(path: name), encoding: .utf8)) ?? { fatalError("missing fixture \(name)") }() }
    static func json(_ name: String) -> JSONValue { JSONValue(parsing: text(name)) ?? { fatalError("fixture \(name) is not JSON") }() }
}

func ok<T: Sendable>(_ g: Got<T>) -> T {
    guard case .ok(let v) = g else { fatalError("expected ok, got \(g)") }
    return v
}

func reply(_ body: String, status: Int = 200, type: String = "application/json") -> Got<Reply> { .ok(Reply(id: 0, status: status, type: type, body: body)) }

/// Collects what an adapter sent.
final class Sent: @unchecked Sendable {
    private let lock = NSLock()
    private var all: [Request] = []
    var requests: [Request] { lock.withLock { all } }
    func add(_ r: Request) { lock.withLock { all.append(r) } }
    func clear() { lock.withLock { all.removeAll() } }
}
