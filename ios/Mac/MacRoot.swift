import AppKit
import BPHost
import BPModel
import BPTheme
import BPUI
import SwiftUI

/// The parked page under everything, the map, and what the model says to draw. Never logged in, Bandcamp's own login page is the whole window (AC-46); a lapsed login is a band over the page (AC-46a).
struct MacRoot: View {
    @Bindable private var app = AppModel.shared
    @State private var frames = TideFrames()
    @State private var width: CGFloat = 1440
    @State private var loggingIn = false
    private let p = Playing.shared
    var body: some View {
        ZStack {
            // Bandcamp's page, the app's only client of it: in the window so it stays awake, under everything and out of reach.
            EngineHost().allowsHitTesting(false).accessibilityHidden(true)
            // Nothing else is drawn until the saved tabs are in, so no page reads twice (AC-8).
            if app.nav.ready {
                switch app.shows {
                case nil: Color.clear
                case .full?, .logInAgain?: MacShell(frames: frames, lapsed: app.shows == .logInAgain, logIn: { loggingIn = true })
                case .guest?: LoginPage(onClose: nil)
                }
                if loggingIn { LoginPage(onClose: { loggingIn = false }).transition(.opacity) }
            } else { Tide.mapBase.ignoresSafeArea() }
        }
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
        .environment(\.tideFrames, frames).environment(\.windowWidth, width).environment(\.guest, false).environment(\.sounding, p.sounding)
        .environment(\.hearts, HeartUi(state: { p.heart($0) }, press: { item, _ in p.press(item) }))
        .tideTheme()
        .task { await TabKeeper.shared.start() }
        .onAppear { app.front = NSApp.isActive; app.opened() }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in app.front = true; app.linkChanged(); app.cameToFront() }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didResignActiveNotification)) { _ in app.front = false; app.linkChanged() }
    }
}

/// Made when the login shows and gone with it, so a second login starts with a fresh check.
private struct LoginPage: View {
    let onClose: (() -> Void)?
    private let app = AppModel.shared
    @State private var controller = LoginController(check: LoginPage.check)
    @MainActor private static func check() async -> Bool { let g = Bandpass.shared; return await LoginCheck.run(reload: { await g.engine.reload() }, call: g.press) }
    var body: some View {
        LoginFrame(onClose: onClose) {
            #if DEBUG
            // The made-up session calls nothing of Bandcamp, its login page neither.
            if Bandpass.demo { Color.clear } else { web }
            #else
            web
            #endif
        }
        .onChange(of: controller.done) { _, done in if done { onClose?(); app.loggedIn() } }
    }
    private var web: some View { LoginWebView(controller: controller, openExternal: { browse($0.absoluteString) }) }
}

private struct EngineHost: NSViewRepresentable {
    func makeNSView(context: Context) -> NSView { let v = NSView(); Bandpass.shared.engine.attach(to: v); return v }
    func updateNSView(_ v: NSView, context: Context) {}
}
