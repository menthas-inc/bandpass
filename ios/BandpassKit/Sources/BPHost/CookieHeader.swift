import Foundation

/// The Cookie header a browser would send to `url` from `cookies`: domain, path, secure and expiry as RFC 6265 has them. Used for the
/// owner's stream redirect alone (`StreamRedirect`); the value goes into that one request and nowhere else, never logged or stored.
enum CookieHeader {
    static func header(for url: URL, from cookies: [HTTPCookie], now: Date = Date()) -> String? {
        guard let host = url.host?.lowercased() else { return nil }
        let path = url.path.isEmpty ? "/" : url.path
        let https = url.scheme == "https"
        let sent = cookies.filter { c in
            let d = c.domain.lowercased()
            let domainOk = d.hasPrefix(".") ? (host == d.dropFirst() || host.hasSuffix(d)) : host == d
            let p = c.path.isEmpty ? "/" : c.path
            let pathOk = path == p || (path.hasPrefix(p) && (p.hasSuffix("/") || path.dropFirst(p.count).hasPrefix("/")))
            return domainOk && pathOk && (!c.isSecure || https) && (c.expiresDate.map { $0 > now } ?? true)
        }.sorted { $0.path.count > $1.path.count }
        return sent.isEmpty ? nil : sent.map { "\($0.name)=\($0.value)" }.joined(separator: "; ")
    }
}
