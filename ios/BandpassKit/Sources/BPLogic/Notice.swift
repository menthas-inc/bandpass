import Foundation

/// A message that goes away by itself (the person, 2026-11-03: the error message never went away).
public enum Notice {
    public static let ms: Int64 = 5_000

    /// Shows a message and answers what the person did with it (`show`: an action pressed, a swipe); after five seconds it takes
    /// the message down (`hide`) and answers `dismissed`.
    public static func brief<T: Sendable>(dismissed: T, hide: @Sendable () async -> Void = {},
                                          sleep: @escaping @Sendable (Int64) async throws -> Void = { try await Task.sleep(for: .milliseconds($0)) },
                                          show: @escaping @Sendable () async -> T) async -> T {
        let won = await withTaskGroup(of: Won<T>?.self) { group -> Won<T> in
            group.addTask { .shown(await show()) }
            group.addTask { do { try await sleep(ms) } catch { return nil }; return .timeout }
            var result: Won<T> = .timeout
            for await r in group { if let r { result = r; group.cancelAll(); break } }
            return result
        }
        switch won {
        case .shown(let v): return v
        case .timeout: await hide(); return dismissed
        }
    }
}

private enum Won<T: Sendable>: Sendable { case shown(T), timeout }
