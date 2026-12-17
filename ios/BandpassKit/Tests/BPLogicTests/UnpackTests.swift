import Foundation
import Testing
@testable import BPLogic

/// Spec 039, 4.3 (AC-34, AC-34a): what may come out of what came down. Archives are built here, in a folder of the test's own, and read by the system's own `zipinfo` and `ditto`.
struct ZipEntry { var name: String; var data = Data(); var mode: UInt32 = 0o100644 }

/// A stored (uncompressed) zip with the Unix mode in each entry's attributes, so a link or a name that leads out can be made, which `zip` itself will not do.
func makeZip(_ entries: [ZipEntry]) -> Data {
    var crcTable = [UInt32](repeating: 0, count: 256)
    for n in 0..<256 { var c = UInt32(n); for _ in 0..<8 { c = c & 1 == 1 ? 0xEDB88320 ^ (c >> 1) : c >> 1 }; crcTable[n] = c }
    func crc(_ d: Data) -> UInt32 { ~d.reduce(UInt32.max) { crcTable[Int(($0 ^ UInt32($1)) & 0xFF)] ^ ($0 >> 8) } }
    var out = Data(), central = Data()
    func put<T: FixedWidthInteger>(_ d: inout Data, _ v: T) { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }
    for e in entries {
        let name = Data(e.name.utf8), c = crc(e.data), offset = UInt32(out.count)
        put(&out, UInt32(0x04034b50)); put(&out, UInt16(20)); put(&out, UInt16(0x0800)); put(&out, UInt16(0)); put(&out, UInt16(0)); put(&out, UInt16(0x0021))
        put(&out, c); put(&out, UInt32(e.data.count)); put(&out, UInt32(e.data.count)); put(&out, UInt16(name.count)); put(&out, UInt16(0)); out.append(name); out.append(e.data)
        put(&central, UInt32(0x02014b50)); put(&central, UInt16(0x031E)); put(&central, UInt16(20)); put(&central, UInt16(0x0800)); put(&central, UInt16(0)); put(&central, UInt16(0)); put(&central, UInt16(0x0021))
        put(&central, c); put(&central, UInt32(e.data.count)); put(&central, UInt32(e.data.count)); put(&central, UInt16(name.count)); put(&central, UInt16(0)); put(&central, UInt16(0))
        put(&central, UInt16(0)); put(&central, UInt16(0)); put(&central, e.mode << 16); put(&central, offset); central.append(name)
    }
    let start = UInt32(out.count)
    out.append(central)
    put(&out, UInt32(0x06054b50)); put(&out, UInt16(0)); put(&out, UInt16(0)); put(&out, UInt16(entries.count)); put(&out, UInt16(entries.count)); put(&out, UInt32(central.count)); put(&out, start); put(&out, UInt16(0))
    return out
}

/// One test's folders: a Music folder, and the incoming folder the file came to.
final class Env {
    let base = FileManager.default.temporaryDirectory.resolvingSymlinksInPath().appending(path: "bp-unpack-\(UUID().uuidString)")
    var root: URL { base.appending(path: "Music") }
    var work: URL { base.appending(path: "incoming/u1") }
    init() { try! FileManager.default.createDirectory(at: root, withIntermediateDirectories: true); try! FileManager.default.createDirectory(at: work, withIntermediateDirectories: true) }
    deinit { try? FileManager.default.removeItem(at: base) }
    @discardableResult func put(_ data: Data, as name: String = "file.zip") -> URL { let u = work.appending(path: name); try! data.write(to: u); return u }
    /// Every path under `url`, relative, with a slash after a folder.
    func tree(_ url: URL? = nil) -> [String] {
        let top = url ?? base, fm = FileManager.default
        return ((try? fm.subpathsOfDirectory(atPath: top.path)) ?? []).map { p in
            p + ((try? fm.attributesOfItem(atPath: top.appending(path: p).path))?[.type] as? FileAttributeType == .typeDirectory ? "/" : "")
        }.sorted()
    }
    func run(_ file: URL, name: String = "file.zip", expected: Int64? = nil, free: Int64 = 1 << 40, tools: Unpack.Tools = .system) throws -> Unpack.Done {
        try Unpack.run(file: file, name: name, artist: "Artist", album: "Album", expected: expected, free: free, into: root, tools: tools)
    }
}

final class Counter: @unchecked Sendable { private let l = NSLock(); private var n = 0; var count: Int { l.withLock { n } }; func bump() { l.withLock { n += 1 } } }

@Suite struct UnpackNamesTests {
    @Test func namesLoseWhatCouldLeadOutOrHide() {
        #expect(Unpack.clean("../x") == "_x"); #expect(Unpack.clean("/etc/x") == "_etc_x"); #expect(Unpack.clean("a/b") == "a_b"); #expect(Unpack.clean("a:b") == "a_b"); #expect(Unpack.clean("a\\b") == "a_b")
        #expect(Unpack.clean(".hidden") == "hidden"); #expect(Unpack.clean("...") == "untitled"); #expect(Unpack.clean("..") == "untitled"); #expect(Unpack.clean("") == "untitled"); #expect(Unpack.clean("  ") == "untitled")
        #expect(Unpack.clean("a\u{0}b\u{7}c\u{1B}d\u{7F}e\n") == "a_b_c_d_e_"); #expect(Unpack.clean("song\u{202E}cgp.exe") == "song_cgp.exe")
        #expect(Unpack.clean("Björk - Débâcle ✓") == "Björk - Débâcle ✓", "an ordinary name is left as it is")
    }

    @Test func aLongNameIsCutAtTwoHundredBytesNeverInsideACharacter() {
        for unit in ["é", "😀", "日", "a", "e\u{301}"] {
            let n = Unpack.clean(String(repeating: unit, count: 400))
            #expect(n.utf8.count <= 200 && n.utf8.count > 190, "\(unit)"); #expect(String(validatingUTF8: Array(n.utf8CString)) == n)
            #expect(n.unicodeScalars.allSatisfy { $0 != "\u{FFFD}" })
        }
        let f = Unpack.cleanFile(String(repeating: "é", count: 300) + ".flac")
        #expect(f.hasSuffix(".flac") && f.utf8.count <= 200); #expect(Unpack.cleanFile("x/y.FLAC") == "x_y.FLAC"); #expect(Unpack.cleanFile(".bashrc") == "bashrc")
        #expect(Unpack.cleanFile("a.b.mp3") == "a.b.mp3"); #expect(Unpack.cleanFile("noext") == "noext")
    }

    @Test func twoNamesThatCleanToTheSameAreKeptApartAndNothingTakenIsReused() {
        #expect(Unpack.unique("a_b.flac", taken: []) == "a_b.flac")
        #expect(Unpack.unique("a_b.flac", taken: ["a_b.flac"]) == "a_b 2.flac")
        #expect(Unpack.unique("a_b.flac", taken: ["A_B.FLAC", "a_b 2.flac"]) == "a_b 3.flac", "the disk does not tell cases apart")
        #expect(Unpack.unique("noext", taken: ["noext"]) == "noext 2")
        let long = String(repeating: "x", count: 196) + ".flac"
        let u = Unpack.unique(long, taken: [long]); #expect(u != long && u.utf8.count <= 200 && u.hasSuffix(" 2.flac"))
        #expect(Unpack.plan(["a:b.flac", "a\\b.flac", "A_B.flac"], taken: []).keep.map(\.name) == ["a_b.flac", "a_b 2.flac", "A_B 3.flac"])
    }

    @Test func onlyMusicPicturesTextAndPdfAreKeptAndNothingHiddenOrRunnable() {
        for ok in ["song.flac", "01 Song.MP3", "a.m4a", "a.ogg", "a.opus", "a.wav", "a.aif", "a.aiff", "a.aac", "a.alac", "cover.JPG", "cover.png", "a.jpeg", "a.gif", "a.webp", "readme.TXT", "booklet.pdf", "CD1/01.flac"] { #expect(Unpack.keeps(ok), "\(ok)") }
        for no in [".DS_Store", "__MACOSX/._song.flac", "._song.flac", "dir/.hidden.flac", "Thing.app/Contents/MacOS/run", "Thing.app/Contents/Resources/a.png", "run.sh", "a.exe", "a.command", "a.pkg", "a.dmg", "a.webloc", "a.html",
                   "song.flac.exe", "noext", "a.", "flac", "a.zip", "a.mp3.app/x.mp3", ""] { #expect(!Unpack.keeps(no), "\(no)") }
    }

    @Test func aPlanKeepsTheFilesAndCountsTheRestAndNeverTakesAFolderOrANameInUse() {
        let p = Unpack.plan(["01 a.flac", "Thing.app/Contents/MacOS/run", ".DS_Store", "cover.jpg", "sub/01 a.flac", "x.exe"], taken: ["cover.jpg"])
        #expect(p.leftOut == 3)
        #expect(p.keep.map(\.from) == ["01 a.flac", "cover.jpg", "sub/01 a.flac"])
        #expect(p.keep.map(\.name) == ["01 a.flac", "cover 2.jpg", "01 a 2.flac"], "a file goes beside what is there, flat in its folder")
    }
}

@Suite struct UnpackListingTests {
    static let zipinfo = "/usr/bin/zipinfo"
    func list(_ entries: [ZipEntry]) throws -> Unpack.Listing {
        let env = Env(); let url = env.put(makeZip(entries))
        // zipinfo itself may refuse an odd archive: that is a refusal too
        return (try? Unpack.Tools.system.list(url)).map(Unpack.listing) ?? .refused
    }

    @Test func aCleanArchiveIsOkWithItsCountAndUncompressedSize() throws {
        let l = try list([ZipEntry(name: "a song.flac", data: Data(repeating: 1, count: 10)), ZipEntry(name: "sub/", mode: 0o040755), ZipEntry(name: "sub/c.jpg", data: Data(repeating: 2, count: 5))])
        #expect(l == .ok(entries: 3, bytes: 15))
    }

    @Test func aLinkAnAbsolutePathADotDotOrAnOddNameRefusesTheWholeArchive() throws {
        let song = ZipEntry(name: "song.flac", data: Data([1]))
        for bad in [ZipEntry(name: "../x"), ZipEntry(name: "a/../../x"), ZipEntry(name: "a/.."), ZipEntry(name: "/etc/x"), ZipEntry(name: "\\evil"), ZipEntry(name: "a\\..\\x"),
                    ZipEntry(name: "lnk", data: Data("/etc/passwd".utf8), mode: 0o120777), ZipEntry(name: "dev", mode: 0o020644), ZipEntry(name: "fifo", mode: 0o010644)] {
            #expect(try list([song, bad]) == .refused, "\(bad.name.debugDescription)")
        }
        // the system's zipinfo shows a control character as "?", so a name with a line break is one line; it is cleaned when it is placed
        #expect(try list([song, ZipEntry(name: "a\nb.flac", data: Data([1]))]) == .ok(entries: 2, bytes: 2))
        #expect(try list([song, ZipEntry(name: "a\n/../../x", data: Data([1]))]) == .refused)
        #expect(try list([song, ZipEntry(name: "a..b/..c.flac", data: Data([1]))]) == .ok(entries: 2, bytes: 2), "dots inside a name are only dots")
    }

    /// A name with a line break in it splits one entry over two lines of zipinfo's text; the second must not be skipped as noise.
    @Test func aNameWithALineBreakCannotHideWhatFollowsIt() {
        let head = "Archive:  x.zip\nZip file size: 100 bytes, number of entries: 2\n-rw-r--r--  3.0 unx        1 tx stor 26-Dec-17 13:54 song.flac\n"
        let tail = "\n2 files, 2 bytes uncompressed, 2 bytes compressed:  0.0%\n"
        #expect(Unpack.listing(head + "-rw-r--r--  3.0 unx        1 tx stor 26-Dec-17 13:54 fine.flac" + tail) == .ok(entries: 2, bytes: 2))
        #expect(Unpack.listing(head + "-rw-r--r--  3.0 unx        1 tx stor 26-Dec-17 13:54 a\n/../../x" + tail) == .refused)
        #expect(Unpack.listing(head + "-rw-r--r--  3.0 unx        1 tx stor 26-Dec-17 13:54 ../x" + tail) == .refused)
        #expect(Unpack.listing(head + "lrwxr-xr-x  3.0 unx        1 bx stor 26-Dec-17 13:54 lnk" + tail) == .refused)
        #expect(Unpack.listing(head + "-rw-r--r--  3.0 unx        1 tx stor 26-Dec-17 13:54 fine.flac" + tail.replacingOccurrences(of: "2 files", with: "3 files")) == .refused, "counts that disagree")
    }

    @Test func textThatIsNotAListingIsRefused() {
        for t in ["", "Empty zipfile.\n", "Archive:  x.zip\nZip file size: 1 bytes, number of entries: 0\n", "garbage", "Archive:  x.zip\n-rw-r--r--  3.0 unx  3 tx stor 26-Dec-17 13:54 a.flac\n"] { #expect(Unpack.listing(t) == .refused, "\(t.debugDescription)") }
    }
}

@Suite struct UnpackRunTests {
    func album(_ extra: [ZipEntry] = []) -> Data { makeZip([ZipEntry(name: "Artist - Album - 01 One.flac", data: Data(repeating: 7, count: 100)), ZipEntry(name: "Artist - Album - 02 Two.flac", data: Data(repeating: 8, count: 100)), ZipEntry(name: "cover.jpg", data: Data(repeating: 9, count: 50)), ZipEntry(name: "notes.txt", data: Data("hi".utf8))] + extra) }

    @Test func anAlbumBecomesAFolderOfItsFilesUnderItsArtistsWithTheRightModeAndMark() throws {
        let env = Env(), file = env.put(album())
        let d = try env.run(file, expected: 400)
        #expect(d.placed == 4 && d.leftOut == 0 && d.folder.path == env.root.appending(path: "Artist/Album").path)
        #expect(env.tree(env.root) == ["Artist/", "Artist/Album/", "Artist/Album/Artist - Album - 01 One.flac", "Artist/Album/Artist - Album - 02 Two.flac", "Artist/Album/cover.jpg", "Artist/Album/notes.txt"])
        let f = d.folder.appending(path: "cover.jpg")
        #expect((try FileManager.default.attributesOfItem(atPath: f.path)[.posixPermissions] as? Int) == 0o644)
        #expect(getxattr(f.path, "com.apple.quarantine", nil, 0, 0, 0) > 0, "the quarantine mark")
    }

    @Test func anAppAHiddenFileAndASongKeepsTheSongAndCountsTwoLeftOut() throws {
        let env = Env(), file = env.put(makeZip([ZipEntry(name: "Thing.app/Contents/MacOS/run", data: Data([1]), mode: 0o100755), ZipEntry(name: ".DS_Store", data: Data([1])), ZipEntry(name: "song.flac", data: Data([1, 2]))]))
        let d = try env.run(file)
        #expect(d.placed == 1 && d.leftOut == 2); #expect(env.tree(env.root) == ["Artist/", "Artist/Album/", "Artist/Album/song.flac"])
    }

    @Test func aBadEntryFailsTheDownloadUnopenedAndLeavesNothingAnywhere() throws {
        for bad in [ZipEntry(name: "../x", data: Data([1])), ZipEntry(name: "/etc/x", data: Data([1])), ZipEntry(name: "lnk", data: Data("/etc/passwd".utf8), mode: 0o120777), ZipEntry(name: "a/../../x", data: Data([1]))] {
            let env = Env(), opened = Counter()
            let tools = Unpack.Tools(list: Unpack.Tools.system.list, extract: { a, o in opened.bump(); try Unpack.Tools.system.extract(a, o) })
            let file = env.put(makeZip([ZipEntry(name: "song.flac", data: Data([1])), bad]))
            #expect(throws: Unpack.Failure.unsafe) { try env.run(file, tools: tools) }
            #expect(opened.count == 0, "never opened"); #expect(env.tree(env.root).isEmpty); #expect(env.tree(env.work) == ["file.zip"], "\(bad.name)")
            #expect(env.tree().filter { !$0.hasPrefix("incoming") && !$0.hasPrefix("Music") }.isEmpty, "nothing beside either")
        }
    }

    @Test func aLinkThatAppearsAfterOpeningIsStillRefusedAndRolledBack() throws {
        let env = Env(), file = env.put(album())
        let tools = Unpack.Tools(list: Unpack.Tools.system.list, extract: { a, o in
            try Unpack.Tools.system.extract(a, o)
            try FileManager.default.createSymbolicLink(at: o.appending(path: "sneaky.flac"), withDestinationURL: URL(fileURLWithPath: "/etc/passwd"))
        })
        #expect(throws: Unpack.Failure.unsafe) { try env.run(file, tools: tools) }
        #expect(env.tree(env.root).isEmpty)
    }

    @Test func aNameThatExistsIsNeverReplaced() throws {
        let env = Env(), dir = env.root.appending(path: "Artist/Album")
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try Data("old".utf8).write(to: dir.appending(path: "cover.jpg"))
        let d = try env.run(env.put(album()))
        #expect(try Data(contentsOf: dir.appending(path: "cover.jpg")) == Data("old".utf8)); #expect(d.placed == 4)
        #expect(env.tree(dir).contains("cover 2.jpg")); #expect(try Data(contentsOf: dir.appending(path: "cover 2.jpg")) == Data(repeating: 9, count: 50))
    }

    @Test func tooLittleRoomStartsNothing() throws {
        let env = Env(), opened = Counter()
        let tools = Unpack.Tools(list: Unpack.Tools.system.list, extract: { a, o in opened.bump(); try Unpack.Tools.system.extract(a, o) })
        let file = env.put(album())
        #expect(throws: Unpack.Failure.noRoom) { try env.run(file, free: 1_000, tools: tools) }
        #expect(opened.count == 0); #expect(env.tree(env.root).isEmpty)
    }

    @Test func aPageOrAFileOfAnotherSizeIsNotTheFile() throws {
        let env = Env()
        let page = env.put(Data("<!DOCTYPE html><html>Client Challenge</html>".utf8), as: "page.zip")
        #expect(throws: Unpack.Failure.notTheFile) { try env.run(page) }
        let page2 = env.put(Data("<html>".utf8), as: "x.flac")
        #expect(throws: Unpack.Failure.notTheFile) { try env.run(page2, name: "x.flac") }
        #expect(throws: Unpack.Failure.notTheFile) { try env.run(env.put(album(), as: "a.zip"), expected: 50_000_000_000) }
        #expect(throws: Unpack.Failure.notTheFile) { try env.run(env.put(Data(), as: "empty.zip")) }
        #expect(throws: Unpack.Failure.notTheFile) { try env.run(env.put(Data("PK\u{3}\u{4}garbage".utf8), as: "bad.zip")) }
        #expect(env.tree(env.root).isEmpty)
    }

    @Test func aSingleTrackIsAFileInItsArtistsFolderToldApartByWhatIsInIt() throws {
        let env = Env(), file = env.put(Data("fLaC".utf8) + Data(repeating: 3, count: 50), as: "download")
        let d = try env.run(file, name: "Artist - Song: One.flac", expected: 54)
        #expect(d.placed == 1 && d.leftOut == 0 && d.folder.path == env.root.appending(path: "Artist/Artist - Song_ One.flac").path, "a track is found by its own file: its artist's folder holds others")
        #expect(env.tree(env.root) == ["Artist/", "Artist/Artist - Song_ One.flac"])
        #expect(throws: Unpack.Failure.notTheFile, "a bare file of a kind we do not keep") { try env.run(env.put(Data("MZ".utf8) + Data(repeating: 1, count: 40), as: "d2"), name: "setup.exe") }
    }

    @Test func aFolderThatCannotBeWrittenFailsWithoutLeavingHalfAFile() throws {
        let env = Env(), file = env.put(album())
        try FileManager.default.setAttributes([.posixPermissions: 0o500], ofItemAtPath: env.root.path)
        defer { try? FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: env.root.path) }
        #expect(throws: Unpack.Failure.folder) { try env.run(file) }
        #expect(env.tree(env.root).isEmpty)
    }
}
