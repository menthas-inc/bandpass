import Foundation

/// What may come out of what came down (spec 039 AC-34, AC-34a; impl-spec, Files). The names, the listing check and the "what is kept" decision are pure; `run` is the steps in their order, with the system's tools handed in.
public enum Unpack {
    public struct Placement: Equatable, Sendable { public var from: String; public var name: String }
    public enum Listing: Equatable, Sendable { case ok(entries: Int, bytes: Int64), refused }
    /// `notTheFile`: a page, a size far from the one given, or an archive that does not open. `unsafe`: a link, or a name that leads out. `folder`: it could not be written there.
    public enum Failure: Error, Equatable, Sendable { case notTheFile, noRoom, folder, unsafe }
    /// `folder`: where it is found again, an album's folder or a track's own file.
    public struct Done: Equatable, Sendable { public var folder: URL; public var placed: Int; public var leftOut: Int }

    public struct Tools: Sendable {
        /// The system's `zipinfo` on an archive: its listing as text.
        public var list: @Sendable (URL) throws -> String
        /// The system's `ditto -x -k`: the archive unpacked into an empty folder.
        public var extract: @Sendable (_ archive: URL, _ into: URL) throws -> Void
        public init(list: @escaping @Sendable (URL) throws -> String, extract: @escaping @Sendable (URL, URL) throws -> Void) { self.list = list; self.extract = extract }
    }

    // MARK: Names

    static let maxBytes = 200
    private static let bad: Set<Unicode.Scalar> = ["/", ":", "\\"]
    private static let worse: Set<Unicode.GeneralCategory> = [.control, .format, .lineSeparator, .paragraphSeparator, .surrogate, .privateUse, .unassigned]

    /// One name made safe: no `/ : \`, no control or invisible character, no leading dot or space, at most 200 bytes cut between characters, never empty.
    public static func clean(_ s: String) -> String {
        var scalars = String.UnicodeScalarView()
        for u in s.unicodeScalars { scalars.append(bad.contains(u) || worse.contains(u.properties.generalCategory) ? "_" : u) }
        var t = Substring(String(scalars)).drop { $0 == "." || $0.isWhitespace }
        t = t.reversed().drop { $0.isWhitespace }.reversed().reduce(into: Substring("")) { $0.append($1) }
        let n = cut(String(t), 200)
        return n.isEmpty ? "untitled" : n
    }

    /// A file's name made safe with its extension kept (the stem gives way to the 200 bytes).
    public static func cleanFile(_ s: String) -> String {
        let (stem, ext) = split(s)
        let e = ext.isEmpty ? "" : "." + clean(String(ext.dropFirst()))
        return clean(stem).prefix(0) == "" && e.isEmpty ? clean(s) : cut(clean(stem), 200 - e.utf8.count) + e
    }

    /// `name`, or `name 2.ext`, `name 3.ext`, ... the first not among `taken` (compared without regard to case: the disk does not tell them apart).
    public static func unique(_ name: String, taken: Set<String>) -> String {
        let t = Set(taken.map { $0.lowercased() })
        guard t.contains(name.lowercased()) else { return name }
        let (stem, ext) = split(name)
        for n in 2... {
            let suffix = " \(n)" + ext
            let candidate = cut(stem, maxBytes - suffix.utf8.count) + suffix
            if !t.contains(candidate.lowercased()) { return candidate }
        }
        return name
    }

    /// The first `limit` bytes of `s` that are whole characters.
    static func cut(_ s: String, _ limit: Int) -> String {
        var out = "", n = 0
        for c in s { n += c.utf8.count; if n > limit { break }; out.append(c) }
        return out
    }

    /// The text before the last dot and the dot with what follows, when that is an extension (1 to 12 bytes, not the whole name).
    private static func split(_ s: String) -> (String, String) {
        guard let dot = s.lastIndex(of: "."), dot != s.startIndex, (2...13).contains(s[dot...].utf8.count) else { return (s, "") }
        return (String(s[..<dot]), String(s[dot...]))
    }

    // MARK: What is kept

    private static let kept: Set<String> = ["mp3", "flac", "m4a", "aac", "ogg", "oga", "opus", "wav", "aif", "aiff", "alac", "jpg", "jpeg", "png", "gif", "webp", "tif", "tiff", "heic", "bmp", "txt", "pdf"]

    /// AC-34a: music, pictures, text and PDF by their ending; nothing hidden (a dot first, `__MACOSX`), nothing inside an app, nothing else.
    public static func keeps(_ path: String) -> Bool {
        let parts = path.split(separator: "/", omittingEmptySubsequences: true)
        guard let last = parts.last else { return false }
        if parts.contains(where: { $0.hasPrefix(".") || $0 == "__MACOSX" || $0.lowercased().hasSuffix(".app") }) { return false }
        return kept.contains(split(String(last)).1.dropFirst().lowercased())
    }

    /// Each file kept, flat in its folder under a clean name that nothing there (nor an earlier file of the plan) has; and how many were left out.
    public static func plan(_ files: [String], taken: Set<String>) -> (keep: [Placement], leftOut: Int) {
        var used = taken, keep: [Placement] = [], left = 0
        for f in files {
            guard keeps(f), let base = f.split(separator: "/").last else { left += 1; continue }
            let name = unique(cleanFile(String(base)), taken: used)
            used.insert(name); keep.append(Placement(from: f, name: name))
        }
        return (keep, left)
    }

    // MARK: The listing

    nonisolated(unsafe) private static let header = /^Zip file size: \d+ bytes, number of entries: (\d+)$/
    nonisolated(unsafe) private static let summary = /^(\d+) files?, (\d+) bytes uncompressed/
    nonisolated(unsafe) private static let entry = /^([-dlcbps?])\S{6,9}\s+\S+\s+\S+\s+\d+\s+\S+\s+\S+\s+\S+\s+\S+\s+(.+)$/

    /// `zipinfo`'s text, read line by line and nothing skipped: the header, one line for each entry, the summary. A line that is none of those (a name with a line break in it), a link or another special kind, an absolute path or a `..` anywhere, or counts that disagree, refuses the archive.
    public static func listing(_ text: String) -> Listing {
        var lines = text.split(separator: "\n", omittingEmptySubsequences: false)
        while lines.last?.isEmpty == true { lines.removeLast() }
        guard lines.count >= 3, lines[0].hasPrefix("Archive:"), let h = try? header.wholeMatch(in: lines[1]), let n = Int(h.1),
              let s = try? summary.firstMatch(in: lines[lines.count - 1]), let total = Int(s.1), let bytes = Int64(s.2), total == n, lines.count - 3 == n, n > 0 else { return .refused }
        for l in lines[2..<lines.count - 1] {
            guard let e = try? entry.wholeMatch(in: l), e.1 == "-" || e.1 == "d" else { return .refused }
            let name = String(e.2)
            if name.hasPrefix("/") || name.hasPrefix("\\") || name.split(whereSeparator: { $0 == "/" || $0 == "\\" }).contains("..") { return .refused }
        }
        return .ok(entries: n, bytes: bytes)
    }

    // MARK: The steps

    /// The answer is checked, the archive listed first (and opened only if clean), unpacked into `out` beside the file, walked with `lstat`, and each kept file moved to `<root>/<artist>/<album>/` (a bare track to `<root>/<artist>/`) at 0644 with the quarantine mark. A name that exists is never replaced. On any failure nothing is left in `root`.
    /// `file` is in a folder of ours made for it (`Caches/incoming/<uuid>/`); `name` is what the server called a bare file. `free` is the room on the disk.
    public static func run(file: URL, name: String, artist: String, album: String, expected: Int64?, free: Int64, into root: URL, tools: Tools) throws -> Done {
        let fm = FileManager.default
        guard let size = ((try? fm.attributesOfItem(atPath: file.path))?[.size] as? NSNumber)?.int64Value, Downloads.sizeIsRight(expected: expected, got: size) else { throw Failure.notTheFile }
        guard let head = try? FileHandle(forReadingFrom: file).read(upToCount: 16) else { throw Failure.notTheFile }
        let archive = head.starts(with: [0x50, 0x4B, 0x03, 0x04]), page = head.lazy.drop { $0 == 0x20 || $0 == 0x0A || $0 == 0x0D || $0 == 0xEF || $0 == 0xBB || $0 == 0xBF }.first == UInt8(ascii: "<")
        guard !page else { throw Failure.notTheFile }
        guard Downloads.fits([size], free: free) else { throw Failure.noRoom }

        var source = file.deletingLastPathComponent().appending(path: "out", directoryHint: .isDirectory), files: [String]
        if archive {
            guard let text = try? tools.list(file) else { throw Failure.notTheFile }
            guard case .ok(_, let bytes) = listing(text) else { throw Failure.unsafe }
            guard Downloads.fits([bytes], free: free) else { throw Failure.noRoom }
            do { try fm.createDirectory(at: source, withIntermediateDirectories: false); try tools.extract(file, source) } catch { throw Failure.notTheFile }
            files = try walk(source)
        } else {
            source = file.deletingLastPathComponent(); files = [file.lastPathComponent]
        }

        let artistDir = root.appending(path: clean(artist), directoryHint: .isDirectory)
        let dir = archive ? artistDir.appending(path: clean(album), directoryHint: .isDirectory) : artistDir
        let here = archive ? files : [name], origin = archive ? [:] : [name: file.lastPathComponent]
        let p = plan(here, taken: Set((try? fm.contentsOfDirectory(atPath: dir.path)) ?? []))
        if !archive && p.keep.isEmpty { throw Failure.notTheFile }

        var made: [URL] = [], moved: [URL] = []
        func undo() { for u in moved { try? fm.removeItem(at: u) }; for d in made.reversed() { try? fm.removeItem(at: d) } } // an empty folder only: removeItem on a folder we made, which holds nothing else
        do {
            guard fm.fileExists(atPath: root.path) else { throw Failure.folder }
            for d in [artistDir, dir] where !fm.fileExists(atPath: d.path) { try fm.createDirectory(at: d, withIntermediateDirectories: false); made.append(d) }
            for m in p.keep {
                let to = dir.appending(path: m.name)
                try fm.moveItem(at: source.appending(path: origin[m.from] ?? m.from), to: to)
                moved.append(to)
                try fm.setAttributes([.posixPermissions: 0o644], ofItemAtPath: to.path)
                let mark = "0081;\(String(UInt32(truncatingIfNeeded: Int(Date().timeIntervalSince1970)), radix: 16));Bandpass;"
                _ = setxattr(to.path, "com.apple.quarantine", mark, mark.utf8.count, 0, 0) // best effort: the files are the person's, the mark is the system's own
            }
        } catch { undo(); throw Failure.folder }
        return Done(folder: archive ? dir : moved[0], placed: p.keep.count, leftOut: p.leftOut)
    }

    /// Every regular file under `top`, relative; a link or any other kind of entry is unsafe. Each is looked at with `lstat`: `attributesOfItem` does not follow a link.
    static func walk(_ top: URL) throws -> [String] {
        let fm = FileManager.default
        var out: [String] = []
        func visit(_ rel: String) throws {
            for n in try fm.contentsOfDirectory(atPath: top.appending(path: rel).path) {
                let r = rel.isEmpty ? n : rel + "/" + n
                switch (try fm.attributesOfItem(atPath: top.appending(path: r).path))[.type] as? FileAttributeType {
                case .typeRegular: out.append(r)
                case .typeDirectory: try visit(r)
                default: throw Failure.unsafe
                }
            }
        }
        do { try visit("") } catch let f as Failure { throw f } catch { throw Failure.notTheFile }
        return out
    }
}

#if os(macOS)
extension Unpack.Tools {
    /// `/usr/bin/zipinfo` and `/usr/bin/ditto`, given paths of ours and nothing from a page (SEC-1).
    public static var system: Unpack.Tools {
        Unpack.Tools(list: { try output("/usr/bin/zipinfo", [$0.path]) }, extract: { _ = try output("/usr/bin/ditto", ["-x", "-k", "--noextattr", "--noacl", $0.path, $1.path]) })
    }

    private static func output(_ tool: String, _ args: [String]) throws -> String {
        let p = Process(), pipe = Pipe()
        p.executableURL = URL(fileURLWithPath: tool); p.arguments = args; p.standardOutput = pipe; p.standardError = FileHandle.nullDevice
        try p.run()
        let data = pipe.fileHandleForReading.readDataToEndOfFile()
        p.waitUntilExit()
        guard p.terminationStatus == 0 else { throw CocoaError(.fileReadCorruptFile) }
        return String(decoding: data, as: UTF8.self)
    }
}
#endif
