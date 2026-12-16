import SwiftUI

/// Every Tide control on the graphite ground, for the canvas and for the gallery test's PNGs. Not used by the app.
struct TideGallery: View {
    @State private var seg = 1
    @State private var on = true
    @State private var off = false
    @State private var position = 134.0
    static let hues: [String: Double] = ["Techno & electro": 270, "Ambient": 222, "House": 35, "Jazz & soul": 60]

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Controls").tide(.screenTitle)
            HStack(spacing: 0) {
                ForEach([TideIcon.Name.heart, .play, .previous, .next, .queue, .more, .moreLike, .share], id: \.self) { IconButton($0, label: $0.rawValue) {} }
            }
            HStack(spacing: 0) {
                ForEach([TideIcon.Name.search, .sort, .filters, .gear, .home, .feed, .collection, .person], id: \.self) { IconButton($0, label: $0.rawValue) {} }
            }
            HStack(spacing: 6) {
                HeartButton(.off, itemName: "Low Tide") {}
                HeartButton(.on, itemName: "Low Tide") {}
                HeartButton(.pending(on: true), itemName: "Low Tide") {}
                PlayButton(title: "Low Tide", playing: false) {}
                PlayButton(title: "Low Tide", playing: true) {}
                PlayButton(title: "Low Tide", playing: false, starting: true) {}
                PlayButton(title: "Low Tide", playing: false, enabled: false) {}
            }
            HStack(spacing: 10) {
                HeardMark(title: "Low Tide", heard: true) {}
                HeardMark(title: "Glass Orchard", heard: false) {}
                Wave(playing: false)
            }
            HStack(spacing: 10) {
                GlassButton(.back, label: "Back") {}
                GlassButton(.refresh, label: "Refresh") {}
                GlassPair { GlassButton(.search, label: "Search") {}; GlassButton(.filters, label: "Filters") {} }
            }
            HStack(spacing: 10) {
                SortPill("Newest first") {}
                SortPill("Oldest", reversed: true) {}
            }
            HStack(spacing: 8) { Chip("Unheard only", count: 47, isOn: true) {}; Chip("New releases", count: 1280, isOn: false) {} }
            SegmentedControl(["24h", "7d", "30d", "All"], selection: $seg)
            SectionHead("Dance", count: "702") {}.padding(.horizontal, -20)
            TideGroup {
                TideCell("History", icon: .headphones) { Text("3,204").tide(.time).foregroundStyle(Tide.textMuted) }
                SwitchRow("Unheard only", count: 47, isOn: $on)
                SwitchRow("Not in my collection", count: 291, isOn: $off, divider: false)
            }.padding(.horizontal, -20)
            HStack(spacing: 12) { AvatarStack([nil, nil, nil]); Text("Album, 16 supporters").tide(.caption).foregroundStyle(Tide.textMuted); Wave(playing: true) }
            WavyScrubber(position: position, duration: 351, playing: true) { position = $0 }
            ProgressLine("Reading 120 of 312", fraction: 0.38) {}.padding(.horizontal, -20)
            Text("Low Tide Signals").tide(.rowTitle).foregroundStyle(Tide.accent).padding(10).frame(maxWidth: .infinity, alignment: .leading).playingRow(true)
            PlaceholderText("Nothing here yet.", action: "Clear filters") {}
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .background(Tide.mapBase)
        .foregroundStyle(Tide.text)
    }
}

/// Radio covers at row size on the ground, four of them.
struct CoverGallery: View {
    var body: some View {
        HStack(spacing: 12) {
            RadioCover(id: 41, kind: "Techno & electro", sub: "Dub techno", hue: 270, size: 150, corner: 20, large: true)
            RadioCover(id: 7, kind: "Ambient", sub: "Drone", hue: 222, size: 150, corner: 20, large: true)
            RadioCover(id: 12, kind: "House", sub: "Deep house", hue: 35, size: 150, corner: 20, large: true)
            RadioCover(id: 133, kind: "Jazz & soul", sub: "UK & new jazz", hue: 60, size: 150, corner: 20, large: true)
        }
        .padding(12).background(Tide.mapBase)
    }
}

#Preview("Controls") { TideGallery().tideTheme() }
#Preview("Covers") { CoverGallery() }
#Preview("Background") { TideBackground().tideTheme() }
