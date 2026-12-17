import BPModel
import BPPlay
import BPTheme
import BPUI
import SwiftUI

/// The player (AC-1, AC-6, AC-13): what plays and where it comes from, the transport, the position, and the volume. Reads what the player shows, so a remote's music is drawn the same.
/// What changes twice a second sits in `Position`, alone, so the window is not redrawn.
struct PlayerBar: View {
    @Environment(\.windowWidth) private var w
    var body: some View {
        // The prototype's three columns, 1 : 1.5 : 1, from the window's width (940 and up keeps each over its least).
        let unit = (w - 72) / 3.5
        HStack(spacing: 20) {
            Now().frame(width: unit, alignment: .leading)
            Transport().frame(width: unit * 1.5)
            Right().frame(width: unit, alignment: .trailing)
        }
        .padding(.horizontal, 16).frame(height: Mac.player).frame(maxWidth: .infinity).background(Flat.player)
        .overlay(alignment: .top) { Rectangle().fill(Tide.outline).frame(height: 1) }
        .accessibilityElement(children: .contain).accessibilityLabel("Player")
    }
}

private func cover(_ ref: TrackRef) -> URL? { TrackRef.artUrl(ref.artId, size: 16).flatMap(URL.init(string:)) }

private struct Now: View {
    private let app = AppModel.shared, p = Playing.shared
    var body: some View {
        if let ref = p.ref {
            HStack(spacing: 12) {
                Button { app.nav.panel = .playing } label: { Art(cover(ref), radius: 10, size: 56) }
                    .buttonStyle(.plain).pressable().accessibilityLabel("Show what is playing")
                VStack(alignment: .leading, spacing: 0) {
                    MacLink(ref.title, .strong, to: .at(.album(type: ref.type, id: ref.tralbumId, band: ref.bandId, track: ref.trackId)))
                    if !ref.artist.isEmpty { MacLink(ref.artist, color: Tide.textMuted, to: .at(.band(ref.bandId))) }
                }
                Spacer(minLength: 0)
                ItemHeart(HeartItem(key: "t\(ref.trackId)", type: "t", id: ref.trackId, bandId: ref.bandId), name: ref.title, size: 20)
            }
        } else {
            Text("Nothing playing").mac(.body).foregroundStyle(Tide.textMuted)
        }
    }
}

private struct Transport: View {
    private let p = Playing.shared
    var body: some View {
        let ref = p.ref, live = ref != nil
        VStack(spacing: 0) {
            HStack(spacing: 6) {
                MacIcon(.previousAlbum, "Previous record") { p.shown.albumStep(-1) }
                MacIcon(.previous, "Previous") { p.shown.previous() }
                Go(title: ref?.title ?? "", live: live)
                MacIcon(.next, "Next") { p.shown.next() }
                MacIcon(.nextAlbum, "Next record") { p.shown.albumStep(1) }
            }
            .disabled(!live)
            if live { Position() }
        }
    }
}

/// Play or pause: alone in reading whether the sound has started.
private struct Go: View {
    let title: String, live: Bool
    private let p = Playing.shared
    var body: some View { PlayButton(title: title, playing: p.shown.playing, starting: p.isStarting, diameter: 38, enabled: live) { p.toggle() } }
}

/// Alone in reading the position, which moves twice a second.
private struct Position: View {
    private let p = Playing.shared
    var body: some View {
        let s = p.shown
        WavyScrubber(position: s.progress.seconds, duration: s.progress.duration ?? 0, playing: s.playing, inline: true) { s.seek(to: $0) }
    }
}

private struct Right: View {
    private let app = AppModel.shared, p = Playing.shared
    var body: some View {
        HStack(spacing: 4) {
            if let w = p.link.strip(sounding: p.shown.wantsToPlay), p.remote {
                // 038 AC-20: whose music this is, and the one button; a press gives it to the tab in front.
                Text(w.words).mac(.small).foregroundStyle(Tide.accent).lineLimit(1)
                MacButton(w.button) { p.claim()(); Task { await p.link.takeHere() } }.padding(.leading, 4)
            } else if p.ref != nil, !p.source.isEmpty { From(source: Playing.list(p.source)) }
            if let ref = p.ref {
                if let ask = app.likeThis {
                    MacIcon(.moreLike, "More like this") { ask(.release(type: ref.type, id: ref.tralbumId, albumId: ref.albumId, title: ref.title, artist: ref.artist, album: ref.album)) }
                }
                MacIcon(.playlistAdd, "Add to playlist") { app.adding = .init(what: ref.title, refs: [ref]) }
            }
            if !p.remote { VolumeControl() }
        }
    }
}

/// "from <source>", leading to the tab that plays it.
private struct From: View {
    let source: String
    private let nav = AppModel.shared.nav
    var body: some View {
        let tab = nav.queues.active.flatMap { id in nav.tabs.all.first { $0.id == id } }
        HStack(spacing: 4) {
            Text("from").mac(.tiny).foregroundStyle(Tide.textMuted)
            if let tab { Button { nav.tabs.select(tab.id) } label: { Text(source).mac(.tiny).foregroundStyle(Tide.accent).lineLimit(1) }.buttonStyle(.plain).pressable().accessibilityLabel("Go to the tab that plays \(source)") }
            else { Text(source).mac(.tiny).foregroundStyle(Tide.textMuted).lineLimit(1) }
        }
    }
}

private struct VolumeControl: View {
    private let p = Playing.shared
    var body: some View {
        HStack(spacing: 6) {
            TideIcon(.volume, size: 17).foregroundStyle(Tide.textMuted).accessibilityHidden(true)
            Slider(value: Binding(get: { Double(p.player.volume) }, set: { p.player.volume = Float($0) }), in: 0...1) { if !$0 { MacVolume.keep(p.player.volume) } }
                .frame(width: 84).tint(Tide.text).accessibilityLabel("Volume")
        }
    }
}

/// The level is kept for the next start, read back by `TabKeeper.start`.
enum MacVolume {
    static func keep(_ v: Float) { let s = Bandpass.shared.settings; Task { await s.volume(v) } }
    @MainActor static func step(_ d: Float) { let pl = Playing.shared.player; pl.volume += d; keep(pl.volume) }
}
