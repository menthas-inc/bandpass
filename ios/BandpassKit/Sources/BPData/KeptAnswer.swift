import Foundation

/// Spec 034 AC-5: one answer of the server's as it came, in a file beside the database, so its screen draws at once and the
/// next ask carries its tag. `read` gives its head (one line: the tag, and whose it is where it is a fan's) and its text;
/// whoever reads it checks the text as it checks the wire's. Written whole and renamed, as `FanPicks`. Not being able to
/// write is no failure: it is asked for again.
public actor KeptAnswer {
    private let file: URL
    public init(file: URL) { self.file = file }

    public func read() -> (head: String, text: String)? {
        guard let all = Files.read(file), let nl = all.firstIndex(of: "\n") else { return nil }
        return (String(all[..<nl]), String(all[all.index(after: nl)...]))
    }

    public func keep(_ head: String, _ text: String) { _ = Files.write("\(head)\n\(text)", to: file) }

    public func forget() { try? FileManager.default.removeItem(at: file) }
}
