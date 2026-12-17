import AppKit
import BPHost
import BPModel
import BPTheme
import BPUI
import SwiftUI

/// The parked page under everything, the map, and what the model says to draw. Logged out or lapsed, Bandcamp's own login page is the whole window (AC-46); the Mac has no guest radio.
struct MacRoot: View {
    @Bindable private var app = AppModel.shared
    @State private var frames = TideFrames()
    var body: some View {
        ZStack {
            // Bandcamp's page, the app's only client of it: in the window so it stays awake, under everything and out of reach.
            EngineHost().allowsHitTesting(false).accessibilityHidden(true)
            TideBackground(into: frames)
            switch app.shows {
            case nil: Color.clear
            case .full?: placeholder
            case .guest?, .logInAgain?:
                LoginPage()
            }
        }
        .environment(\.tideFrames, frames)
        .tideTheme()
        .onAppear { app.front = NSApp.isActive; app.opened() }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in app.front = true; app.linkChanged(); app.cameToFront() }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didResignActiveNotification)) { _ in app.front = false; app.linkChanged() }
    }

    private var placeholder: some View {
        VStack(spacing: 12) {
            Text("Bandpass").tide(.screenTitle)
            TextAction("Log out") { logOut() }
        }
    }

    private func logOut() {
        #if DEBUG
        // The demo has no page to clear: end the made-up session without touching the engine.
        if Bandpass.demo { Session.shared.lapsed(); return }
        #endif
        app.logOut()
    }
}

/// Made when the login shows and gone with it, so a second login starts with a fresh check.
private struct LoginPage: View {
    private let app = AppModel.shared
    @State private var controller = LoginController(check: LoginPage.check)
    @MainActor private static func check() async -> Bool { let g = Bandpass.shared; return await LoginCheck.run(reload: { await g.engine.reload() }, call: g.press) }
    var body: some View {
        LoginFrame { LoginWebView(controller: controller, openExternal: { browse($0.absoluteString) }) }
            .onChange(of: controller.done) { _, done in if done { app.loggedIn() } }
    }
}

private struct EngineHost: NSViewRepresentable {
    func makeNSView(context: Context) -> NSView { let v = NSView(); Bandpass.shared.engine.attach(to: v); return v }
    func updateNSView(_ v: NSView, context: Context) {}
}
