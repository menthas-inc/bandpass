import BPLogic
import BPModel
import BPTheme
import SwiftUI

/// The mini player (MINI, the bottom of Main.png): a glass card of its own over the tab bar, put there with a bottom safe area inset. The system's slot for it
/// (`tabViewBottomAccessory`) is 47 pt high whatever it holds, which left no room for the times or the padding.
/// Cover, title, heart, previous, play, next, and under them the seek line between its times. A press on the cover and title opens the player; the position ticks only the line.
public struct MiniPlayer: View {
    let s: PlayerState
    let onExpand: () -> Void, onPlayPause: () -> Void, onPrevious: () -> Void, onNext: () -> Void, onSeek: (Int64) -> Void, onShare: (() -> Void)?
    let namespace: Namespace.ID?
    /// 038: the remote's strip, inside the card above the row, sharing its top corners; nil draws the card as it was.
    let strip: RemoteStrip?

    public init(s: PlayerState, onExpand: @escaping () -> Void, onPlayPause: @escaping () -> Void, onPrevious: @escaping () -> Void = {}, onNext: @escaping () -> Void = {},
                onSeek: @escaping (Int64) -> Void = { _ in }, onShare: (() -> Void)? = nil, namespace: Namespace.ID? = nil, strip: RemoteStrip? = nil) {
        self.s = s; self.onExpand = onExpand; self.onPlayPause = onPlayPause; self.onPrevious = onPrevious; self.onNext = onNext; self.onSeek = onSeek; self.onShare = onShare; self.namespace = namespace; self.strip = strip
    }

    public var body: some View {
        if s.ref == nil, let strip {
            // 038 AC-21: a remote with no queue of its own still shows what plays elsewhere.
            strip.equatable().clipShape(RoundedRectangle(cornerRadius: Tide.Radius.pill, style: .continuous))
                .glassEffect(.regular, in: RoundedRectangle(cornerRadius: Tide.Radius.pill, style: .continuous)).padding(.horizontal, 12).padding(.bottom, 8)
        } else if let ref = s.ref {
            VStack(spacing: 4) {
                if let strip { strip.equatable().clipShape(UnevenRoundedRectangle(topLeadingRadius: Tide.Radius.pill, topTrailingRadius: Tide.Radius.pill, style: .continuous)).padding(.bottom, 8) }
                MiniRow(ref: ref, note: s.note, playing: s.playing, starting: s.starting, hasShare: onShare != nil, device: strip?.controls, live: strip?.quiet != true, namespace: namespace, onExpand: onExpand, onPlayPause: onPlayPause,
                        onPrevious: onPrevious, onNext: onNext, onShare: onShare).equatable()
                MiniScrub(positionMs: s.positionMs, durationMs: s.durationMs, onSeek: onSeek).padding(.horizontal, 16).disabled(strip?.quiet == true).opacity(strip?.quiet == true ? 0.4 : 1)
            }
            .padding(.top, strip == nil ? 12 : 0).padding(.bottom, 8)
            .glassEffect(.regular, in: RoundedRectangle(cornerRadius: Tide.Radius.pill, style: .continuous))
            .padding(.horizontal, 12).padding(.bottom, 8)
        }
    }
}

private struct MiniRow: View, Equatable {
    let ref: TrackRef, note: String?, playing: Bool, starting: Bool, hasShare: Bool, device: String?, live: Bool, namespace: Namespace.ID?
    let onExpand: () -> Void, onPlayPause: () -> Void, onPrevious: () -> Void, onNext: () -> Void, onShare: (() -> Void)?

    static func == (a: MiniRow, b: MiniRow) -> Bool {
        a.ref == b.ref && a.note == b.note && a.playing == b.playing && a.starting == b.starting && a.hasShare == b.hasShare && a.device == b.device && a.live == b.live && a.namespace == b.namespace
    }

    /// 038 AC-25: while a remote, the control says whose music it presses.
    private var on: String { device.map { " on \($0)" } ?? "" }

    var body: some View {
        #if DEBUG
        let _ = PlayerRenders.mini += 1
        #endif
        HStack(spacing: 0) {
            Button(action: onExpand) {
                HStack(spacing: 12) {
                    PageArt(TrackRef.artUrl(ref.artId, size: 16), radius: 12, size: 46).matchedSource(namespace)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(ref.title).tide(.body).lineLimit(1)
                        // The player's line (loading slowly, no connection) in the artist's place, so a press never seems stuck.
                        Text(note ?? ref.artist).tide(.caption).foregroundStyle(Tide.textMuted).lineLimit(1)
                    }
                    Spacer(minLength: 8)
                }
                .frame(minHeight: 46).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityLabel("Open the player, \(ref.title) by \(ref.artist)")
            .contextMenu {
                Button(action: onExpand) { Label { Text("Open the player") } icon: { TideIcon.image(.collapse, size: 20) } }
                if let onShare { Button(action: onShare) { Label { Text("Share") } icon: { TideIcon.image(.share, size: 20) } }.accessibilityLabel("Share \(ref.title)") }
            }
            ItemHeart(HeartItem(key: "t\(ref.trackId)", type: "t", id: ref.trackId, bandId: ref.bandId), name: ref.title, size: 22)
            IconButton(.previous, label: "Previous", size: 22, enabled: live, action: onPrevious)
            if starting {
                Button(action: onPlayPause) { ProgressView().tint(Tide.accent).frame(width: 44, height: 44).contentShape(Rectangle()) }
                    .buttonStyle(.plain).accessibilityLabel("Pause \(ref.title)\(on)").accessibilityValue("Starting")
            } else {
                IconButton(playing ? .pause : .play, label: "\(playing ? "Pause" : "Play") \(ref.title)\(on)", size: 30, action: onPlayPause)
            }
            IconButton(.next, label: "Next", size: 22, enabled: live, action: onNext)
        }
        .padding(.leading, 16).padding(.trailing, 8)
    }
}

extension View {
    @ViewBuilder fileprivate func matchedSource(_ ns: Namespace.ID?) -> some View {
        #if os(iOS)
        if let ns { matchedTransitionSource(id: PlayerTransition.id, in: ns) } else { self }
        #else
        self
        #endif
    }
}

/// The seek line between its two times: a bar with a dot. Tap or drag to seek.
private struct MiniScrub: View {
    let positionMs: Int64, durationMs: Int64, onSeek: (Int64) -> Void
    @State private var dragging: Double?
    var body: some View {
        #if DEBUG
        let _ = PlayerRenders.scrub += 1
        #endif
        let f = dragging ?? (durationMs > 0 ? min(max(Double(positionMs) / Double(durationMs), 0), 1) : 0)
        // After a restart the place is known and the length is not, until the track is loaded.
        let at = Tide.clock((dragging.map { $0 * Double(durationMs) } ?? Double(positionMs)) / 1000), of = durationMs > 0 ? Tide.clock(Double(durationMs) / 1000) : "-:--"
        HStack(spacing: 10) {
            time(at)
            GeometryReader { g in
                let w = g.size.width, x = w * f
                ZStack(alignment: .leading) {
                    Capsule().fill(Tide.surfaceSelected).frame(height: 4)
                    Capsule().fill(Tide.accent).frame(width: x, height: 4)
                    Circle().fill(Tide.accent).frame(width: 11, height: 11).offset(x: min(max(x - 5.5, 0), w - 11))
                }
                .frame(maxHeight: .infinity).contentShape(Rectangle())
                .gesture(durationMs <= 0 ? nil : DragGesture(minimumDistance: 0).onChanged { dragging = Double(min(max($0.location.x / w, 0), 1)) }
                    .onEnded { let t = Double(min(max($0.location.x / w, 0), 1)); dragging = nil; onSeek(Int64(t * Double(durationMs))) })
            }
            time(of)
        }
        .frame(height: 28)
        .accessibilityElement().accessibilityLabel("Position").accessibilityValue("\(at) of \(of)")
        .accessibilityAdjustableAction { d in
            guard durationMs > 0 else { return }
            let step: Int64 = 15_000
            onSeek(min(max(positionMs + (d == .increment ? step : -step), 0), durationMs))
        }
    }
    // The two times are the same width at any digit, so the line does not shift as they tick.
    private func time(_ t: String) -> some View { Text(t).tide(.time).foregroundStyle(Tide.textMuted).lineLimit(1).fixedSize() }
}
