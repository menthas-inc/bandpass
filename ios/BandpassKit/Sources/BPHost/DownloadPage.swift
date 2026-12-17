import Foundation
import BPModel

/// A signed address of a file or of its status (`download_items[0].downloads[format].url`, `download_url`, `retry_url`). It signs the person in, so it is held in memory only: it never prints, never encodes, and the one way to the string is `url`.
public struct Signed: Sendable, Equatable, Hashable, CustomStringConvertible, CustomDebugStringConvertible, CustomReflectable {
    public let url: URL
    public var description: String { "address" }
    public var debugDescription: String { "address" }
    public var customMirror: Mirror { Mirror(self, children: []) }
}

/// One format a purchase can be downloaded in.
public struct FileFormat: Sendable, Equatable, Hashable {
    /// Bandcamp's key: `flac`, `mp3-v0`, `mp3-320`, `aac-hi`, `vorbis`, `alac`, `wav`, `aiff-lossless`.
    public var key: String
    /// Bandcamp's own name for it ("FLAC"), and its size as given, in bytes when it parses.
    public var name: String
    public var bytes: Int64?
    public var signed: Signed
}

/// What the status call said.
public enum Ready: Sendable, Equatable {
    case file(Signed)
    case wait(Signed)
    case failed
}

/// The download page and the file's status (spec 039 AC-30, AC-33; research/fan/FAN_REFERENCE.md, "A file"). Text only: nothing of the page runs.
public enum DownloadPage {
    /// The order the app offers formats in; one Bandcamp adds later follows by its key.
    static let order = ["mp3-v0", "mp3-320", "flac", "aac-hi", "vorbis", "alac", "wav", "aiff-lossless"]

    /// `#pagedata`'s `digital_items[0]` or `download_items[0]` `.downloads[<format>]` `{size_mb, encoding_name, url}`. A format whose address is not https on Bandcamp's own host is left out; none left is Shape.
    public static func formats(_ html: String) -> Got<[FileFormat]> {
        guard let blob = blob(html).flatMap({ JSONValue(parsing: $0) }),
              let downloads = (blob["digital_items"]?.array?.first ?? blob["download_items"]?.array?.first)?["downloads"]?.object else { return .fail(.shape) }
        let found: [FileFormat] = downloads.compactMap { key, v in
            guard let u = v["url"]?.string.flatMap({ URL(string: $0) }), trusted(u, ["bandcamp.com"]), u.path.hasPrefix("/download/") else { return nil }
            return FileFormat(key: key, name: v["encoding_name"]?.string ?? v["description"]?.string ?? key, bytes: bytes(v["size_mb"]), signed: Signed(url: u))
        }
        guard !found.isEmpty else { return .fail(.shape) }
        let rank = { (k: String) in order.firstIndex(of: k) ?? order.count }
        return .ok(found.sorted { (rank($0.key), $0.key) < (rank($1.key), $1.key) })
    }

    /// The same address with the status path and the page's own two extras; asked of the file's host with the login (impl-spec, Endpoints).
    public static func status(_ format: FileFormat, rand: Int) -> Request? {
        guard var c = URLComponents(url: format.signed.url, resolvingAgainstBaseURL: false), c.path.hasPrefix("/download/") else { return nil }
        c.path = Bridge.statusPath + c.path.dropFirst("/download/".count)
        c.queryItems = (c.queryItems ?? []) + [URLQueryItem(name: ".vrs", value: "1"), URLQueryItem(name: ".rand", value: String(rand))]
        return c.url.flatMap { status(Signed(url: $0)) }
    }

    /// A status address (the one above, or the `retry_url` the answer gives) as the call that asks it; nil unless the bridge would allow it.
    public static func status(_ address: Signed) -> Request? {
        let u = address.url
        guard trusted(u, ["bandcamp.com"]), let host = u.host else { return nil }
        let path = u.path + (u.query.map { "?" + $0 } ?? "")
        let r = Request(path, headers: ["accept": "application/json"], host: "https://" + host)
        return Bridge.validTarget(host: r.host, path: r.path) ? r : nil
    }

    /// `{result: "ok", download_url}` is the file; `{result: "err", retry_url}` is "still being made" (a relative address is read against `base`, the one just asked); anything else fails.
    public static func ready(_ json: String, base: Signed? = nil) -> Ready {
        guard let v = JSONValue(parsing: json) else { return .failed }
        switch v["result"]?.string {
        case "ok":
            guard let u = v["download_url"]?.string.flatMap({ URL(string: $0) }), trusted(u, ["bandcamp.com", "bcbits.com"]) else { return .failed }
            return .file(Signed(url: u))
        case "err":
            guard let u = v["retry_url"]?.string.flatMap({ URL(string: $0, relativeTo: base?.url)?.absoluteURL }), status(Signed(url: u)) != nil else { return .failed }
            return .wait(Signed(url: u))
        default: return .failed
        }
    }

    /// https, no user and no port, on a subdomain of one of `domains`.
    public static func trusted(_ u: URL, _ domains: [String]) -> Bool {
        guard u.scheme == "https", u.user == nil, u.port == nil, let h = u.host else { return false }
        return domains.contains { h.hasSuffix("." + $0) && h.utf8.allSatisfy { ($0 >= 97 && $0 <= 122) || ($0 >= 48 && $0 <= 57) || $0 == 45 || $0 == 46 } }
    }

    /// `size_mb` is a number or a string such as "609.5MB"; kept as bytes.
    static func bytes(_ v: JSONValue?) -> Int64? {
        var mb: Double?
        if let d = v?.double { mb = d }
        else if let s = v?.string?.lowercased() {
            let n = s.prefix { $0.isNumber || $0 == "." }
            mb = Double(n).map { s.contains("gb") ? $0 * 1024 : s.contains("kb") ? $0 / 1024 : $0 }
        }
        return mb.flatMap { $0 > 0 && $0 < 1e7 ? Int64(($0 * 1_048_576).rounded()) : nil }
    }

    /// The `data-blob` of the element with id `pagedata`, entities undone. It is found by the quote that ends it, not by the tag's `>`, which a value may hold.
    static func blob(_ html: String) -> String? {
        guard let id = html.range(of: #"id="pagedata""#), let lt = html[..<id.lowerBound].lastIndex(of: "<") else { return nil }
        let tag = html[lt...]
        guard let a = tag.range(of: #"data-blob=""#), !tag[tag.index(after: tag.startIndex)..<a.lowerBound].contains("<"),
              let end = tag[a.upperBound...].firstIndex(of: "\"") else { return nil }
        return unescape(String(tag[a.upperBound..<end]))
    }

    static func unescape(_ s: String) -> String {
        guard s.contains("&") else { return s }
        var out = "", i = s.startIndex
        while i < s.endIndex {
            if s[i] == "&", let semi = s[i...].prefix(12).firstIndex(of: ";") {
                let name = s[s.index(after: i)..<semi]
                let rep: Character? = switch name {
                case "quot": "\""
                case "amp": "&"
                case "lt": "<"
                case "gt": ">"
                case "apos", "#39": "'"
                default: name.hasPrefix("#") ? (name.dropFirst().first.map { $0 == "x" || $0 == "X" } == true ? UInt32(name.dropFirst(2), radix: 16) : UInt32(name.dropFirst())).flatMap { Unicode.Scalar($0) }.map { Character($0) } : nil
                }
                if let rep { out.append(rep); i = s.index(after: semi); continue }
            }
            out.append(s[i]); i = s.index(after: i)
        }
        return out
    }
}
