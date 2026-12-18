import AppKit
import BPModel
import BPPlay
import BPTheme
import BPUI
import SwiftUI

/// The prototype's flat side colour (#101216) and the player's (#15171c) are not Tide tokens; these are the nearest two.
enum Flat { static let side = Tide.sheetBottom, player = Tide.sheetFlat }

extension Playing {
    /// "your feed" of "Playing from your feed": the Mac says the rest itself, or does not need to.
    static func list(_ source: String) -> String { for p in ["Playing from ", "Playing "] where source.hasPrefix(p) { return String(source.dropFirst(p.count)) }; return source }
    /// This Mac is a 038 remote (or its player has gone quiet): no tab is the playing one (AC-13).
    var remote: Bool { switch link.role { case .remote, .quiet: true; case .none, .player: false } }
}

/// The window: the sidebar over the full height, the tabs and page and panel beside it, the player under all (AC-1).
struct MacShell: View {
    @Bindable private var app = AppModel.shared
    @Environment(\.windowWidth) private var w
    let frames: TideFrames, lapsed: Bool, logIn: () -> Void

    var body: some View {
        let nav = app.nav, over = w < Mac.narrow, panel = nav.panel, tab = nav.front
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                Sidebar().frame(width: Mac.side(w))
                VStack(spacing: 0) {
                    TabBar()
                    ZStack(alignment: .trailing) {
                        HStack(spacing: 0) {
                            ZStack(alignment: .top) {
                                // Clipped to the eye but not to the mouse: it would take the clicks of everything round the page.
                                // Still while another app is in front: the map costs a third of a core to move.
                                TideBackground(running: app.front, into: frames).allowsHitTesting(false)
                                // Over a clear ground, so no page can ask the window for more width than there is.
                                Color.clear.overlay { MacPage(page: tab.page, tab: tab).id(Place(tab: tab.id, place: tab.place, page: tab.page)).frame(maxWidth: .infinity, maxHeight: .infinity) }
                                if lapsed { LapsedBand(logIn: logIn) }
                            }
                            // The playing record in the corner while the page keeps room for it, and not beside the Playing pane, which lists it.
                            .overlay(alignment: .bottomTrailing) {
                                let room = w - Mac.side(w) - (panel != nil && !over ? Mac.panel(w) : 0)
                                if nav.glance, room >= 960, panel != .playing { AlbumGlance().padding(18) }
                            }
                            .clipped()
                            if let panel, !over { SidePanel(which: panel, over: false) }
                        }
                        if let panel, over { SidePanel(which: panel, over: true) }
                    }
                }
            }
            RemoteBand()
            PlayerBar()
        }
        .background(Tide.mapBase)
        .tideNote($app.note, inset: Mac.player + 12, width: 420)
        .sheet(item: $app.adding) { AddList(adding: $0) }
        .sheet(item: Binding { CartStore.shared.buying } set: { CartStore.shared.buying = $0 }) { BuySheet(item: $0) }
        .sheet(isPresented: Binding { CartStore.shared.paying } set: { if !$0 { CartStore.shared.paying = false } }) { CheckoutSheet() }
        .sheet(isPresented: Binding { CartStore.shared.bought != nil } set: { if !$0 { CartStore.shared.bought = nil } }) { BoughtSheet(rows: CartStore.shared.bought ?? []) }
        // After what the page in front asks for, and not for a login that lapsed.
        .task(id: lapsed) { try? await Task.sleep(for: .seconds(3)); if !lapsed, !Task.isCancelled { CartStore.shared.refresh() } }
        .sheet(isPresented: Binding { nav.keys } set: { nav.keys = $0 }) { KeysSheet() }
        .ignoresSafeArea()
    }

    private struct Place: Hashable { var tab: Int, place: Int, page: Page }
}

/// Lapsed login (AC-46a): a band over the top of the page; the rest stays.
private struct LapsedBand: View {
    let logIn: () -> Void
    var body: some View {
        HStack(spacing: 14) {
            Text("Bandcamp logged you out").mac(.body).foregroundStyle(Tide.text)
            MacButton("Log in", main: true, action: logIn)
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 20).frame(height: 48).frame(maxWidth: .infinity).background(Flat.side)
        .overlay(alignment: .bottom) { Rectangle().fill(Tide.accent).frame(height: 1) }
        .accessibilityElement(children: .contain)
    }
}

/// Moves the window from the bar's and the sidebar's empty space; the hidden title bar leaves nothing else to drag by.
struct DragArea: NSViewRepresentable {
    final class V: NSView { override var mouseDownCanMoveWindow: Bool { true } }
    func makeNSView(context: Context) -> NSView { V() }
    func updateNSView(_ v: NSView, context: Context) {}
}
