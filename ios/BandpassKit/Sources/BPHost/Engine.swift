import Foundation
import WebKit
import BPModel
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

/// How one of the two web views is set up (ENG-17, ENG-21): the parked page makes JSON calls only, so it loads no images (2.3 MB of
/// a 4.1 MB cold load, measured 2026-11-02); the login page shows Bandcamp's captcha and keeps them.
public struct WebProfile: Sendable, Equatable {
    public var blocksImages: Bool
    public static let parked = WebProfile(blocksImages: true)
    public static let login = WebProfile(blocksImages: false)
}

/// One hidden web view parked on https://bandcamp.com, holding the person's session. Its API is `async`; the web view is created and
/// driven on the main actor whoever calls (a screen, the player, a background task). On iOS the web view needs a window to stay
/// fully alive: put `hostView` somewhere in the app's view hierarchy, behind everything (see `attach(to:)`).
///
/// The bridge script, its message handler and every `evaluateJavaScript` live in one isolated content world, so the page's own
/// scripts cannot see `window.__bp` nor the handler, and so cannot call native code or forge a reply. The world still sees the
/// page's DOM (the crumb) and `fetch` sends the page's own cookies.
@MainActor
public final class Engine: NSObject, Caller {
    public static let home = URL(string: "https://bandcamp.com/")!
    public static let timeoutMs: Int64 = 15_000
    static let idleMs: Int64 = 120_000
    static let world = WKContentWorld.world(name: "dev.bandpass.bridge")

    private var web: WKWebView?
    private let gate = Gate()
    private var navigation: WKNavigation?
    private var pending: [Int64: Pending] = [:]
    private var lastId: Int64 = 0
    private var idle: Task<Void, Never>?
    private var rules: WKContentRuleList?
    private lazy var rulesTask = Task { await Self.compileRules() }
    private lazy var proxy = Proxy(self)
    private let loadHome: @MainActor (WKWebView) -> WKNavigation?
    private let prelude: String?
    private let sleep: @Sendable (Int64) async -> Void

    #if canImport(UIKit)
    /// 1 by 1 point, clipped, nearly transparent and inert: the web view lives inside it. The app places it behind everything.
    public let hostView: UIView = {
        let v = UIView(frame: CGRect(x: 0, y: 0, width: 1, height: 1))
        v.clipsToBounds = true; v.isUserInteractionEnabled = false; v.alpha = 0.01; v.isAccessibilityElement = false
        return v
    }()

    /// Puts `hostView` at the back of `parent`.
    public func attach(to parent: UIView) { parent.insertSubview(hostView, at: 0) }
    #elseif canImport(AppKit)
    /// The same on the Mac: 1 by 1 point, clipped, nearly transparent, out of reach of the mouse and of accessibility.
    public let hostView: NSView = {
        let v = Inert(frame: CGRect(x: 0, y: 0, width: 1, height: 1))
        v.wantsLayer = true; v.clipsToBounds = true; v.alphaValue = 0.01; v.setAccessibilityElement(false)
        return v
    }()

    /// Puts `hostView` at the back of `parent`.
    public func attach(to parent: NSView) { parent.addSubview(hostView, positioned: .below, relativeTo: nil) }
    private final class Inert: NSView { override func hitTest(_ p: NSPoint) -> NSView? { nil } }
    #endif

    public override convenience init() { self.init(loadHome: { $0.load(URLRequest(url: Engine.home)) }, prelude: nil, sleep: { ms in try? await Task.sleep(for: .milliseconds(ms)) }) }

    /// `loadHome` and `prelude` (a script installed beside the bridge, in its world) are for tests, which never touch bandcamp.com.
    init(loadHome: @escaping @MainActor (WKWebView) -> WKNavigation?, prelude: String?, sleep: @escaping @Sendable (Int64) async -> Void) {
        self.loadHome = loadHome; self.prelude = prelude; self.sleep = sleep
        super.init()
    }

    // MARK: Calls

    public func call(_ request: Request) async -> Reply { await call(request, timeoutMs: Self.timeoutMs) }

    /// `timeoutMs` covers waiting for the page to be ready plus the call; on timeout the call is status 0 (Network), and a page that was not yet ready is closed so the next call starts clean.
    public func call(_ request: Request, timeoutMs: Int64) async -> Reply {
        if request.resolve {
            // The owner's redirect only: the web view's cookies for bandcamp.com (the login), read now and handed on, never kept.
            var cookie: String?
            if request.asOwner, let url = URL(string: Bridge.origin + request.path) { cookie = CookieHeader.header(for: url, from: await WKWebsiteDataStore.default().httpCookieStore.allCookies()) }
            return await StreamRedirect.resolve(request.path, cookie: cookie)
        }
        lastId += 1
        let id = lastId
        // Native check of what the script also checks: one leading slash, nothing the URL parser turns into two; and a host only for a file's status.
        guard Bridge.validTarget(host: request.host, path: request.path) else { return Reply(id: id, status: 0) }
        idle?.cancel()
        await prepare()
        let reply = await withTaskCancellationHandler {
            await withCheckedContinuation { (cont: CheckedContinuation<Reply, Never>) in
                let p = Pending(cont)
                pending[id] = p
                p.timer = Task { [weak self, sleep] in await sleep(timeoutMs); self?.timeout(id) }
                if Task.isCancelled { finish(id, Reply(id: id, status: 0)); return }
                ensureWeb()
                gate.onReady(id) { [weak self] in self?.send(id, request) }
            }
        } onCancel: { Task { @MainActor [weak self] in self?.finish(id, Reply(id: id, status: 0)) } }
        // The logged-in page polls Bandcamp's feed by itself; close it when Bandpass is not calling (host-page review).
        idle?.cancel()
        idle = Task { [weak self, sleep] in
            await sleep(Self.idleMs)
            if !Task.isCancelled, let self, self.pending.isEmpty { self.close() }
        }
        return reply
    }

    private func send(_ id: Int64, _ request: Request) {
        guard pending[id] != nil, let web else { return }
        web.evaluateJavaScript(Bridge.callScript(id, request), in: nil, in: Self.world) { [weak self] result in
            // A promise comes back as an unsupported type, which is fine; a script that threw (no bridge on this page) answers Network now.
            if case .failure(let e) = result, (e as NSError).domain == WKErrorDomain, (e as NSError).code == WKError.javaScriptExceptionOccurred.rawValue {
                self?.finish(id, Reply(id: id, status: 0, body: "Script"))
            }
        }
    }

    private func finish(_ id: Int64, _ reply: Reply) {
        guard let p = pending.removeValue(forKey: id) else { return }
        p.timer?.cancel()
        gate.drop(id)
        p.cont.resume(returning: reply)
    }

    private func timeout(_ id: Int64) {
        guard pending[id] != nil else { return }
        finish(id, Reply(id: id, status: 0))
        // The page never came up (loaded with no signal): drop it, so the next call loads it again rather than waiting on it (the subway, 2026-12-13).
        if !gate.isReady { close() }
    }

    /// Closes the page when nothing is pending, as the idle timer does; for tests.
    func closeIdle() { close() }
    var isOpen: Bool { web != nil }
    var pendingCount: Int { pending.count }
    var webView: WKWebView? { web }
    var imagesBlocked: Bool { rules != nil }

    private func close() {
        navigation = nil
        if let w = web {
            w.stopLoading()
            w.configuration.userContentController.removeAllUserScripts()
            w.configuration.userContentController.removeScriptMessageHandler(forName: Bridge.name, contentWorld: Self.world)
            w.removeFromSuperview()
        }
        web = nil
        gate.reset()
    }

    /// Loads the parked page again (a challenge, a stale crumb, a new login). Waiting calls continue once it is ready.
    public func reload() async {
        await prepare()
        gate.reset()
        // A page closed for idling is created, and loaded, by `ensureWeb` itself: a second load let the first one's finish release a call into a page about to be replaced (2026-11-03).
        if let w = web { navigation = loadHome(w) } else { ensureWeb() }
    }

    /// ENG-27: all website data goes (cookies and storage, the login web view's included), the parked page loads again, the session is lapsed. Everything else is kept (the person, 2026-10-31).
    public func logOut(session: Session = .shared) async {
        let store = WKWebsiteDataStore.default()
        await store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: Date(timeIntervalSince1970: 0))
        await reload()
        session.lapsed()
    }

    // MARK: The page

    private func prepare() async { if rules == nil { rules = await rulesTask.value } }

    private func ensureWeb() {
        guard web == nil else { return }
        let cfg = Self.configuration(.parked)
        let ucc = cfg.userContentController
        ucc.addUserScript(WKUserScript(source: Bridge.script, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: Self.world))
        if let prelude { ucc.addUserScript(WKUserScript(source: prelude, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: Self.world)) }
        ucc.add(proxy, contentWorld: Self.world, name: Bridge.name)
        if let rules { ucc.add(rules) }
        let w = WKWebView(frame: CGRect(x: 0, y: 0, width: 1, height: 1), configuration: cfg)
        w.navigationDelegate = proxy
        w.uiDelegate = proxy
        #if DEBUG
        w.isInspectable = true
        #endif
        hostView.addSubview(w)
        web = w
        gate.reset()
        navigation = loadHome(w)
    }

    /// Shared by the parked page and the login view (impl-spec, settings on both web views). The user agent stays the platform's own (ENG-18).
    public static func configuration(_ profile: WebProfile) -> WKWebViewConfiguration {
        let c = WKWebViewConfiguration()
        c.websiteDataStore = .default() // the persistent store: cookies and storage survive launches, and the login view shares them
        c.defaultWebpagePreferences.allowsContentJavaScript = true
        c.preferences.javaScriptCanOpenWindowsAutomatically = false
        c.preferences.isFraudulentWebsiteWarningEnabled = true // the platform's safe browsing
        c.preferences.inactiveSchedulingPolicy = .none // the parked page is never in front: do not throttle it to a stop
        c.mediaTypesRequiringUserActionForPlayback = .all
        #if canImport(UIKit)
        c.allowsInlineMediaPlayback = false
        c.allowsPictureInPictureMediaPlayback = false
        #endif
        return c
    }

    private static func compileRules() async -> WKContentRuleList? {
        let json = #"[{"trigger":{"url-filter":".*","resource-type":["image"]},"action":{"type":"block"}}]"#
        return try? await WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "dev.bandpass.noimages", encodedContentRuleList: json)
    }

    /// ENG-15: https, host exactly bandcamp.com, no port.
    static func isBandcamp(_ url: URL?) -> Bool { url?.scheme == "https" && url?.host == "bandcamp.com" && url?.port == nil }

    // MARK: Events from the page and the web view

    fileprivate func message(_ m: WKScriptMessage) {
        let o = m.frameInfo.securityOrigin
        guard m.webView === web, Bridge.trusted(protocol: o.protocol, host: o.host, port: o.port, isMainFrame: m.frameInfo.isMainFrame),
              let body = m.body as? String, let reply = Bridge.reply(body) else { return }
        finish(reply.id, reply)
    }

    fileprivate func didFinish(_ webView: WKWebView, _ nav: WKNavigation?) {
        // "Ready" is set only by the finish of the load this engine started, on Bandcamp's own host; the finish events of an older load never count.
        guard webView === web, nav === navigation || navigation == nil, Self.isBandcamp(webView.url) else { return }
        gate.complete()
    }

    fileprivate func didFail(_ webView: WKWebView, _ nav: WKNavigation?) {
        // A main-frame error closes the page, unless it is the end of a load this engine has since replaced.
        guard webView === web, nav === navigation || navigation == nil else { return }
        close()
    }

    func processEnded(_ webView: WKWebView) {
        guard webView === web else { return }
        close()
        for id in Array(pending.keys) { finish(id, Reply(id: id, status: 0)) }
    }

    // MARK: Pieces

    private final class Pending {
        let cont: CheckedContinuation<Reply, Never>
        var timer: Task<Void, Never>?
        init(_ c: CheckedContinuation<Reply, Never>) { cont = c }
    }

    /// "Ready" for the current page: completes once however many finish events one load sends, runs the calls that waited, and is armed again by a reload or a close.
    private final class Gate {
        private(set) var isReady = false
        private var waiters: [(id: Int64, run: () -> Void)] = []
        func reset() { isReady = false }
        func complete() { isReady = true; let w = waiters; waiters = []; w.forEach { $0.run() } }
        func onReady(_ id: Int64, _ run: @escaping () -> Void) { if isReady { run() } else { waiters.append((id, run)) } }
        func drop(_ id: Int64) { waiters.removeAll { $0.id == id } }
    }

    /// WebKit's delegates, held strongly by the web view's configuration, so they only point back (weakly) at the engine.
    private final class Proxy: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
        weak var engine: Engine?
        init(_ e: Engine) { engine = e }

        func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { engine?.message(m) }

        // ENG-15: no request outside Bandcamp's https host is opened, in the main frame or any other; downloads are ignored.
        func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction) async -> WKNavigationActionPolicy {
            Engine.isBandcamp(a.request.url) && !a.shouldPerformDownload ? .allow : .cancel
        }
        func webView(_ w: WKWebView, decidePolicyFor r: WKNavigationResponse) async -> WKNavigationResponsePolicy { r.canShowMIMEType ? .allow : .cancel }
        func webView(_ w: WKWebView, didFinish n: WKNavigation!) { engine?.didFinish(w, n) }
        func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: any Error) { engine?.didFail(w, n) }
        func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: any Error) { engine?.didFail(w, n) }
        func webViewWebContentProcessDidTerminate(_ w: WKWebView) { engine?.processEnded(w) }

        // A TLS error cancels the load: the platform's own trust evaluation, no override; any other challenge is cancelled.
        func webView(_ w: WKWebView, didReceive c: URLAuthenticationChallenge) async -> (URLSession.AuthChallengeDisposition, URLCredential?) {
            c.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust ? (.performDefaultHandling, nil) : (.cancelAuthenticationChallenge, nil)
        }

        // No windows, no geolocation, no camera.
        func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? { nil }
        func webView(_ w: WKWebView, decideMediaCapturePermissionsFor o: WKSecurityOrigin, initiatedBy f: WKFrameInfo, type: WKMediaCaptureType) async -> WKPermissionDecision { .deny }
    }
}
