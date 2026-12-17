import Foundation
import Testing
import WebKit
import BPModel
@testable import BPHost

// ENG-01 to ENG-17 on the Mac, with no network: the page is `loadHTMLString` under Bandcamp's origin, and `fetch` is a stub installed in
// the bridge's own world (the page's own scripts cannot reach it). Ported in spirit from T/bandcamp/EngineSettingsTest.kt (A2: no images).

private let page = """
<!doctype html><html><head><meta id="js-crumbs-data" data-crumbs='{"collect_item_cb":"crumb-1"}'></head><body>
<script>
window.forge = (id) => { try { window.webkit.messageHandlers.BPBridge.postMessage(JSON.stringify({ id, status: 200, body: "forged" })); return "sent"; } catch (e) { return "blocked:" + e.name; } };
</script></body></html>
"""

private let stubFetch = """
window.fetch = async (path, init) => {
  if (path === "/hang") return new Promise(() => {});
  return new Response(JSON.stringify({ path, method: init.method, body: init.body || null, ct: init.headers["content-type"] || null, accept: init.headers.accept, cred: init.credentials }),
                      { status: 201, headers: { "content-type": "application/json", "retry-after": "7" } });
};
"""

/// A timeout of under a second fires at once; anything longer (the 15 s limit, the 2 minute idle timer) never does, and ends when its call finishes.
@Sendable private func fakeSleep(_ ms: Int64) async { if ms >= 1_000 { try? await Task.sleep(for: .seconds(3_600)) } }

@MainActor private func engine(html: String? = page, loads: Counter = Counter(), sleep: @escaping @Sendable (Int64) async -> Void = fakeSleep) -> Engine {
    Engine(loadHome: { w in
        loads.n += 1
        guard let html else { return nil }
        return w.loadHTMLString(html, baseURL: Engine.home)
    }, prelude: stubFetch, sleep: sleep)
}

@MainActor final class Counter { var n = 0 }

@MainActor @Suite(.serialized) struct EngineTests {
    @Test func aCallIsOneSameOriginFetchInThePageAndItsReplyComesBack() async throws {
        let e = engine()
        let r = await e.call(Request("/api/x?y=1", method: "POST", form: ["a": "1"], crumbFor: "collect_item_cb"))
        #expect(r.status == 201); #expect(r.type == "application/json"); #expect(r.retryAfter == "7")
        let seen = try #require(JSONValue(parsing: r.body))
        #expect(seen["path"]?.string == "/api/x?y=1"); #expect(seen["method"]?.string == "POST")
        #expect(seen["body"]?.string == "a=1&crumb=crumb-1") // the page's crumb, added at call time
        #expect(seen["ct"]?.string == "application/x-www-form-urlencoded"); #expect(seen["accept"]?.string == "application/json"); #expect(seen["cred"]?.string == "same-origin")
        let j = await e.call(Request("/api/j", method: "POST", json: ["k": 2]))
        #expect(JSONValue(parsing: j.body)?["body"]?.string == #"{"k":2}"#)
        #expect(j.id == 2, "ids only grow")
        e.closeIdle()
    }

    #if canImport(AppKit)
    /// The Mac's twin of the iPhone's host view: the web view lives in it while open, and is gone from it when closed.
    @Test func theWebViewIsInTheHostViewWhileOpenAndGoneWhenClosed() async throws {
        let e = engine()
        #expect(e.hostView.subviews.isEmpty)
        _ = await e.call(Request("/ok"))
        let w = try #require(e.webView)
        #expect(w.superview === e.hostView); #expect(e.hostView.frame.size == CGSize(width: 1, height: 1))
        #expect(e.hostView.alphaValue < 0.1); #expect(!e.hostView.isAccessibilityElement())
        e.closeIdle()
        #expect(e.hostView.subviews.isEmpty)
    }
    #endif

    @Test func aCallTimesOutAsNetworkAndAReadyPageStaysOpen() async {
        let e = engine()
        _ = await e.call(Request("/ok")) // the page is ready now
        let r = await e.call(Request("/hang"), timeoutMs: 1)
        #expect(r.status == 0)
        #expect(e.isOpen)
        e.closeIdle()
    }

    @Test func aPageThatNeverLoadsIsClosedOnTimeoutSoTheNextCallStartsClean() async {
        let loads = Counter()
        let e = engine(html: nil, loads: loads)
        #expect(await e.call(Request("/ok"), timeoutMs: 1).status == 0)
        #expect(!e.isOpen)
        #expect(loads.n == 1)
    }

    @Test func aPathThatIsNotOneSlashIsNeverSentAndNeverOpensThePage() async {
        let e = engine()
        for bad in ["//evil.example/x", "/\\evil.example", "https://evil.example/", "x"] { #expect(await e.call(Request(bad)).status == 0) }
        #expect(!e.isOpen)
    }

    /// Spec 039, 4.1: a file's status is asked of another of Bandcamp's hosts, with the login's cookies; every other host or path is never sent.
    @Test func aStatusCallGoesToItsHostWithCookiesAndAnythingElseNeverLeaves() async throws {
        let e = engine()
        let r = await e.call(Request("/statdownload/album?enc=flac", host: "https://popplers5.bandcamp.com"))
        let seen = try #require(JSONValue(parsing: r.body))
        #expect(seen["path"]?.string == "https://popplers5.bandcamp.com/statdownload/album?enc=flac"); #expect(seen["cred"]?.string == "include")
        let own = await e.call(Request("/api/x"))
        #expect(JSONValue(parsing: own.body)?["cred"]?.string == "same-origin", "a call with no host is as it was")
        e.closeIdle()
        let closed = engine()
        for bad in [Request("/statdownload/x", host: "https://evil.example"), Request("/statdownload/x", host: "http://a.bandcamp.com"), Request("/api/x", host: "https://a.bandcamp.com")] { #expect(await closed.call(bad).status == 0) }
        #expect(!closed.isOpen)
    }

    /// A page's own script cannot see the bridge, cannot reach the handler, and a message it forges answers nothing.
    @Test func aMessageFromAPageScriptCannotAnswerACall() async throws {
        let e = engine()
        _ = await e.call(Request("/ok"))
        let w = try #require(e.webView)
        #expect(try await w.evaluateJavaScript("typeof window.__bp") as? String == "undefined")
        let hanging = Task { await e.call(Request("/hang")) }
        while e.pendingCount == 0 { await Task.yield() }
        #expect(try await w.evaluateJavaScript("window.forge(2)") as? String == "blocked:TypeError")
        // Anything the forgery managed to send would have arrived before this honest answer.
        #expect(await e.call(Request("/ok")).status == 201)
        #expect(e.pendingCount == 1, "the hanging call was answered by a forgery")
        e.processEnded(w) // ends the call the only other way than an answer
        let r = await hanging.value
        #expect(r.status == 0 && r.body != "forged")
    }

    @Test func theScriptRunsOnlyOnBandcampsOwnOrigin() async throws {
        for (base, expected) in [("https://bandcamp.com/", "object"), ("https://evil.example/", "undefined"), ("https://sub.bandcamp.com/", "undefined")] {
            let cfg = Engine.configuration(.parked)
            cfg.userContentController.addUserScript(WKUserScript(source: Bridge.script, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: Engine.world))
            let w = WKWebView(frame: .zero, configuration: cfg)
            let waiter = LoadWaiter(); w.navigationDelegate = waiter
            w.loadHTMLString("<html><body>x</body></html>", baseURL: URL(string: base))
            await waiter.finished()
            #expect(try await w.evaluateJavaScript("typeof window.__bp", in: nil, contentWorld: Engine.world) as? String == expected, "\(base)")
        }
    }

    @Test func reloadLoadsOnceAndAClosedPageIsCreatedByItsFirstLoad() async {
        let loads = Counter()
        let e = engine(loads: loads)
        _ = await e.call(Request("/ok")); #expect(loads.n == 1)
        await e.reload(); #expect(loads.n == 2)
        #expect(await e.call(Request("/ok")).status == 201) // waited for the new page's finish
        e.closeIdle()
        await e.reload(); #expect(loads.n == 3, "a double load once released a call early (2026-11-03)")
        #expect(await e.call(Request("/ok")).status == 201); #expect(loads.n == 3)
        e.closeIdle()
    }

    @Test func aDeadWebContentProcessAnswersWhatWaitsAsNetworkAndClosesThePage() async throws {
        let e = engine()
        _ = await e.call(Request("/ok"))
        let hanging = Task { await e.call(Request("/hang")) }
        while e.pendingCount == 0 { await Task.yield() }
        e.processEnded(try #require(e.webView))
        #expect(await hanging.value.status == 0)
        #expect(!e.isOpen)
    }

    @Test func theParkedPageLoadsNoImagesButTheLoginPageDoes() async {
        #expect(WebProfile.parked.blocksImages && !WebProfile.login.blocksImages)
        let e = engine()
        #expect(!e.imagesBlocked)
        _ = await e.call(Request("/ok"))
        #expect(e.imagesBlocked, "the content rule list that blocks images was compiled and added before the page loaded")
        e.closeIdle()
    }

    @Test func bothWebViewsAreHardened() {
        for p in [WebProfile.parked, .login] {
            let c = Engine.configuration(p)
            #expect(c.defaultWebpagePreferences.allowsContentJavaScript)
            #expect(!c.preferences.javaScriptCanOpenWindowsAutomatically)
            #expect(c.preferences.isFraudulentWebsiteWarningEnabled)
            #expect(c.preferences.inactiveSchedulingPolicy == .none)
            #expect(c.mediaTypesRequiringUserActionForPlayback == .all)
            #expect(c.websiteDataStore.isPersistent)
        }
    }

    @Test func onlyBandcampsHttpsHostWithNoPortIsBandcamp() {
        #expect(Engine.isBandcamp(URL(string: "https://bandcamp.com/")))
        #expect(Engine.isBandcamp(URL(string: "https://bandcamp.com/login?x=1")))
        for no in ["http://bandcamp.com/", "https://bandcamp.com:8443/", "https://bandcamp.com:443/", "https://x.bandcamp.com/", "https://bandcamp.com.evil.example/", "about:blank", "javascript:1", "file:///etc/passwd"] {
            #expect(!Engine.isBandcamp(URL(string: no)), "\(no)")
        }
        #expect(!Engine.isBandcamp(nil))
    }
}

/// Waits for a web view's next load to finish or fail.
@MainActor final class LoadWaiter: NSObject, WKNavigationDelegate {
    private var cont: CheckedContinuation<Void, Never>?
    private var done = false
    func finished() async { if !done { await withCheckedContinuation { cont = $0 } } }
    private func end() { done = true; cont?.resume(); cont = nil }
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) { end() }
    func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: any Error) { end() }
    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: any Error) { end() }
}
