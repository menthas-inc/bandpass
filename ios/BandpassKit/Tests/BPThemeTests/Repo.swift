import Foundation

/// The repo's root: BANDPASS_REPO when set, else the first folder up from this file that holds the Tide tokens.
enum Repo {
    static let root: URL = {
        if let env = ProcessInfo.processInfo.environment["BANDPASS_REPO"] { return URL(fileURLWithPath: env) }
        var dir = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
        while dir.path != "/" {
            if FileManager.default.fileExists(atPath: dir.appendingPathComponent("design/android/tide/tokens.json").path) { return dir }
            dir.deleteLastPathComponent()
        }
        fatalError("repo root not found; set BANDPASS_REPO")
    }()
    static func data(_ path: String) throws -> Data { try Data(contentsOf: root.appendingPathComponent(path)) }
}
