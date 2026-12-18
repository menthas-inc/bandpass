import BPHost
import BPLogic
import BPModel
import BPUI
import SwiftUI

/// The server's list for a record, as a shelf (039 AC-19, AC-42): asked once a record a run, nothing drawn without a list or a server.
struct LikeShelf: View {
    let item: MacItem
    var title = "More like this"
    @MainActor private static var kept: [String: [RecRow]] = [:]
    @State private var rows: [RecRow] = []
    @State private var failed = false
    @State private var tries = 0
    private let app = AppModel.shared
    var body: some View {
        // A stack, not a Group: a Group with nothing in it runs no task, so the read never began.
        VStack(alignment: .leading, spacing: 0) {
            if failed { MacNote(text: "\(title) couldn't be read", action: "Try again") { tries += 1 } }
            else if !rows.isEmpty {
                MacShelf(title: title, count: nil, go: nil, ids: rows.map(\.key)) { key in
                    if let i = rows.firstIndex(where: { $0.key == key }), case let origin = RecOrder().origin {
                        MacCard(item: MacItem(rows[i], app, origin: origin), play: { _ in Playing.shared.play(app.started(Recs.refs(Array(rows[i...]), origin: origin), .like, seeds: item.seed.seeds.map { "\($0.type)\($0.id)" }), "Playing more like \(item.title)", key) })
                    }
                }
            }
        }
        .task(id: "\(item.key) \(app.connected?.fanId ?? 0) \(tries)") {
            failed = false
            rows = Self.kept[item.key] ?? []
            guard rows.isEmpty, app.connected != nil else { return }
            // A wish that stays: the list is the server's, the arrow keys pass over many.
            try? await Task.sleep(for: .seconds(1))
            if Task.isCancelled { return }
            if case .ok(let page) = await app.g.sync.like(item.seed.seeds) { let got = Array(Like.rows(page, item.seed, app.owned).prefix(30)); Self.kept[item.key] = got; if !Task.isCancelled { rows = got } }
            else if !Task.isCancelled { failed = true }
        }
    }
}

/// What else the artist or label has out, from its kept page, read again when it is old.
struct ArtistShelf: View {
    let bandId: Int64, name: String, but: Set<String>
    @State private var releases: [BandRelease] = []
    @State private var failed = false
    @State private var tries = 0
    private let app = AppModel.shared
    var body: some View {
        // A stack, not a Group: a Group with nothing in it runs no task, so the read never began.
        VStack(alignment: .leading, spacing: 0) {
            if failed { MacNote(text: "More from \(name) couldn't be read", action: "Try again") { tries += 1 } }
            else if !releases.isEmpty {
                MacShelf(title: "More from \(name)", count: nil, go: .at(.band(bandId)), ids: releases.map(\.key)) { key in
                    if let r = releases.first(where: { $0.key == key }) { MacCard(item: MacItem(BandItem(release: r), app), play: { _ in Playing.shared.playReleases([r], "Playing \(r.title)", origin: Origins.band) }) }
                }
            }
        }
        .task(id: "\(bandId) \(tries)") {
            releases = []; failed = false
            guard bandId > 0 else { return }
            try? await Task.sleep(for: .seconds(1))
            if Task.isCancelled { return }
            if let b = try? await app.g.bands.band(app.g.press, bandId).band { if !Task.isCancelled { releases = b.releases.filter { !but.contains($0.key) } } }
            else if !Task.isCancelled { failed = true }
        }
    }
}

/// Who bought a record (AC-42): its first page of buyers, those the person follows first, then the closest of the fans the server knows.
struct BuyerShelf: View {
    let type: String, id: Int64
    @State private var fans: [Thumb] = []
    @State private var more = false
    @State private var failed = false
    @State private var tries = 0
    private let app = AppModel.shared
    var body: some View {
        // A stack, not a Group: a Group with nothing in it runs no task, so the read never began.
        VStack(alignment: .leading, spacing: 0) {
            if failed { MacNote(text: "Buyers couldn't be read", action: "Try again") { tries += 1 } }
            else if !fans.isEmpty {
                MacShelf(title: "Buyers", count: "\(fans.count.formatted())\(more ? "+" : "")", go: nil, ids: shown.map { String($0.fanId) }) { key in
                    if let f = fans.first(where: { String($0.fanId) == key }) { FanTile(id: f.fanId, name: f.name.isEmpty ? app.fanNames[f.fanId] ?? "A fan" : f.name, imageId: f.imageId) }
                }
            }
        }
        .task(id: "\(type)\(id) \(tries)") {
            fans = []; failed = false
            try? await Task.sleep(for: .seconds(1))
            if Task.isCancelled { return }
            let r = await Collectors.first(app.g.press, type: type, id: id)
            if case .ok(let p) = r { if !Task.isCancelled { more = p.more; fans = p.fans } }
            else if !Task.isCancelled { failed = true }
        }
    }
    private var shown: [Thumb] {
        let near = Dictionary(app.allFans.enumerated().map { ($1.fanId, $0) }, uniquingKeysWith: { a, _ in a })
        func rank(_ f: Thumb) -> Int { app.followedFans.contains(f.fanId) ? 0 : near[f.fanId].map { $0 + 1 } ?? .max }
        return Array(fans.enumerated().sorted { (rank($0.element), $0.offset) < (rank($1.element), $1.offset) }.prefix(40).map(\.element))
    }
}
