import BPModel
import BPTheme
import BPUI
import SwiftUI

/// Add to playlist: a new one by name, or a press on each that should have it. The phone's sheet has a navigation bar, which the Mac draws in its own greys.
struct AddList: View {
    let adding: AppModel.Adding
    @Bindable private var app = AppModel.shared
    @State private var holding: [String: Int] = [:]
    @State private var name = ""
    @FocusState private var naming: Bool
    @Environment(\.dismiss) private var dismiss
    init(adding: AppModel.Adding) { self.adding = adding }

    var body: some View {
        let lists = app.g.playlists, refs = adding.refs, new = Lists.cleanName(name)
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 3) {
                    Text("Add to playlist").mac(.title).foregroundStyle(Tide.text).accessibilityAddTraits(.isHeader)
                    Text(adding.what).mac(.small).foregroundStyle(Tide.textMuted).lineLimit(1)
                }
                Spacer(minLength: 12)
                MacButton("Done") { dismiss() }.keyboardShortcut(.cancelAction)
            }
            HStack(spacing: 8) {
                TextField("New playlist", text: $name, prompt: Text("New playlist").foregroundStyle(Tide.textMuted))
                    .textFieldStyle(.plain).mac(.body).foregroundStyle(Tide.text).focused($naming).onSubmit { create(new) }
                    .padding(.horizontal, 10).frame(height: 34).background(Tide.surface2, in: RoundedRectangle(cornerRadius: 9, style: .continuous))
                    .overlay { if naming { RoundedRectangle(cornerRadius: 9, style: .continuous).strokeBorder(Tide.accent, lineWidth: 2) } }
                MacButton("Create", main: true) { create(new) }.disabled(new == nil)
            }
            ScrollView {
                LazyVStack(spacing: 2) {
                    ForEach(app.playlists ?? [], id: \.id) { p in Row(p: p, has: holding[p.id] ?? 0, of: refs.count) { app.toggle(p, refs) } }
                }
            }
        }
        .padding(20).frame(width: 420, height: 520).background(Flat.side)
        .tideNote($app.note, inset: 12)
        .task { for await h in await lists.holding(refs.map(\.trackId)) { holding = h } }
    }
    private func create(_ n: String?) { if let n { app.createPlaylist(n, adding.refs); name = "" } }

    private struct Row: View {
        let p: PlaylistSummary, has: Int, of: Int, press: () -> Void
        @State private var hover = false
        var body: some View {
            let all = of > 0 && has >= of, some = has > 0 && !all
            Button(action: press) {
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(p.name).mac(.body).foregroundStyle(all ? Tide.accent : Tide.text).lineLimit(1)
                        Text(some ? "\(Lists.tracks(p.count)) · \(has) of \(of) already in it" : Lists.tracks(p.count)).mac(.small).foregroundStyle(Tide.textMuted)
                    }
                    Spacer(minLength: 8)
                    TideIcon(all ? .check : .plus, size: 18).foregroundStyle(all ? Tide.accent : Tide.textMuted)
                }
                .padding(.horizontal, 10).frame(minHeight: 46).contentShape(Rectangle())
                .background(hover ? Tide.surface1 : .clear, in: RoundedRectangle(cornerRadius: 9, style: .continuous))
            }
            .buttonStyle(.plain).pressable().onHover { hover = $0 }.accessibilityAddTraits(.isToggle)
            .accessibilityValue(all ? "In this playlist" : some ? "\(has) of \(of) in this playlist" : "Not in this playlist")
        }
    }
}
