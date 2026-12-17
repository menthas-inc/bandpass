import AppKit
import BPTheme
import SwiftUI
import WebKit

/// Every shortcut, in one sheet (AC-44). Each is in the menu bar as well but for the two clicks.
struct KeysSheet: View {
    private static let all = [
        ("Open in a new tab", "⌘ click"), ("Open in a new tab and go to it", "⇧⌘ click"), ("New tab", "⌘T"), ("Close tab", "⌘W"), ("Tab 1 to 8, last tab", "⌘1 to ⌘9"), ("Back, forward", "⌘[  ⌘]"),
        ("Play or pause", "Space"), ("Back, ahead 15 seconds", "←  →"), ("Jump through the track", "1 to 9"), ("Next, previous wish", "↓  ↑"), ("Previous, next", "⌘←  ⌘→"), ("Previous, next record", "⌥⌘←  ⌥⌘→"), ("Volume", "⌘↓  ⌘↑"),
        ("Wishlist what is playing", "H"), ("Add what is playing to a playlist", "P"),
    ]
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text("Keyboard shortcuts").mac(.title).foregroundStyle(Tide.text).accessibilityAddTraits(.isHeader)
                Spacer()
                MacButton("Done") { dismiss() }.keyboardShortcut(.defaultAction)
            }
            .padding(.bottom, 14)
            ForEach(Self.all, id: \.0) { name, key in
                HStack {
                    Text(name).mac(.body).foregroundStyle(Tide.text)
                    Spacer()
                    Text(key).mac(.body).foregroundStyle(Tide.textMuted)
                }
                .frame(height: 32).accessibilityElement(children: .combine)
            }
        }
        .padding(24).frame(width: 460).background(Flat.side)
    }
}

/// What the keys of the Controls menu do. The menu lists them; a press is decided here, when it is made: SwiftUI refreshes a menu's items only when the menu is opened,
/// so an item can stand off, and swallow its key, long after music started.
@MainActor enum PlayerKey {
    case toggle, next, previous, nextRecord, previousRecord, ahead, back, jump(Int), heart, playlist, louder, quieter

    /// Without music only the volume answers; with it on another device (038) the volume is that device's.
    var on: Bool { switch self { case .louder, .quieter: !Playing.shared.remote; default: Playing.shared.ref != nil } }
    func press() {
        guard on else { return }
        let app = AppModel.shared, p = Playing.shared, s = p.shown
        func skip(_ by: Double) { s.seek(to: min(max(0, s.progress.seconds + by), s.progress.duration ?? .infinity)) }
        switch self {
        case .toggle: p.toggle()
        case .next: s.next()
        case .previous: s.previous()
        case .nextRecord: s.albumStep(1)
        case .previousRecord: s.albumStep(-1)
        case .ahead: skip(15)
        case .back: skip(-15)
        case .jump(let n): if let d = s.progress.duration { s.seek(to: d * Double(n) / 10) }
        case .heart: if let r = p.ref { p.press(r.heart) }
        case .playlist: if let r = p.ref { app.adding = .init(what: r.title, refs: [r]) }
        case .louder: MacVolume.step(0.1)
        case .quieter: MacVolume.step(-0.1)
        }
    }

    private init?(_ e: NSEvent) {
        let m = e.modifierFlags.intersection([.command, .option, .control, .shift]), right = e.specialKey == .rightArrow, left = e.specialKey == .leftArrow
        if m == .command {
            if right { self = .next } else if left { self = .previous } else if e.specialKey == .upArrow { self = .louder } else if e.specialKey == .downArrow { self = .quieter } else { return nil }
        } else if m == [.command, .option] {
            if right { self = .nextRecord } else if left { self = .previousRecord } else { return nil }
        } else if m.isEmpty {
            if right { self = .ahead } else if left { self = .back } else {
                switch e.charactersIgnoringModifiers ?? "" {
                case " ": self = .toggle
                case "h": self = .heart
                case "p": self = .playlist
                case let c: if let n = Int(c), (1...9).contains(n) { self = .jump(n) } else { return nil }
                }
            }
        } else { return nil }
    }

    static func listen() {
        NSEvent.addLocalMonitorForEvents(matching: .keyDown) { e in MainActor.assumeIsolated { take(e) } ? nil : e }
    }
    /// True when the press is done with.
    private static func take(_ e: NSEvent) -> Bool {
        guard let w = e.window else { return false }
        // Up and down go through the wishes while its page is the one in front (AC-19); anywhere else they scroll.
        if let step = AppModel.shared.nav.arrows, e.modifierFlags.intersection([.command, .option, .control, .shift]).isEmpty, e.specialKey == .upArrow || e.specialKey == .downArrow,
           w.firstResponder === w, w.sheetParent == nil, w.attachedSheet == nil { step(e.specialKey == .downArrow ? 1 : -1); return true }
        guard let key = PlayerKey(e) else { return false }
        // A field, a sheet, Bandcamp's login page or a control the keyboard is on has the press for itself: straight to the window, past the menu that would swallow it.
        guard w.firstResponder === w, w.sheetParent == nil, w.attachedSheet == nil, AppModel.shared.nav.ready else { w.sendEvent(e); return true }
        if !(e.isARepeat && key.once) { key.press() }
        return true
    }
    /// Held down, these would go on and off.
    private var once: Bool { switch self { case .toggle, .heart, .playlist: true; default: false } }
}
