import AppKit
import BPHost
import BPTheme
import BPUI
import Observation
import SwiftUI
import WebKit

/// Bandcamp's own checkout over the window (AC-27). The app puts nothing in the page and reads nothing from it: it knows the address, shows whose page it is, and closes.
struct CheckoutSheet: View {
    @State private var page = CheckoutPage()
    @Environment(\.dismiss) private var dismiss
    @Environment(\.windowWidth) private var w
    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                Text(page.host).mac(.strong).foregroundStyle(Tide.text).lineLimit(1).truncationMode(.head).accessibilityLabel("Page from \(page.host)")
                if page.loading { ProgressView().controlSize(.small) }
                Spacer(minLength: 0)
                MacIcon(.close, page.popped ? "Back to the checkout" : "Close the checkout") { if !page.closeTop() { dismiss() } }.keyboardShortcut(.cancelAction)
            }
            .padding(.horizontal, 16).frame(height: 48)
            .overlay(alignment: .bottom) { Rectangle().fill(Tide.outline).frame(height: 1) }
            if page.failed { MacNote(text: "Bandcamp's checkout didn't open", action: "Try again") { page.retry() }.padding(.horizontal, 16).padding(.vertical, 6) }
            CheckoutWeb(page: page)
        }
        .frame(width: min(max(w - 60, 880), 1080), height: min(max((NSApp.mainWindow?.frame.height ?? 900) - 70, 560), 900)).background(Flat.side)
        // The sheet's own Escape would close the payment under a window of its page; the button above knows which is on top.
        .interactiveDismissDisabled()
        .onChange(of: page.over) { if $1 { dismiss() } }
    }
}

/// The checkout's web views: Bandcamp's page, and over it a window that page opens (PayPal's). The login's own store, so the cart and the login are the app's.
@MainActor @Observable final class CheckoutPage: NSObject, WKNavigationDelegate, WKUIDelegate {
    private(set) var host = "bandcamp.com"
    private(set) var loading = true
    private(set) var failed = false
    /// The person left the checkout by Bandcamp's own way out.
    private(set) var over = false
    private(set) var popped = false
    @ObservationIgnored let view = NSView()
    @ObservationIgnored private var stack: [WKWebView] = []
    @ObservationIgnored private var watches: [NSKeyValueObservation] = []

    func start() {
        if !stack.isEmpty { return }
        #if DEBUG
        // The made-up session calls nothing of Bandcamp.
        if Bandpass.demo { loading = false; return }
        #endif
        push(Engine.configuration(.login)).load(URLRequest(url: Checkout.start))
    }

    @discardableResult private func push(_ c: WKWebViewConfiguration) -> WKWebView {
        let v = WKWebView(frame: view.bounds, configuration: c)
        v.autoresizingMask = [.width, .height]; v.navigationDelegate = self; v.uiDelegate = self
        #if DEBUG
        v.isInspectable = true
        #endif
        view.addSubview(v); stack.append(v); watch()
        return v
    }

    /// The header speaks for the page on top.
    private func watch() {
        popped = stack.count > 1
        guard let top = stack.last else { watches = []; return }
        watches = [
            top.observe(\.url, options: [.initial, .new]) { [weak self] w, _ in MainActor.assumeIsolated { if let h = w.url?.host(), !h.isEmpty { self?.host = h } } },
            top.observe(\.isLoading, options: [.initial, .new]) { [weak self] w, _ in MainActor.assumeIsolated { self?.loading = w.isLoading } },
        ]
    }

    /// False when only Bandcamp's page is left.
    func closeTop() -> Bool {
        guard stack.count > 1, let w = stack.popLast() else { return false }
        w.stopLoading(); w.removeFromSuperview(); watch()
        return true
    }

    func retry() { failed = false; if let w = stack.last { if w.url != nil { w.reload() } else { w.load(URLRequest(url: Checkout.start)) } } }
    func end() { while closeTop() {}; stack.first?.stopLoading(); stack.first?.removeFromSuperview(); stack = []; watches = [] }

    // MARK: Where it may go

    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard !a.shouldPerformDownload, let url = a.request.url else { return .cancel }
        // A frame inside a page is that page's own affair; WebKit keeps it off this Mac's files.
        if a.targetFrame?.isMainFrame == false { return .allow }
        if w === stack.first, Checkout.over(url) { over = true; return .cancel }
        return Checkout.opens(url) ? .allow : .cancel
    }
    func webView(_ w: WKWebView, decidePolicyFor r: WKNavigationResponse) async -> WKNavigationResponsePolicy { r.canShowMIMEType ? .allow : .cancel }
    func webView(_ w: WKWebView, didCommit n: WKNavigation!) { failed = false }
    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) {
        let e = e as NSError
        // Stopped by the next page, or by a refusal above: not a failure.
        if e.code == NSURLErrorCancelled || e.domain == "WebKitErrorDomain" { return }
        failed = true
    }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { failed = true }
    func webView(_ w: WKWebView, didReceive c: URLAuthenticationChallenge) async -> (URLSession.AuthChallengeDisposition, URLCredential?) {
        c.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust ? (.performDefaultHandling, nil) : (.cancelAuthenticationChallenge, nil)
    }

    // MARK: Windows and questions of the page

    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? {
        if let url = a.request.url, !url.absoluteString.isEmpty, !Checkout.opens(url) { return nil }
        return stack.count < 4 ? push(c) : nil
    }
    func webViewDidClose(_ w: WKWebView) { if w === stack.last { _ = closeTop() } }
    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo) async { _ = await ask(m, f, ["OK"]) }
    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo) async -> Bool { await ask(m, f, ["OK", "Cancel"]) }
    private func ask(_ m: String, _ f: WKFrameInfo, _ buttons: [String]) async -> Bool {
        guard let window = view.window else { return false }
        let a = NSAlert(); a.messageText = f.securityOrigin.host; a.informativeText = String(m.prefix(1000)); buttons.forEach { a.addButton(withTitle: $0) }
        return await a.beginSheetModal(for: window) == .alertFirstButtonReturn
    }
}

private struct CheckoutWeb: NSViewRepresentable {
    let page: CheckoutPage
    func makeNSView(context: Context) -> NSView { page.start(); return page.view }
    func updateNSView(_ v: NSView, context: Context) {}
    func makeCoordinator() -> CheckoutPage { page }
    static func dismantleNSView(_ v: NSView, coordinator: CheckoutPage) { coordinator.end() }
}
