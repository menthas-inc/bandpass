import Foundation
import BPModel

/// Search as the person types (feature spec item 9, AC-15): one request 300 ms after the last keystroke, from two
/// characters on, with one in flight; a newer keystroke or chip cancels the older request. The clock is injected.
public actor SearchQuery {
    private let debounceMs: Int64
    private let sleep: @Sendable (Int64) async throws -> Void
    private let search: @Sendable (String, Search.Filter) async -> Got<[SearchHit]>
    private var job: Task<Void, Never>?
    private var listeners: [UUID: AsyncStream<SearchState>.Continuation] = [:]
    public private(set) var state = SearchState() { didSet { for c in listeners.values { c.yield(state) } } }

    public init(debounceMs: Int64 = 300,
                sleep: @escaping @Sendable (Int64) async throws -> Void = { try await Task.sleep(for: .milliseconds($0)) },
                search: @escaping @Sendable (String, Search.Filter) async -> Got<[SearchHit]>) {
        self.debounceMs = debounceMs; self.sleep = sleep; self.search = search
    }

    /// Each state as it changes, the current one first.
    public func updates() -> AsyncStream<SearchState> {
        let id = UUID()
        return AsyncStream { c in
            c.yield(state); listeners[id] = c
            c.onTermination = { [weak self] _ in Task { await self?.drop(id) } }
        }
    }
    private func drop(_ id: UUID) { listeners[id] = nil }

    public func type(_ text: String) { state.text = text; ask(debounceMs) }
    public func chip(_ filter: Search.Filter) { state.filter = filter; ask(0) }

    private func ask(_ wait: Int64) {
        job?.cancel()
        let text = state.text.trimmingCharacters(in: .whitespacesAndNewlines)
        let filter = state.filter
        if text.count < 2 { state.hits = []; state.busy = false; state.failure = nil; state.asked = false; job = nil; return }
        job = Task {
            if wait > 0 { do { try await sleep(wait) } catch { return } }
            if Task.isCancelled { return }
            self.begin()
            let r = await search(text, filter)
            if Task.isCancelled { return }
            self.land(r)
        }
    }
    private func begin() { state.busy = true }
    private func land(_ r: Got<[SearchHit]>) {
        switch r {
        case .ok(let hits): state.hits = hits; state.busy = false; state.failure = nil; state.asked = true
        case .fail(let f): state.busy = false; state.failure = f; state.asked = true
        }
    }
}
