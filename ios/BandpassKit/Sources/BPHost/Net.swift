import Foundation
import Network
import Synchronization

/// Whether the phone has a working connection (the subway, 2026-12-13): it tells "no connection" from "too slow", and the
/// player waiting on one resumes when it is back. Read from any thread; `changes()` yields the flag now and on every change.
public final class Net: Sendable {
    public static let shared = Net()

    private struct Box { var online = true; var started = false; var watchers: [UUID: AsyncStream<Bool>.Continuation] = [:] }
    private let box = Mutex(Box())
    private let monitor = NWPathMonitor()

    public init() {}

    public var online: Bool { box.withLock { $0.online } }

    /// A server's line while the phone has no connection: the connection is the cause, not the server (the audit, 2026-12-14).
    public func away(_ line: String) -> String { online ? line : "No connection" }

    func set(online: Bool) {
        let watchers = box.withLock { b -> [AsyncStream<Bool>.Continuation] in
            if b.online == online { return [] }
            b.online = online
            return Array(b.watchers.values)
        }
        for w in watchers { w.yield(online) }
    }

    /// Starts the path monitor, once. NWPath has no "validated" flag: `satisfied` is the nearest.
    public func watch() {
        guard box.withLock({ b in defer { b.started = true }; return !b.started }) else { return }
        monitor.pathUpdateHandler = { [weak self] path in self?.set(online: path.status == .satisfied) }
        monitor.start(queue: DispatchQueue(label: "dev.bandpass.net"))
    }

    public func changes() -> AsyncStream<Bool> {
        AsyncStream(bufferingPolicy: .bufferingNewest(1)) { c in
            let id = UUID()
            let now = box.withLock { b in b.watchers[id] = c; return b.online }
            c.yield(now)
            c.onTermination = { [weak self] _ in self?.box.withLock { _ = $0.watchers.removeValue(forKey: id) } }
        }
    }
}
