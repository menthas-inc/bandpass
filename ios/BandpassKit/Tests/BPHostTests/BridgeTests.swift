import Foundation
import Testing
import BPModel
@testable import BPHost

// Ported from T/bandcamp/BridgeTest.kt: the bridge's trust boundary (SEC-1, BP-3): only Bandcamp's own top frame, only replies we wait for.
@Suite struct BridgeTests {
    @Test func acceptsOnlyBandcampsMainFrame() {
        #expect(Bridge.trusted("https://bandcamp.com", isMainFrame: true))
        #expect(!Bridge.trusted("https://bandcamp.com", isMainFrame: false))
        #expect(!Bridge.trusted("https://someband.bandcamp.com", isMainFrame: true))
        #expect(!Bridge.trusted("http://bandcamp.com", isMainFrame: true))
        #expect(!Bridge.trusted("https://bandcamp.com.evil.example", isMainFrame: true))
    }

    /// The same decision from WebKit's security origin (protocol, host, port: 0 for the default).
    @Test func aSecurityOriginIsTrustedOnlyAsBandcampsOwnTopFrame() {
        #expect(Bridge.trusted(protocol: "https", host: "bandcamp.com", port: 0, isMainFrame: true))
        #expect(Bridge.trusted(protocol: "https", host: "bandcamp.com", port: 443, isMainFrame: true))
        #expect(!Bridge.trusted(protocol: "https", host: "bandcamp.com", port: 0, isMainFrame: false))
        #expect(!Bridge.trusted(protocol: "https", host: "bandcamp.com", port: 8443, isMainFrame: true))
        #expect(!Bridge.trusted(protocol: "http", host: "bandcamp.com", port: 0, isMainFrame: true))
        #expect(!Bridge.trusted(protocol: "https", host: "evil.example", port: 0, isMainFrame: true))
        #expect(!Bridge.trusted(protocol: "https", host: "bandcamp.com.evil.example", port: 0, isMainFrame: true))
        #expect(!Bridge.trusted(protocol: "https", host: "x.bandcamp.com", port: 0, isMainFrame: true))
        #expect(!Bridge.trusted(protocol: "file", host: "", port: 0, isMainFrame: true))
    }

    @Test func parsesAReplyAndDropsJunk() {
        let r = Bridge.reply(#"{"id":7,"status":200,"type":"application/json","body":"{}"}"#)!
        #expect(r.id == 7); #expect(r.status == 200); #expect(r.body == "{}")
        #expect(Bridge.reply("not json") == nil)
        #expect(Bridge.reply(#"{"status":200}"#) == nil)
    }

    @Test func theCallScriptCarriesTheRequestAsOneQuotedString() throws {
        let hostile = "/x?q=\"); alert(1); (\""
        let js = Bridge.callScript(3, Request(hostile))
        // Exactly one string literal after the id: decoding it gives the request back, untouched.
        let arg = String(js.dropFirst("__bp.call(3,".count).dropLast())
        let decoded = try JSONDecoder().decode(String.self, from: Data(arg.utf8))
        #expect(try JSONDecoder().decode(Request.self, from: Data(decoded.utf8)).path == hostile)
        #expect(js.hasPrefix("__bp.call(3,\"") && js.hasSuffix("\")"))
    }

    @Test func aPathIsOneLeadingSlashAndNothingTheUrlParserTurnsIntoTwo() {
        #expect(Bridge.validPath("/api/fan/2/collection_summary"))
        #expect(Bridge.validPath("/stream_" + "redirect?enc=mp3-128&track_id=5"))
        for bad in ["", "x", "//evil.example", "/\\evil.example", "/x\\y", "/\t/evil.example", "/\n/evil", "https://evil.example/", "/x\u{0}"] { #expect(!Bridge.validPath(bad), "\(bad.debugDescription)") }
    }

    /// ENG-04 in WebKit's dress: the handler is WebKit's, the script refuses another origin, and nothing else of the contract moved.
    @Test func theScriptIsTheContractWithWebKitsHandlerAndAnOriginGuard() {
        let s = Bridge.script
        #expect(s.contains("window.webkit.messageHandlers.BPBridge.postMessage(JSON.stringify(m))"))
        #expect(!s.contains("$NAME"))
        #expect(s.contains(#"if (location.origin !== "https://bandcamp.com") return;"#))
        #expect(s.contains(#"credentials: "same-origin""#) && s.contains(#"r.path.startsWith("//")"#) && s.contains("meta#js-crumbs-data") && s.contains("v.length < 400"))
        #expect(s.hasPrefix("(() => {\n  if (location.origin"))
    }
}
