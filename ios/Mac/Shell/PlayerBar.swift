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
                Button { app.nav.panel = .playing } label: { Art(cover(ref), radius: 12, size: 72) }
                    .buttonStyle(.plain).pressable().accessibilityLabel("Show what is playing")
                VStack(alignment: .leading, spacing: 2) {
                    MacLink(ref.title, .title, to: .at(.album(type: ref.type, id: ref.tralbumId, band: ref.bandId, track: ref.trackId)))
                    if !ref.artist.isEmpty { MacLink(ref.artist, color: Tide.textMuted, to: .at(.band(ref.bandId))) }
                }
                Spacer(minLength: 0)
                ItemHeart(ref.heart, name: ref.title, size: 22)
                // The prototype's price(k, -1): the record that plays, its offers in the sheet.
                if !app.owned.contains(ref.releaseKey) { MacIcon(.cart, "Buy \(ref.title)", size: 20) { CartStore.shared.buying = MacItem(playing: ref) } }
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
            HStack(spacing: 10) {
                MacIcon(.previousAlbum, "Previous record", size: 21) { p.shown.albumStep(-1) }
                MacIcon(.previous, "Previous", size: 22) { p.shown.previous() }
                Go(title: ref?.title ?? "", live: live)
                MacIcon(.next, "Next", size: 22) { p.shown.next() }
                MacIcon(.nextAlbum, "Next record", size: 21) { p.shown.albumStep(1) }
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
    var body: some View { PlayButton(title: title, playing: p.shown.playing, starting: p.isStarting, diameter: 48, enabled: live) { p.toggle() } }
}

/// Alone in reading the position, which moves twice a second.
struct Position: View {
    private let p = Playing.shared
    var body: some View {
        let s = p.shown
        // What sounds here draws the wave; a remote's music sounds elsewhere, so it keeps the sine.
        WavyScrubber(position: s.progress.seconds, duration: s.progress.duration ?? 0, playing: s.playing, inline: true, sound: p.remote ? nil : { Listening.shared.levels(8) }) { s.seek(to: $0) }
    }
}

private struct Right: View {
    private let app = AppModel.shared, p = Playing.shared
    var body: some View {
        HStack(spacing: 4) {
            if !p.remote, p.ref != nil, !p.source.isEmpty { From(source: Playing.list(p.source)) }
            if let ref = p.ref {
                if let ask = app.likeThis {
                    MacIcon(.moreLike, "More like this", size: 20) { ask(.release(type: ref.type, id: ref.tralbumId, albumId: ref.albumId, title: ref.title, artist: ref.artist, album: ref.album)) }
                }
                MacIcon(.playlistAdd, "Add to playlist", size: 20) { app.adding = .init(what: ref.title, refs: [ref]) }
                DownloadPlaying(ref: ref)
            }
            if p.ref != nil { MacIcon(.cover, app.nav.glance ? "Hide the album" : "Show the album", size: 20, on: app.nav.glance) { app.nav.glance.toggle() } }
            if !p.remote { VolumeControl() }
        }
    }
}

/// 038 AC-20: whose music this is, and the one button, as a band the width of the window over the player (the person, 2026-12-18: the strip in the corner was missed).
/// A press gives the music to the tab in front.
struct RemoteBand: View {
    private let p = Playing.shared
    var body: some View {
        if let w = p.link.strip(sounding: p.shown.wantsToPlay), p.remote {
            HStack(spacing: 12) {
                TideIcon(w.quiet ? .pause : .volume, size: 18).foregroundStyle(Tide.accent).accessibilityHidden(true)
                Text(w.words).mac(.strong).foregroundStyle(Tide.text).lineLimit(1)
                Spacer(minLength: 0)
                MacButton(w.button, main: true) { p.claim()(); Task { await p.link.takeHere() } }
            }
            .padding(.horizontal, 20).frame(height: 48).frame(maxWidth: .infinity).background(Tide.accentTint)
            .overlay(alignment: .top) { Rectangle().fill(Tide.accent).frame(height: 1) }
            .accessibilityElement(children: .contain).accessibilityLabel("Other device")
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
            TideIcon(.volume, size: 19).foregroundStyle(Tide.textMuted).accessibilityHidden(true)
            Slider(value: Binding(get: { Double(p.player.volume) }, set: { p.player.volume = Float($0) }), in: 0...1) { if !$0 { MacVolume.keep(p.player.volume) } }
                .frame(width: 100).tint(Tide.text).accessibilityLabel("Volume")
        }
    }
}

/// The level is kept for the next start, read back by `TabKeeper.start`.
enum MacVolume {
    static func keep(_ v: Float) { let s = Bandpass.shared.settings; Task { await s.volume(v) } }
    @MainActor static func step(_ d: Float) { let pl = Playing.shared.player; pl.volume += d; keep(pl.volume) }
}
