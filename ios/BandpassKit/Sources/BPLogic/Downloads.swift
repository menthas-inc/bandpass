import Foundation

public enum DownloadState: String, Codable, Sendable { case queued, preparing, fetching, unpacking, done, failed }

/// Why a line failed, by name only: what is saved and shown never carries a page's words, an address or a path that leads out of the folder.
public enum DownloadFailure: String, Codable, Sendable { case network, notTheFile, noRoom, folder, unsafe, notReady, noFormat, loggedOut }

/// What was bought and in which format, and how far it has come. Nothing else: no address, no cookie, no signature (AC-35).
public struct DownloadLine: Codable, Equatable, Sendable, Identifiable {
    /// The release's item key (`a123`, `t456`), which its purchase is found by.
    public var key: String
    /// Bandcamp's format key: `flac`, `mp3-v0`, ...
    public var format: String
    public var bytes: Int64?
    public var state: DownloadState
    /// Where it was put, once done.
    public var folder: String?
    public var finishedAt: Int64?
    public var failure: DownloadFailure?
    /// Files that came down and were not kept (AC-34a).
    public var leftOut: Int
    /// Queued, but waiting for a press: stopped, or left from the last run (AC-35).
    public var held: Bool
    public var id: String { key + "/" + format }

    init(key: String, format: String, bytes: Int64?, state: DownloadState = .queued, folder: String? = nil, finishedAt: Int64? = nil, failure: DownloadFailure? = nil, leftOut: Int = 0, held: Bool = false) {
        self.key = key; self.format = format; self.bytes = bytes; self.state = state; self.folder = folder; self.finishedAt = finishedAt; self.failure = failure; self.leftOut = leftOut; self.held = held
    }
    enum CodingKeys: String, CodingKey { case key, format, bytes, state, folder, finishedAt, failure, leftOut, held }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.init(key: try c.decode(String.self, forKey: .key), format: try c.decode(String.self, forKey: .format), bytes: c.lenientOptional(.bytes),
                  state: c.lenient(.state, .queued), folder: c.lenientOptional(.folder), finishedAt: c.lenientOptional(.finishedAt), failure: c.lenientOptional(.failure), leftOut: c.lenient(.leftOut, 0), held: c.lenient(.held, false))
    }
}

/// The downloads queue (spec 039 AC-31 to AC-35), pure: two in flight, in the order added; every move is asked for by whoever drives the files, and a line only moves the way a file goes.
public struct Downloads: Equatable, Sendable {
    public static let inFlight = 2
    public private(set) var lines: [DownloadLine]
    public init(lines: [DownloadLine] = []) { self.lines = lines }

    private static let working: Set<DownloadState> = [.preparing, .fetching, .unpacking]
    private func index(_ id: String) -> Int? { lines.firstIndex { $0.id == id } }
    private mutating func move(_ id: String, from: Set<DownloadState>, _ change: (inout DownloadLine) -> Void) {
        if let i = index(id), from.contains(lines[i].state) { change(&lines[i]) }
    }

    /// A purchase's format, queued. False for one already queued or under way, and for a value that is not the plain key it must be (an address cannot get in).
    @discardableResult public mutating func add(key: String, format: String, bytes: Int64?) -> Bool {
        guard Self.isKey(key), Self.isFormat(format) else { return false }
        let line = DownloadLine(key: key, format: format, bytes: bytes)
        if let i = index(line.id) {
            guard lines[i].state == .done || lines[i].state == .failed else { return false }
            lines[i] = line
        } else { lines.append(line) }
        return true
    }

    /// The lines to start now: the oldest that are not held, as many as there are free places.
    public func startable() -> [String] {
        let free = Self.inFlight - lines.filter { Self.working.contains($0.state) }.count
        return free > 0 ? Array(lines.filter { $0.state == .queued && !$0.held }.prefix(free).map(\.id)) : []
    }

    /// queued to preparing ("Getting it ready"), only into a free place.
    @discardableResult public mutating func begin(_ id: String) -> Bool {
        guard startable().contains(id) else { return false }
        move(id, from: [.queued]) { $0.state = .preparing }
        return true
    }
    public mutating func fetching(_ id: String, bytes: Int64?) { move(id, from: [.preparing]) { $0.state = .fetching; $0.bytes = bytes ?? $0.bytes } }
    public mutating func unpacking(_ id: String) { move(id, from: [.fetching]) { $0.state = .unpacking } }
    public mutating func done(_ id: String, folder: String, leftOut: Int, at: Int64) {
        move(id, from: Self.working) { $0.state = .done; $0.folder = folder; $0.leftOut = leftOut; $0.finishedAt = at; $0.failure = nil }
    }
    public mutating func fail(_ id: String, _ why: DownloadFailure, at: Int64) {
        move(id, from: Self.working.union([.queued])) { $0.state = .failed; $0.failure = why; $0.finishedAt = at; $0.held = false }
    }

    /// A line under way, or waiting, goes back to waiting for a press. The driver stops the file itself. One being unpacked is let finish: it is seconds, and its files are on their way to their folder.
    public mutating func stop(_ id: String) { move(id, from: [.queued, .preparing, .fetching]) { $0.state = .queued; $0.held = true } }
    public mutating func stopAll() { for l in lines { stop(l.id) } }

    /// A press on Try again, or on a line left waiting: starts from nothing.
    public mutating func retry(_ id: String) {
        if let i = index(id), lines[i].state == .failed || (lines[i].state == .queued && lines[i].held) {
            lines[i] = DownloadLine(key: lines[i].key, format: lines[i].format, bytes: lines[i].bytes)
        }
    }

    /// Removes a line that is over; one under way stays.
    public mutating func clear(_ id: String) { if let i = index(id), lines[i].state == .done || lines[i].state == .failed { lines.remove(at: i) } }

    /// At the next start: what was not finished is waiting for a press (AC-35).
    public func restored() -> Downloads {
        Downloads(lines: lines.map { l in
            guard l.state != .done, l.state != .failed else { return l }
            return DownloadLine(key: l.key, format: l.format, bytes: l.bytes, held: true)
        })
    }

    /// Log out takes what was unfinished and leaves what was finished.
    public func afterLogOut() -> Downloads { Downloads(lines: lines.filter { $0.state == .done }) }

    // MARK: The file (`downloads.json`)

    public var encoded: Data {
        let e = JSONEncoder(); e.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        return (try? e.encode(File(v: 1, lines: lines))) ?? Data()
    }

    /// What was read back; a file that is not ours is empty, and a line that is not ours is dropped.
    public static func decode(_ data: Data) -> Downloads {
        guard let f = try? JSONDecoder().decode(Lossy.self, from: data) else { return Downloads() }
        var d = Downloads()
        for l in f.lines where isKey(l.key) && isFormat(l.format) && d.index(l.id) == nil { d.lines.append(l) }
        return d
    }
    private struct File: Codable { var v: Int; var lines: [DownloadLine] }
    private struct Lossy: Decodable {
        var lines: [DownloadLine]
        init(from decoder: Decoder) throws {
            struct Maybe: Decodable { var line: DownloadLine?; init(from d: Decoder) { line = try? DownloadLine(from: d) } }
            lines = try decoder.container(keyedBy: Key.self).decode([Maybe].self, forKey: .lines).compactMap(\.line)
        }
        enum Key: String, CodingKey { case lines }
    }

    /// One letter and digits (`a123`), and a format's own plain key: what an address is not.
    static func isKey(_ s: String) -> Bool { s.utf8.count >= 2 && s.utf8.count <= 22 && (s.utf8.first.map { $0 >= 97 && $0 <= 122 } ?? false) && s.utf8.dropFirst().allSatisfy { $0 >= 48 && $0 <= 57 } }
    static func isFormat(_ s: String) -> Bool { (1...16).contains(s.utf8.count) && s.utf8.allSatisfy { ($0 >= 97 && $0 <= 122) || ($0 >= 48 && $0 <= 57) || $0 == 45 } }

    // MARK: Formats and sizes

    public struct Format: Equatable, Sendable { public var key: String, name: String, kbps: Int }
    /// Bandcamp's formats, the whole ones first, and about how much a second of music takes in each.
    public static let formats: [Format] = [("flac", "FLAC", 850), ("alac", "ALAC", 880), ("wav", "WAV", 1411), ("aiff-lossless", "AIFF", 1411), ("mp3-320", "MP3 320", 320), ("mp3-v0", "MP3 V0", 245), ("aac-hi", "AAC", 285), ("vorbis", "Ogg Vorbis", 265)].map { Format(key: $0.0, name: $0.1, kbps: $0.2) }
    public static func name(_ key: String) -> String { formats.first { $0.key == key }?.name ?? key }
    /// AC-30: about how big, from the music's length, until Bandcamp gives its own size.
    public static func about(seconds: Double, format: String) -> Int64? { seconds > 0 ? formats.first { $0.key == format }.map { Int64(seconds * Double($0.kbps) * 125) } : nil }
    public static func size(_ bytes: Int64) -> String {
        let mb = Double(bytes) / 1e6
        return mb >= 1000 ? String(format: "%.1f GB", mb / 1000) : "\(max(1, Int(mb.rounded()))) MB"
    }

    // MARK: Waits and room

    public enum Asking: Equatable, Sendable { case after(ms: Int64), failed }

    /// AC-33: Bandcamp is still making the file. Asked again after 5 s, then twice the wait each time up to a minute; at ten minutes from the first ask it has failed (the last wait is cut to end there).
    public static func ask(since: Int64, now: Int64, attempt: Int) -> Asking {
        let left = since + 600_000 - now
        return left > 0 ? .after(ms: min(left, min(5_000 << Int64(min(max(attempt, 0), 4)), 60_000))) : .failed
    }

    /// AC-31: room for the files and their unpacking (twice their size) with a margin. A size not yet known counts for nothing: its page is read when its turn comes, and checked again then.
    public static func fits(_ sizes: [Int64?], free: Int64) -> Bool { free >= 2 * sizes.reduce(0) { $0 + ($1 ?? 0) } + margin }
    static let margin: Int64 = 64 << 20

    /// AC-34a: the answer is the file when its size is near the one given (the page's own is rounded, an archive and its listing differ a little); a page or a stub is not.
    public static func sizeIsRight(expected: Int64?, got: Int64) -> Bool {
        guard got > 0 else { return false }
        guard let e = expected, e > 0 else { return true }
        return got >= e / 2 && got <= e * 2 + (2 << 20)
    }
}
