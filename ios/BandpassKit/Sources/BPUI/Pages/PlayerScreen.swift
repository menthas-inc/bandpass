import BPLogic
import BPModel
import BPTheme
import SwiftUI

/// The id a mini player's cover and the player share, for the zoom that grows one into the other (give both the same `Namespace`).
public enum PlayerTransition { public static let id = "player" }

#if DEBUG
/// How often each part of the player drew, for the test that proves a position tick redraws the scrubber and nothing else.
public enum PlayerRenders { public static var top = 0, bottom = 0, mini = 0, scrub = 0 }
#endif

// MARK: - The player

/// The full player (PLAYER, Player.png, Player-tracks.png, Player-menu.png): shown as a full-screen cover the mini player grows into.
/// The position ticks twice a second: only the scrubber (and its times) reads it, the rest is `Equatable` on everything but the position.
public struct PlayerScreen: View {
    let s: PlayerState
    let onCollapse: () -> Void, onQueue: () -> Void, onPrevious: () -> Void, onPlayPause: () -> Void, onNext: () -> Void, onSeek: (Int64) -> Void, onRetry: () -> Void
    let slots: [PlayerSlot], onSlot: (Int) -> Void, onMorePlaylists: () -> Void
    let onArtist: () -> Void, onAlbum: () -> Void, onShare: () -> Void, onLike: (() -> Void)?, onMisfit: (() -> Void)?
    let back: CoverBack?, onTracks: () -> Void, onPlayTrack: (Int64) -> Void, onPreviousAlbum: () -> Void, onNextAlbum: () -> Void
    let namespace: Namespace.ID?
    /// 038: the remote's strip, a row under the top bar; nil draws the player as it was.
    let strip: RemoteStrip?

    public init(s: PlayerState, onCollapse: @escaping () -> Void, onQueue: @escaping () -> Void, onPrevious: @escaping () -> Void, onPlayPause: @escaping () -> Void,
                onNext: @escaping () -> Void, onSeek: @escaping (Int64) -> Void, onRetry: @escaping () -> Void,
                slots: [PlayerSlot] = [], onSlot: @escaping (Int) -> Void = { _ in }, onMorePlaylists: @escaping () -> Void = {},
                onArtist: @escaping () -> Void = {}, onAlbum: @escaping () -> Void = {}, onShare: @escaping () -> Void = {},
                onLike: (() -> Void)? = nil, onMisfit: (() -> Void)? = nil,
                back: CoverBack? = nil, onTracks: @escaping () -> Void = {}, onPlayTrack: @escaping (Int64) -> Void = { _ in },
                onPreviousAlbum: @escaping () -> Void = {}, onNextAlbum: @escaping () -> Void = {}, namespace: Namespace.ID? = nil, strip: RemoteStrip? = nil) {
        self.s = s; self.onCollapse = onCollapse; self.onQueue = onQueue; self.onPrevious = onPrevious; self.onPlayPause = onPlayPause; self.onNext = onNext; self.onSeek = onSeek
        self.onRetry = onRetry; self.slots = slots; self.onSlot = onSlot; self.onMorePlaylists = onMorePlaylists; self.onArtist = onArtist; self.onAlbum = onAlbum; self.onShare = onShare
        self.onLike = onLike; self.onMisfit = onMisfit; self.back = back; self.onTracks = onTracks; self.onPlayTrack = onPlayTrack; self.onPreviousAlbum = onPreviousAlbum
        self.onNextAlbum = onNextAlbum; self.namespace = namespace; self.strip = strip
    }

    public var body: some View {
        if let ref = s.ref {
            // The player scrolls when its text outgrows the screen (long names, large type); the cover takes what is left, never less than 150.
            GeometryReader { c in
            ScrollView {
            VStack(spacing: 0) {
                PlayerTop(side: min(c.size.width + (Tide.Size.playerPad - 12) * 2 - Tide.Size.playerPad * 2, max(150, c.size.height - 440)), ref: ref, source: s.source, note: s.note, back: back, hasLike: onLike != nil, hasMisfit: onMisfit != nil, strip: strip, onCollapse: onCollapse, onQueue: onQueue, onPrevious: onPrevious,
                          onNext: onNext, onRetry: onRetry, onArtist: onArtist, onAlbum: onAlbum, onShare: onShare, onLike: onLike, onMisfit: onMisfit, onTracks: onTracks, onPlayTrack: onPlayTrack)
                    .equatable()
                PlayerScrub(positionMs: s.positionMs, durationMs: s.durationMs, playing: s.playing, onSeek: onSeek).disabled(strip?.quiet == true).opacity(strip?.quiet == true ? 0.4 : 1)
                PlayerBottom(title: strip?.controls.map { "\(ref.title) on \($0)" } ?? ref.title, live: strip?.quiet != true, playing: s.playing, starting: s.starting, slots: slots, onPrevious: onPrevious, onPlayPause: onPlayPause, onNext: onNext, onSlot: onSlot,
                             onMorePlaylists: onMorePlaylists, onPreviousAlbum: onPreviousAlbum, onNextAlbum: onNextAlbum)
                    .equatable()
            }
            .padding(.horizontal, Tide.Size.playerPad).padding(.bottom, 16).frame(minHeight: c.size.height)
            }
            .scrollBounceBehavior(.basedOnSize).scrollIndicators(.hidden)
            }
            .navigationTransitionZoom(namespace)
            .screenBackground()
        }
    }
}

extension View {
    @ViewBuilder fileprivate func navigationTransitionZoom(_ ns: Namespace.ID?) -> some View {
        #if os(iOS)
        if let ns { navigationTransition(.zoom(sourceID: PlayerTransition.id, in: ns)) } else { self }
        #else
        self
        #endif
    }
}

/// The scrubber and its times: the one part that reads the position.
private struct PlayerScrub: View {
    let positionMs: Int64, durationMs: Int64, playing: Bool, onSeek: (Int64) -> Void
    var body: some View {
        #if DEBUG
        let _ = PlayerRenders.scrub += 1
        #endif
        WavyScrubber(position: Double(positionMs) / 1000, duration: Double(durationMs) / 1000, playing: playing) { onSeek(Int64($0 * 1000)) }
    }
}

/// The bar, the cover (which turns over to the album's tracks), the title and the note: drawn again only when something but the position changes.
private struct PlayerTop: View, Equatable {
    @Environment(\.dynamicTypeSize) private var type
    private var big: Bool { type.isAccessibilitySize }
    let side: CGFloat, ref: TrackRef, source: String, note: String?, back: CoverBack?, hasLike: Bool, hasMisfit: Bool, strip: RemoteStrip?
    let onCollapse: () -> Void, onQueue: () -> Void, onPrevious: () -> Void, onNext: () -> Void, onRetry: () -> Void
    let onArtist: () -> Void, onAlbum: () -> Void, onShare: () -> Void, onLike: (() -> Void)?, onMisfit: (() -> Void)?, onTracks: () -> Void, onPlayTrack: (Int64) -> Void
    @State private var turned = false
    @Environment(\.guest) private var guest
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    // The closures are the screen's own and do not change what is drawn.
    static func == (a: PlayerTop, b: PlayerTop) -> Bool { a.side == b.side && a.ref == b.ref && a.source == b.source && a.note == b.note && a.back == b.back && a.hasLike == b.hasLike && a.hasMisfit == b.hasMisfit && a.strip == b.strip }

    private func turn(_ on: Bool) { withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.45)) { turned = on }; if on { onTracks() } }

    var body: some View {
        #if DEBUG
        let _ = PlayerRenders.top += 1
        #endif
        VStack(alignment: .leading, spacing: 0) {
            bar
            if let strip { strip.clipShape(RoundedRectangle(cornerRadius: Tide.Radius.control, style: .continuous)).padding(.bottom, 8) }
            Flip(angle: turned ? 180 : 0,
                 front: cover,
                 back: CoverTracks(back: back, playing: ref.trackId, onPlay: onPlayTrack, onCover: { turn(false) }))
                .frame(width: side, height: side).frame(maxWidth: .infinity)
                .contentShape(Rectangle())
                // Swipe down on the upper half collapses the player; across the cover, left is Next and right is Previous.
                .simultaneousGesture(turned ? nil : DragGesture(minimumDistance: 24).onEnded { v in
                    let dx = v.translation.width, dy = v.translation.height
                    if abs(dx) > abs(dy) { if dx < -80 { onNext() } else if dx > 80 { onPrevious() } }
                    else if dy > 120, v.startLocation.y < side / 2 { onCollapse() }
                })
            // The playing track leaves the album: the cover turns back on the new track's art.
            .onChange(of: ref.trackId) { _, id in if turned, let rel = back?.release, !rel.tracks.contains(where: { $0.id == id }) { turned = false } }
            titleBlock.padding(.top, 14)
            if let note {
                HStack { Text(note).tide(.secondary).foregroundStyle(Tide.textMuted).frame(maxWidth: .infinity, alignment: .leading); TextAction("Retry", action: onRetry) }.padding(.top, 8)
            }
        }
    }

    @ViewBuilder private var cover: some View {
        let art = PageArt(TrackRef.artUrl(ref.artId, size: 10), radius: Tide.Radius.card, size: side)
        let name = "Cover of \(ref.album.isEmpty ? ref.title : ref.album)"
        // An album cannot be opened by a guest, so its cover does not turn.
        if guest { art.accessibilityElement().accessibilityLabel(name) } else {
            // Not a Button: a Button fires after a swipe that starts on it, and a swipe here is Next or Previous.
            art.onTapGesture { turn(true) }.accessibilityElement().accessibilityAddTraits(.isButton).accessibilityAction { turn(true) }.accessibilityLabel(name).accessibilityHint("Show the tracks")
        }
    }

    private var bar: some View {
        HStack(spacing: 8) {
            GlassButton(.collapse, label: "Collapse the player", action: onCollapse)
            Text(source).tide(.caption).foregroundStyle(Tide.textMuted).lineLimit(1).frame(maxWidth: .infinity)
            GlassPair {
                IconButton(.queue, label: "Queue", action: onQueue)
                // One queued by hand from a radio too: it came from there, though it does not make it the one playing.
                if hasLike || (hasMisfit && ref.scene >= 0) { more }
            }
        }
        .padding(.horizontal, -(Tide.Size.playerPad - 20)).padding(.vertical, 8)
    }

    private var more: some View {
        Menu {
            // The seed is the album whenever the track has one; the menu says which.
            if let onLike {
                let label = ref.type == "a" || ref.albumId > 0 ? "More like this album" : "More like this track"
                Button(action: onLike) { Label { Text(label) } icon: { TideIcon.image(.moreLike, size: 20) } }.accessibilityLabel("\(label), \(ref.title)")
            }
            if let onMisfit, ref.scene >= 0 {
                Button(action: onMisfit) { Label { Text("Doesn't belong") } icon: { TideIcon.image(.close, size: 20) } }.accessibilityLabel("Doesn't belong in \(ref.sceneName), \(ref.title)")
            }
        } label: { TideIcon(.more, size: 24).foregroundStyle(Tide.text).frame(width: Tide.Size.minTouch, height: Tide.Size.minTouch).contentShape(Rectangle()) }
        .accessibilityLabel("More for \(ref.title)")
    }

    private var titleBlock: some View {
        let kind = ref.type == "t" && ref.albumId <= 0 ? "Single track" : ref.type == "t" ? "From the album" : ref.lead ? "\(Picks.leadLabel(ref.how)) · from an album" : "From the album"
        let showAlbum = !ref.album.isEmpty && ref.album != ref.title
        return HStack(alignment: .center, spacing: 0) {
            VStack(alignment: .leading, spacing: 0) {
                Text(kind).tide(.caption).foregroundStyle(Tide.textMuted).padding(.bottom, 4)
                // The title and the album open the album, the artist their page.
                WrapLink(ref.title, style: .playerTitle, color: Tide.text, lines: big ? 30 : 2, action: onAlbum).accessibilityAddTraits(.isHeader)
                // One line as drawn (the long one truncates); at accessibility sizes one under the other, each wrapping, so nothing is cut off.
                ViewThatFits(in: big ? .vertical : .horizontal) {
                    HStack(spacing: 0) {
                        if !ref.artist.isEmpty { WrapLink(ref.artist, style: .playerLinks, color: Tide.textMuted, lines: 1, action: onArtist) }
                        if !ref.artist.isEmpty && showAlbum { Text("  ·  ").tide(.playerLinks).foregroundStyle(Tide.textMuted) }
                        if showAlbum { WrapLink(ref.album, style: .playerLinks, color: Tide.textMuted, lines: 1, action: onAlbum) }
                    }
                    VStack(alignment: .leading, spacing: 0) {
                        if !ref.artist.isEmpty { WrapLink(ref.artist, style: .playerLinks, color: Tide.textMuted, lines: big ? 30 : 2, action: onArtist) }
                        if showAlbum { WrapLink(ref.album, style: .playerLinks, color: Tide.textMuted, lines: big ? 30 : 2, action: onAlbum) }
                    }
                }
            }
            Spacer(minLength: 8)
            ItemHeart(HeartItem(key: "t\(ref.trackId)", type: "t", id: ref.trackId, bandId: ref.bandId), name: ref.title, size: 28)
            IconButton(.share, label: "Share \(ref.title)", action: onShare)
        }
    }
}

/// Turns a view over: the front up to a quarter turn, the back after it (drawn the right way round), both on one animatable angle.
private struct Flip<Front: View, Back: View>: View, Animatable {
    var angle: Double
    let front: Front, back: Back
    var animatableData: Double { get { angle } set { angle = newValue } }
    var body: some View {
        ZStack {
            if angle <= 90 { front } else { back.rotation3DEffect(.degrees(180), axis: (0, 1, 0)) }
        }
        .rotation3DEffect(.degrees(angle), axis: (0, 1, 0), perspective: 0.5)
    }
}

/// "2021 · 312 buyers", "1,000+ buyers" past what was read; whichever half is known.
func coverLine(_ release: Release?, _ buyers: Buyers?) -> String? {
    var parts: [String] = []
    if let d = release?.releaseDate, d > 0 { parts.append(String(Calendar.current.component(.year, from: Date(timeIntervalSince1970: Double(d))))) }
    if let b = buyers { let c = b.fanIds.count; parts.append("\(num(c))\(b.complete ? "" : "+") \(c == 1 && b.complete ? "buyer" : "buyers")") }
    return parts.isEmpty ? nil : parts.joined(separator: " · ")
}

/// The back of the cover: the album's tracks, the playing one marked; a tap plays as the album page's row does. The switch at the top right turns it back.
private struct CoverTracks: View {
    let back: CoverBack?, playing: Int64, onPlay: (Int64) -> Void, onCover: () -> Void
    var body: some View {
        let release = back?.release
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                VStack(alignment: .leading, spacing: 0) {
                    Text(release?.title ?? (back == nil ? "Opening…" : "Couldn't open this album")).tide(.rowTitle).foregroundStyle(Tide.textMuted).lineLimit(1)
                    if let line = coverLine(release, back?.buyers) { Text(line).tide(.caption).foregroundStyle(Tide.textMuted).lineLimit(1) }
                }
                Spacer(minLength: 8)
                IconButton(.cover, label: "Show the cover", action: onCover)
            }
            .padding(.leading, 16).padding(.trailing, 4).padding(.top, 4)
            if let release {
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(spacing: 0) {
                            ForEach(release.tracks, id: \.id) { tr in
                                Button { onPlay(tr.id) } label: {
                                    HStack(spacing: 0) {
                                        Text("\(tr.num)").tide(.time).foregroundStyle(Tide.textMuted).frame(width: 28, alignment: .leading)
                                        Text(tr.title).tide(.rowTitle).foregroundStyle(tr.id == playing ? Tide.accent : tr.streamable ? Tide.text : Tide.textDisabled).lineLimit(1)
                                        Spacer(minLength: 8)
                                        if tr.duration > 0 { Text(Tide.clock(tr.duration)).tide(.time).foregroundStyle(Tide.textMuted) }
                                    }
                                    .padding(.horizontal, 16).frame(minHeight: Tide.Size.trackRow).background(tr.id == playing ? Tide.playingRow : .clear).contentShape(Rectangle())
                                }
                                .buttonStyle(TidePress2()).disabled(!tr.streamable).accessibilityValue(tr.id == playing ? "Playing" : "").id(tr.id)
                            }
                        }
                        .padding(.bottom, 8)
                    }
                    .task(id: release.key) { proxy.scrollTo(playing, anchor: .center) }
                }
            } else { Spacer(minLength: 0) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(Tide.miniPlayer, in: RoundedRectangle(cornerRadius: Tide.Radius.card, style: .continuous))
        .clipShape(RoundedRectangle(cornerRadius: Tide.Radius.card, style: .continuous))
        // A tap anywhere a track row does not take turns the card back, as the switch does.
        .contentShape(Rectangle()).onTapGesture(perform: onCover)
        .accessibilityAction(named: "Show the cover", onCover)
    }
}

/// The transport and the playlists: drawn again when play, a note or a playlist changes, never for the position.
private struct PlayerBottom: View, Equatable {
    let title: String, live: Bool, playing: Bool, starting: Bool, slots: [PlayerSlot]
    let onPrevious: () -> Void, onPlayPause: () -> Void, onNext: () -> Void, onSlot: (Int) -> Void, onMorePlaylists: () -> Void, onPreviousAlbum: () -> Void, onNextAlbum: () -> Void
    @Environment(\.guest) private var guest
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    static func == (a: PlayerBottom, b: PlayerBottom) -> Bool { a.title == b.title && a.live == b.live && a.playing == b.playing && a.starting == b.starting && a.slots == b.slots }

    var body: some View {
        #if DEBUG
        let _ = PlayerRenders.bottom += 1
        #endif
        VStack(spacing: 0) {
            // The album jumps at the edges, the track skips larger and spread evenly with play in the room between.
            HStack(spacing: 0) {
                IconButton(.previousAlbum, label: "Previous album", size: 28, tint: Tide.textMuted, enabled: live, action: onPreviousAlbum)
                HStack(spacing: 0) {
                    Spacer(minLength: 0)
                    IconButton(.previous, label: "Previous", size: 36, enabled: live, action: onPrevious)
                    Spacer(minLength: 0)
                    PlayButton(title: title, playing: playing || starting, starting: starting, diameter: Tide.Size.play, action: onPlayPause)
                    Spacer(minLength: 0)
                    IconButton(.next, label: "Next", size: 36, enabled: live, action: onNext)
                    Spacer(minLength: 0)
                }
                IconButton(.nextAlbum, label: "Next album", size: 28, tint: Tide.textMuted, enabled: live, action: onNextAlbum)
            }
            .padding(.vertical, 16)
            if !guest { playlists }
        }
    }

    private var playlists: some View {
        HStack(spacing: 8) {
            ForEach(Array(slots.prefix(3).enumerated()), id: \.offset) { i, slot in
                Button { onSlot(i) } label: {
                    HStack(spacing: 6) {
                        if slot.holds { TideIcon(.check, size: 18) }
                        Text(slot.name).font(tf(size: 16, weight: 500, relativeTo: .body)).lineLimit(1)
                    }
                    .foregroundStyle(slot.holds ? Tide.onAccent : Tide.text).padding(.horizontal, 14)
                    .frame(minHeight: Tide.Size.playlistButton)
                    .background(slot.holds ? Tide.accent : Tide.surface1, in: Capsule())
                    .overlay(Capsule().stroke(Tide.outline, lineWidth: slot.holds ? 0 : 1)).contentShape(Capsule())
                }
                .buttonStyle(TidePress2()).animation(reduceMotion ? nil : .easeInOut(duration: 0.18), value: slot.holds)
                // The visible name is the label; the state says whether the track is in it.
                .accessibilityValue(slot.holds ? "In this playlist" : "Not in this playlist").accessibilityAddTraits(.isToggle)
            }
            if slots.isEmpty {
                Button(action: onMorePlaylists) {
                    HStack(spacing: 8) { TideIcon(.playlistAdd, size: 20); Text("Add to playlist").font(tf(size: 16, weight: 500, relativeTo: .body)) }
                        .foregroundStyle(Tide.text).padding(.horizontal, 16).frame(maxWidth: .infinity, minHeight: Tide.Size.playlistButton)
                        .background(Tide.surface1, in: Capsule()).overlay(Capsule().stroke(Tide.outline, lineWidth: 1)).contentShape(Capsule())
                }
                .buttonStyle(TidePress2())
            } else {
                // ••• the same height as the pills, round, for the rest of the playlists.
                Button(action: onMorePlaylists) {
                    TideIcon(.more, size: 24).foregroundStyle(Tide.text).frame(width: Tide.Size.playlistButton, height: Tide.Size.playlistButton)
                        .background(Tide.surface1, in: Circle()).overlay(Circle().stroke(Tide.outline, lineWidth: 1)).contentShape(Circle())
                }
                .buttonStyle(TidePress2()).accessibilityLabel("More playlists")
            }
        }
    }
}

// MARK: - The queue

/// What a `List`'s move means to the queue: the item's index and where it ends up, or nil for anything but one item that really moves.
func queueMove(from: IndexSet, to: Int, count: Int) -> (from: Int, to: Int)? {
    guard from.count == 1, let f = from.first else { return nil }
    let t = min(max(to > f ? to - 1 : to, 0), count - 1)
    return t == f ? nil : (f, t)
}

/// The queue (QUEUE, Queue.png): a sheet. The rows reorder with the system's handles, or by VoiceOver's Move up and Move down; the X or VoiceOver's Remove takes one out.
public struct QueueScreen: View {
    let source: String, items: [TrackRef], index: Int
    let onMove: (Int, Int) -> Void, onRemove: (Int) -> Void, onClear: () -> Void
    /// 038 AC-17: a quiet player's queue can be read and not changed.
    let enabled: Bool
    @Environment(\.dismiss) private var dismiss

    public init(source: String, items: [TrackRef], index: Int, onMove: @escaping (Int, Int) -> Void, onRemove: @escaping (Int) -> Void, onClear: @escaping () -> Void, enabled: Bool = true) {
        self.enabled = enabled; self.source = source; self.items = items; self.index = index; self.onMove = onMove; self.onRemove = onRemove; self.onClear = onClear
    }

    public var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 8) {
                GlassButton(.close, label: "Close the queue") { dismiss() }
                Text("Queue").tide(.sheetTitle).accessibilityAddTraits(.isHeader).frame(maxWidth: .infinity)
                TextAction("Clear", action: onClear).disabled(!enabled).opacity(enabled ? 1 : 0.4)
            }
            .padding(.horizontal, 12).padding(.top, 14)
            Text(source).tide(.caption).foregroundStyle(Tide.textMuted).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, pad).padding(.top, 10).padding(.bottom, 4)
            List {
                ForEach(items.indices, id: \.self) { i in row(i) }
                    .onMove { from, to in if let m = queueMove(from: from, to: to, count: items.count) { onMove(m.from, m.to) } }
                    .moveDisabled(!enabled)
            }
            .listStyle(.plain).scrollContentBackground(.hidden)
            // The handles are always there, as on Android; the minus controls are not (a row goes by its X or VoiceOver's Remove).
            .activeEditing()
        }
        .presentationDragIndicator(.visible)
        .presentationBackground(LinearGradient(colors: [Tide.sheetTop, Tide.sheetBottom], startPoint: .top, endPoint: .bottom))
    }

    @ViewBuilder private func row(_ i: Int) -> some View {
        let r = items[i], playing = i == index
        HStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 0) {
                Text(r.title).tide(.rowTitle).foregroundStyle(playing ? Tide.accent : Tide.text).lineLimit(2)
                Text(r.artist).tide(.caption).foregroundStyle(Tide.textMuted).lineLimit(2)
            }
            Spacer(minLength: 8)
            if !playing { IconButton(.close, label: "Remove \(r.title)", enabled: enabled) { onRemove(i) } }
        }
        .frame(minHeight: Tide.Size.trackRow)
        .listRowBackground(playing ? Tide.playingRow : Color.clear).listRowSeparator(.hidden).listRowInsets(EdgeInsets(top: 0, leading: pad, bottom: 0, trailing: 4))
        .deleteDisabled(true)
        .accessibilityValue(playing ? "Playing" : "")
        .accessibilityAction(named: "Move up") { if i > 0 { onMove(i, i - 1) } }
        .accessibilityAction(named: "Move down") { if i < items.count - 1 { onMove(i, i + 1) } }
        .accessibilityAction(named: "Remove \(r.title)") { if !playing { onRemove(i) } }
    }
}

// MARK: - Doesn't belong

/// Words and rules of the Doesn't belong reason (Wire.reason): every kind of space is one space, characters that are not drawn go, the ends are trimmed, 300 UTF-16 units at most; empty is no reason.
public enum Misfit {
    public static let reasonMax = 300
    public static func reason(_ typed: String) -> String? {
        var out = "", lastSpace = false
        for u in typed.unicodeScalars {
            let space = u.properties.isWhitespace || u.properties.generalCategory == .spaceSeparator || u.properties.generalCategory == .lineSeparator || u.properties.generalCategory == .paragraphSeparator
            if space { if !lastSpace { out.unicodeScalars.append(" ") }; lastSpace = true; continue }
            lastSpace = false
            switch u.properties.generalCategory {
            case .control, .format, .surrogate, .privateUse, .unassigned: continue
            default: out.unicodeScalars.append(u)
            }
        }
        var t = Substring(out); while t.first == " " { t = t.dropFirst() }; while t.last == " " { t = t.dropLast() }
        var units = Array(String(t).utf16.prefix(reasonMax)); if let l = units.last, UTF16.isLeadSurrogate(l) { units.removeLast() }
        let r = String(decoding: units, as: UTF16.self)
        return r.isEmpty ? nil : r
    }
}

/// Spec 034 AC-7: the press is confirmed here, so one by mistake sends nothing; the reason may stay empty. Draw it over the player, on a scrim; `onSend` gets the cleaned reason or nil.
public struct MisfitDialog: View {
    let ref: TrackRef, onSend: (String?) -> Void, onDismiss: () -> Void
    @State private var why = ""
    @FocusState private var focus: Bool
    public init(ref: TrackRef, onSend: @escaping (String?) -> Void, onDismiss: @escaping () -> Void) { self.ref = ref; self.onSend = onSend; self.onDismiss = onDismiss }

    public var body: some View {
        ZStack {
            Tide.scrim.ignoresSafeArea().onTapGesture(perform: onDismiss).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 0) {
                Text("Doesn't belong in \(ref.sceneName)?").font(tf(size: 20, weight: 500, relativeTo: .title3)).accessibilityAddTraits(.isHeader)
                Text([ref.title, ref.artist].filter { !$0.isEmpty }.joined(separator: " · ")).tide(.secondary).foregroundStyle(Tide.textMuted).padding(.top, 8)
                TextField("", text: $why, prompt: Text("Why? (optional)").foregroundStyle(Tide.textMuted), axis: .vertical)
                    .lineLimit(4, reservesSpace: false).tide(.body).tint(Tide.accent).focused($focus)
                    .accessibilityLabel(why.isEmpty ? "Why, optional" : "")
                    .padding(14).frame(maxWidth: .infinity, minHeight: Tide.Size.minTouch, alignment: .leading)
                    .background(Tide.surface2, in: RoundedRectangle(cornerRadius: Tide.Radius.control, style: .continuous)).padding(.top, 14)
                    .onChange(of: why) { _, v in if v.utf16.count > Misfit.reasonMax { why = String(decoding: Array(v.utf16.prefix(Misfit.reasonMax)), as: UTF16.self) } }
                HStack(spacing: 12) {
                    Button(action: onDismiss) { Text("Cancel").font(tf(size: 16, weight: 500, relativeTo: .body)).frame(maxWidth: .infinity, minHeight: 48).background(Tide.surface2, in: Capsule()).contentShape(Capsule()) }
                        .buttonStyle(TidePress2())
                    Button { onSend(Misfit.reason(why)) } label: { Text("Report").font(tf(size: 16, weight: 500, relativeTo: .body)).foregroundStyle(Tide.onAccent).frame(maxWidth: .infinity, minHeight: 48).background(Tide.accent, in: Capsule()).contentShape(Capsule()) }
                        .buttonStyle(TidePress2())
                }
                .padding(.top, 16)
            }
            .padding(20).frame(maxWidth: 340)
            .glassEffect(.regular, in: RoundedRectangle(cornerRadius: Tide.Radius.sheet, style: .continuous))
            .padding(.horizontal, 24)
            .accessibilityAddTraits(.isModal)
        }
    }
}

extension View {
    fileprivate func activeEditing() -> some View {
        #if os(iOS)
        environment(\.editMode, .constant(.active))
        #else
        self
        #endif
    }
}

/// A name that opens something and wraps (the theme's NameLink keeps to one line).
private struct WrapLink: View {
    let text: String, style: TideText, color: Color, lines: Int, action: () -> Void
    @Environment(\.guest) private var guest
    init(_ text: String, style: TideText, color: Color, lines: Int, action: @escaping () -> Void) { self.text = text; self.style = style; self.color = color; self.lines = lines; self.action = action }
    var body: some View {
        let words = Text(text).tide(style).foregroundStyle(color).lineLimit(lines).multilineTextAlignment(.leading).frame(minHeight: Tide.Size.minTouch, alignment: .leading).contentShape(Rectangle())
        // Nothing to open for a guest: the name alone.
        if guest { words } else { Button(action: action) { words }.buttonStyle(.plain) }
    }
}
