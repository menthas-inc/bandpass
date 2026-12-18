import BPLogic
import BPModel
import BPTheme
import BPUI
import SwiftUI

/// A page that scrolls: its head, then the tools stay at the top while the list goes by. Where it was is the tab's, told when the page leaves and taken up once its list is there (`ready`).
struct MacScroll<Head: View, Tools: View, Content: View>: View {
    let tab: TabState, ready: Bool
    @ViewBuilder let head: Head
    @ViewBuilder let tools: Tools
    @ViewBuilder let content: Content
    @State private var width: CGFloat = 1000
    @State private var position = ScrollPosition()
    @Environment(\.windowHeight) private var windowHeight
    /// Moves with every scroll, so nothing is drawn by it.
    @State private var now = Where()
    private struct Seen: Equatable { var y = 0.0, room = 0.0 }
    private final class Where { var seen = Seen(), at: (page: Page, place: Int)?, want: Double? }
    /// Once, when the list is there and long enough: sooner the page would stop short.
    private func goBack() { if ready, let y = now.want, now.seen.room >= y { now.want = nil; position.scrollTo(y: y) } }
    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0, pinnedViews: [.sectionHeaders]) {
                head.padding(.horizontal, Mac.pad).padding(.top, Mac.pageTop(windowHeight))
                Section { VStack(alignment: .leading, spacing: 0) { content }.padding(.horizontal, Mac.pad).padding(.bottom, 72) } header: { tools }
            }
        }
        .scrollPosition($position)
        .onScrollGeometryChange(for: Seen.self) { Seen(y: $0.contentOffset.y, room: $0.contentSize.height - $0.containerSize.height) } action: { now.seen = $1; goBack() }
        .onAppear { if now.at == nil { now.at = (tab.page, tab.place); now.want = tab.look.scroll } }
        .onChange(of: ready, initial: true) { goBack() }
        .onDisappear { if let at = now.at, now.want == nil { tab.scrolled(to: now.seen.y, at.page, place: at.place) } }
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
        .environment(\.pageWidth, width)
    }
}

/// What a page is called in the tab's label: said once it is known.
extension View {
    func names(_ page: Page, _ title: String, art: URL? = nil) -> some View { onChange(of: title, initial: true) { AppModel.shared.nav.names[page] = Nav.PageName(title: title, art: art) } }
}

/// The page's own heading: the title at 46, a muted line under it, and what sits at the end.
struct MacHead<Sub: View, Trailing: View>: View {
    let title: String
    @ViewBuilder let sub: Sub
    @ViewBuilder let trailing: Trailing
    @Environment(\.windowHeight) private var h
    var body: some View {
        HStack(alignment: .bottom, spacing: 14) {
            VStack(alignment: .leading, spacing: 5) {
                Text(title).mac(.page).lineLimit(1).accessibilityAddTraits(.isHeader)
                sub.mac(.body).foregroundStyle(Tide.textMuted)
            }
            Spacer(minLength: 14)
            trailing
        }
        .padding(.bottom, h < Mac.short ? 18 : 32)
    }
}

/// A list of items: a grid (by day or by month where asked) or a table, over the same items (AC-14). What can be picked is what it draws.
struct MacItems: View {
    enum By { case day, month }
    let items: [MacItem], table: Bool, group: By?, play: (MacItem) -> Void
    /// False where the page draws several of these: it says itself what can be picked.
    var lists = true
    @Environment(\.pageWidth) private var width
    @Environment(Picked.self) private var picked: Picked?
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if table {
                let compact = width < 1000
                VStack(spacing: 0) {
                    MacTableHead(compact: compact)
                    LazyVStack(spacing: 0) { ForEach(Array(items.enumerated()), id: \.element.key) { i, it in MacRow(item: it, index: i, compact: compact, play: play).id(it.key) } }
                }
            } else if let group {
                let now = nowMs() / 1000
                LazyVStack(alignment: .leading, spacing: 0) {
                    ForEach(Array((group == .day ? Days.groups(items, at: \.date, now: now) : Days.months(items, at: \.date)).enumerated()), id: \.offset) { i, g in
                        Text(g.label).mac(.section).padding(.top, i == 0 ? 18 : 56).padding(.bottom, 20).accessibilityAddTraits(.isHeader)
                        MacGrid { ForEach(g.items) { MacCard(item: $0, play: play).id($0.key) } }
                    }
                }
            } else {
                MacGrid { ForEach(items) { MacCard(item: $0, play: play).id($0.key) } }.padding(.top, 18)
            }
        }
        .onChange(of: items.map(\.key), initial: true) { if lists { picked?.list = items } }
    }
}

extension MacOrderItem {
    /// An order's entry: a press on the chosen one reverses it, on Random shuffles again (AC-15).
    static func entry(_ name: String, chosen: Bool, reversed: Bool, shuffle: Bool = false, _ run: @escaping () -> Void) -> MacOrderItem { MacOrderItem(name: name, chosen: chosen, reversed: reversed, shuffle: shuffle, run: run) }
}
