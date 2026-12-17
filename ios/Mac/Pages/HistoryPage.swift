import BPData
import BPLogic
import BPModel
import BPTheme
import BPUI
import SwiftUI

/// Every heard album, by the day it was heard, under this week's numbers (039 Differences: Home's week numbers are here).
struct HistoryPage: View {
    let tab: TabState
    static let built = true
    private let app = AppModel.shared, p = Playing.shared
    @State private var rows: [HistoryRow] = []
    @State private var read = false
    @State private var times: [Int64] = []
    @State private var hearted = 0
    @State private var bought = 0
    @State private var starts = Weeks.starts(nowMs())
    @State private var oldest = false
    @FocusState private var focus: Bool

    private func item(_ r: HistoryRow) -> MacItem? {
        guard let title = r.title, let band = r.bandId, let id = Int64(r.key.dropFirst()) else { return nil }
        var i = MacItem(key: r.key, type: "a", itemId: id, bandId: band, title: title, artist: r.artist ?? "", artId: r.artId ?? 0)
        i.date = r.at / 1000; i.heard = true; i.origin = Origins.album
        return i
    }

    var body: some View {
        let db = app.g.db, starts = starts, q = tab.look.query
        let perWeek = Weeks.counts(times, starts)
        let all = rows.compactMap(item), ordered = oldest ? Array(all.reversed()) : all
        let items = ordered.filter { ListText.keeps($0.title, $0.artist, q) }
        let play: (MacItem) -> Void = { i in p.playReleases(Array(items.drop { $0.key != i.key }).map { BandRelease(key: $0.key, type: "a", id: $0.itemId, title: $0.title, artist: $0.artist, artId: $0.artId, bandId: $0.bandId, releasedAt: 0) }, "Playing from History", origin: Origins.album) }
        MacScroll(tab: tab, ready: true) {
            VStack(alignment: .leading, spacing: 0) {
                MacHead(title: "History") { EmptyView() } trailing: { if let first = items.first { MacButton("Play", icon: .play, main: true) { play(first) } } }
                week(perWeek).padding(.bottom, 8)
            }
        } tools: {
            MacFlow(ends: true) {
                MacSegments(items: [(value: false, title: "Heard most recently", icon: nil), (value: true, title: "Heard longest ago", icon: nil)], selection: oldest) { oldest = $0 }
                HStack(spacing: 8) {
                    Text(items.count == all.count ? (all.count == 1 ? "1 album" : "\(all.count.formatted()) albums") : "\(items.count.formatted()) of \(all.count.formatted()) albums").mac(.body).foregroundStyle(Tide.textMuted).lineLimit(1).fixedSize()
                    MacField(prompt: "Filter this list", radius: 15, text: Binding { tab.look.query } set: { tab.look.query = $0 }, focus: $focus).frame(width: 170)
                    MacSegments(items: [(value: false, title: "Grid", icon: TideIcon.Name.grid), (value: true, title: "List", icon: .table)], selection: tab.look.table) { tab.look.table = $0 }
                }
            }
            .padding(.horizontal, Mac.pad).padding(.vertical, 10).background(Tide.mapBase.opacity(0.94))
        } content: {
            if all.isEmpty, read { MacEmpty(title: "Nothing heard yet", action: nil) {} }
            else if items.isEmpty, read { MacEmpty(title: "Nothing here matches", action: "Clear the field") { tab.look.query = "" } }
            MacItems(items: Array(items), table: tab.look.table, group: .day, play: play)
        }
        .names(.at(.history), "History")
        .reads(0, { await db.play.history() }) { rows = $0; read = true }
        .reads(starts, { await db.play.heardAlbumTimes(starts.first ?? 0) }) { times = $0 }
        .reads(starts, { await db.collection.heartedSince((starts.last ?? 0) / 1000) }) { hearted = $0 }
        .reads(starts, { await db.collection.boughtSince((starts.last ?? 0) / 1000) }) { bought = $0 }
        .onAppear { self.starts = Weeks.starts(nowMs()) }
    }

    /// Heard, hearted and bought this week, and the albums heard in each of the last fourteen weeks.
    private func week(_ perWeek: [Int]) -> some View {
        HStack(alignment: .bottom, spacing: 28) {
            ForEach([(perWeek.last ?? 0, "heard this week"), (hearted, "hearted"), (bought, "bought")], id: \.1) { n, name in
                VStack(alignment: .leading, spacing: 4) {
                    Text(n.formatted()).font(.tide(30, weight: 500)).foregroundStyle(Tide.text)
                    Text(name).mac(.body).foregroundStyle(Tide.textMuted)
                }
                .accessibilityElement(children: .combine)
            }
            Canvas { ctx, size in
                let most = CGFloat(max(perWeek.max() ?? 0, 1)), inset: CGFloat = 3
                func at(_ i: Int) -> CGPoint { CGPoint(x: inset + (perWeek.count < 2 ? 0 : CGFloat(i) * (size.width - 2 * inset) / CGFloat(perWeek.count - 1)), y: size.height - inset - CGFloat(perWeek[i]) / most * (size.height - 2 * inset)) }
                var line = Path()
                for i in perWeek.indices { if i == 0 { line.move(to: at(i)) } else { line.addLine(to: at(i)) } }
                ctx.stroke(line, with: .color(Tide.accent), style: StrokeStyle(lineWidth: 2, lineJoin: .round))
                if !perWeek.isEmpty { let q = at(perWeek.count - 1); ctx.fill(Path(ellipseIn: CGRect(x: q.x - 3, y: q.y - 3, width: 6, height: 6)), with: .color(Tide.accent)) }
            }
            .frame(maxWidth: .infinity).frame(height: 46)
            .accessibilityElement(children: .ignore).accessibilityLabel("Albums heard each week, last \(perWeek.count) weeks: \(perWeek.map(String.init).joined(separator: ", "))")
        }
    }
}
