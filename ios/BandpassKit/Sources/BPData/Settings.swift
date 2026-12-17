import BPModel
import Foundation

/// Whose Not for me set this is: the fan it was first hidden or merged as (AC-15). The settings keep it; a test uses `MemoryFanBox`.
public protocol FanBox: Sendable {
    func get() async -> Int64?
    func set(_ fan: Int64) async
}

public actor MemoryFanBox: FanBox {
    private var id: Int64?
    public init() {}
    public func get() -> Int64? { id }
    public func set(_ fan: Int64) { id = fan }
}

/// Preferences (DATA-22): one small JSON file beside the database (or none, in memory), written whole on each change, and an
/// AsyncStream per value that answers at subscribe and again when the value changes. The sync token is kept sealed by the
/// `TokenBox` the app gives (the Keychain's, in BPSync), so this file never holds it as text.
public actor Settings {
    private var values: [String: JSONValue]
    private let file: URL?
    private let box: TokenBox
    private var watchers: [Int: () -> Void] = [:]
    private var nextWatcher = 0

    public init(file: URL? = nil, box: TokenBox) {
        self.file = file; self.box = box
        if let file, let text = Files.read(file), case .object(let o)? = JSONValue(parsing: text) { values = o } else { values = [:] }
    }

    private func edit(_ change: (inout [String: JSONValue]) -> Void) {
        change(&values)
        if let file { _ = Files.write(JSONValue.object(values).jsonString, to: file) }
        for w in watchers.values { w() }
    }

    private func stream<T: Sendable & Equatable>(_ read: @escaping @Sendable ([String: JSONValue]) -> T) -> AsyncStream<T> {
        let (s, c) = AsyncStream<T>.makeStream(bufferingPolicy: .bufferingNewest(1))
        var last = read(values)
        c.yield(last)
        let id = nextWatcher; nextWatcher += 1
        watchers[id] = { [unowned self] in
            let v = read(values)
            if v != last { last = v; c.yield(v) }
        }
        c.onTermination = { [weak self] _ in Task { await self?.unwatch(id) } }
        return s
    }
    private func unwatch(_ id: Int) { watchers[id] = nil }

    private static func json<T: Encodable>(_ v: T) -> JSONValue { .string((try? JSONEncoder().encode(v)).flatMap { String(data: $0, encoding: .utf8) } ?? "") }
    private static func decoded<T: Decodable>(_ t: T.Type, _ v: JSONValue?) -> T? { v?.string.flatMap { try? JSONDecoder().decode(t, from: Data($0.utf8)) } }

    // MARK: the background switch (feature spec item 20)

    private static func prefs(_ p: [String: JSONValue]) -> Prefs { Prefs(background: p["background"]?.bool ?? true, refreshedAt: p["refreshedAt"]?.int64 ?? 0) }
    public func prefs() -> AsyncStream<Prefs> { stream(Self.prefs) }
    public func prefsNow() -> Prefs { Self.prefs(values) }
    /// Only the switch is written, as on Android; `refreshedAt` has its own call.
    public func set(_ f: (Prefs) -> Prefs) { let b = f(Self.prefs(values)).background; edit { $0["background"] = .bool(b) } }
    public func refreshed(_ at: Int64) { edit { $0["refreshedAt"] = .int(at) } }

    // MARK: the feed's order, range and filters (AC-11); slice A's two switches seed it once

    public func selection() -> AsyncStream<Selection> {
        stream { Self.decoded(Selection.self, $0["selection"]) ?? Selection(unheardOnly: $0["unheardOnly"]?.bool ?? false, albumsOnly: $0["albumsOnly"]?.bool ?? false) }
    }
    public func selection(_ s: Selection) { edit { $0["selection"] = Self.json(s) } }

    /// 021: the For you list's three filters, remembered across launches (AC-6).
    public func recSelection() -> AsyncStream<RecSelection> { stream { Self.decoded(RecSelection.self, $0["recSelection"]) ?? RecSelection() } }
    public func recSelection(_ s: RecSelection) { edit { $0["recSelection"] = Self.json(s) } }

    /// Spec 036 AC-8: "Albums start on", one choice a list, kept apart from the filters. A name no longer offered reads as the list's default.
    public func starts() -> AsyncStream<[PickList: Start]> { stream(Self.starts) }
    private static func starts(_ v: [String: JSONValue]) -> [PickList: Start] {
        Dictionary(uniqueKeysWithValues: PickList.allCases.map { l in (l, l.offers.first { $0.rawValue == v["start.\(l.code)"]?.string } ?? l.default) })
    }
    /// Which lists the person has chosen on: one never touched starts as today even where its default reads Featured.
    public func chosen() -> AsyncStream<Set<PickList>> { stream { v in Set(PickList.allCases.filter { v["start.\($0.code)"]?.string != nil }) } }
    public func start(_ list: PickList, _ s: Start) { edit { $0["start.\(list.code)"] = .string(s.rawValue) } }
    /// Decision 6: one setting for every radio.
    public func radioStart() -> AsyncStream<RadioStart> { stream { RadioStart(rawValue: $0["radioStart"]?.string ?? "") ?? .default } }
    public func radioStart(_ r: RadioStart) { edit { $0["radioStart"] = .string(r.rawValue) } }

    /// 039: the Mac's volume, 0 to 1; the iPhone never sets it.
    public func volume() -> AsyncStream<Float> { stream { Float($0["volume"]?.double ?? 1) } }
    public func volume(_ v: Float) { edit { $0["volume"] = .double(Double(v)) } }
    /// 039 AC-50: whether the Mac's media keys act on the app.
    public func mediaKeys() -> AsyncStream<Bool> { stream { $0["mediaKeys"]?.bool ?? true } }
    public func mediaKeys(_ on: Bool) { edit { $0["mediaKeys"] = .bool(on) } }
    /// 039 AC-30, AC-34: what the Mac downloads in, and where to (a bookmark; nil is Music / Bandpass).
    public func downloadFormat() -> AsyncStream<String> { stream { $0["downloadFormat"]?.string ?? "flac" } }
    public func downloadFormat(_ f: String) { edit { $0["downloadFormat"] = .string(f) } }
    public func downloadFolder() -> AsyncStream<Data?> { stream { $0["downloadFolder"]?.string.flatMap { Data(base64Encoded: $0) } } }
    public func downloadFolder(_ d: Data?) { edit { $0["downloadFolder"] = d.map { .string($0.base64EncodedString()) } } }

    // MARK: 038: use with my other devices

    /// "Use with my other devices" (AC-24). shortcut: nothing is switched on for the person until spec 038's task D3, so the default is on in a debug build and off elsewhere; then it is on.
    public static var devicesDefault: Bool {
        #if DEBUG
        true
        #else
        false
        #endif
    }
    public func devices() -> AsyncStream<Bool> { stream { $0["devices"]?.bool ?? Self.devicesDefault } }
    public func devices(_ on: Bool) { edit { $0["devices"] = .bool(on) } }
    /// A random id this device made once: not a secret, it opens nothing (AC-27).
    public func deviceId() -> String {
        if let id = values["deviceId"]?.string { return id }
        let id = UUID().uuidString.lowercased()
        edit { $0["deviceId"] = .string(id) }
        return id
    }

    /// The fans the person follows, from the collection summary: "K you follow" on the story line.
    public func following() -> AsyncStream<Set<Int64>> { stream { Set(($0["following"]?.array ?? []).compactMap { $0.string.flatMap { Int64($0) } }) } }
    public func following(_ ids: Set<Int64>) { edit { $0["following"] = .array(ids.sorted().map { .string(String($0)) }) } }

    /// 021: the fan the Not for me set on this phone was made as (AC-15). It outlives a Disconnect, as the set does.
    public nonisolated var negativesFan: FanBox { NegativesFan(settings: self) }
    private struct NegativesFan: FanBox {
        let settings: Settings
        func get() async -> Int64? { await settings.value("negativesFan")?.int64 }
        func set(_ fan: Int64) async { await settings.put("negativesFan", .int(fan)) }
    }
    private func value(_ k: String) -> JSONValue? { values[k] }
    private func put(_ k: String, _ v: JSONValue) { edit { $0[k] = v } }

    // MARK: 006: the sync's token, sealed by the box, and the sync's standing. Kept together or not at all.

    private static func state(_ p: [String: JSONValue]) -> SyncState? { p["syncToken"] == nil ? nil : decoded(SyncState.self, p["syncState"]) }
    /// What the admin screen's Sync section reads; never the token.
    public func sync() -> AsyncStream<SyncState?> { stream(Self.state) }
    public nonisolated var syncStore: SyncStore { Store(settings: self) }
    private struct Store: SyncStore {
        let settings: Settings
        func token() async -> String? { await settings.sealedToken() }
        func state() async -> SyncState? { await settings.syncStateNow() }
        func connect(token: String, state: SyncState) async -> Bool { await settings.connect(token, state) }
        func save(_ state: SyncState) async { await settings.saveState(state) }
        func clear() async { await settings.clearSync() }
    }
    private func sealedToken() -> String? { values["syncToken"]?.string.flatMap { box.open($0) } }
    private func syncStateNow() -> SyncState? { Self.state(values) }
    private func connect(_ token: String, _ state: SyncState) -> Bool {
        guard let sealed = box.seal(token) else { return false }
        edit { $0["syncToken"] = .string(sealed); $0["syncState"] = Self.json(state) }
        return true
    }
    private func saveState(_ state: SyncState) { if values["syncToken"] != nil { edit { $0["syncState"] = Self.json(state) } } }
    private func clearSync() { edit { $0["syncToken"] = nil; $0["syncState"] = nil } }
}
