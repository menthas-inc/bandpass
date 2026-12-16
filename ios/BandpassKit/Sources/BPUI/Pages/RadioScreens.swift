import BPLogic
import BPModel
import BPTheme
import SwiftUI

/// What a press on a radio does, the same on every page: open its list, or play it (Radio.kt's RadioPress).
public struct RadioPress {
    public var open: (SceneHit) -> Void
    public var play: (SceneHit) -> Void
    public init(open: @escaping (SceneHit) -> Void, play: @escaping (SceneHit) -> Void) { self.open = open; self.play = play }
}

// MARK: - Radio

/// Spec 034: the search, the fan's own radios behind one card, the ones they start most, three to discover, and the sixteen kinds in their two groups.
/// `away`: the phone has no connection, so a failure reads "No connection" (Net.away).
public struct RadioScreen: View {
    let s: RadioState, press: RadioPress, away: Bool
    let onType: (String) -> Void, onRetry: () -> Void, onYours: () -> Void, onOthers: () -> Void, onKind: (Kind) -> Void, onGroup: (String) -> Void
    /// Spec 037: with nobody logged in Radio is the app's first page, so it carries the name and Log in.
    let onLogIn: (() -> Void)?
    @Environment(\.pageWidth) private var width

    public init(s: RadioState, press: RadioPress, onType: @escaping (String) -> Void, onRetry: @escaping () -> Void, onYours: @escaping () -> Void = {}, onOthers: @escaping () -> Void = {},
                onKind: @escaping (Kind) -> Void = { _ in }, onGroup: @escaping (String) -> Void = { _ in }, onLogIn: (() -> Void)? = nil, away: Bool = false) {
        self.s = s; self.press = press; self.onType = onType; self.onRetry = onRetry; self.onYours = onYours; self.onOthers = onOthers; self.onKind = onKind; self.onGroup = onGroup; self.onLogIn = onLogIn; self.away = away
    }

    public var body: some View {
        let typed = !Scenes.words(s.text).isEmpty
        let p = s.page
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                if let onLogIn { GuestBar(onLogIn: onLogIn).padding(.bottom, 10) }
                PageTitle("Radio")
                PillField(Binding(get: { s.text }, set: { onType($0) }), hint: "Find a radio", enabled: s.enabled).padding(.top, 14)
                if s.failed { BPTheme.StatusLine(away ? "No connection" : (p.groups.isEmpty ? Scenes.away : Scenes.ownAway), onRetry: onRetry) }
                if let line = s.line, !s.failed { Text(line).tide(.secondary).foregroundStyle(Tide.textMuted).padding(.horizontal, pad).padding(.vertical, 8).accessibilityAddTraits(.updatesFrequently) }
                if typed {
                    Found(text: s.text, hits: s.hits, nothing: s.nothing, air: s.air, press: press) { onType("") }
                } else {
                    if !p.own.isEmpty { YoursCard(own: p.own, on: s.air.own, action: onYours).padding(.top, 14) }
                    if !p.usual.isEmpty {
                        Head("Your usual").padding(.top, 16)
                        ScrollView(.horizontal) {
                            LazyHStack(alignment: .top, spacing: 12) {
                                ForEach(p.usual, id: \.0.id) { h, count in RadioTile(h: h, line: count == 1 ? "1 play" : "\(count) plays", air: s.air, press: press, large: false).frame(width: 136) }
                            }
                            .padding(.horizontal, pad)
                        }
                        .scrollIndicators(.hidden)
                    }
                    if !p.discover.isEmpty {
                        Head("Discover something new", trailing: { IconButton(.shuffle, label: "Show others", action: onOthers) }).padding(.top, 16)
                        ForEach(p.discover, id: \.id) { h in RadioRow(h: h, air: s.air, press: press) }
                    }
                    ForEach(p.groups, id: \.0) { name, kinds in
                        HeadAll(name, count: kinds.reduce(0) { $0 + $1.count }, on: s.air.place?.kind.group == name) { onGroup(name) }.padding(.top, 16)
                        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 12, alignment: .top), count: columns(4, width)), alignment: .leading, spacing: 14) {
                            ForEach(kinds, id: \.kind.name) { k in KindTile(kind: k.kind, on: s.air.within(k.kind)) { onKind(k.kind) } }
                        }
                        .padding(.horizontal, pad).padding(.top, 4)
                    }
                }
            }
        }
        .scrollDismissesKeyboard(.interactively)
        .pageChrome("Radio", root: true).screenBackground()
    }
}

/// The guest's bar: the brand, and Log in where Settings is in the full app.
private struct GuestBar: View {
    let onLogIn: () -> Void
    var body: some View {
        HStack(spacing: 10) {
            BrandMark(size: 28)
            Text("Bandpass").font(tf(size: 22, weight: 500, relativeTo: .title2)).lineLimit(1).minimumScaleFactor(0.7)
            Spacer(minLength: 8)
            Button(action: onLogIn) {
                HStack(spacing: 7) { TideIcon(.person, size: 22); Text("Log in").font(tf(size: 16, weight: 500, relativeTo: .body)).lineLimit(1).fixedSize() }
                    .foregroundStyle(Tide.accent).padding(.leading, 12).padding(.trailing, 16).frame(minHeight: Tide.Size.minTouch)
                    .background(Tide.accentTint, in: Capsule()).contentShape(Capsule())
            }
            .buttonStyle(TidePress2())
        }
        .padding(.horizontal, pad)
    }
}

/// The fan's own radios, two a row on a phone, most of their albums first.
public struct YourRadiosScreen: View {
    let own: [SceneHit], air: OnAir, press: RadioPress
    @Environment(\.pageWidth) private var width
    public init(own: [SceneHit], air: OnAir, press: RadioPress) { self.own = own; self.air = air; self.press = press }
    public var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                PageTitle("Your radios", line: "\(own.count) from your collection, most of yours first").padding(.bottom, 16)
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 14, alignment: .top), count: columns(2, width)), spacing: 22) {
                    ForEach(own, id: \.id) { h in RadioTile(h: h, line: ofYours(h), air: air, press: press, large: true) }
                }
                .padding(.horizontal, pad)
            }
        }
        .pageChrome("Your radios").screenBackground()
    }
}

// MARK: - The tree: group and kind

/// Dance or Listening: its eight kinds, a rail each.
public struct GroupScreen: View {
    let group: String, index: [SceneEntry], mine: [MyScene], air: OnAir, press: RadioPress, onKind: (Kind) -> Void
    public init(group: String, index: [SceneEntry], mine: [MyScene], air: OnAir, press: RadioPress, onKind: @escaping (Kind) -> Void) {
        self.group = group; self.index = index; self.mine = mine; self.air = air; self.press = press; self.onKind = onKind
    }
    public var body: some View {
        let rows = Kinds.rows(index, mine, group)
        Searchable(hint: "Find in \(group)", index: index.filter { $0.place.kind.group == group }, mine: mine, air: air, press: press, title: group) {
            PageTitle(group, line: "\(radios(rows.reduce(0) { $0 + $1.count })) of \(rows.filter { $0.count > 0 }.count) kinds")
            ForEach(rows.filter { $0.count > 0 }, id: \.kind.name) { r in
                HeadAll(r.kind.name, count: r.count, on: air.within(r.kind)) { onKind(r.kind) }.padding(.top, 10)
                ScrollView(.horizontal) {
                    LazyHStack(alignment: .top, spacing: 12) {
                        ForEach(r.hits, id: \.id) { h in
                            let on = air.playing == h.id
                            Button { press.open(h) } label: {
                                VStack(alignment: .leading, spacing: 6) {
                                    HitCover(h: h, size: 108, corner: Tide.Radius.artRow)
                                    Text(h.name).tide(.caption).foregroundStyle(on ? Tide.accent : Tide.text).lineLimit(3).multilineTextAlignment(.leading)
                                }
                                .frame(width: 108, alignment: .topLeading).contentShape(Rectangle())
                            }
                            .buttonStyle(TidePress2()).accessibilityLabel("open \(h.name)").accessibilityValue(on ? "Playing" : "")
                        }
                    }
                    .padding(.horizontal, pad)
                }
                .scrollIndicators(.hidden)
            }
        }
    }
}

/// Every radio of one `kind`: the fan's own first, then its subgroups; a chip or a subgroup's count narrows the page to it, and `first` is the subgroup it opened at.
public struct KindScreen: View {
    let kind: Kind, index: [SceneEntry], mine: [MyScene], air: OnAir, press: RadioPress, onGroup: () -> Void, first: String?
    @State private var sub: String?
    public init(kind: Kind, index: [SceneEntry], mine: [MyScene], air: OnAir, press: RadioPress, onGroup: @escaping () -> Void, first: String? = nil) {
        self.kind = kind; self.index = index; self.mine = mine; self.air = air; self.press = press; self.onGroup = onGroup; self.first = first; _sub = State(initialValue: first)
    }
    public var body: some View {
        let view = Kinds.page(index, mine, kind, sub)
        let chips: [(id: String, name: String, count: Int, on: Bool, playing: Bool, set: String?)] =
            [("all", "All", view.count, sub == nil, false, nil)]
            + (view.own > 0 ? [("yours", Kinds.yours, view.own, sub == Kinds.yours, air.own && air.within(kind), Kinds.yours)] : [])
            + view.subs.map { ("s " + $0.0, $0.0, $0.1, sub == $0.0, air.within(kind, $0.0), $0.0) }
        Searchable(hint: "Find in \(kind.name)", index: index.filter { $0.place.kind == kind }, mine: mine, air: air, press: press, title: kind.name) {
            HStack(spacing: 16) {
                KindCover(kind: kind.name, hue: Double(kind.hue), size: 88, corner: Tide.Radius.artAlbum, large: true)
                VStack(alignment: .leading, spacing: 2) {
                    NameLink(kind.group, style: .secondary, color: Tide.textMuted, action: onGroup)
                    Text(kind.name).tide(.screenTitle).accessibilityAddTraits(.isHeader)
                    Text(radios(view.count)).tide(.time).foregroundStyle(Tide.textMuted).padding(.top, 4)
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, pad).padding(.top, 4)
            ScrollViewReader { proxy in
                ScrollView(.horizontal) {
                    LazyHStack(spacing: 8) { ForEach(chips, id: \.id) { c in KindChip(title: c.name, count: c.count, on: c.on, playing: c.playing) { withAnimation { sub = c.set } }.id(c.id) } }
                        .padding(.horizontal, pad)
                }
                .scrollIndicators(.hidden)
                // The chip that is on stays on screen, however the page came to it.
                .onChange(of: sub) { _, now in withAnimation { proxy.scrollTo(chips.first { $0.set == now }?.id ?? "all", anchor: .center) } }
            }
            .padding(.top, 12)
            if !view.yours.isEmpty {
                if sub == nil && view.own > view.yours.count { HeadAll(Kinds.yours, count: view.own, on: air.own && air.within(kind)) { withAnimation { sub = Kinds.yours } }.padding(.top, 8) } else { Head(Kinds.yours).padding(.top, 8) }
                ForEach(view.yours, id: \.id) { h in RadioRow(h: h, air: air, press: press) }
            }
            ForEach(view.sections, id: \.name) { v in
                if sub == nil { HeadAll(v.name, count: v.count, on: air.within(kind, v.name)) { withAnimation { sub = v.name } }.padding(.top, 8) } else { Head(v.name).padding(.top, 8) }
                ForEach(v.hits, id: \.id) { h in RadioRow(h: h, air: air, press: press) }
            }
        }
    }
}

/// A page of the tree: its body, or what a search inside it finds. The search icon sits in the bar; it turns to a close control while a field is open.
private struct Searchable<Body: View>: View {
    let hint: String, index: [SceneEntry], mine: [MyScene], air: OnAir, press: RadioPress, title: String, content: Body
    @State private var text: String?
    init(hint: String, index: [SceneEntry], mine: [MyScene], air: OnAir, press: RadioPress, title: String, @ViewBuilder content: () -> Body) {
        self.hint = hint; self.index = index; self.mine = mine; self.air = air; self.press = press; self.title = title; self.content = content()
    }
    var body: some View {
        let own = { () -> [MyScene] in let here = Set(index.map(\.id)); return mine.filter { here.contains($0.id) } }()
        let q = text
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                if let q {
                    PillField(Binding(get: { text ?? "" }, set: { text = $0 }), hint: hint, focused: true).padding(.top, 8)
                    if !Scenes.words(q).isEmpty { let hits = Scenes.search(index, own, q); Found(text: q, hits: hits, nothing: hits.isEmpty, air: air, press: press) { text = "" } }
                } else { content }
            }
        }
        .scrollDismissesKeyboard(.interactively)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                if q == nil { Button { text = "" } label: { TideIcon(.search, size: 22).foregroundStyle(Tide.text) }.accessibilityLabel(hint) }
                else { Button { text = nil } label: { TideIcon(.close, size: 22).foregroundStyle(Tide.text) }.accessibilityLabel("Clear the search") }
            }
        }
        .pageChrome(title).screenBackground()
    }
}

/// What a typed search finds: the fan's own first, then the rest with their count; or that nothing matches.
private struct Found: View {
    let text: String, hits: [SceneHit], nothing: Bool, air: OnAir, press: RadioPress, onClear: () -> Void
    var body: some View {
        if nothing {
            PlaceholderText("No radio matches “\(text.trimmingCharacters(in: .whitespacesAndNewlines))”", action: "Clear the search", onAction: onClear).accessibilityAddTraits(.updatesFrequently)
        } else {
            let mine = hits.filter(\.mine), rest = hits.filter { !$0.mine }
            if !mine.isEmpty { Head("Your radios").padding(.top, 16) }
            ForEach(mine, id: \.id) { h in RadioRow(h: h, air: air, press: press) }
            if !rest.isEmpty {
                // The list stops at fifty, so the number does too.
                let most = hits.count >= Scenes.max
                Head(mine.isEmpty ? "Radios" : "More radios", trailing: {
                    Text("\(rest.count)\(most ? "+" : "")").tide(.time).foregroundStyle(Tide.textMuted).padding(.trailing, 12)
                        .accessibilityLabel(most ? "\(rest.count) or more" : radios(rest.count))
                }).padding(.top, 8)
                ForEach(rest, id: \.id) { h in RadioRow(h: h, air: air, press: press) }
            }
        }
    }
}

// MARK: - An open radio's head

/// An open radio's head: its cover, where it sits, its name, and Play for the whole of it. `focus` is VoiceOver's, on the name.
public struct RadioHead: View {
    let h: SceneHit, air: OnAir, focus: AccessibilityFocusState<Bool>.Binding?, onKind: () -> Void, onPlay: () -> Void
    @Environment(\.sounding) private var sounding
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var type
    public init(h: SceneHit, air: OnAir, focus: AccessibilityFocusState<Bool>.Binding? = nil, onKind: @escaping () -> Void, onPlay: @escaping () -> Void) {
        self.h = h; self.air = air; self.focus = focus; self.onKind = onKind; self.onPlay = onPlay
    }
    public var body: some View {
        let on = air.playing == h.id, pause = on && sounding, starting = air.starting == h.id
        VStack(alignment: .leading, spacing: 0) {
            // Large type stacks the cover over the name, so the name has the whole width.
            let layout = type.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12)) : AnyLayout(HStackLayout(spacing: 16))
            layout {
                HitCover(h: h, size: 116, corner: Tide.Radius.card).overlay(alignment: .bottomTrailing) { if on { WaveOnCover().padding(5) } }
                VStack(alignment: .leading, spacing: 4) {
                    Button(action: onKind) { Text("\(h.place.kind.name) · \(h.place.sub)").tide(.secondary).foregroundStyle(Tide.textMuted).multilineTextAlignment(.leading).frame(minHeight: Tide.Size.minTouch, alignment: .leading).contentShape(Rectangle()) }.buttonStyle(.plain)
                    nameText(on)
                    if h.mine { Text(ofYours(h)).tide(.time).foregroundStyle(Tide.textMuted).padding(.top, 2) }
                }
                if !type.isAccessibilitySize { Spacer(minLength: 0) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, pad).padding(.top, 4)
            if !h.sentence.isEmpty { Text(h.sentence).tide(.secondary).foregroundStyle(Tide.textMuted).padding(.horizontal, pad).padding(.top, 14) }
            Button(action: onPlay) {
                HStack(spacing: 8) {
                    if starting { ProgressView().tint(Tide.onAccent).frame(width: 22, height: 22) } else { TideIcon(pause ? .pause : .play, size: 22) }
                    Text(pause ? "Pause" : "Play this radio").font(tf(size: 16, weight: 500, relativeTo: .body))
                }
                .foregroundStyle(Tide.onAccent).frame(maxWidth: .infinity, minHeight: 52).background(Tide.accent, in: Capsule()).contentShape(Capsule())
            }
            .buttonStyle(TidePress2()).accessibilityValue(starting ? "Starting" : "").padding(.horizontal, pad).padding(.top, 14)
        }
    }
    @ViewBuilder private func nameText(_ on: Bool) -> some View {
        let t = Text(h.name).tide(.sheetTitle).lineLimit(3).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader).accessibilityValue(on ? "Playing" : "")
        if let focus { t.accessibilityFocused(focus) } else { t }
    }
}

// MARK: - Pieces

private struct HitCover: View {
    let h: SceneHit, size: CGFloat, corner: CGFloat
    var body: some View { RadioCover(id: h.id, kind: h.place.kind.name, sub: h.place.sub, hue: Double(h.place.kind.hue), size: size, corner: corner, large: size > 100) }
}

/// The wave on a cover, in a dark circle so it reads on every hue.
private struct WaveOnCover: View {
    @Environment(\.sounding) private var sounding
    var body: some View { Wave(playing: sounding).frame(width: 26, height: 26).background(Tide.mapBase, in: Circle()) }
}

/// A heading, with what stands at its end.
private struct Head<T: View>: View {
    let text: String, on: Bool, trailing: T
    init(_ text: String, on: Bool = false, @ViewBuilder trailing: () -> T) { self.text = text; self.on = on; self.trailing = trailing() }
    var body: some View {
        HStack(spacing: 10) {
            Text(text).font(tf(size: 24, weight: 500, relativeTo: .title2)).accessibilityAddTraits(.isHeader)
            if on { Wave(playing: true) }
            Spacer(minLength: 8)
            trailing
        }
        .frame(minHeight: Tide.Size.minTouch).padding(.leading, pad).padding(.trailing, 8)
    }
}
extension Head where T == EmptyView { fileprivate init(_ text: String, on: Bool = false) { self.init(text, on: on) { EmptyView() } } }

/// A head that shows all there is under it: the whole row presses, not only its count.
private struct HeadAll: View {
    let text: String, count: Int, on: Bool, action: () -> Void
    @Environment(\.sounding) private var sounding
    init(_ text: String, count: Int, on: Bool = false, action: @escaping () -> Void) { self.text = text; self.count = count; self.on = on; self.action = action }
    var body: some View {
        Button(action: action) {
            HStack(spacing: 10) {
                Text(text).font(tf(size: 24, weight: 500, relativeTo: .title2)).lineLimit(1)
                if on { Wave(playing: sounding) }
                Spacer(minLength: 8)
                Text(num(count)).tide(.time).foregroundStyle(Tide.textMuted)
                TideIcon(.chevron, size: 20).foregroundStyle(Tide.textMuted)
            }
            .frame(minHeight: Tide.Size.minTouch).padding(.leading, pad).padding(.trailing, 12).contentShape(Rectangle())
        }
        .buttonStyle(TidePress2()).accessibilityLabel("All \(num(count)) in \(text)").accessibilityValue(on ? "Playing" : "").accessibilityAddTraits(.isHeader)
    }
}

/// The fan's own radios behind one card: up to three covers over one another, a rim of the page between them.
private struct YoursCard: View {
    let own: [SceneHit], on: Bool, action: () -> Void
    var body: some View {
        Button(action: action) {
            HStack(spacing: 16) {
                HStack(spacing: -26) {
                    ForEach(Array(own.prefix(3).enumerated()), id: \.element.id) { _, h in
                        HitCover(h: h, size: 56, corner: Tide.Radius.artSmall)
                            .overlay(RoundedRectangle(cornerRadius: Tide.Radius.artSmall, style: .continuous).stroke(Tide.mapBase, lineWidth: 2))
                    }
                }
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 10) { Text("Your radios").tide(.rowTitle); if on { Wave(playing: true) } }
                    Text("\(own.count) from your collection").tide(.caption).foregroundStyle(Tide.textMuted)
                }
                Spacer(minLength: 0)
                TideIcon(.chevron, size: 24).foregroundStyle(Tide.textMuted)
            }
            .padding(.leading, 14).padding(.trailing, 12).padding(.vertical, 12)
            .background(Tide.surface1, in: RoundedRectangle(cornerRadius: Tide.Radius.card, style: .continuous)).contentShape(Rectangle())
        }
        .buttonStyle(TidePress2()).padding(.horizontal, pad).accessibilityValue(on ? "Playing" : "")
    }
}

/// The filled accent circle the list rows play with, Pause while this radio sounds.
private struct PlayDot: View {
    let h: SceneHit, air: OnAir, press: RadioPress, dot: CGFloat
    @Environment(\.sounding) private var sounding
    var body: some View { PlayButton(title: h.name, playing: air.playing == h.id && sounding, starting: air.starting == h.id, diameter: dot) { press.play(h) } }
}

/// A radio as a tile: its cover with the Play dot in a corner, its name, and a line.
private struct RadioTile: View {
    let h: SceneHit, line: String, air: OnAir, press: RadioPress, large: Bool
    var body: some View {
        let on = air.playing == h.id
        Button { press.open(h) } label: {
            VStack(alignment: .leading, spacing: 0) {
                SquareCover { side in HitCover(h: h, size: side, corner: Tide.Radius.artGrid).overlay(alignment: .topLeading) { if on { WaveOnCover().padding(10) } } }
                Text(h.name).tide(.body).foregroundStyle(on ? Tide.accent : Tide.text).lineLimit(3).multilineTextAlignment(.leading).padding(.top, 8)
                Text(line).tide(.time).foregroundStyle(Tide.textMuted).padding(.top, 3)
            }
            .frame(maxWidth: .infinity, alignment: .topLeading).contentShape(Rectangle())
        }
        .buttonStyle(TidePress2()).accessibilityLabel("open \(h.name)").accessibilityValue(on ? "Playing" : "")
        // In the cover's corner; the cover is as tall as it is wide.
        .overlay(alignment: .topLeading) { Color.clear.aspectRatio(1, contentMode: .fit).overlay(alignment: .bottomTrailing) { PlayDot(h: h, air: air, press: press, dot: large ? 44 : 40).padding(4) } }
    }
}

/// A radio as a row: cover, name, sentence, how many of the fan's albums, and the Play dot.
private struct RadioRow: View {
    let h: SceneHit, air: OnAir, press: RadioPress
    var body: some View {
        let on = air.playing == h.id
        HStack(spacing: 0) {
            Button { press.open(h) } label: {
                HStack(spacing: 14) {
                    HitCover(h: h, size: 68, corner: Tide.Radius.artRow).overlay(alignment: .bottomTrailing) { if on { WaveOnCover().padding(5) } }
                    VStack(alignment: .leading, spacing: 3) {
                        Text(h.name).tide(.rowTitle).foregroundStyle(on ? Tide.accent : Tide.text).lineLimit(2)
                        if !h.sentence.isEmpty { Text(h.sentence).tide(.caption).foregroundStyle(Tide.textMuted).lineLimit(2) }
                        if h.mine { Text(ofYours(h)).tide(.time).foregroundStyle(Tide.textMuted) }
                    }
                    .multilineTextAlignment(.leading)
                    Spacer(minLength: 4)
                }
                .padding(.vertical, 8).frame(minHeight: Tide.Size.row).contentShape(Rectangle())
            }
            .buttonStyle(TidePress2()).accessibilityLabel(h.mine ? [h.name, h.sentence, "your radio", ofYours(h)].filter { !$0.isEmpty }.joined(separator: ", ") : "open \(h.name)")
            .accessibilityValue(on ? "Playing" : "")
            PlayDot(h: h, air: air, press: press, dot: 44)
        }
        .padding(.leading, pad).padding(.trailing, 12)
        .background(on ? Tide.playingRow : .clear)
    }
}

/// A kind of radio on the landing: its cover and name; it only opens.
private struct KindTile: View {
    let kind: Kind, on: Bool, action: () -> Void
    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 6) {
                SquareCover { side in KindCover(kind: kind.name, hue: Double(kind.hue), size: side, corner: Tide.Radius.artRow, large: false).overlay(alignment: .bottomTrailing) { if on { WaveOnCover().padding(5) } } }
                Text(kind.name).tide(.caption).foregroundStyle(on ? Tide.accent : Tide.text).multilineTextAlignment(.leading)
            }
            .frame(maxWidth: .infinity, alignment: .topLeading).contentShape(Rectangle())
        }
        .buttonStyle(TidePress2()).accessibilityValue(on ? "Playing" : "")
    }
}

/// A kind page's chip: the theme's chip, with the wave on the one that plays.
private struct KindChip: View {
    let title: String, count: Int, on: Bool, playing: Bool, action: () -> Void
    @Environment(\.sounding) private var sounding
    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                if playing { Wave(playing: sounding, tint: on ? Tide.ink : Tide.accent) }
                Text(title).tide(.chip)
                Text(num(count)).tide(.count).foregroundStyle(on ? Tide.ink.opacity(0.7) : Tide.textMuted)
            }
            .lineLimit(1).fixedSize().padding(.horizontal, 14).frame(height: Tide.Size.chipVisual)
            .foregroundStyle(on ? Tide.ink : Tide.text)
            .background(on ? Tide.text : Tide.surface1, in: Capsule()).overlay(Capsule().stroke(Tide.outline, lineWidth: on ? 0 : 1))
            .frame(minHeight: Tide.Size.minTouch).contentShape(Rectangle())
        }
        .buttonStyle(TidePress2()).accessibilityLabel("\(title), \(num(count))").accessibilityValue(on ? "On" : "Off").accessibilityAddTraits(.isToggle)
    }
}
