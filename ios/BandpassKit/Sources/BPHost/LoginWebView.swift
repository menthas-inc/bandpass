import SwiftUI
import WebKit

/// Bandcamp's own login page, shown once (feature spec item 2, AC-1; ENG-21 to ENG-23). Bandpass never reads the form; the session lands
/// in the persistent website data store the parked page shares, and `controller` runs the check when a page that is not the login page
/// finishes. Popups are refused; `openExternal` takes the pages that go to the browser (the app passes `UIApplication.shared.open`,
/// which a package that an app extension links must not call itself). Downloads are blocked; the platform's own user agent.
@MainActor public struct LoginWebView {
    let controller: LoginController
    let openExternal: @MainActor (URL) -> Void

    public init(controller: LoginController, openExternal: @escaping @MainActor (URL) -> Void) {
        self.controller = controller; self.openExternal = openExternal
    }

    public func makeCoordinator() -> Coordinator { Coordinator(controller, openExternal) }

    private func make(_ context: Context) -> WKWebView {
        let w = WKWebView(frame: .zero, configuration: Engine.configuration(.login))
        w.navigationDelegate = context.coordinator
        w.uiDelegate = context.coordinator
        #if DEBUG
        w.isInspectable = true
        #endif
        let c = context.coordinator
        c.canGoBackWatch = w.observe(\.canGoBack, options: [.initial, .new]) { w, _ in MainActor.assumeIsolated { c.controller.setCanGoBack(w.canGoBack) } }
        controller.goBackAction = { [weak w] in w?.goBack() }
        w.load(URLRequest(url: URL(string: "https://bandcamp.com/login")!))
        return w
    }

    @MainActor public final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        let controller: LoginController
        let openExternal: @MainActor (URL) -> Void
        var canGoBackWatch: NSKeyValueObservation?
        init(_ c: LoginController, _ o: @escaping @MainActor (URL) -> Void) { controller = c; openExternal = o }

        public func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction) async -> WKNavigationActionPolicy {
            guard !a.shouldPerformDownload, let url = a.request.url else { return .cancel }
            switch LoginRules.decide(url) {
            case .stay: return .allow
            case .browser: if a.targetFrame?.isMainFrame == true { openExternal(url) }; return .cancel
            case .refuse: return .cancel
            }
        }
        public func webView(_ w: WKWebView, decidePolicyFor r: WKNavigationResponse) async -> WKNavigationResponsePolicy { r.canShowMIMEType ? .allow : .cancel }
        public func webView(_ w: WKWebView, didFinish n: WKNavigation!) { if let url = w.url { controller.pageFinished(url) } }
        // A TLS error cancels the load: the platform's own trust evaluation, no override.
        public func webView(_ w: WKWebView, didReceive c: URLAuthenticationChallenge) async -> (URLSession.AuthChallengeDisposition, URLCredential?) {
            c.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust ? (.performDefaultHandling, nil) : (.cancelAuthenticationChallenge, nil)
        }
        public func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? { nil }
    }
}

// The platform's own representable around the one web view and the one Coordinator.
#if canImport(UIKit)
extension LoginWebView: UIViewRepresentable {
    public func makeUIView(context: Context) -> WKWebView { make(context) }
    public func updateUIView(_ w: WKWebView, context: Context) {}
}
#else
extension LoginWebView: NSViewRepresentable {
    public func makeNSView(context: Context) -> WKWebView { make(context) }
    public func updateNSView(_ w: WKWebView, context: Context) {}
}
#endif
