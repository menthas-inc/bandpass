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
    @State private var height: CGFloat = 900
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
                case .full?, .logInAgain?:
                    // Over a clear ground: laid out from the window's width, it would be that width's floor, and the window could never be made narrower.
                    Color.clear.overlay { MacShell(frames: frames, lapsed: app.shows == .logInAgain, logIn: { loggingIn = true }) }
                case .guest?: LoginPage(onClose: nil)
                }
                if loggingIn { LoginPage(onClose: { loggingIn = false }).transition(.opacity) }
            } else { Tide.mapBase.ignoresSafeArea() }
        }
        .onGeometryChange(for: CGSize.self) { $0.size } action: { width = $0.width; height = $0.height }
        .environment(\.tideFrames, frames).environment(\.windowWidth, width).environment(\.windowHeight, height).environment(\.guest, false).environment(\.sounding, p.sounding)
        .environment(\.hearts, HeartUi(state: { p.heart($0) }, press: { item, _ in p.press(item) }))
        .tideTheme()
        .task { await TabKeeper.shared.start() }
        .onAppear { app.front = NSApp.isActive; app.opened() }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in app.front = true; app.linkChanged(); app.cameToFront(); DownloadStore.shared.check() }
        .onChange(of: app.shows) { if $1 == .full { DownloadStore.shared.loggedIn() } }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didResignActiveNotification)) { _ in app.front = false; app.linkChanged() }
    }
}

/// Made when the login shows and gone with it, so a second login starts with a fresh check.
private struct LoginPage: View {
    let onClose: (() -> Void)?
    @State private var controller = LoginController(check: LoginPage.check)
    /// Says so itself: the window takes this page away as soon as the login is known, before anything the page still meant to do.
    @MainActor private static func check() async -> Bool { let ok = await ask(); if ok { AppModel.shared.loggedIn() }; return ok }
    @MainActor private static func ask() async -> Bool {
        let g = Bandpass.shared
        #if DEBUG
        // The window takes over between the two, as after a real check.
        if Bandpass.demo { Session.shared.loggedIn(fanId: 1); try? await Task.sleep(for: .milliseconds(100)); return true }
        #endif
        return await LoginCheck.run(reload: { await g.engine.reload() }, call: g.press)
    }
    var body: some View {
        LoginFrame(onClose: onClose) {
            #if DEBUG
            // The made-up session calls nothing of Bandcamp, its login page neither.
            if Bandpass.demo { Color.clear.task { if Drive.logsIn { try? await Task.sleep(for: .seconds(4)); controller.pageFinished(URL(string: "https://bandcamp.com/")!) } } } else { web }
            #else
            web
            #endif
        }
        .onChange(of: controller.done) { _, done in if done { onClose?() } }
    }
    private var web: some View { LoginWebView(controller: controller, openExternal: { browse($0.absoluteString) }) }
}

private struct EngineHost: NSViewRepresentable {
    func makeNSView(context: Context) -> NSView { let v = NSView(); Bandpass.shared.engine.attach(to: v); return v }
    func updateNSView(_ v: NSView, context: Context) {}
}
