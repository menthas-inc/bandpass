import CoreGraphics
import SwiftUI

/// A glyph of the Tide set, drawn from vector data in a 24 box and tinted by `foregroundStyle`. The data is generated (Scripts/icons.mjs).
public struct TideIcon: View {
    /// One drawn element of an icon: a path, and how it is filled and stroked, as in its SVG.
    struct Part: Sendable {
        enum Cap: Sendable { case butt, round, square }
        enum Join: Sendable { case miter, round, bevel }
        let d: String, fill: Bool, stroke: Bool, width: CGFloat, cap: Cap, join: Join
        nonisolated init(_ d: String, fill: Bool, stroke: Bool, width: Double, cap: Cap, join: Join) { self.d = d; self.fill = fill; self.stroke = stroke; self.width = width; self.cap = cap; self.join = join }
        var style: StrokeStyle { StrokeStyle(lineWidth: width, lineCap: cap == .round ? .round : cap == .square ? .square : .butt, lineJoin: join == .round ? .round : join == .bevel ? .bevel : .miter) }
    }

    public let name: Name, size: CGFloat
    public init(_ name: Name, size: CGFloat = 24) { self.name = name; self.size = size }

    /// Parsed once, in the 24 box.
    private static let paths: [Name: [(Part, Path)]] = Dictionary(uniqueKeysWithValues: Name.allCases.map { n in (n, (data[n] ?? []).map { ($0, Path(SVGPath.parse($0.d))) }) })

    public var body: some View {
        let k = size / 24
        Canvas { ctx, _ in
            for (part, path) in Self.paths[name] ?? [] {
                let p = path.applying(CGAffineTransform(scaleX: k, y: k))
                if part.fill { ctx.fill(p, with: .foreground) }
                if part.stroke { var s = part.style; s.lineWidth *= k; ctx.stroke(p, with: .foreground, style: s) }
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true) // the control that holds an icon is what is labelled
    }

    private static var rendered: [String: Image] = [:]
    /// A template `Image` of the glyph, for places that take an Image (a tab bar item): rendered once per name and size, tinted by the system.
    public static func image(_ name: Name, size: CGFloat = 24) -> Image {
        let key = "\(name.rawValue)/\(size)"
        if let hit = rendered[key] { return hit }
        let r = ImageRenderer(content: TideIcon(name, size: size).foregroundStyle(.black))
        r.scale = 3
        let image = r.cgImage.map { Image($0, scale: 3, label: Text("")).renderingMode(.template) } ?? Image(systemName: "questionmark")
        rendered[key] = image
        return image
    }
}
