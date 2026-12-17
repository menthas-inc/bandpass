import AppKit
import BPData
import BPHost
import BPLogic
import BPModel
import Observation

/// Downloads of what the person owns (AC-30 to AC-36): the queue and who drives it. Kept in `downloads.json` as what was bought and in which format; no address is.
@MainActor @Observable final class DownloadStore {
    static let shared = DownloadStore()

    private(set) var model = Downloads()
    /// How far each file under way is, 0 to 1.
    private(set) var part: [String: Double] = [:]
    /// What is on this Mac and where, by the record's key (AC-36).
    private(set) var here: [String: URL] = [:]
    /// The person's purchases by key.
    private(set) var rows: [String: CollectionRow] = [:]
    private(set) var format = "flac"
    private(set) var folder = MacUnpack.defaultFolder
    /// Bandcamp's own sizes by key and format, for the records whose page was read this run; and the lengths pages know.
    private(set) var sizes: [String: [String: Int64]] = [:]
    private var lengths: [String: Double] = [:]

    @ObservationIgnored private let app = AppModel.shared
    @ObservationIgnored private let fetcher = FileFetcher()
    @ObservationIgnored private var jobs: [String: Task<Void, Never>] = [:]
    /// Stopped by a login that lapsed: they go on after the next one (AC-46a).
    @ObservationIgnored private var lapsed: Set<String> = []
    @ObservationIgnored private let file = URL.applicationSupportDirectory.appending(path: "Bandpass/downloads.json")

    /// Refusals in a row: after three nothing more is asked.
    @ObservationIgnored private var refused = 0

    /// One download is the person's press; a list of them goes at the background's pace and leaves the hour's last calls for plays and presses (docs/tech/decisions.md).
    private var call: Call { model.lines.filter { $0.state != .done && $0.state != .failed && !$0.held }.count > 1 ? app.g.background : app.g.press }

    /// Once, at the start: what was not finished is there, waiting for a press (AC-35).
    func start() {
        FileFetcher.clearIncoming()
        if let saved = Files.read(file) { model = Downloads.decode(Data(saved.utf8)).restored() }
        let g = app.g
        Task { for await f in await g.settings.downloadFormat() { format = f } }
        Task { for await b in await g.settings.downloadFolder() { open(b) } }
        Task { for await r in await g.db.collection.flow("owned") { rows = Dictionary(r.map { ($0.key, $0) }, uniquingKeysWith: { a, _ in a }) } }
    }

    // MARK: What can be downloaded

    /// A purchase whose files Bandcamp may give: a preorder has none yet.
    func can(_ key: String) -> Bool { app.owned.contains(key) && rows[key]?.preorder != true }
    /// The line that stands for a record: what is under way before what is over.
    func line(_ key: String) -> DownloadLine? { let l = model.lines.filter { $0.key == key }; return l.first { $0.state != .done && $0.state != .failed } ?? l.last }
    func busy(_ key: String) -> Bool { line(key).map { $0.state != .done && $0.state != .failed } ?? false }
    /// Bought in the last sixty days, not here and not in the list already, newest first (AC-31).
    var fresh: [CollectionRow] {
        let since = nowMs() / 1000 - 60 * 86_400, listed = Set(model.lines.filter { $0.state != .done }.map(\.key))
        return rows.values.filter { $0.added > since && !$0.preorder && here[$0.key] == nil && !listed.contains($0.key) }.sorted { ($0.added, $0.key) > ($1.added, $1.key) }
    }
    /// A page that read a record knows how long it is.
    func knows(_ key: String, seconds: Double) { if seconds > 0, lengths[key] != seconds { lengths[key] = seconds } }
    /// About how big; Bandcamp's own size once its page was read. Where no page gave the length, a track counts as four and a half minutes.
    func bytes(_ key: String, _ format: String) -> Int64? {
        // shortcut: the collection's list gives no lengths to the database, when the guess is seen to be far off keep them there.
        sizes[key]?[format] ?? Downloads.about(seconds: lengths[key] ?? Double(rows[key].map { max($0.trackCount, $0.type == "t" ? 1 : 0) } ?? 0) * 270, format: format)
    }
    func bytes(_ keys: [String], _ format: String) -> Int64? { let all = keys.compactMap { bytes($0, format) }; return all.isEmpty ? nil : all.reduce(0, +) }

    // MARK: Presses

    func download(_ keys: [String], as f: String? = nil) {
        let f = f ?? format, on = keys.filter { can($0) && !busy($0) && !(here[$0] != nil && line($0)?.format == f) }
        guard !on.isEmpty else { app.say(keys.allSatisfy { here[$0] != nil } ? "Already on this Mac" : "Already downloading"); return }
        let rest = model.lines.filter { $0.state != .done && $0.state != .failed }.map(\.bytes)
        if let free = MacUnpack.free(standing), !Downloads.fits(rest + on.map { bytes($0, f) }, free: free) {
            app.say("Not enough room on this disk\(bytes(on, f).map { ": about \(Downloads.size(2 * $0)) is needed" } ?? "")"); return
        }
        change { for k in on { $0.add(key: k, format: f, bytes: bytes(k, f)) } }
        if on.count > 1 { app.nav.panel = .downloads }
        app.say("Downloading \(on.count > 1 ? "\(on.count.formatted()) purchases" : rows[on[0]]?.title ?? "it") in \(Downloads.name(f))")
    }
    func stop(_ id: String) { jobs[id]?.cancel(); lapsed.remove(id); change { $0.stop(id) } }
    func stopAll() { for l in model.lines { stop(l.id) } }
    func again(_ id: String) { change { $0.retry(id) } }
    func startAll() { change { for l in $0.lines where l.held { $0.retry(l.id) } } }
    func clear(_ id: String) { change { $0.clear(id) } }
    /// Log out takes what was unfinished; what is on the disk stays the person's (AC-50).
    func logOut() { for j in jobs.values { j.cancel() }; jobs = [:]; lapsed = []; sizes = [:]; change { $0 = $0.afterLogOut() } }
    func loggedIn() { let on = lapsed; lapsed = []; if !on.isEmpty { change { for id in on { $0.retry(id) } } } }

    func show(_ key: String) { if let u = here[key] { NSWorkspace.shared.activateFileViewerSelecting([u]) } }
    func showFolder() { NSWorkspace.shared.open(standing) }

    /// The formats' real sizes, read when the list of formats is opened.
    func look(_ key: String) async { if sizes[key] == nil { _ = try? await page(key) } }

    // MARK: The folder

    /// The folder itself, or what stands over it until the first file makes it.
    private var standing: URL { FileManager.default.fileExists(atPath: folder.path) ? folder : folder.deletingLastPathComponent() }
    /// The grant on a chosen folder is held while the app runs: the marks look into it.
    private func open(_ bookmark: Data?) {
        folder.stopAccessingSecurityScopedResource()
        var stale = false
        if let bookmark, let u = try? URL(resolvingBookmarkData: bookmark, options: .withSecurityScope, bookmarkDataIsStale: &stale) {
            _ = u.startAccessingSecurityScopedResource(); folder = u
            if stale, let b = try? u.bookmarkData(options: .withSecurityScope) { let s = app.g.settings; Task { await s.downloadFolder(b) } }
        } else { folder = MacUnpack.defaultFolder }
        check()
    }
    func choose() {
        let p = NSOpenPanel(); p.canChooseDirectories = true; p.canChooseFiles = false; p.canCreateDirectories = true; p.prompt = "Choose"; p.directoryURL = standing
        guard p.runModal() == .OK, let u = p.url else { return }
        guard let b = try? u.bookmarkData(options: .withSecurityScope) else { app.say("Couldn't use that folder"); return }
        let s = app.g.settings; Task { await s.downloadFolder(b) }
    }
    func choose(format f: String) { let s = app.g.settings; Task { await s.downloadFormat(f) } }

    /// Which of the finished are still where they were put; also when the app comes to the front.
    func check() {
        var now: [String: URL] = [:]
        for l in model.lines where l.state == .done { if let p = l.folder, FileManager.default.fileExists(atPath: p) { now[l.key] = URL(fileURLWithPath: p) } }
        if now != here { here = now }
    }

    // MARK: The driver

    private func change(_ f: (inout Downloads) -> Void) {
        var m = model; f(&m)
        guard m != model else { return }
        model = m
        _ = Files.write(String(decoding: m.encoded, as: UTF8.self), to: file)
        check()
        for id in m.startable() { if let l = m.lines.first(where: { $0.id == id }) {
            // One stopped a moment ago lets go of its file first.
            let before = jobs[id]
            model.begin(id); part[id] = 0; jobs[id] = Task { await before?.value; await run(id, l) }
        } }
    }

    /// `line`: this one failed, in its words. `all`: nothing more can be asked now, so every line waits.
    private enum Stopped: Error { case line(DownloadFailure), all(Failure) }
    private func got<T>(_ g: Got<T>, shape: DownloadFailure = .noFormat) throws -> T {
        try Task.checkCancellation()
        switch g {
        case .ok(let v): return v
        case .fail(.shape): throw Stopped.line(shape)
        case .fail(.network): throw Stopped.line(.network)
        case .fail(.http): throw Stopped.line(.notReady)
        case .fail(let f): throw Stopped.all(f)
        }
    }

    /// The purchase, its page: every format with its size. The list of purchases is read first where it does not hold this one.
    private func page(_ key: String) async throws -> [FileFormat] {
        let g = app.g, fan = try got(await Who.fanId(call))
        if await g.db.collection.one("owned", key) == nil, let f = try await g.collection.read(call, .owned, fanId: fan) { _ = try got(Got<Int>.fail(f)) }
        guard let row = await g.db.collection.one("owned", key), row.added > 0 else { throw Stopped.line(.noFormat) }
        let ask = try got(await Collections.fetchPage(call, OwnedPurchase(fanId: fan, key: key, at: row.added, same: await g.db.collection.boughtAt("owned", row.added), cached: true)))
        let formats = try got(DownloadPage.formats(try got(await call(ask).body())))
        sizes[key] = Dictionary(formats.compactMap { f in f.bytes.map { (f.key, $0) } }, uniquingKeysWith: { a, _ in a })
        return formats
    }

    /// The file's address once Bandcamp has made it (AC-33).
    private func ready(_ f: FileFormat) async throws -> Signed {
        let since = nowMs()
        var attempt = 0, ask = DownloadPage.status(f, rand: Int.random(in: 0..<1_000_000_000)), at = f.signed
        while true {
            guard let now = ask else { throw Stopped.line(.notTheFile) }
            switch DownloadPage.ready(try got(await call(now).body(), shape: .notReady), base: at) {
            case .file(let u): return u
            case .failed: throw Stopped.line(.notReady)
            case .wait(let next):
                guard case .after(let ms) = Downloads.ask(since: since, now: nowMs(), attempt: attempt) else { throw Stopped.line(.notReady) }
                try await Task.sleep(for: .milliseconds(ms))
                attempt += 1; at = next; ask = DownloadPage.status(next)
            }
        }
    }

    /// The file, from its page down. A connection that drops is tried twice more from the start, since an address is good for one go.
    private func file(_ id: String, _ line: DownloadLine) async throws -> (FileFetcher.Fetched, Int64?) {
        for wait in [2, 10] {
            do { return try await once(id, line) } catch Stopped.line(.network), FileFetcher.Failure.network {
                try Task.checkCancellation()
                guard app.online else { break }
                part[id] = 0; try await Task.sleep(for: .seconds(wait))
            }
        }
        return try await once(id, line)
    }
    private func once(_ id: String, _ line: DownloadLine) async throws -> (FileFetcher.Fetched, Int64?) {
        guard let f = try await page(line.key).first(where: { $0.key == line.format }) else { throw Stopped.line(.noFormat) }
        // The real size, before the file is asked for (AC-31).
        if let free = MacUnpack.free(standing), !Downloads.fits([f.bytes], free: free) { throw Stopped.line(.noRoom) }
        let address = try await ready(f)
        try Task.checkCancellation()
        change { $0.fetching(id, bytes: f.bytes) }
        return (try await fetcher.fetch(address) { [weak self] in if self?.jobs[id] != nil { self?.part[id] = $0 } }, f.bytes)
    }

    private func run(_ id: String, _ line: DownloadLine) async {
        let done = Native.backgroundTask()
        defer { done(); if !Task.isCancelled { jobs[id] = nil; part[id] = nil } }
        do {
            #if DEBUG
            if Bandpass.demo { try await pretend(id, line); return }
            #endif
            let (file, size) = try await file(id, line)
            defer { FileFetcher.discard(file) }
            try Task.checkCancellation()
            guard let row = await app.g.db.collection.one("owned", line.key) else { throw Stopped.line(.noFormat) }
            change { $0.unpacking(id) }
            let into = folder
            let put = try await offMain { Result { try MacUnpack.place(file, artist: row.artist, album: row.title, expected: size, into: into) } }.get()
            change { $0.done(id, folder: put.folder.path, leftOut: put.leftOut, at: nowMs()) }
            refused = 0
            if !model.lines.contains(where: { $0.state != .done && $0.state != .failed }) { app.say("Downloads finished") }
        } catch {
            if Task.isCancelled { return }
            #if DEBUG
            FileHandle.standardError.write(Data("drive: download stopped at \(model.lines.first { $0.id == id }?.state as Any): \(type(of: error)) \((error as? Stopped).map { "\($0)" } ?? (error as? FileFetcher.Failure).map { "\($0)" } ?? "")\n".utf8))
            #endif
            switch error {
            case Stopped.all(let f):
                if f == .loggedOut { Session.shared.lapsed() }
                let on = model.lines.filter { $0.state != .done && $0.state != .failed && !$0.held }.map(\.id)
                if f == .loggedOut { lapsed = Set(on) }
                jobs[id] = nil
                for o in on { jobs[o]?.cancel() }
                change { $0.stopAll() }
                app.say(app.failed(f, "Couldn't download"))
            case Stopped.line(let why): fail(id, why)
            case FileFetcher.Failure.notTheFile, Unpack.Failure.notTheFile: fail(id, .notTheFile)
            case Unpack.Failure.noRoom: fail(id, .noRoom)
            case Unpack.Failure.folder: fail(id, .folder)
            case Unpack.Failure.unsafe: fail(id, .unsafe)
            default: fail(id, .network)
            }
        }
    }
    private func fail(_ id: String, _ why: DownloadFailure) {
        refused = why == .notReady ? refused + 1 : 0
        let enough = refused >= 3
        if enough { refused = 0; for (o, j) in jobs where o != id { j.cancel() } }
        change { $0.fail(id, why, at: nowMs()); if enough { $0.stopAll() } }
        if enough { app.say("Bandcamp isn't handing out files now") }
    }

    #if DEBUG
    /// The made-up session's files: the steps and the words, and an empty folder of the app's own.
    private func pretend(_ id: String, _ line: DownloadLine) async throws {
        try await Task.sleep(for: .seconds(1.5))
        if line.key.hasSuffix("7") { throw Stopped.line(.network) }
        let b = line.bytes ?? 90_000_000
        change { $0.fetching(id, bytes: b) }
        for n in 1...40 { try await Task.sleep(for: .milliseconds(150)); part[id] = Double(n) / 40 }
        change { $0.unpacking(id) }
        try await Task.sleep(for: .seconds(0.5))
        let at = FileFetcher.incoming.appending(path: line.key)
        try FileManager.default.createDirectory(at: at, withIntermediateDirectories: true)
        change { $0.done(id, folder: at.path, leftOut: line.key.hasSuffix("3") ? 2 : 0, at: nowMs()) }
    }
    #endif
}

extension DownloadLine {
    /// What the line says.
    @MainActor func words(_ part: Double?) -> String {
        let name = Downloads.name(format), size = bytes.map(Downloads.size)
        switch state {
        case .queued: return "Waiting"
        case .preparing: return "Getting it ready"
        case .fetching: return [name, size.map { "\(Downloads.size(Int64((part ?? 0) * Double(bytes ?? 0)))) of \($0)" }].compactMap { $0 }.joined(separator: " · ")
        case .unpacking: return "Unpacking"
        case .done: return [name, size, leftOut > 0 ? (leftOut == 1 ? "1 other file left out" : "\(leftOut) other files left out") : nil].compactMap { $0 }.joined(separator: " · ")
        case .failed:
            switch failure {
            case .notTheFile: return "Bandcamp sent something else"
            case .noRoom: return "Not enough room on this disk"
            case .folder: return "Couldn't write to the folder"
            case .unsafe: return "The files weren't safe to unpack"
            case .notReady: return "Bandcamp couldn't make it ready"
            case .noFormat: return "Bandcamp doesn't offer it in \(name)"
            case .loggedOut: return "Log in to download"
            case .network, nil: return "The connection dropped"
            }
        }
    }
}
