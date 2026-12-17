import Foundation
import BPModel

/// The one bandcamp.com request made outside the web view (impl-spec Open call 1, the person's call 2026-10-31): the media host's
/// CORS keeps the page from reading where the signed stream redirect lands. Read natively (an ephemeral session, no cookie storage),
/// the redirect not followed, the target handed back as the body. Anything else passes through as status and type, so the pacer
/// still sees a 429 or a challenge. With no cookie unless the caller passes one: only the owner's stream redirect does (it answers
/// 404 without the login, 2026-12-17), as one Cookie header to this path alone; Set-Cookie answers are dropped (no storage), and the
/// cookie is in no reply, no error and no log.
public enum StreamRedirect {
    /// `base` is for the test's local server. `cookie`: a ready Cookie header value, for the owner's redirect only; the path check keeps it on the stream redirect of `base`.
    public static func resolve(_ path: String, base: String = Bridge.origin, cookie: String? = nil) async -> Reply {
        guard path.hasPrefix(streamRedirectPath), Bridge.validPath(path), let url = URL(string: base + path) else { return Reply(id: 0, status: 0) }
        let c = URLSessionConfiguration.ephemeral
        c.httpShouldSetCookies = false
        c.httpCookieAcceptPolicy = .never
        c.httpCookieStorage = nil
        c.urlCache = nil
        c.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData
        c.timeoutIntervalForRequest = timeout
        c.timeoutIntervalForResource = timeout
        let session = URLSession(configuration: c)
        defer { session.finishTasksAndInvalidate() }
        do {
            var request = URLRequest(url: url)
            if let cookie, !cookie.isEmpty { request.setValue(cookie, forHTTPHeaderField: "Cookie") }
            let (_, response) = try await session.data(for: request, delegate: Refuse())
            guard let http = response as? HTTPURLResponse else { return Reply(id: 0, status: 0) }
            let status = http.statusCode
            if (300...399).contains(status), let location = http.value(forHTTPHeaderField: "Location") { return Reply(id: 0, status: 200, body: location) }
            return Reply(id: 0, status: status, type: http.value(forHTTPHeaderField: "Content-Type") ?? "", retryAfter: http.value(forHTTPHeaderField: "Retry-After"))
        } catch { return Reply(id: 0, status: 0) }
    }

    private static let timeout: TimeInterval = 15

    /// The redirect is the answer: nothing is followed.
    private final class Refuse: NSObject, URLSessionTaskDelegate {
        func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest) async -> URLRequest? { nil }
    }
}
