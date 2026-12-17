import Foundation
import BPModel

/// The bridge between native code and the parked bandcamp.com page (K/bandcamp/Bridge.kt; Request and Reply are BPModel's).
public enum Bridge {
    public static let origin = "https://bandcamp.com"
    /// The message handler's name.
    public static let name = "BPBridge"

    /// Only Bandcamp's own top frame may talk to native code; never a band's subdomain, never an iframe.
    public static func trusted(_ sourceOrigin: String, isMainFrame: Bool) -> Bool { isMainFrame && sourceOrigin == origin }

    /// The same decision from a frame's security origin (WKSecurityOrigin: protocol, host, port 0 when it is the default), the pure part of the engine's message check.
    public static func trusted(protocol scheme: String, host: String, port: Int, isMainFrame: Bool) -> Bool {
        trusted("\(scheme)://\(host)" + (port == 0 || (scheme == "https" && port == 443) ? "" : ":\(port)"), isMainFrame: isMainFrame)
    }

    /// A message that parses as a reply, else nil.
    public static func reply(_ message: String) -> Reply? { try? JSONDecoder().decode(Reply.self, from: Data(message.utf8)) }

    /// The request crosses as one quoted JSON string; nothing is ever interpolated into script source (SEC-1).
    public static func callScript(_ id: Int64, _ request: Request) -> String {
        let e = JSONEncoder(); e.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        // Encoding a Request or a String cannot fail.
        let inner = String(decoding: (try? e.encode(request)) ?? Data(), as: UTF8.self)
        let quoted = String(decoding: (try? e.encode(inner)) ?? Data(), as: UTF8.self)
        return "__bp.call(\(id),\(quoted))"
    }

    /// A path the page may fetch: one leading `/`, never `//`, and no backslash or control character, which a browser's URL parser turns into a second slash (`/\host`, `/<tab>/host`).
    public static func validPath(_ path: String) -> Bool {
        guard path.utf8.first == UInt8(ascii: "/"), !path.hasPrefix("//") else { return false }
        return path.utf8.allSatisfy { $0 >= 0x20 && $0 != 0x7F && $0 != UInt8(ascii: "\\") }
    }

    /// What a request may reach: its path (above), and with a `host` only an https `*.bandcamp.com` origin (lower-case labels, no port, no user, no path) and a file's status path.
    public static func validTarget(host: String?, path: String) -> Bool {
        guard validPath(path) else { return false }
        guard let host else { return true }
        guard path.hasPrefix(statusPath), host.hasPrefix("https://") else { return false }
        let labels = host.dropFirst("https://".count).split(separator: ".", omittingEmptySubsequences: false)
        return labels.count >= 3 && labels.suffix(2) == ["bandcamp", "com"]
            && labels.allSatisfy { !$0.isEmpty && $0.utf8.allSatisfy { ($0 >= 97 && $0 <= 122) || ($0 >= 48 && $0 <= 57) || $0 == UInt8(ascii: "-") } }
    }

    public static let statusPath = "/statdownload/"

    /// Installed at document start on https://bandcamp.com only, in the engine's own content world. It also refuses to run anywhere else.
    public static let script: String = template
        .replacingOccurrences(of: "$NAME.postMessage", with: "window.webkit.messageHandlers.\(name).postMessage")
        .replacingOccurrences(of: "(() => {\n", with: "(() => {\n  if (location.origin !== \"\(origin)\") return;\n")

    // ENG-04 verbatim; `$NAME` becomes the WebKit handler call above.
    private static let template = """
    (() => {
      if (window.__bp) return;
      const post = (m) => $NAME.postMessage(JSON.stringify(m));
      const crumb = (path) => {
        try { const v = JSON.parse(document.querySelector("meta#js-crumbs-data").getAttribute("data-crumbs"))[path];
              return typeof v === "string" && v.length > 0 && v.length < 400 ? v : null; } catch (e) { return null; }
      };
      window.__bp = {
        call: async (id, raw) => {
          try {
            const r = JSON.parse(raw);
            if (typeof r.path !== "string" || r.path[0] !== "/" || r.path.startsWith("//")) throw new Error("path");
            const init = { method: r.method || "GET", credentials: "same-origin", headers: Object.assign({ accept: "application/json" }, r.headers || {}) };
            let form = r.form;
            if (form && r.crumbFor) { const c = crumb(r.crumbFor); if (c) form = Object.assign({}, form, { crumb: c }); }
            if (form) { init.body = new URLSearchParams(form).toString(); init.headers["content-type"] = "application/x-www-form-urlencoded"; }
            else if (r.json) { init.body = JSON.stringify(r.json); init.headers["content-type"] = "application/json"; }
            let url = r.path;
            if (r.host) { // a file's status, on another of Bandcamp's hosts: the same checks as Bridge.validTarget, and the login's cookies
              if (!/^https:[/][/]([a-z0-9-]+[.])+bandcamp[.]com$/.test(r.host) || !r.path.startsWith("\(statusPath)")) throw new Error("host");
              url = r.host + r.path; init.credentials = "include";
            }
            const res = await fetch(url, init);
            post({ id, status: res.status, type: res.headers.get("content-type") || "", retryAfter: res.headers.get("retry-after"), body: await res.text() });
          } catch (e) { post({ id, status: 0, body: String((e && e.name) || "Error") }); }
        },
      };
    })();
    """
}
