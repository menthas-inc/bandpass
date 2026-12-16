import Foundation

/// A scroll place: the first visible row and its offset.
public struct ListPosition: Sendable, Equatable, Hashable {
    public var index: Int, offset: Int
    public init(_ index: Int, _ offset: Int = 0) { self.index = index; self.offset = offset }
}

/// Where each list was left, for as long as the app runs (the person, 2026-11-03). Memory only.
public final class ListPositions: @unchecked Sendable {
    public static let shared = ListPositions()
    private let lock = NSLock()
    private var held: [String: ListPosition] = [:]
    public init() {}
    public func place(_ key: String) -> ListPosition? { lock.withLock { held[key] } }
    public func record(_ key: String, _ p: ListPosition) { lock.withLock { held[key] = p } }
}

/// One screen's list: a screen's rows arrive a moment after it does, and an empty list falls to the top, so the place is put back
/// once the rows are there, not before, and nothing is recorded until then (the top of a list still loading must not overwrite it).
public struct ListPlace: Sendable {
    public let key: String
    private let positions: ListPositions
    private var settled = false
    public init(key: String, positions: ListPositions = .shared) { self.key = key; self.positions = positions }

    /// Call as `ready` changes; answers the place to scroll to, once, when the rows are first there.
    public mutating func update(ready: Bool) -> ListPosition? {
        guard ready, !settled else { return nil }
        settled = true
        return positions.place(key)
    }
    /// Call as the list scrolls.
    public func scrolled(_ p: ListPosition) { if settled { positions.record(key, p) } }
}
