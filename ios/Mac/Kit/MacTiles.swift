import BPLogic
import BPModel
import BPTheme
import BPUI
import SwiftUI

// What a page that is about one thing opens with, and the cards of things that are not releases: artists, radios, fans, playlists.

extension Mac {
    static func hero(_ w: CGFloat) -> CGFloat { w < narrow ? 150 : 196 }
}

/// A page about one thing: its picture, what it is, its name, the facts and what can be done with it.
struct MacHero<Cover: View, Facts: View, Actions: View>: View {
    let kind: String, title: String
    /// The picture at the side it is given.
    @ViewBuilder let cover: (CGFloat) -> Cover
    @ViewBuilder let facts: Facts
    @ViewBuilder let actions: Actions
    @Environment(\.windowWidth) private var window
    var body: some View {
        HStack(alignment: .bottom, spacing: 28) {
            cover(Mac.hero(window))
            VStack(alignment: .leading, spacing: 0) {
                Text(kind).mac(.body).foregroundStyle(Tide.textMuted)
                Text(title).mac(.hero).lineLimit(3).padding(.top, 6).padding(.bottom, 10).accessibilityAddTraits(.isHeader)
                facts.mac(.body).foregroundStyle(Tide.textMuted)
                MacFlow(gap: 8) { actions }.padding(.top, 16)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.bottom, 32)
    }
}

/// What a tile's round button does, where it has one.
struct TilePlay {
    let sounding: Bool, starting: Bool, label: String, run: () -> Void
    init(sounding: Bool = false, starting: Bool = false, label: String, run: @escaping () -> Void) { self.sounding = sounding; self.starting = starting; self.label = label; self.run = run }
}

/// The card of a thing that is not a release: a picture, a name that leads there, a line. ⌘ and the middle button open a tab, as on a cover.
struct MacTile<Cover: View, More: View>: View {
    let title: String, line: String, to: Page, play: TilePlay?, now: Bool
    /// The picture at the side it is given.
    let cover: (CGFloat) -> Cover
    /// More entries for its menu.
    let menu: More
    @State private var over = false
    @State private var side: CGFloat = 0
    init(title: String, line: String, to: Page, play: TilePlay? = nil, now: Bool = false, @ViewBuilder cover: @escaping (CGFloat) -> Cover, @ViewBuilder menu: () -> More) {
        self.title = title; self.line = line; self.to = to; self.play = play; self.now = now; self.cover = cover; self.menu = menu()
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Button { AppModel.shared.nav.show(to) } label: {
                Color.clear.aspectRatio(1, contentMode: .fit).overlay(alignment: .topLeading) { if side > 0 { cover(side) } }
                    .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { side = $0 }.contentShape(Rectangle())
            }
            .buttonStyle(.plain).pointerStyle(.link).accessibilityLabel(title).accessibilityAddTraits(.isLink)
            .overlay(alignment: .bottomTrailing) {
                if let play {
                    ZStack {
                        MacFab(icon: play.sounding ? .pause : .play, label: "\(play.sounding ? "Pause" : "Play") \(play.label)", size: 40, main: true, shown: over || now || play.starting, action: play.run)
                        if play.starting { ProgressView().controlSize(.small).tint(Tide.onAccent).allowsHitTesting(false) }
                    }.padding(8)
                }
            }
            .padding(.bottom, 5)
            MacLink(title, .strong, color: now ? Tide.accent : Tide.text, to: to)
            Text(line).mac(.small).foregroundStyle(Tide.textMuted).lineLimit(1)
        }
        .onHover { over = $0 }.contentShape(Rectangle()).opensInTab(to)
        .contextMenu {
            Button("Open") { AppModel.shared.nav.front.go(to) }
            Button("Open in a new tab") { AppModel.shared.nav.open(to) }
            menu
        }
        .accessibilityElement(children: .contain).accessibilityValue(now ? "Playing" : "")
    }
}
extension MacTile where More == EmptyView {
    init(title: String, line: String, to: Page, play: TilePlay? = nil, now: Bool = false, @ViewBuilder cover: @escaping (CGFloat) -> Cover) {
        self.init(title: title, line: line, to: to, play: play, now: now, cover: cover, menu: { EmptyView() })
    }
}

/// An artist (round) or a label (square), by Bandcamp's own picture of it.
struct BandTile: View {
    let id: Int64, name: String, imageId: Int64
    var line = "", label = false
    var body: some View {
        MacTile(title: name, line: line, to: .at(.band(id))) { s in Face(name: name, url: imageUrl(imageId, size: 10), radius: label ? 10 : s / 2, size: s) }
    }
}

struct FanTile: View {
    let id: Int64, name: String, imageId: Int64
    var line = ""
    var body: some View { MacTile(title: name, line: line, to: .at(.fan(id))) { s in Face(name: name, url: imageUrl(imageId, size: 9), radius: s / 2, size: s) } }
}

/// A picture of somebody, or their initial on a quiet ground where there is none.
struct Face: View {
    let name: String, url: String?, radius: CGFloat, size: CGFloat
    var body: some View {
        if let url = url.flatMap(URL.init(string:)) { Art(url, radius: radius, size: size) }
        else {
            Text(name.prefix(1).uppercased()).font(.tide(size * 0.36, weight: 500)).foregroundStyle(Tide.textMuted).frame(width: size, height: size)
                .background(Tide.surface2, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
        }
    }
}

struct RadioTile: View {
    let h: SceneHit
    var line = ""
    var body: some View {
        let p = Playing.shared, air = p.onAir, on = air.playing == h.id
        MacTile(title: h.name, line: line, to: .at(.scene(h.id)), play: TilePlay(sounding: on && p.sounding, starting: air.starting == h.id, label: h.name) { p.pressRadio(h) }, now: on) { s in
            RadioCover(id: h.id, kind: h.place.kind.name, sub: h.place.sub, hue: Double(h.place.kind.hue), size: s, corner: 10, large: true)
        }
    }
}

/// A playlist's first covers: four in a square, or the first alone, or the mark where it holds none.
struct PlaylistMosaic: View {
    let arts: [Int64], size: CGFloat
    var body: some View {
        let url = { (id: Int64) in TrackRef.artUrl(id, size: 16).flatMap(URL.init(string:)) }
        Group {
            if arts.count >= 4 {
                VStack(spacing: 0) { ForEach(0..<2, id: \.self) { r in HStack(spacing: 0) { ForEach(0..<2, id: \.self) { c in Art(url(arts[r * 2 + c]), radius: 0, size: size / 2) } } } }
            } else if let first = arts.first { Art(url(first), radius: 0, size: size) }
            else { TideIcon(.shelfPlaylists, size: 30).foregroundStyle(Tide.textMuted).frame(width: size, height: size).background(Tide.surface2) }
        }
        .frame(width: size, height: size).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous)).accessibilityHidden(true)
    }
}

/// A playlist: its picture, its name, how many tracks. Whatever is dragged onto it is added (039 AC-17).
struct PlaylistTile<More: View>: View {
    let p: PlaylistSummary, arts: [Int64]
    @ViewBuilder let menu: More
    @State private var targeted = false
    var body: some View {
        MacTile(title: p.name, line: Lists.tracks(p.count), to: .at(.playlist(p.id)), play: p.count > 0 ? TilePlay(label: p.name) { AppModel.shared.playPlaylist(p.id, p.name) } : nil,
                cover: { s in PlaylistMosaic(arts: arts, size: s) }, menu: { menu })
            .overlay { if targeted { RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(Tide.accent, lineWidth: 2).background(Tide.accentTint, in: RoundedRectangle(cornerRadius: 10, style: .continuous)).allowsHitTesting(false) } }
            .dropDestination(for: Dragged.self) { d, _ in if let d = d.first { AppModel.shared.drop(d, on: p) }; return true } isTargeted: { targeted = $0 }
    }
}
