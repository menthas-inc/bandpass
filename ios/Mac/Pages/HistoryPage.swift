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
    @State private var l = ListHold<Heard>()

    /// A heard album as the ranked lists take it: orders, filters and the field as on the other lists (the prototype's History).
    struct Heard: Rankable, Equatable, Sendable {
        let row: HistoryRow, id: Int64
        var key: String { row.key }
        var type: String { "a" }
        var albumId: Int64 { id }
        var supporters: Int { -1 }
        var purchasable: Bool { true }
        var bandId: Int64 { row.bandId ?? 0 }
    }

    private func item(_ h: Heard) -> MacItem {
        let r = h.row
        var i = MacItem(key: r.key, type: "a", itemId: h.id, bandId: r.bandId ?? 0, title: r.title ?? "", artist: r.artist ?? "", artId: r.artId ?? 0)
        i.date = r.at / 1000; i.heard = true; i.origin = Origins.album
        return i
    }

    var body: some View {
        let db = app.g.db, starts = starts
        let perWeek = Weeks.counts(times, starts)
        let heard = rows.compactMap { r in r.title == nil || r.bandId == nil ? nil : Int64(r.key.dropFirst()).map { Heard(row: r, id: $0) } }
        let r = MacRanked(tab: tab, l: l, rows: heard, position: "Heard most recently", list: .artist, filters: [.notOwned, .byFollowed], noun: ("album", "albums"), item: item)
        let items = r.items
        let play: (MacItem) -> Void = { i in p.playReleases(Array(items.drop { $0.key != i.key }).map(Self.release), "Playing from History", origin: Origins.album) }
        MacScroll(tab: tab, ready: true) {
            VStack(alignment: .leading, spacing: 0) {
                MacHead(title: "History") { EmptyView() } trailing: {
                    if let first = items.first {
                        HStack(spacing: 8) {
                            MacButton("Play", icon: .play, main: true) { play(first) }
                            MacButton("Shuffle", icon: .shuffle) { p.playReleases(items.shuffled().map(Self.release), "Playing from History", origin: Origins.album) }
                        }
                    }
                }
                week(perWeek).padding(.bottom, 8)
            }
        } tools: {
            r.tools(shown: items.count, reading: !read)
        } content: {
            r.content(items, status: read ? .ready : .loading, failed: "Couldn't read", none: "Nothing heard yet", group: .day, retry: {}, play: play)
        }
        .names(.at(.history), "History")
        .reads(0, { await db.play.history() }) { rows = $0; read = true; l.status = .ready }
        .reads(starts, { await db.play.heardAlbumTimes(starts.first ?? 0) }) { times = $0 }
        .reads(starts, { await db.collection.heartedSince((starts.last ?? 0) / 1000) }) { hearted = $0 }
        .reads(starts, { await db.collection.boughtSince((starts.last ?? 0) / 1000) }) { bought = $0 }
        .onAppear { self.starts = Weeks.starts(nowMs()) }
        .ranks(r)
    }
    private static func release(_ i: MacItem) -> BandRelease { BandRelease(key: i.key, type: "a", id: i.itemId, title: i.title, artist: i.artist, artId: i.artId, bandId: i.bandId, releasedAt: 0) }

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
