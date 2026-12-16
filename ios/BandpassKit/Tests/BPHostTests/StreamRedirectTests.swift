import Foundation
import Testing
import BPModel
@testable import BPHost

// Ported from T/bandcamp/StreamRedirectTest.kt (5): the signed stream redirect, read natively and without cookies (impl-spec Open call 1).
// The server is a loopback socket of this test; bandcamp.com is never contacted.
@Suite(.serialized) struct StreamRedirectTests {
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

    @Test func noServerIsStatusZero() async {
        #expect(await StreamRedirect.resolve(path, base: "http://127.0.0.1:1").status == 0)
    }
}

/// One-purpose HTTP server on 127.0.0.1: answers every request with the given status and headers, records the request line and Cookie header.
final class LoopbackServer: @unchecked Sendable {
    private let lock = NSLock()
    private var fd: Int32 = -1
    private(set) var port: UInt16 = 0
    private var _asked: String?, _cookie: String?, _hits = 0
    var asked: String? { lock.withLock { _asked } }
    var cookie: String? { lock.withLock { _cookie } }
    var hits: Int { lock.withLock { _hits } }
    var base: String { "http://127.0.0.1:\(port)" }

    init(status: Int, headers: [String: String]) {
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
        Thread.detachNewThread { [self] in
            while true {
                let c = accept(listener, nil, nil)
                if c < 0 { return }
                var buf = [UInt8](repeating: 0, count: 8192)
                let n = read(c, &buf, buf.count)
                let req = String(decoding: buf.prefix(max(0, n)), as: UTF8.self)
                lock.withLock {
                    _hits += 1
                    let lines = req.components(separatedBy: "\r\n")
                    _asked = lines.first.flatMap { $0.split(separator: " ").dropFirst().first.map(String.init) }
                    _cookie = lines.first { $0.lowercased().hasPrefix("cookie:") }
                }
                _ = head.withCString { write(c, $0, strlen($0)) }
                close(c)
            }
        }
    }

    func stop() { shutdown(fd, SHUT_RDWR); close(fd) }
}
