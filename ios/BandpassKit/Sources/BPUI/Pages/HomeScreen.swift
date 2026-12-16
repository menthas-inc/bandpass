import BPModel
import BPTheme
import SwiftUI

/// Home (HOME, Main.png): this week, the two lists, Fans to follow and Radio, then History and Recent lists. Owned, Wishlist, Playlists and
/// Following are the Collection tab's, so their shelf and rows are not drawn here. `onSearch`: the Android search pill, drawn only when given (the Search tab is its place here).
public struct HomeScreen: View {
    let s: HomeState
    let onFeed: () -> Void, onPlayFeed: () -> Void, onAdmin: () -> Void, onSearch: (() -> Void)?
    let onForYou: () -> Void, onPlayForYou: () -> Void, onRecent: () -> Void, onHistory: () -> Void, onFans: () -> Void, onRadio: () -> Void
    @Environment(\.pageWidth) private var width

    public init(s: HomeState, onFeed: @escaping () -> Void, onPlayFeed: @escaping () -> Void, onAdmin: @escaping () -> Void, onSearch: (() -> Void)? = nil,
                onForYou: @escaping () -> Void = {}, onPlayForYou: @escaping () -> Void = {}, onRecent: @escaping () -> Void = {}, onHistory: @escaping () -> Void = {},
                onFans: @escaping () -> Void = {}, onRadio: @escaping () -> Void = {}) {
        self.s = s; self.onFeed = onFeed; self.onPlayFeed = onPlayFeed; self.onAdmin = onAdmin; self.onSearch = onSearch
        self.onForYou = onForYou; self.onPlayForYou = onPlayForYou; self.onRecent = onRecent; self.onHistory = onHistory; self.onFans = onFans; self.onRadio = onRadio
    }

    public var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                header
                if let w = s.week { WeekCard(w: w) }
                let tiles = 2 + (s.forYou == nil ? 0 : 1) + (s.fans == nil ? 0 : 1)
                if homeRow(tiles, width) > 2 {
                    HStack(alignment: .top, spacing: 8) { lists; if s.fans != nil { fans }; radio }.fixedSize(horizontal: false, vertical: true)
                } else {
                    HStack(alignment: .top, spacing: 8) { lists }.fixedSize(horizontal: false, vertical: true)
                    HStack(alignment: .top, spacing: 8) { fans; radio }.fixedSize(horizontal: false, vertical: true)
                }
                TideGroup {
                    TideCell("History", divider: s.recent > 0, action: onHistory) { Text(num(s.heardTotal)).tide(.time).foregroundStyle(Tide.textMuted) }
                    if s.recent > 0 { TideCell("Recent lists", divider: false, action: onRecent) { Text(num(s.recent)).tide(.time).foregroundStyle(Tide.textMuted) } }
                }
                .padding(.horizontal, -pad).padding(.top, 4)
            }
            .padding(.horizontal, pad).padding(.top, 8)
        }
        .scrollIndicators(.hidden)
        .barHidden().clockFade()
        .screenBackground()
    }

    @ViewBuilder private var lists: some View {
        let unheard = s.unheard == 1 ? "1 unheard" : "\(num(s.unheard)) unheard"
        // The age is the feed page's to show; VoiceOver still hears it.
        ListTile(name: "Feed", spoken: "Feed, \(unheard), \(s.feedAge)", lines: [unheard], covers: s.covers, play: "the feed", onOpen: onFeed, onPlay: onPlayFeed)
        if let f = s.forYou {
            let lines = [f.count, f.note].compactMap { $0 }
            ListTile(name: "For you", spoken: "For you" + lines.map { ", \($0)" }.joined(), lines: lines, covers: f.covers, play: f.canPlay ? "For you" : nil, onOpen: onForYou, onPlay: onPlayForYou)
        }
    }
    @ViewBuilder private var fans: some View {
        if let f = s.fans { ListTile(name: "Fans to follow", spoken: "Fans to follow, \(f.line)", lines: [f.line], covers: f.covers, play: nil, onOpen: onFans, onPlay: {}) } else { Color.clear.frame(maxWidth: .infinity) }
    }
    private var radio: some View { RadioTile(live: s.radio, on: s.radio && s.radioOn, action: onRadio) }

    private var header: some View {
        HStack(spacing: 10) {
            BrandMark(size: 28)
            Text("Bandpass").font(tf(size: 22, weight: 500, relativeTo: .title2)).accessibilityAddTraits(.isHeader)
            Spacer(minLength: 8)
            if let onSearch {
                Button(action: onSearch) { TideIcon(.search, size: 22).foregroundStyle(Tide.text).frame(width: 44, height: 44).contentShape(Circle()) }
                    .buttonStyle(.plain).glassEffect(.regular.interactive(), in: .circle).accessibilityLabel("Search Bandcamp")
            }
            GlassButton(.gear, label: "Settings", action: onAdmin)
        }
        .frame(minHeight: 44).padding(.horizontal, -4)
    }
}

// MARK: - This week

/// This week's heard, hearted and bought, and the albums heard each week for fourteen weeks with the months marked under them.
private struct WeekCard: View {
    let w: WeekStats
    @Environment(\.dynamicTypeSize) private var type
    var body: some View {
        let big = type.isAccessibilitySize
        // Large type stacks the card: the numbers one a line, the line under them, so no word breaks.
        let layout = big ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12)) : AnyLayout(HStackLayout(alignment: .bottom, spacing: 16))
        layout {
            VStack(alignment: .leading, spacing: 4) {
                Text("This week").tide(.caption).foregroundStyle(Tide.textMuted).accessibilityAddTraits(.isHeader)
                let stats = (big ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(spacing: 14)))
                stats {
                    stat(w.perWeek.last ?? 0, "heard", Tide.text, big)
                    stat(w.hearted, "hearted", Tide.accent, big)
                    stat(w.bought, "bought", Tide.text, big)
                }
            }
            .accessibilityElement(children: .combine)
            WeekLine(perWeek: w.perWeek, months: w.months).frame(maxWidth: .infinity).frame(minHeight: big ? 60 : 0)
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
        .background(Tide.surface1, in: RoundedRectangle(cornerRadius: homeCorner, style: .continuous))
    }
    private func stat(_ v: Int, _ name: String, _ tint: Color, _ inline: Bool) -> some View {
        let l = inline ? AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 8)) : AnyLayout(VStackLayout(alignment: .leading, spacing: 0))
        return l {
            Text(num(v)).font(tf(size: 20, mono: true, relativeTo: .title3)).foregroundStyle(tint)
            Text(name).tide(.caption).foregroundStyle(Tide.textMuted)
        }
    }
}

/// The drawing's card radius (Main.png), a step under Tide's card.
private let homeCorner: CGFloat = 22

private struct WeekLine: View {
    let perWeek: [Int], months: [(Int, String)]
    private func x(_ i: Int, _ width: CGFloat, _ inset: CGFloat) -> CGFloat { inset + (perWeek.count < 2 ? 0 : CGFloat(i) * (width - 2 * inset) / CGFloat(perWeek.count - 1)) }
    var body: some View {
        GeometryReader { g in
            let w = g.size.width, inset: CGFloat = 3
            VStack(spacing: 2) {
                Canvas { ctx, size in
                    let top = inset, bottom = size.height - inset, most = CGFloat(max(perWeek.max() ?? 0, 1))
                    func y(_ v: Int) -> CGFloat { bottom - (bottom - top) * CGFloat(v) / most }
                    for (k, _) in months {
                        let px = x(k, size.width, inset)
                        ctx.stroke(Path { $0.move(to: CGPoint(x: px, y: size.height - 4)); $0.addLine(to: CGPoint(x: px, y: size.height)) }, with: .color(Tide.textDisabled), lineWidth: 1)
                    }
                    var line = Path()
                    for (k, v) in perWeek.enumerated() { let p = CGPoint(x: x(k, size.width, inset), y: y(v)); if k == 0 { line.move(to: p) } else { line.addLine(to: p) } }
                    ctx.stroke(line, with: .color(Tide.accent), lineWidth: 1.5)
                    if let last = perWeek.last { let p = CGPoint(x: x(perWeek.count - 1, size.width, inset), y: y(last)); ctx.fill(Path(ellipseIn: CGRect(x: p.x - 2.5, y: p.y - 2.5, width: 5, height: 5)), with: .color(Tide.accent)) }
                }
                .frame(height: 40)
                // Each month's name centred under its week, kept inside the line.
                ZStack(alignment: .leading) {
                    ForEach(months, id: \.0) { k, name in
                        let at = x(k, w, inset)
                        Text(name).tide(.count).foregroundStyle(Tide.textMuted).fixedSize()
                            .alignmentGuide(.leading) { d in -min(max(at - d.width / 2, 0), max(w - d.width, 0)) }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading).frame(height: 14)
            }
        }
        .frame(height: 56)
        .accessibilityElement(children: .ignore).accessibilityLabel("Albums heard each week, last \(perWeek.count) weeks: \(perWeek.map(String.init).joined(separator: ", "))")
    }
}

// MARK: - Tiles

/// A list to play: three covers fanned across the card, Play on the front one's corner, its name and lines under them. Without `play` there is only the tile to press.
private struct ListTile: View {
    let name: String, spoken: String, lines: [String], covers: [String?], play: String?, onOpen: () -> Void, onPlay: () -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Fan(covers: covers)
            Text(name).tide(.rowTitle).padding(.top, 9)
            ForEach(Array(lines.enumerated()), id: \.offset) { i, l in Text(l).tide(i == 0 ? .count : .caption).foregroundStyle(Tide.textMuted).padding(.top, i == 0 ? 2 : 0) }
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).padding(12)
        .background(Tide.surface1, in: RoundedRectangle(cornerRadius: homeCorner, style: .continuous))
        .contentShape(RoundedRectangle(cornerRadius: homeCorner, style: .continuous)).onTapGesture(perform: onOpen)
        .accessibilityElement(children: .ignore).accessibilityLabel(spoken).accessibilityAddTraits(.isButton).accessibilityAction(.default, onOpen)
        .overlay(alignment: .topLeading) { if let play { Corner(play: play, onPlay: onPlay) } }
    }
}

/// Play on the fan's front cover: 44 to the touch, 40 drawn, a little past the covers' corner.
private struct Corner: View {
    let play: String, onPlay: () -> Void
    var body: some View {
        GeometryReader { g in
            let w = g.size.width - 24
            PlayButton(title: play, playing: false, diameter: 40, action: onPlay)
                .position(x: 12 + w + 6 - 22, y: 12 + w / 1.32 + 6 - 22)
        }
    }
}

/// Three covers back to front: a cover is 64 % of the card's width and steps 18 % right and 7.6 % of the height down from the one behind.
private struct Fan: View {
    let covers: [String?]
    var body: some View {
        Color.clear.aspectRatio(1.32, contentMode: .fit)
            .overlay { GeometryReader { g in
                ForEach([2, 1, 0], id: \.self) { i in
                    let step = CGFloat(2 - i), side = g.size.width * 0.64
                    PageArt(covers.indices.contains(i) ? covers[i] : nil, radius: Tide.Radius.artSmall, size: side)
                        .shadow(color: .black.opacity(0.35), radius: 5, y: 1)
                        .offset(x: g.size.width * 0.18 * step, y: g.size.height * 0.076 * step)
                }
            } }
            .accessibilityHidden(true)
    }
}

/// Radio: a tile's frame with the radio tower where the covers go, on a still of the map in the accent; graphite while not connected.
private struct RadioTile: View {
    let live: Bool, on: Bool, action: () -> Void
    var body: some View {
        let line = live ? "Play a radio" : "Not connected"
        let tile = VStack(alignment: .leading, spacing: 0) {
            Color.clear.aspectRatio(1.32, contentMode: .fit)
                .overlay {
                    TideBackground(layout: .main, lines: live ? Array(repeating: TideRGB(hex: 0xF2B9A5), count: 3) : Tide.mapLines, running: false).opacity(live ? 1 : 0.7)
                        .background(Tide.mapBase)
                }
                .overlay { TideIcon(.radio, size: 80).foregroundStyle(live ? Tide.accent : Tide.textDisabled) }
                .clipShape(RoundedRectangle(cornerRadius: Tide.Radius.artSmall, style: .continuous))
            HStack(spacing: 10) {
                Text("Radio").tide(.rowTitle).foregroundStyle(live ? Tide.text : Tide.textMuted)
                if on { Wave(playing: true) }
            }
            .padding(.top, 9)
            Text(line).tide(.count).foregroundStyle(live ? Tide.textMuted : Tide.textDisabled).padding(.top, 2)
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).padding(12)
        .background(Tide.surface1, in: RoundedRectangle(cornerRadius: homeCorner, style: .continuous))
        .accessibilityElement(children: .ignore).accessibilityLabel("Radio, \(line.lowercased())").accessibilityValue(on ? "Playing" : "")
        if live { tile.contentShape(RoundedRectangle(cornerRadius: homeCorner, style: .continuous)).onTapGesture(perform: action).accessibilityAddTraits(.isButton).accessibilityAction(.default, action) } else { tile }
    }
}
