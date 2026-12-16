import Foundation
import BPModel

/// The one bandcamp.com request made outside the web view (impl-spec Open call 1, the person's call 2026-10-31): the media host's
/// CORS keeps the page from reading where the signed stream redirect lands. Read natively with no cookie at all (an ephemeral
/// session, no cookie storage, never the web view's), the redirect not followed, the target handed back as the body. Anything else
/// passes through as status and type, so the pacer still sees a 429 or a challenge.
public enum StreamRedirect {
    /// `base` is for the test's local server.
    public static func resolve(_ path: String, base: String = Bridge.origin) async -> Reply {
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
            let (_, response) = try await session.data(from: url, delegate: Refuse())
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
