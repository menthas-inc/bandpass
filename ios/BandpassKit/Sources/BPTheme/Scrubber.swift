import SwiftUI

extension Tide {
    /// A time as the player shows it: m:ss, h:mm:ss from an hour.
    public static func clock(_ seconds: Double) -> String {
        let s = Int(max(seconds, 0).rounded(.down))
        return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) : String(format: "%d:%02d", s / 60, s % 60)
    }
}

/// A sine wave from x = 0 to its end, its height a shape's own animatable, so it settles to a line smoothly.
nonisolated struct WaveLine: Shape {
    var amplitude: CGFloat, phase: CGFloat, length: CGFloat
    nonisolated static let wavelength: CGFloat = 20
    var animatableData: CGFloat { get { amplitude } set { amplitude = newValue } }
    func path(in rect: CGRect) -> Path {
        var p = Path()
        let end = max(length, 0), mid = rect.midY
        p.move(to: CGPoint(x: rect.minX, y: mid + amplitude * sin(phase)))
        var x: CGFloat = 0
        while x < end { x = min(x + 2, end); p.addLine(to: CGPoint(x: rect.minX + x, y: mid + amplitude * sin(phase + x / Self.wavelength * 2 * .pi))) }
        return p
    }
}

/// The Mac's wave from what sounds: one sine a band of frequencies, the low ones long and the high ones short, each as tall as its band is loud.
nonisolated struct SoundLine: Shape {
    var levels: [Float], phase: CGFloat, length: CGFloat
    func path(in rect: CGRect) -> Path {
        var p = Path()
        let end = max(length, 0), mid = rect.midY, half = rect.height / 2 - 2, n = max(levels.count, 1)
        func y(_ x: CGFloat) -> CGFloat {
            var v: CGFloat = 0
            // Whole turns of the phase a second, so the wave does not jump when the second turns over.
            for (k, l) in levels.enumerated() { let wave = 90 / CGFloat(k + 1) - 2; v += 3.6 * CGFloat(pow(l, 1.5)) * sin(phase * CGFloat(1 + k % 3) + x / max(wave, 6) * 2 * .pi) }
            return mid + min(max(v * 8 / CGFloat(n), -half), half)
        }
        p.move(to: CGPoint(x: rect.minX, y: y(0)))
        var x: CGFloat = 0
        while x < end { x = min(x + 1.5, end); p.addLine(to: CGPoint(x: rect.minX + x, y: y(x))) }
        return p
    }
}

/// The player's wavy scrubber: the played part is an accent wave that flattens to a line when paused, the rest a quiet line, with the two times under it
/// (the design's "2:14 ... 5:51"). Drag anywhere along it to seek; VoiceOver adjusts it by `step` seconds.
public struct WavyScrubber: View {
    let position: Double, duration: Double, playing: Bool, step: Double, inline: Bool, onSeek: (Double) -> Void
    /// The Mac's: levels of what sounds, read each frame; nil draws the sine.
    let sound: (() -> [Float])?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var dragging: Double?

    /// `inline`: the Mac's bar, the two times beside the wave in 28 points instead of under it.
    public init(position: Double, duration: Double, playing: Bool, step: Double = 10, inline: Bool = false, sound: (() -> [Float])? = nil, onSeek: @escaping (Double) -> Void) {
        self.position = position; self.duration = duration; self.playing = playing; self.step = step; self.inline = inline; self.sound = sound; self.onSeek = onSeek
    }
    private var shown: Double { dragging ?? position }
    private var fraction: Double { duration > 0 ? min(max(shown / duration, 0), 1) : 0 }

    public var body: some View {
        let layout = inline ? AnyLayout(HStackLayout(spacing: 10)) : AnyLayout(VStackLayout(spacing: 2))
        layout {
            if inline { Text(Tide.clock(shown)).tide(.time).foregroundStyle(Tide.textMuted) }
            GeometryReader { geo in
                let inset: CGFloat = 4, width = geo.size.width - 2 * inset, x = width * fraction
                TimelineView(.animation(paused: !playing || reduceMotion)) { ctx in
                    let phase = reduceMotion ? 0 : CGFloat(ctx.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1)) * -2 * .pi
                    ZStack(alignment: .leading) {
                        Capsule().fill(Tide.surfaceSelected).frame(width: max(width - x, 0), height: 4).offset(x: inset + x)
                        if let sound, playing, dragging == nil, !reduceMotion {
                            SoundLine(levels: sound(), phase: phase, length: x)
                                .stroke(Tide.accent, style: StrokeStyle(lineWidth: 3, lineCap: .round, lineJoin: .round))
                                .frame(width: width, height: 26).offset(x: inset)
                        } else {
                            WaveLine(amplitude: playing || dragging != nil ? 4 : 0, phase: phase, length: x)
                                .stroke(Tide.accent, style: StrokeStyle(lineWidth: 4, lineCap: .round, lineJoin: .round))
                                .frame(width: width, height: 24).offset(x: inset)
                                .animation(reduceMotion ? nil : .smooth(duration: 0.4), value: playing)
                        }
                        Capsule().fill(Tide.accent).frame(width: 4, height: dragging == nil ? 16 : 22).offset(x: inset + x - 2)
                            .animation(.spring(duration: 0.25), value: dragging == nil)
                    }
                    .frame(height: geo.size.height)
                }
                .contentShape(Rectangle())
                .gesture(DragGesture(minimumDistance: 0).onChanged { v in dragging = Double(min(max((v.location.x - inset) / width, 0), 1)) * duration }
                    .onEnded { v in let t = Double(min(max((v.location.x - inset) / width, 0), 1)) * duration; dragging = nil; onSeek(t) })
            }
            .frame(height: inline ? 28 : Tide.Size.minTouch)
            if inline { Text(Tide.clock(duration)).tide(.time).foregroundStyle(Tide.textMuted) } else {
                HStack {
                    Text(Tide.clock(shown)).tide(.time).foregroundStyle(Tide.textMuted)
                    Spacer()
                    Text(Tide.clock(duration)).tide(.time).foregroundStyle(Tide.textMuted)
                }
                .accessibilityHidden(true)
            }
        }
        .sensoryFeedback(.selection, trigger: dragging == nil)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Position")
        .accessibilityValue("\(Tide.clock(shown)) of \(Tide.clock(duration))")
        .accessibilityAdjustableAction { dir in
            switch dir {
            case .increment: onSeek(min(position + step, duration))
            case .decrement: onSeek(max(position - step, 0))
            @unknown default: break
            }
        }
    }
}
