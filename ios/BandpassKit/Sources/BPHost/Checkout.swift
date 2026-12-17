import Foundation

/// Bandcamp's own checkout, in a window of the app (039 AC-27): a cart belongs to the browser it was filled in, and the app's is this one (P4, 2026-12-17).
public enum Checkout {
    public static let start = URL(string: "https://bandcamp.com/cart/checkout_start?return_url=https%3A%2F%2Fbandcamp.com%2F&from=dialog")!

    /// Any site with a lock: the card's own bank asks on an address nobody can list. An address that hides its host behind a name is refused.
    public static func opens(_ url: URL) -> Bool {
        if url.scheme == "about" { return ["about:blank", "about:srcdoc"].contains(url.absoluteString) }
        return url.scheme == "https" && url.host()?.isEmpty == false && url.user() == nil
    }

    /// Back at Bandcamp's front page, where its checkout sends the person who leaves it.
    public static func over(_ url: URL) -> Bool { url.scheme == "https" && url.host() == "bandcamp.com" && ["", "/"].contains(url.path()) }
}
