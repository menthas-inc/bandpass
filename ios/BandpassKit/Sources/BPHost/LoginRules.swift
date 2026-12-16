import Foundation
import BPModel

/// Where the login view may navigate (impl-spec, the engine, Navigation).
public enum LoginRules {
    public enum Go: Sendable, Equatable { case stay, browser, refuse }

    // The login page's captcha frames; taken from the live login page (task A6) and kept to what it loads.
    private static let captcha = [("www.google.com", "/recaptcha/"), ("www.recaptcha.net", "/recaptcha/"), ("www.gstatic.com", "/recaptcha/")]

    public static func decide(_ url: URL) -> Go {
        if url.scheme != "https" { return .refuse }
        if url.host == "bandcamp.com" && url.port == nil { return .stay }
        if captcha.contains(where: { url.host == $0.0 && url.path.hasPrefix($0.1) }) { return .stay }
        return .browser
    }

    /// A Bandcamp page that is not the login page: the session is worth checking.
    public static func mayBeDone(_ url: URL) -> Bool { url.scheme == "https" && url.host == "bandcamp.com" && !url.path.hasPrefix("/login") }

    /// Spec 037: what the app draws. `guest` is Radio and the player alone.
    public enum Shows: Sendable, Equatable { case full, guest, logInAgain }
    public static func shows(_ s: SessionState, everRefreshed: Bool, listening: Bool) -> Shows {
        switch s {
        case .in: .full
        case .unknown: everRefreshed ? .full : .guest
        case .lapsed: everRefreshed && !listening ? .logInAgain : .guest
        }
    }
}
