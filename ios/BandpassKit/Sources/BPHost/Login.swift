import Foundation
import Observation
import BPModel

/// ENG-22: after a login page loads, the session is checked once at a time: the parked page loads again with the new cookies, then
/// `GET /api/fan/2/collection_summary` at press pace. Ok means logged in.
public enum LoginCheck {
    public static func run(reload: @Sendable () async -> Void, call: Call, session: Session = .shared) async -> Bool {
        await reload() // pick up the new session in the parked page
        guard case .ok(let me) = await Summary.fetch(call) else { return false }
        session.loggedIn(fanId: me.fanId)
        return true
    }
}

/// What the login screen shares with its web view (K/session/LoginActivity.kt): whether a check is running or done, and Back.
/// `check` runs `LoginCheck` with the engine's reload and a press-paced call and says whether the person is in.
@MainActor @Observable
public final class LoginController {
    /// True once a check found the person logged in: the screen closes.
    public private(set) var done = false
    public private(set) var canGoBack = false
    @ObservationIgnored private var checking = false
    @ObservationIgnored private let check: @MainActor () async -> Bool
    @ObservationIgnored var goBackAction: (@MainActor () -> Void)?

    public init(check: @escaping @MainActor () async -> Bool) { self.check = check }

    /// A Bandcamp page that is not the login page finished loading: check, unless a check is running or one has passed.
    public func pageFinished(_ url: URL) {
        guard LoginRules.mayBeDone(url), !checking, !done else { return }
        checking = true
        Task {
            let ok = await check()
            checking = false
            if ok { done = true }
        }
    }

    /// Back goes through the login view's own history, never out of it.
    public func goBack() { if canGoBack { goBackAction?() } }
    func setCanGoBack(_ b: Bool) { if canGoBack != b { canGoBack = b } }
}
