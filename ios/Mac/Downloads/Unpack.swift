import Foundation
import BPLogic

/// Puts a fetched file where it goes: the room is read from the disk, the folder's own grant is opened for the length of the call, and the system's `zipinfo` and `ditto` are handed paths of ours only (SEC-1).
nonisolated enum MacUnpack {
    /// Music / Bandpass, the real Music folder (the sandbox's `assets.music` right), until Settings names another.
    static var defaultFolder: URL {
        let home = getpwuid(getuid()).map { URL(fileURLWithPath: String(cString: $0.pointee.pw_dir)) } ?? FileManager.default.homeDirectoryForCurrentUser
        return home.appending(path: "Music/Bandpass", directoryHint: .isDirectory)
    }

    /// The folder (made if it is the default and not there yet); nil if it is gone or its grant is stale, which is `Unpack.Failure.folder`.
    static func place(_ fetched: FileFetcher.Fetched, artist: String, album: String, expected: Int64?, into folder: URL) throws -> Unpack.Done {
        let scoped = folder.startAccessingSecurityScopedResource()
        defer { if scoped { folder.stopAccessingSecurityScopedResource() } }
        if !FileManager.default.fileExists(atPath: folder.path), folder.standardizedFileURL.path == defaultFolder.standardizedFileURL.path {
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        }
        guard let there = free(folder), let here = free(fetched.file.deletingLastPathComponent()) else { throw Unpack.Failure.folder }
        return try Unpack.run(file: fetched.file, name: fetched.name, artist: artist, album: album, expected: expected, free: min(there, here), into: folder, tools: .system)
    }

    /// Bytes the disk can still give to something the person asked for; nil when the place is not there.
    static func free(_ url: URL) -> Int64? {
        (try? url.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]))?.volumeAvailableCapacityForImportantUsage
    }
}
