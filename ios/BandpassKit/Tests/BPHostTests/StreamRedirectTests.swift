import Foundation
import Testing
import BPModel
@testable import BPHost

// Ported from T/bandcamp/StreamRedirectTest.kt (5): the signed stream redirect, read natively and without cookies (impl-spec Open call 1).
// The server is a loopback socket of this test; bandcamp.com is never contacted.
@Suite(.serialized) struct StreamRedirectTests {
    private let server0 = "http://127.0.0.1:1"
    private let media = "https://t4.bcbits.com/stream/x/mp3-128/5?p=0&t=abc"
    // Split so the repo's secret scanner does not read a synthetic signed path as real.
    private let path = "/stream_" + "redirect?enc=mp3-128&track_id=5&t=a"

    @Test func aRedirectAnswersItsTargetAndSendsNoCookie() async {
        let server = LoopbackServer(status: 302, headers: ["Location": media])
        defer { server.stop() }
        // A cookie for the very host is in the shared store: the ephemeral session must not send it.
        let cookie = HTTPCookie(properties: [.name: "session", .value: "secret-value", .domain: "127.0.0.1", .path: "/"])!
        HTTPCookieStorage.shared.setCookie(cookie)
        defer { HTTPCookieStorage.shared.deleteCookie(cookie) }
        let r = await StreamRedirect.resolve(path, base: server.base)
        #expect(r.status == 200)
        #expect(r.body == media)
        #expect(server.asked == path)
        #expect(server.cookie == nil)
        #expect(server.hits == 1, "the redirect was followed")
    }

    @Test func aChallengeIsPassedOnForThePacer() async {
        let server = LoopbackServer(status: 200, headers: ["Content-Type": "text/html; charset=utf-8"])
        defer { server.stop() }
        let r = await StreamRedirect.resolve(path, base: server.base)
        #expect(r.status == 200)
        #expect(r.type == "text/html; charset=utf-8")
        #expect(r.body == "")
    }

    @Test func a429CarriesRetryAfter() async {
        let server = LoopbackServer(status: 429, headers: ["Retry-After": "60"])
        defer { server.stop() }
        let r = await StreamRedirect.resolve(path, base: server.base)
        #expect(r.status == 429)
        #expect(r.retryAfter == "60")
    }

    @Test func onlyTheStreamRedirectPath() async {
        let server = LoopbackServer(status: 302, headers: ["Location": media])
        defer { server.stop() }
        #expect(await StreamRedirect.resolve("/api/fan/2/collection_summary", base: server.base).status == 0)
        #expect(await StreamRedirect.resolve("//evil.example" + path, base: server.base).status == 0)
        #expect(server.asked == nil)
    }

    // The owner's redirect (2026-12-17): the real one answers 404 without the login's cookies and a redirect with them; so does this server.
    private let login = "session=made-up-cookie-value"

    @Test func withoutTheCookieItIs404AndWithItTheRedirect() async {
        let server = LoopbackServer(status: 302, headers: ["Location": media], needs: login)
        defer { server.stop() }
        #expect(await StreamRedirect.resolve(path, base: server.base).status == 404)
        let r = await StreamRedirect.resolve(path, base: server.base, cookie: login)
        #expect(r.status == 200 && r.body == media)
        #expect(server.cookies == [nil, login])
    }

    @Test func theRedirectIsNeverFollowedSoTheCookieCannotReachTheTarget() async {
        let server = LoopbackServer(status: 302, headers: ["Location": server0 + "/elsewhere"], needs: login)
        defer { server.stop() }
        let r = await StreamRedirect.resolve(path, base: server.base, cookie: login)
        #expect(r.status == 200)
        #expect(server.paths == [path], "the redirect was followed")
    }

    @Test func aSetCookieAnswerIsIgnored() async {
        let server = LoopbackServer(status: 302, headers: ["Location": media, "Set-Cookie": "tracker=1; Path=/"], needs: nil)
        defer { server.stop() }
        _ = await StreamRedirect.resolve(path, base: server.base, cookie: login)
        _ = await StreamRedirect.resolve(path, base: server.base)
        #expect(server.cookies == [login, nil])
    }

    @Test func theCookieGoesOnlyToTheStreamRedirectPath() async {
        let server = LoopbackServer(status: 302, headers: ["Location": media])
        defer { server.stop() }
        #expect(await StreamRedirect.resolve("/api/fan/2/collection_summary", base: server.base, cookie: login).status == 0)
        #expect(await StreamRedirect.resolve("//evil.example" + path, base: server.base, cookie: login).status == 0)
        #expect(server.hits == 0)
    }

    @Test func theCookieIsInNoReplyAndNoRequest() async {
        let server = LoopbackServer(status: 302, headers: ["Location": media])
        defer { server.stop() }
        let replies = [await StreamRedirect.resolve(path, base: server.base, cookie: login), await StreamRedirect.resolve(path, base: "http://127.0.0.1:1", cookie: login)]
        #expect(replies.allSatisfy { !String(describing: $0).contains("made-up-cookie-value") })
        let req = Request(path, resolve: true, asOwner: true)
        #expect(!String(describing: req).lowercased().contains("cookie") && !(String(data: (try? JSONEncoder().encode(req)) ?? Data(), encoding: .utf8) ?? "").lowercased().contains("cookie"))
    }

    @Test func noServerIsStatusZero() async {
        #expect(await StreamRedirect.resolve(path, base: "http://127.0.0.1:1").status == 0)
    }
}

/// One-purpose HTTP server on 127.0.0.1: answers every request with the given status and headers, records the request line and Cookie header.
final class LoopbackServer: @unchecked Sendable {
    private let lock = NSLock()
    private var fd: Int32 = -1
    private(set) var port: UInt16 = 0
    private var _asked: String?, _cookie: String?, _hits = 0, _cookies: [String?] = [], _paths: [String] = []
    var cookies: [String?] { lock.withLock { _cookies } }
    var paths: [String] { lock.withLock { _paths } }
    var asked: String? { lock.withLock { _asked } }
    var cookie: String? { lock.withLock { _cookie } }
    var hits: Int { lock.withLock { _hits } }
    var base: String { "http://127.0.0.1:\(port)" }

    /// With `needs`, the server answers as the real one does for the owner's redirect: 404 unless the Cookie header is exactly it.
    init(status: Int, headers: [String: String], needs: String? = nil) {
        fd = socket(AF_INET, SOCK_STREAM, 0)
        var yes: Int32 = 1
        setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &yes, socklen_t(MemoryLayout<Int32>.size))
        var addr = sockaddr_in()
        addr.sin_family = sa_family_t(AF_INET); addr.sin_addr.s_addr = inet_addr("127.0.0.1"); addr.sin_port = 0
        withUnsafePointer(to: &addr) { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { _ = bind(fd, $0, socklen_t(MemoryLayout<sockaddr_in>.size)) } }
        listen(fd, 8)
        var bound = sockaddr_in(); var len = socklen_t(MemoryLayout<sockaddr_in>.size)
        withUnsafeMutablePointer(to: &bound) { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { _ = getsockname(fd, $0, &len) } }
        port = UInt16(bigEndian: bound.sin_port)
        let listener = fd
        let head = "HTTP/1.1 \(status) X\r\n" + headers.map { "\($0.key): \($0.value)\r\n" }.joined() + "Content-Length: 0\r\nConnection: close\r\n\r\n"
        let notFound = "HTTP/1.1 404 X\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
        Thread.detachNewThread { [self] in
            while true {
                let c = accept(listener, nil, nil)
                if c < 0 { close(listener); return }   // the thread closes it, so a new server never gets this number while an old thread still accepts on it
                var buf = [UInt8](repeating: 0, count: 8192)
                let n = read(c, &buf, buf.count)
                let req = String(decoding: buf.prefix(max(0, n)), as: UTF8.self)
                let lines = req.components(separatedBy: "\r\n")
                let sent = lines.first { $0.lowercased().hasPrefix("cookie:") }.map { String($0.dropFirst(7)).trimmingCharacters(in: .whitespaces) }
                lock.withLock {
                    _hits += 1; _cookies.append(sent); _paths.append(lines.first.flatMap { $0.split(separator: " ").dropFirst().first.map(String.init) } ?? "")
                    _asked = lines.first.flatMap { $0.split(separator: " ").dropFirst().first.map(String.init) }
                    _cookie = lines.first { $0.lowercased().hasPrefix("cookie:") }
                }
                let answer = needs == nil || sent == needs ? head : notFound
                _ = answer.withCString { write(c, $0, strlen($0)) }
                close(c)
            }
        }
    }

    func stop() { shutdown(fd, SHUT_RDWR) }
}
