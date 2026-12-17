import BPModel
import BPTheme
import BPUI
import SwiftUI

/// The prototype's sidebar: search, Home, Dig, Yours, Playlists, Settings. A row whose page is not built is not drawn, nor a heading with no rows.
struct Sidebar: View {
    private let app = AppModel.shared
    @State private var query = ""
    @FocusState private var focus: Bool
    @State private var asking: PlaylistAsk?

    var body: some View {
        let dig = rows([(.feed, .feed, "Feed", feedCount), (.forYou, .spark, "For you", nil), (.radio, .radio, "Radio", nil), (.fans, .fans, "Fans", nil)])
        let yours = rows([(.wishlist, .heart, "Wishlist", app.wished.count), (.collection, .collection, "Collection", app.owned.count), (.following, .person, "Artists and labels", nil), (.at(.history), .history, "History", nil)])
        let lists = (app.playlists ?? []).filter { MacPage.has(.at(.playlist($0.id))) }
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                if MacPage.has(.search) {
                    MacField(prompt: "Search Bandcamp", radius: 9, text: $query, focus: $focus).padding(.bottom, 10)
                        .onSubmit { let q = query.trimmingCharacters(in: .whitespaces); if !q.isEmpty { open(q) } }
                }
                ForEach(rows([(.home, .home, "Home", nil)])) { $0 }
                group("Dig", dig)
                group("Yours", yours)
                group("Playlists", lists.map { Row(page: .at(.playlist($0.id)), icon: .shelfPlaylists, title: $0.name, count: $0.count, list: $0, ask: { asking = $0 }) }, show: PlaylistPage.built, add: AnyView(MacIcon(.plus, "New playlist", size: 15) { asking = .new }))
                // The last row stands apart, as in the prototype's blank heading.
                Color.clear.frame(height: 26)
                ForEach(rows([(.at(.settings), .gear, "Settings", nil)])) { $0 }
            }
            .padding(.horizontal, 10).padding(.bottom, 16)
        }
        .scrollIndicators(.never)
        // Under the traffic lights: the hidden title bar leaves 42 points of room.
        .safeAreaPadding(.top, 42)
        .background(Flat.side)
        .overlay(alignment: .trailing) { Rectangle().fill(Tide.outline).frame(width: 1) }
        .background(alignment: .top) { DragArea().frame(height: 42) }
        .accessibilityElement(children: .contain).accessibilityLabel("Library")
        .playlistAsks($asking)
    }

    private var feedCount: Int { app.items.reduce(0) { $0 + (app.heard.contains($1.key) || app.owned.contains($1.key) ? 0 : 1) } }

    private struct Row: View, Identifiable {
        let page: Page, icon: TideIcon.Name, title: String, count: Int?
        /// A playlist takes what is dragged onto it and has a menu of its own.
        var list: PlaylistSummary?
        var ask: (PlaylistAsk) -> Void = { _ in }
        var id: Page { page }
        @State private var hover = false
        @State private var targeted = false
        var body: some View {
            let nav = AppModel.shared.nav, here = nav.front.page == page || page == .feed && nav.front.page == .home && !MacPage.has(.home)
            Button { nav.show(page) } label: {
                HStack(spacing: 9) {
                    TideIcon(icon, size: 17).foregroundStyle(here ? Tide.accent : Tide.textMuted)
                    Text(title).mac(.body).foregroundStyle(Tide.text).lineLimit(1)
                    Spacer(minLength: 0)
                    if let count { Text(count.formatted()).font(.tide(11.5, mono: true)).foregroundStyle(Tide.textMuted) }
                }
                .padding(.horizontal, 8).frame(height: 30).contentShape(Rectangle())
            }
            .buttonStyle(.plain).pointerStyle(.link).onHover { hover = $0 }
            .background(targeted ? Tide.accentTint : here ? Tide.surfaceSelected : hover ? Tide.surface1 : .clear, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
            .overlay { if targeted { RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(Tide.accent, lineWidth: 2).allowsHitTesting(false) } }
            .accessibilityAddTraits(here ? .isSelected : [])
            .contextMenu {
                if let list {
                    Button("Open") { nav.front.go(page) }
                    Button("Open in a new tab") { nav.open(page) }
                    Divider()
                    Button("Rename") { ask(.rename(list)) }
                    Button("Delete", role: .destructive) { ask(.delete(list)) }
                }
            }
            .dropDestination(for: Dragged.self) { d, _ in if let list, let d = d.first { AppModel.shared.drop(d, on: list); return true }; return false } isTargeted: { targeted = list != nil && $0 }
        }
    }

    /// For you and Radio are the server's (AC-47).
    private func rows(_ r: [(Page, TideIcon.Name, String, Int?)]) -> [Row] { r.filter { MacPage.has($0.0) && ($0.0 != .forYou && $0.0 != .radio || app.connected != nil) }.map { Row(page: $0.0, icon: $0.1, title: $0.2, count: $0.3) } }

    /// `show`: the heading stands with its button even where there are no rows yet.
    @ViewBuilder private func group(_ title: String, _ r: [Row], show: Bool = false, add: AnyView? = nil) -> some View {
        if !r.isEmpty || show {
            HStack(spacing: 0) {
                Text(title).font(.tide(12)).foregroundStyle(Tide.textMuted).accessibilityAddTraits(.isHeader)
                Spacer(minLength: 0)
                if let add { add.frame(height: 16) }
            }
            .padding(.init(top: 14, leading: 8, bottom: 5, trailing: 0)).frame(minHeight: 30)
            ForEach(r) { $0 }
        }
    }

    /// Return: the query goes to the search page, which reads it from its tab's look.
    private func open(_ q: String) { let t = app.nav.front; t.go(.search); t.look.query = q }
}
