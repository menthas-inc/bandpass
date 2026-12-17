import Foundation

/// The small files kept beside the database (DATA-24): written whole to a temp file and renamed, never backed up (DATA-25).
public enum Files {
    static func keepOffBackup(_ urls: [URL]) {
        for var u in urls where FileManager.default.fileExists(atPath: u.path) {
            var v = URLResourceValues(); v.isExcludedFromBackup = true
            try? u.setResourceValues(v)
        }
    }

    /// False when it could not be written; the last file stays.
    public static func write(_ text: String, to file: URL) -> Bool {
        let tmp = URL(fileURLWithPath: file.path + ".tmp")
        do {
            try Data(text.utf8).write(to: tmp, options: .completeFileProtectionUntilFirstUserAuthentication)
            _ = try FileManager.default.replaceItemAt(file, withItemAt: tmp)
            keepOffBackup([file])
            return true
        } catch { try? FileManager.default.removeItem(at: tmp); return false }
    }

    public static func read(_ file: URL) -> String? { (try? Data(contentsOf: file)).flatMap { String(data: $0, encoding: .utf8) } }
}
