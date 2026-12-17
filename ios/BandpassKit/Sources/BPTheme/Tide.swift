import CoreText
import SwiftUI

/// A colour as the map and the covers work with it: sRGB, 0...1. Pure values, so they cross threads.
public struct TideRGB: Equatable, Sendable {
    public var r: Float, g: Float, b: Float
    public nonisolated init(_ r: Float, _ g: Float, _ b: Float) { self.r = r; self.g = g; self.b = b }
    public nonisolated init(hex: UInt32) { self.init(Float(hex >> 16 & 0xFF) / 255, Float(hex >> 8 & 0xFF) / 255, Float(hex & 0xFF) / 255) }
    public nonisolated var argb: UInt32 { func c(_ v: Float) -> UInt32 { UInt32((min(max(v, 0), 1) * 255).rounded()) }; return 0xFF00_0000 | c(r) << 16 | c(g) << 8 | c(b) }
    public var color: Color { Color(.sRGB, red: Double(r), green: Double(g), blue: Double(b), opacity: 1) }
}

/// Tide, transcribed from design/android/tide/tokens.json (TideTokensTest keeps them equal). Dark only.
public enum Tide {
    private static func hex(_ v: UInt32, _ a: Double = 1) -> Color { Color(.sRGB, red: Double(v >> 16 & 0xFF) / 255, green: Double(v >> 8 & 0xFF) / 255, blue: Double(v & 0xFF) / 255, opacity: a) }

    public static let baseTop = hex(0x070912), baseMid = hex(0x05060C), baseBottom = hex(0x040509)
    public static let baseAngle = 170.0
    /// The background map's ground and the three colour channels its contours are drawn in.
    public static let mapBase = hex(0x0A0B0D)
    public nonisolated static let mapBaseRGB = TideRGB(hex: 0x0A0B0D)
    public nonisolated static let mapLines = [TideRGB(hex: 0x697387), TideRGB(hex: 0x4B5569), TideRGB(hex: 0x7D8C9B)]
    public static let text = hex(0xD5D5DA), textMuted = hex(0x989BA4), textDisabled = hex(0x60636D)
    public static let accent = hex(0xF2B9A5), onAccent = hex(0x2A1714)
    public static let accentTint = hex(0xF2B9A5, 0.12)
    public static let surface1 = hex(0xD5D5DA, 0.05), surface2 = hex(0xD5D5DA, 0.08), surfaceSelected = hex(0xD5D5DA, 0.14), outline = hex(0xD5D5DA, 0.12)
    public static let sheetTop = hex(0x1B1E25), sheetBottom = hex(0x13151B), sheetFlat = hex(0x171920)
    public static let miniPlayer = hex(0x272A31)
    public static let scrim = hex(0x050812, 0.60)
    /// The playing row's wash, a step stronger than accentTint (Android Tide.playingRow).
    public static let playingRow = hex(0xF2B9A5, 0.20)
    /// The brand mark's ochre; the mark only, never a control.
    public static let mark = hex(0xEF9F27)
    /// The ink on a selected chip (the designs' #05060C).
    public static let ink = hex(0x05060C)
    /// What the map's lines are multiplied by, on top of Android's alphas (0.12 and 0.24). The person asked on 2026-12-15 for the map to be much
    /// fainter than Android's; chosen so a frame reads as the approved designs' map-main.svg (ThemeShots compares the two numerically).
    public nonisolated static let mapStrength: Float = 0.7

    /// Radii and sizes in points. `minTouch` is 44 (iOS), where Android's is 48.
    public enum Radius {
        public static let chip: CGFloat = 18, control: CGFloat = 20, pill: CGFloat = 28, row: CGFloat = 20, card: CGFloat = 26
        public static let artSmall: CGFloat = 14, artRow: CGFloat = 18, artGrid: CGFloat = 20, artAlbum: CGFloat = 24, sheet: CGFloat = 32
        public static let all: [String: CGFloat] = ["chip": chip, "control": control, "pill": pill, "row": row, "card": card, "artSmall": artSmall, "artRow": artRow, "artGrid": artGrid, "artAlbum": artAlbum, "sheet": sheet]
    }
    public enum Size {
        public static let minTouch: CGFloat = 44, play: CGFloat = 84, transportSide: CGFloat = 64, heartPlayer: CGFloat = 64, playlistButton: CGFloat = 56
        public static let row: CGFloat = 64, trackRow: CGFloat = 56, sheetRow: CGFloat = 48, chipVisual: CGFloat = 36, controlVisual: CGFloat = 40
        public static let segment: CGFloat = 44, search: CGFloat = 56, miniPlayer: CGFloat = 60, artRow: CGFloat = 76, artPlayer: CGFloat = 250, artAlbum: CGFloat = 140
        public static let screenPad: CGFloat = 20, playerPad: CGFloat = 24
        public static let all: [String: CGFloat] = ["minTouch": minTouch, "play": play, "transportSide": transportSide, "heartPlayer": heartPlayer, "playlistButton": playlistButton, "row": row, "trackRow": trackRow, "sheetRow": sheetRow, "chipVisual": chipVisual, "controlVisual": controlVisual, "segment": segment, "search": search, "miniPlayer": miniPlayer, "artRow": artRow, "artPlayer": artPlayer, "artAlbum": artAlbum, "screenPad": screenPad, "playerPad": playerPad]
    }

    /// Registers the two bundled faces with CoreText once; safe to call again. Called by every font lookup, so the app need not.
    public static func registerFonts() { _ = fontsRegistered }
    private static let fontsRegistered: Bool = {
        for name in ["bricolage_grotesque", "ibm_plex_mono"] {
            guard let url = Bundle.module.url(forResource: name, withExtension: "ttf") else { continue }
            CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
        }
        return true
    }()
}

/// The type scale (THEME-02). Weights 400 and 500 of the variable Bricolage, IBM Plex Mono for audio numbers; sizes scale with Dynamic Type.
public enum TideText: CaseIterable, Sendable {
    case screenTitle, playerTitle, playerLinks, sheetTitle, rowTitle, body, secondary, caption, chip, time, count

    public var size: CGFloat {
        switch self {
        case .screenTitle: 30; case .playerTitle: 28; case .playerLinks: 20; case .sheetTitle: 24; case .rowTitle: 17; case .body: 16
        case .secondary: 14; case .caption, .chip: 13; case .time: 12; case .count: 11
        }
    }
    public var weight: Int { switch self { case .screenTitle, .playerTitle, .sheetTitle: 500; default: 400 } }
    /// Line height as a multiple of the size, where the design gives one.
    public var lineHeight: Double? { switch self { case .screenTitle: 1.1; case .playerTitle: 1.15; default: nil } }
    public var numeric: Bool { self == .time || self == .count }
    var relativeTo: Font.TextStyle {
        switch self {
        case .screenTitle: .title; case .playerTitle: .title2; case .playerLinks: .title3; case .sheetTitle: .title2
        case .rowTitle, .body: .body; case .secondary: .subheadline; case .caption, .chip: .footnote; case .time: .caption; case .count: .caption2
        }
    }
    /// The named instances of the variable file (its PostScript names), which is how SwiftUI reaches weight 400 and 500.
    static func postScriptName(weight: Int) -> String { weight >= 500 ? "BricolageGrotesque-96ptExtraBold_Medium" : "BricolageGrotesque-96ptExtraBold_Regular" }

    public var font: Font {
        numeric ? Self.custom(size: size, mono: true, relativeTo: relativeTo) : Self.custom(size: size, weight: weight, relativeTo: relativeTo)
    }

    /// A size the scale does not list (a section head's 20), in the same faces and scaling the same way.
    static func custom(size: CGFloat, weight: Int = 400, mono: Bool = false, relativeTo: Font.TextStyle) -> Font {
        Tide.registerFonts()
        return .custom(mono ? "IBMPlexMono-Regular" : postScriptName(weight: weight), size: size, relativeTo: relativeTo)
    }
}

extension Font {
    /// The same faces at a size of the Mac's denser scale (039).
    public static func tide(_ size: CGFloat, weight: Int = 400, mono: Bool = false) -> Font { TideText.custom(size: size, weight: weight, mono: mono, relativeTo: .body) }
}

extension View {
    /// A text style: its face, size and line spacing. Colour is the caller's.
    public func tide(_ style: TideText) -> some View {
        font(style.font).lineSpacing(style.lineHeight.map { ($0 - 1.2) * style.size } ?? 0)
    }
    /// The app's root look: dark, accent tint, Tide's text colour and body face.
    public func tideTheme() -> some View {
        preferredColorScheme(.dark).tint(Tide.accent).foregroundStyle(Tide.text).font(TideText.body.font)
    }
}
