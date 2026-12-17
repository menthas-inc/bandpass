import BPData
import BPHost
import BPLogic
import BPModel
import BPTheme
import BPUI
import SwiftUI

/// The artists and labels the person follows (039 AC-43): the phone's list, read from Bandcamp when opened, in three orders.
struct FollowingPage: View {
    let tab: TabState
    static let built = true
    private enum By: Hashable { case recent, bought, name }
    private let app = AppModel.shared
    @State private var by = By.recent
    @State private var status = Status.ready
    @State private var reading = false
    /// The first read of a long list is many calls: what has come so far is drawn.
    @State private var part: [FollowedBandRow] = []
    @FocusState private var focus: Bool

    private func load() async {
        let g = app.g
        guard !reading else { return }
        switch await Who.fanId(g.press) {
        case .fail(let f): status = app.status(f)
        case .ok(let fan):
            reading = true; defer { reading = false; part = [] }
            if let f = try? await g.following.read(g.press, fanId: fan, landed: { rows in Task { @MainActor in if reading { part = rows } } }) as Failure?? { status = app.status(f) } else { status = .ready }
        }
    }

    var body: some View {
        let q = tab.look.query, held = app.followed.isEmpty ? part : app.followed
        let ordered = by == .bought ? MacPeople.byOwned(FollowingStore.order(held, .followed, reversed: false, newest: [:]), mine: app.mine) : FollowingStore.order(held, by == .name ? .name : .followed, reversed: false, newest: [:])
        let bands = ordered.filter { ListText.keeps($0.name, "", q) }
        let owned = Dictionary(app.mine.filter { $0.owned && $0.bandId > 0 }.map { ($0.bandId, 1) }, uniquingKeysWith: +)
        MacScroll(tab: tab, ready: true) {
            MacHead(title: "Artists and labels") { EmptyView() } trailing: { EmptyView() }
        } tools: {
            MacFlow(ends: true) {
                MacSegments(items: [(value: By.recent, title: "Followed most recently", icon: nil), (value: By.bought, title: "Most bought", icon: nil), (value: By.name, title: "Name", icon: nil)], selection: by) { by = $0 }
                HStack(spacing: 8) {
                    if !held.isEmpty { Text(bands.count == 1 ? "1 artist or label" : "\(bands.count.formatted()) artists and labels").mac(.body).foregroundStyle(Tide.textMuted).lineLimit(1).fixedSize() }
                    MacField(prompt: "Find one", radius: 15, text: Binding { tab.look.query } set: { tab.look.query = $0 }, focus: $focus).frame(width: 170)
                }
            }
            .padding(.horizontal, Mac.pad).padding(.vertical, 10).background(Tide.mapBase.opacity(0.94))
        } content: {
            if app.followed.isEmpty, !part.isEmpty { MacNote(text: "Reading \(part.count.formatted())", action: nil) {} }
            else { MacStatus(status: reading && status == .ready ? .loading : status, failed: "Couldn't refresh", retry: { Task { await load() } }) }
            if bands.isEmpty, !reading, status == .ready {
                if held.isEmpty { MacEmpty(title: "You don't follow any artists or labels yet", action: nil) {} } else { MacEmpty(title: "Nothing here matches", action: "Clear the field") { tab.look.query = "" } }
            }
            MacGrid {
                ForEach(bands, id: \.bandId) { b in
                    MacTile(title: b.name, line: owned[b.bandId].map { "\($0.formatted()) bought" } ?? "", to: .at(.band(b.bandId)),
                            cover: { s in Face(name: b.name, url: imageUrl(b.imageId, size: 10), radius: s / 2, size: s) },
                            menu: { Button("Unfollow") { Follows.shared.press(band: b.bandId, name: b.name, imageId: b.imageId) } })
                }
            }.padding(.top, 8)
        }
        .names(.following, "Artists and labels")
        .task { await load() }
    }
}
