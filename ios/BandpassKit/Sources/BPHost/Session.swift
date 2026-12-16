import Foundation
import Synchronization
import BPModel

/// Whether the Bandcamp session in the engine is good (feature spec item 2, AC-3). Never holds the session itself.
///
/// A plain `Sendable` class over a mutex, not an actor and not `@Observable`: background callers (Who, the workers) read it
/// synchronously from any thread, and SwiftUI follows `changes()` (an `AsyncStream` that yields the current state first) from its
/// own `@Observable` model. Slow consumers see the newest state only.
public final class Session: Sendable {
    public static let shared = Session()

    private struct Box { var state = SessionState.unknown; var watchers: [UUID: AsyncStream<SessionState>.Continuation] = [:] }
    private let box = Mutex(Box())

    public init() {}

    public var current: SessionState { box.withLock { $0.state } }

    public func loggedIn(fanId: Int64) { set(.in(fanId: fanId)) }
    public func lapsed() { set(.lapsed) }
    /// For tests: back to not knowing.
    func forget() { set(.unknown) }

    private func set(_ s: SessionState) {
        let watchers = box.withLock { b in b.state = s; return Array(b.watchers.values) }
        for w in watchers { w.yield(s) }
    }

    /// The state now, then every change.
    public func changes() -> AsyncStream<SessionState> {
        AsyncStream(bufferingPolicy: .bufferingNewest(1)) { c in
            let id = UUID()
            let now = box.withLock { b in b.watchers[id] = c; return b.state }
            c.yield(now)
            c.onTermination = { [weak self] _ in self?.box.withLock { _ = $0.watchers.removeValue(forKey: id) } }
        }
    }
}

/// Who the person is, for the calls that need their fan id.
public enum Who {
    /// Known after a refresh; otherwise one summary call, so a list opened before any refresh still reads (the person, 2026-11-03).
    /// A failure says why (no connection, logged out), so a press never ends with no word (the audit, 2026-12-14).
    public static func fanId(_ call: Call, session: Session = .shared) async -> Got<Int64> {
        switch session.current {
        case .in(let fanId): return .ok(fanId)
        case .lapsed: return .fail(.loggedOut)
        case .unknown: break
        }
        switch await Summary.fetch(call) {
        case .ok(let me): session.loggedIn(fanId: me.fanId); return .ok(me.fanId)
        case .fail(let f): if f == .loggedOut { session.lapsed() }; return .fail(f)
        }
    }
}
