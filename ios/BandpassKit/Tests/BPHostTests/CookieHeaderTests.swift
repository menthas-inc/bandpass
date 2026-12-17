import Foundation
import Testing
@testable import BPHost

/// The Cookie header of the owner's stream redirect: what a browser would send to https://bandcamp.com/stream_redirect, from the web view's own cookies.
@Suite struct CookieHeaderTests {
    let url = URL(string: "https://bandcamp.com/stream_" + "redirect?enc=x&track_id=5")!
    let now = Date(timeIntervalSince1970: 1_800_000_000)
    func cookie(_ name: String, _ domain: String, path: String = "/", secure: Bool = false, expires: Date? = nil) -> HTTPCookie {
        var p: [HTTPCookiePropertyKey: Any] = [.name: name, .value: "v-\(name)", .domain: domain, .path: path]
        if secure { p[.secure] = "TRUE" }
        if let expires { p[.expires] = expires }
        return HTTPCookie(properties: p)!
    }

    @Test func domainPathSecureAndExpiryAreFilteredAsABrowserWould() {
        let all = [
            cookie("a", ".bandcamp.com"), cookie("b", "bandcamp.com", secure: true), cookie("c", "artist.bandcamp.com"), cookie("d", ".evilbandcamp.com"),
            cookie("e", "example.org"), cookie("f", ".bandcamp.com", path: "/api"), cookie("g", ".bandcamp.com", path: "/stream_"),
            cookie("h", ".bandcamp.com", expires: now.addingTimeInterval(-1)), cookie("i", ".bandcamp.com", expires: now.addingTimeInterval(60)),
        ]
        let h = CookieHeader.header(for: url, from: all, now: now)
        #expect(Set(h?.components(separatedBy: "; ") ?? []) == ["a=v-a", "b=v-b", "i=v-i"])
    }

    @Test func nothingMatchingIsNoHeader() {
        #expect(CookieHeader.header(for: url, from: [cookie("e", "example.org")], now: now) == nil)
        #expect(CookieHeader.header(for: url, from: [], now: now) == nil)
    }

    @Test func aPlainHttpAddressGetsNoSecureCookie() {
        let http = URL(string: "http://bandcamp.com/x")!
        #expect(CookieHeader.header(for: http, from: [cookie("b", "bandcamp.com", secure: true)], now: now) == nil)
    }
}
