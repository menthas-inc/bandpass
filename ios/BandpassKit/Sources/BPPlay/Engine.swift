import Foundation

/// One item the engine plays: its place in our queue (`uid`) and a stream URL, held in memory only (never logged, never stored).
struct EngineItem: Equatable {
    var uid: Int
    var url: URL
    /// Where to start when this item is made the current one.
    var startAt: Double = 0
}

enum EngineEvent {
    /// The engine moved on to this item by itself, its predecessor having ended.
    case advanced(Int)
    /// The last item it held ended, and nothing follows.
    case finished(Int)
    /// An item failed to load or to play on; the causes are the error and what lies under it.
    case failed(Int, [Error])
    /// Sound is coming out (false: paused, loading or stalled).
    case playing(Bool)
}

/// What the player needs of AVQueuePlayer, so the tests drive time, ends, stalls and failures.
protocol PlayerEngine: AnyObject {
    var onEvent: ((EngineEvent) -> Void)? { get set }
    /// Make the engine hold exactly these items, the first as the current one. When it is the current one already it plays on and only what follows changes.
    func sync(_ items: [EngineItem])
    func play()
    func pause()
    func seek(_ seconds: Double)
    var position: Double { get }
    var duration: Double? { get }
    /// 0 to 1, the Mac's volume; the iPhone never sets it.
    var volume: Float { get set }
}

/// Delayed work, with a clock the tests hold.
public protocol Timers: AnyObject {
    @discardableResult func after(_ seconds: Double, _ body: @escaping () -> Void) -> TimerToken
}

public final class TimerToken {
    private var onCancel: (() -> Void)?
    public init(_ onCancel: @escaping () -> Void) { self.onCancel = onCancel }
    public func cancel() { onCancel?(); onCancel = nil }
}

final class SystemTimers: Timers {
    func after(_ seconds: Double, _ body: @escaping () -> Void) -> TimerToken {
        let t = Task { @MainActor in
            try? await Task.sleep(for: .seconds(seconds))
            if !Task.isCancelled { body() }
        }
        return TimerToken { t.cancel() }
    }
}

/// The audio session: activated when a play starts, never at launch.
public protocol AudioSessionPort: AnyObject {
    func activate()
}
