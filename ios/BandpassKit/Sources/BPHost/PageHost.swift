import Foundation
import WebKit
import BPModel
#if canImport(UIKit)
import UIKit
public typealias HostView = UIView
#elseif canImport(AppKit)
import AppKit
public typealias HostView = NSView
#endif

/// Reads one release page as its artist's own subdomain, which bandcamp.com may not fetch (CORS): an empty document of ours stands on that origin, makes one fetch with the login and takes
/// what the page sells and the cart out of its text. The page is never shown nor run: no script, image or call of its own.
/// (With scripts off WebKit's parser drops every `<script>` and its attributes, `DOMParser` in our empty document included, so they stay allowed; nothing of the page is ever in a document that runs: P9, 2026-12-17.) Calls come through `Pacer.page`, which is what keeps it to one page at a time.
@MainActor public final class PageHost: NSObject, WKNavigationDelegate {
    private weak var parent: HostView?
    private let prelude: String?
    private let sleep: @Sendable (Int64) async -> Void
    private var web: WKWebView?
    private var path = "", opened = false
    private var done: CheckedContinuation<Reply, Never>?
    private var timer: Task<Void, Never>?

    public convenience init(in parent: HostView) { self.init(prelude: nil, sleep: { ms in try? await Task.sleep(for: .milliseconds(ms)) }); self.parent = parent }
    /// `prelude` (a script of our own world) is for tests, which never touch Bandcamp.
    init(prelude: String?, sleep: @escaping @Sendable (Int64) async -> Void) { self.prelude = prelude; self.sleep = sleep }

    /// A release's own address and nothing else: https, one artist's subdomain of Bandcamp, an album or a track.
    public nonisolated static func opens(_ url: URL?) -> Bool {
        guard let url, url.scheme == "https", url.port == nil, url.user() == nil, url.password() == nil, let h = url.host()?.lowercased(), h.hasSuffix(".bandcamp.com"), h.count > ".bandcamp.com".count else { return false }
        return url.path().hasPrefix("/album/") || url.path().hasPrefix("/track/")
    }

    /// The attributes as one JSON object, `application/json`; an answer that is not a release page is an empty `text/html`, which the pacer takes for Bandcamp's challenge.
    /// A release that moved (an artist's own domain) is a 404: it cannot be read here.
    public func load(_ url: URL) async -> Reply {
        guard web == nil, Self.opens(url), let host = url.host(), let origin = URL(string: "https://\(host)/"), !Task.isCancelled else { return Reply(id: 0, status: 0) }
        let cfg = Engine.configuration(.parked)
        opened = false
        if let prelude { cfg.userContentController.addUserScript(WKUserScript(source: prelude, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: Engine.world)) }
        path = url.path(percentEncoded: true)
        return await withTaskCancellationHandler {
            await withCheckedContinuation { c in
                done = c
                let w = WKWebView(frame: CGRect(x: 0, y: 0, width: 1, height: 1), configuration: cfg)
                w.navigationDelegate = self
                parent?.addSubview(w)
                web = w
                timer = Task { [weak self, sleep] in await sleep(Engine.timeoutMs); if !Task.isCancelled { self?.finish(Reply(id: 0, status: 0)) } }
                w.loadHTMLString("<!doctype html><title></title>", baseURL: origin)
            }
        } onCancel: { Task { @MainActor [weak self] in self?.finish(Reply(id: 0, status: 0)) } }
    }

    private func finish(_ r: Reply) {
        timer?.cancel(); timer = nil
        web?.navigationDelegate = nil; web?.stopLoading(); web?.removeFromSuperview(); web = nil
        let c = done; done = nil
        c?.resume(returning: r)
    }

    /// Takes only what is used: a track's stream address, the person's email, state and zip stay in the page.
    private static let read = """
      const r = await fetch(path, { credentials: 'same-origin', redirect: 'manual', headers: { accept: 'text/html' } });
      if (r.type === 'opaqueredirect') return { status: 404 };
      if (r.status !== 200) return { status: r.status, after: r.headers.get('retry-after') };
      const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
      const at = (n) => { try { return JSON.parse(doc.querySelector('script[' + n + ']').getAttribute(n)); } catch (e) { return null; } };
      const pick = (o, ks) => o && Object.fromEntries(ks.filter((k) => k in o).map((k) => [k, o[k]]));
      const t = at('data-tralbum'), c = at('data-cart'), b = at('data-band');
      if (!t || !t.current) return { status: 200, body: '' };
      let bundle = null;
      for (const s of doc.scripts) for (const a of s.attributes) if (!bundle && a.value[0] === '{' && a.value.includes('"bundle_id"')) { try { const v = JSON.parse(a.value); if (v.bundle_id) bundle = v; } catch (e) {} }
      return { status: 200, body: JSON.stringify({
        current: pick(t.current, ['id', 'band_id', 'minimum_price']), currency: b && b.currency,
        packages: (t.packages || []).map((p) => Object.assign(pick(p, ['id', 'type_name', 'title', 'price', 'currency', 'quantity_available']), { options: (p.options || []).length })),
        bundle: pick(bundle, ['bundle_id', 'enabled', 'price', 'tralbum_count', 'selling_band_id', 'title']),
        cart: c && Object.assign(pick(c, ['sync_num', 'disp_subtotal', 'disp_shipping', 'disp_tax', 'currency']),
          { items: (c.items || []).map((i) => pick(i, ['id', 'item_type', 'item_id', 'item_title', 'item_title2', 'band_name', 'art_id', 'url', 'unit_price', 'currency', 'quantity', 'unavailable'])) }),
      }) };
    """

    /// Our own empty document is the one thing ever opened.
    public func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction) async -> WKNavigationActionPolicy { 
        guard !opened, a.targetFrame?.isMainFrame == true, a.navigationType == .other, path != "" else { return .cancel }
        opened = true; return .allow
    }
    public func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
        w.callAsyncJavaScript(Self.read, arguments: ["path": path], in: nil, in: Engine.world) { [weak self] r in
            guard let self, w === self.web else { return }
            let o = (try? r.get()) as? [String: Any], body = o?["body"] as? String ?? "", status = o?["status"] as? Int ?? 0
            self.finish(Reply(id: 0, status: status, type: status == 200 && body.isEmpty ? "text/html" : "application/json", retryAfter: o?["after"] as? String, body: body))
        }
    }
    public func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: any Error) { if w === web { finish(Reply(id: 0, status: 0)) } }
    public func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: any Error) { if w === web { finish(Reply(id: 0, status: 0)) } }
    public func webViewWebContentProcessDidTerminate(_ w: WKWebView) { if w === web { finish(Reply(id: 0, status: 0)) } }
    public func webView(_ w: WKWebView, didReceive c: URLAuthenticationChallenge) async -> (URLSession.AuthChallengeDisposition, URLCredential?) {
        c.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust ? (.performDefaultHandling, nil) : (.cancelAuthenticationChallenge, nil)
    }
}
