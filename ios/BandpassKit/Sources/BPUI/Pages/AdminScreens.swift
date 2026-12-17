import BPModel
import BPTheme
import SwiftUI

/// Settings (ADMIN, SYNC, Settings.png). The token is a secure field that is cleared when Connect goes (and when the screen leaves); the file pickers and the log out are the app's.
/// `onPretend429` is a debug button and absent in a release build.
public struct AdminScreen: View {
    let s: AdminState, now: Int64
    let onReset: () -> Void, onBackground: (Bool) -> Void, onLogOut: () -> Void, onPretend429: (() -> Void)?, onExport: () -> Void, onImport: () -> Void
    let sync: SyncUi?, onConnect: (String) -> Void, onDisconnect: () -> Void
    let onRadioStart: (RadioStart) -> Void, onDevices: (Bool) -> Void
    @State private var token = ""

    public init(s: AdminState, now: Int64, onReset: @escaping () -> Void, onBackground: @escaping (Bool) -> Void, onLogOut: @escaping () -> Void, onPretend429: (() -> Void)? = nil,
                onExport: @escaping () -> Void = {}, onImport: @escaping () -> Void = {}, sync: SyncUi? = nil, onConnect: @escaping (String) -> Void = { _ in }, onDisconnect: @escaping () -> Void = {},
                onRadioStart: @escaping (RadioStart) -> Void = { _ in }, onDevices: @escaping (Bool) -> Void = { _ in }) {
        self.s = s; self.now = now; self.onReset = onReset; self.onBackground = onBackground; self.onLogOut = onLogOut; self.onPretend429 = onPretend429
        self.onExport = onExport; self.onImport = onImport; self.sync = sync; self.onConnect = onConnect; self.onDisconnect = onDisconnect; self.onRadioStart = onRadioStart; self.onDevices = onDevices
    }

    private var paused: String {
        guard s.pausedUntil > now else { return "No" }
        let f = DateFormatter(); f.dateStyle = .none; f.timeStyle = .short
        return "until \(f.string(from: Date(timeIntervalSince1970: Double(s.pausedUntil) / 1000)))"
    }

    public var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                PageTitle("Settings")
                section("Pacing")
                TideGroup {
                    line("Calls this hour", "\(num(s.hour)) of 2,000", mono: true)
                    line("Calls today", "\(num(s.day)) of 5,000", mono: true)
                    line("Paused", paused, mono: false)
                    TideCell("Reset pacing", color: Tide.accent, divider: onPretend429 != nil, action: onReset)
                    if let onPretend429 { TideCell("Pretend Bandcamp said 429", color: Tide.accent, divider: false, action: onPretend429) }
                }
                section("Background")
                TideGroup { SwitchRow("Refresh the feed in the background", isOn: Binding(get: { s.background }, set: { onBackground($0) }), divider: false) }
                // Spec 036, decision 6: one setting for every radio.
                section("Radio albums start on")
                TideGroup {
                    ForEach(Array(RadioStart.allCases.enumerated()), id: \.element) { i, r in
                        TideCell(r.label, divider: i < RadioStart.allCases.count - 1, action: { onRadioStart(r) }) {
                            if r == s.radio { TideIcon(.check, size: 20).foregroundStyle(Tide.accent) }
                        }
                        .accessibilityLabel(r == s.radio ? "\(r.label), chosen" : r.label).accessibilityAddTraits(r == s.radio ? .isSelected : [])
                    }
                }
                if let sync {
                    section("Sync")
                    TideGroup {
                        if !sync.hasServer { line("Server", "None in this build", mono: false, divider: false) } else {
                            if sync.asking { tokenField }
                            Text(sync.line).tide(.body).foregroundStyle(Tide.textMuted).frame(maxWidth: .infinity, alignment: .leading)
                                .padding(.horizontal, 16).padding(.vertical, 14).accessibilityAddTraits(.updatesFrequently)
                            if sync.connected {
                                Rectangle().fill(Tide.outline).frame(height: 0.5).padding(.leading, 16)
                                SwitchRow("Use with my other devices", isOn: Binding(get: { sync.devices }, set: { onDevices($0) }))
                                TideCell("Disconnect this device", color: Tide.accent, divider: false, action: onDisconnect)
                            }
                        }
                    }
                }
                // Playlists exist only on this phone: the file is their only other copy.
                section("Data")
                TideGroup {
                    TideCell("Export playlists", color: Tide.accent, action: onExport)
                    TideCell("Import playlists", color: Tide.accent, divider: false, action: onImport)
                }
                section("Account")
                TideGroup {
                    TideCell("Log out of Bandcamp", color: Tide.accent, action: onLogOut)
                    line("Version", s.version, mono: false, divider: false)
                }
            }
            .padding(.bottom, 24)
        }
        .onDisappear { token = "" }
        .pageChrome("Settings").screenBackground()
    }

    private func section(_ name: String) -> some View {
        Text(name).tide(.secondary).foregroundStyle(Tide.textMuted).accessibilityAddTraits(.isHeader).padding(.horizontal, pad).padding(.top, 24).padding(.bottom, 6)
    }

    private func line(_ name: String, _ value: String, mono: Bool, divider: Bool = true) -> some View {
        TideCell(name, divider: divider) { Text(value).tide(mono ? .time : .body).foregroundStyle(Tide.textMuted) }
    }

    /// The token goes up once and is not drawn again: masked while typed, cleared on Connect, offered to no password manager.
    private var tokenField: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Paste your token").tide(.secondary).foregroundStyle(Tide.textMuted).padding(.horizontal, 16).padding(.top, 12)
            SecureField("", text: $token).tide(.body).tint(Tide.accent).textContentType(.none).autocorrectionDisabled().noCapitals()
                .accessibilityLabel("Paste your token").padding(.horizontal, 12).frame(minHeight: Tide.Size.minTouch)
                .overlay(RoundedRectangle(cornerRadius: Tide.Radius.control, style: .continuous).stroke(Tide.accent, lineWidth: 1)).padding(.horizontal, 16).padding(.top, 4)
            TideCell("Connect", color: Tide.accent, divider: true) {
                let t = token.trimmingCharacters(in: .whitespacesAndNewlines)
                if !t.isEmpty { onConnect(t); token = "" }
            }
        }
    }
}

/// The lapsed screen: Bandcamp's session ended; log in again, or listen to the radios without (LAPSED, Login.png; 037 AC-6).
public struct LapsedScreen: View {
    let onLogIn: () -> Void, onListen: () -> Void
    public init(onLogIn: @escaping () -> Void, onListen: @escaping () -> Void) { self.onLogIn = onLogIn; self.onListen = onListen }
    public var body: some View {
        VStack(spacing: 20) {
            BrandMark(size: 56)
            Text("Log in to Bandcamp again").tide(.sheetTitle).multilineTextAlignment(.center).accessibilityAddTraits(.isHeader)
            Button(action: onLogIn) {
                Text("Log in").font(tf(size: 16, weight: 500, relativeTo: .body)).foregroundStyle(Tide.onAccent)
                    .padding(.horizontal, 40).frame(minHeight: 50).background(Tide.accent, in: Capsule()).contentShape(Capsule())
            }
            .buttonStyle(TidePress2())
            TextAction("Listen to radios", action: onListen)
        }
        .padding(pad).frame(maxWidth: .infinity, maxHeight: .infinity)
        .screenBackground()
    }
}

/// The login page's frame: Bandcamp's own page, passed in as `web`, under a bar with the one way out. Bandpass never reads the form (LOGIN).
public struct LoginFrame<Web: View>: View {
    let onClose: (() -> Void)?, web: Web
    public init(onClose: (() -> Void)? = nil, @ViewBuilder web: () -> Web) { self.onClose = onClose; self.web = web() }
    public var body: some View {
        VStack(spacing: 0) {
            HStack { if let onClose { GlassButton(.close, label: "Close", action: onClose) }; Spacer() }.padding(.horizontal, 12).padding(.vertical, 8)
            web.frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .background(Tide.mapBase.ignoresSafeArea())
    }
}
