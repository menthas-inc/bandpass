import BPModel
import Foundation

/// Spec 030 AC-5: the night's fans to follow as the phone keeps them, one small file beside the database, so they are there
/// offline and after a restart. Written whole and renamed: a write cut short leaves the last list. A file of another shape is none.
public actor FanPicks {
    private let file: URL
    /// What is kept now.
    public private(set) var list: [FanPick]
    private var watchers: [Int: AsyncStream<[FanPick]>.Continuation] = [:]
    private var next = 0

    public init(file: URL) { self.file = file; self.list = Self.read(file) }

    /// The list now and after each change (Kotlin's StateFlow).
    public func changes() -> AsyncStream<[FanPick]> {
        let (s, c) = AsyncStream<[FanPick]>.makeStream(bufferingPolicy: .bufferingNewest(1))
        c.yield(list)
        let id = next; next += 1; watchers[id] = c
        c.onTermination = { [weak self] _ in Task { await self?.unwatch(id) } }
        return s
    }
    private func unwatch(_ id: Int) { watchers[id] = nil }

    /// False when the fans could not be kept (the list stays as it was).
    @discardableResult
    public func replace(_ new: [FanPick]) -> Bool {
        let array = JSONValue.array(new.map { f in .object(["fanId": .int(f.fanId), "username": .string(f.username), "name": .string(f.name), "before": .int(Int64(f.before)), "perYear": .int(Int64(f.perYear)), "imageId": .int(f.imageId), "bought": .int(Int64(f.bought))]) })
        guard Files.write(array.jsonString, to: file) else { return false }
        list = new
        for w in watchers.values { w.yield(new) }
        return true
    }

    private static func read(_ file: URL) -> [FanPick] {
        guard let text = Files.read(file), let rows = JSONValue(parsing: text)?.array else { return [] }
        var out: [FanPick] = []
        for e in rows {
            guard let fanId = e["fanId"]?.int64, let username = e["username"]?.string, let name = e["name"]?.string, let before = e["before"]?.int, let perYear = e["perYear"]?.int else { return [] }
            out.append(FanPick(fanId: fanId, username: username, name: name, before: before, perYear: perYear, imageId: e["imageId"]?.int64 ?? 0, bought: e["bought"]?.int ?? 0))
        }
        return out
    }
}
