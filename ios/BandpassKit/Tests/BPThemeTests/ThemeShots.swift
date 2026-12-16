import CoreGraphics
import Foundation
import ImageIO
import SwiftUI
import Testing
import UniformTypeIdentifiers
@testable import BPTheme

/// Writes PNGs of the background, covers and controls when THEME_SHOTS names a folder (or is "1": the scratchpad's theme-shots). Nothing else asserts here but that they render.
@MainActor
enum Shots {
    static var folder: URL? {
        guard let v = ProcessInfo.processInfo.environment["THEME_SHOTS"], !v.isEmpty else { return nil }
        return URL(fileURLWithPath: v == "1" ? "/private/tmp/claude-501/s/699164004194/scratchpad/theme-shots" : v)
    }
    @discardableResult
    static func write<V: View>(_ name: String, _ view: V, size: CGSize, scale: CGFloat = 2) -> Bool {
        guard let folder else { return true }
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let r = ImageRenderer(content: view.frame(width: size.width, height: size.height).environment(\.colorScheme, .dark))
        r.scale = scale
        guard let img = r.cgImage, let dest = CGImageDestinationCreateWithURL(folder.appendingPathComponent(name + ".png") as CFURL, UTType.png.identifier as CFString, 1, nil) else { return false }
        CGImageDestinationAddImage(dest, img, nil)
        return CGImageDestinationFinalize(dest)
    }
}

@MainActor
struct ThemeShots {
    @Test func theBackground() throws {
        let size = CGSize(width: 402, height: 874)
        let renderer = TideRenderer()
        renderer.setLines(Tide.mapLines, at: 0)
        for s in [0.0, 40.0] { _ = renderer.frame(size: size, layout: .main, seconds: s) } // let the bodies move a little
        let main = try #require(renderer.frame(size: size, layout: .main, seconds: 40.1))
        #expect(Shots.write("background-main", TideBackgroundImage(frame: main), size: size))
        let p = TideRenderer()
        _ = p.frame(size: size, layout: .player, seconds: 0)
        #expect(Shots.write("background-player", TideBackgroundImage(frame: try #require(p.frame(size: size, layout: .player, seconds: 40))), size: size))
        // A cover's colours.
        let c = TideRenderer()
        c.setLines(CoverLines.lines(pixels: Array(repeating: 0xFFE07A2E, count: 600) + Array(repeating: 0xFF101010, count: 200)), at: -10)
        _ = c.frame(size: size, layout: .main, seconds: 0)
        #expect(Shots.write("background-orange", TideBackgroundImage(frame: try #require(c.frame(size: size, layout: .main, seconds: 40))), size: size))
    }

    @Test func theCoversAndControls() throws {
        // Drawn ahead, as the view's own task would off the main thread, so the renderer finds them.
        for (id, kind, sub, hue) in [(41, "Techno & electro", "Dub techno", 270.0), (7, "Ambient", "Drone", 222.0), (12, "House", "Deep house", 35.0), (133, "Jazz & soul", "UK & new jazz", 60.0)] as [(Int64, String, String, Double)] {
            _ = RadioCoverCache.shared.image("\(id)/\(kind)/\(sub)", px: RadioCoverCache.tilePx, art: RadioCoverArt(id: id, kind: kind, sub: sub, hue: hue))
        }
        #expect(Shots.write("radio-covers", CoverGallery(), size: CGSize(width: 12 + 4 * 162, height: 174), scale: 3))
        #expect(Shots.write("controls", TideGallery().tideTheme(), size: CGSize(width: 402, height: 1000)))
        let single = RadioCoverArt(id: 41, kind: "Techno & electro", sub: "Dub techno", hue: 270)
        if let folder = Shots.folder, let img = single.image(px: 600), let d = CGImageDestinationCreateWithURL(folder.appendingPathComponent("radio41-600.png") as CFURL, UTType.png.identifier as CFString, 1, nil) {
            CGImageDestinationAddImage(d, img, nil); CGImageDestinationFinalize(d)
        }
    }
}
