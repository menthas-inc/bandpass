import BPModel
import BPTheme
import BPUI
import SwiftUI

/// What is picked on a page (AC-16): made with the page, gone with it.
@MainActor @Observable final class Picked {
    private(set) var items: [MacItem] = []
    private var keys: Set<String> = []
    /// The list as it is drawn, which a run with ⇧ follows; the page's list says it.
    @ObservationIgnored var list: [MacItem] = []
    @ObservationIgnored private var from: String?

    var any: Bool { !items.isEmpty }
    func has(_ key: String) -> Bool { keys.contains(key) }
    /// A press on a checkbox; with ⇧ everything from the last one pressed to this takes its state.
    func press(_ item: MacItem, run: Bool) {
        let on = !keys.contains(item.key)
        var these = [item]
        if run, let from, let a = list.firstIndex(where: { $0.key == from }), let b = list.firstIndex(where: { $0.key == item.key }) { these = Array(list[min(a, b)...max(a, b)]) }
        for i in these where keys.contains(i.key) != on { if on { keys.insert(i.key); items.append(i) } else { keys.remove(i.key); items.removeAll { $0.key == i.key } } }
        from = item.key
    }
    func all() { items = list; keys = Set(list.map(\.key)) }
    func clear() { items = []; keys = []; from = nil }
}

/// The checkbox of a cover or a row: there under the mouse, and on every one while anything is picked.
struct PickBox: View {
    let item: MacItem, shown: Bool
    @Environment(Picked.self) private var picked: Picked?
    var body: some View {
        if let picked {
            let on = picked.has(item.key)
            Button { picked.press(item, run: NSApp.currentEvent?.modifierFlags.contains(.shift) == true) } label: {
                Group { if on { TideIcon(.check, size: 15).foregroundStyle(Tide.onAccent) } else { Color.clear } }
                    .frame(width: 22, height: 22).background(on ? Tide.accent : Tide.mapBase.opacity(0.82), in: RoundedRectangle(cornerRadius: 7, style: .continuous))
                    .overlay { if !on { RoundedRectangle(cornerRadius: 7, style: .continuous).strokeBorder(Tide.textMuted, lineWidth: 1.5) } }
                    .padding(4).contentShape(Rectangle())
            }
            .buttonStyle(.plain).pointerStyle(.link).quiet(shown || on || picked.any).accessibilityLabel("Select \(item.title)").accessibilityAddTraits(on ? .isSelected : []).help("Select")
        }
    }
}

/// What can be done with what is picked, over the foot of the page.
struct PickBar: View {
    let picked: Picked
    private let app = AppModel.shared
    var body: some View {
        let n = picked.items.count, owned = picked.items.filter { app.owned.contains($0.key) }, rest = picked.items.filter { !app.owned.contains($0.key) && $0.price > 0 }
        if n > 0 {
            HStack(spacing: 8) {
                Text("\(n.formatted()) selected").mac(.strong).foregroundStyle(Tide.text).padding(.leading, 8)
                if picked.list.count > n { Button("Select all \(picked.list.count.formatted())") { picked.all() }.buttonStyle(.plain).mac(.body).foregroundStyle(Tide.textMuted).pressable() }
                MacButton("Play", icon: .play) { app.play(picked: picked.items) }.disabled(!picked.items.contains(where: \.playable))
                MacButton("Playlist", icon: .playlistAdd) { app.addToPlaylist(picked.items) }.disabled(!picked.items.contains(where: \.playable))
                PickedSale(owned: owned, rest: rest)
                MacIcon(.close, "Clear selection") { picked.clear() }
            }
            .padding(8).background(Flat.player, in: Capsule()).overlay { Capsule().strokeBorder(Tide.outline, lineWidth: 1) }
            .shadow(color: .black.opacity(0.45), radius: 18, y: 6).padding(.bottom, 18)
            .accessibilityElement(children: .contain).accessibilityLabel("Selected")
        }
    }
}

extension AppModel {
    /// A press on Play over the picked: in the order they were picked, each on the track its list says.
    func play(picked items: [MacItem]) {
        let on = items.filter(\.playable)
        start(on, "Playing \(on.count == 1 ? on.first?.title ?? "" : "\(on.count) selected")", key: "picked")
    }
    /// Shuffle on a page's head: what the list shows, in a random order.
    func shuffle(_ items: [MacItem], _ source: String) {
        let on = items.filter(\.playable).shuffled()
        start(on, source, key: on.first?.key ?? "shuffle")
    }
    private func start(_ on: [MacItem], _ source: String, key: String) {
        guard let first = on.first else { return }
        // An artist's list does not know a release's featured track: those are read one after the other, as its own Play does.
        if on.contains(where: { $0.trackId == 0 }) {
            Playing.shared.playReleases(on.map { BandRelease(key: $0.key, type: $0.type, id: $0.itemId, title: $0.title, artist: $0.artist, artId: $0.artId, bandId: $0.bandId, releasedAt: $0.date) }, source, origin: first.origin)
        } else {
            Playing.shared.play(on.map(\.lead), source, key)
        }
    }
    /// The picked as tracks for a playlist: the track each list plays, read only where it does not know it.
    func addToPlaylist(_ items: [MacItem]) {
        let on = items.filter(\.playable)
        if on.count == 1 { addToPlaylist(on[0]); return }
        Task {
            var refs: [TrackRef] = []
            for i in on {
                if i.trackId > 0 { refs.append(i.lead); continue }
                guard let all = await tracks(i, "Couldn't open \(i.title)"), let first = all.first else { continue }
                refs.append(first)
            }
            if !refs.isEmpty { adding = .init(what: "\(refs.count) tracks", refs: refs) }
        }
    }
}
extension MacItem {
    /// The one track its list plays for it.
    var lead: TrackRef { TrackRef(bandId: bandId, type: type, tralbumId: itemId, trackId: trackId, title: title, artist: artist, artId: artId, lead: true, albumId: albumId, origin: origin) }
}
