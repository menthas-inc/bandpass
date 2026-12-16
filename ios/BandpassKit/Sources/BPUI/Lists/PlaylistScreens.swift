import BPLogic
import BPModel
import BPTheme
import SwiftUI

extension Lists {
    /// What a drag reports as a move of one row to a place in the list (`onMove`'s destination counts the gap before the row).
    static func moveTarget(from i: Int, to d: Int) -> Int { d > i ? d - 1 : d }
    /// The three on the player after `i` moved to `to`; nil when nothing moves.
    static func moved<T>(_ a: [T], _ i: Int, _ to: Int) -> [T]? {
        guard i != to, a.indices.contains(i), a.indices.contains(to) else { return nil }
        var b = a; b.insert(b.remove(at: i), at: to); return b
    }
}

/// "New playlist", named inline (PLS-02): the plus, the field, Create, which stays off until there is a name.
struct NewPlaylistField: View {
    let onCreate: (String) -> Void
    @State private var name = ""
    @FocusState private var focused: Bool
    private func create() { if let n = Lists.cleanName(name) { onCreate(n); name = "" } }
    var body: some View {
        let ready = Lists.cleanName(name) != nil
        HStack(spacing: 12) {
            TideIcon(.plus, size: 20).foregroundStyle(Tide.textMuted)
            TextField("New playlist", text: $name).tide(.body).submitLabel(.done).onSubmit(create).focused($focused)
                .onChange(of: name) { if $1.count > Lists.nameMax { name = String($1.prefix(Lists.nameMax)) } }
                .accessibilityLabel("New playlist name").frame(minHeight: Tide.Size.minTouch)
            Button(action: create) { Text("Create").tide(.body).foregroundStyle(ready ? Tide.accent : Tide.textDisabled).frame(minWidth: Tide.Size.minTouch, minHeight: Tide.Size.minTouch).contentShape(Rectangle()) }
                .buttonStyle(ListPress()).disabled(!ready)
        }
        .padding(.leading, 18).padding(.trailing, 14).background(Tide.surface1, in: Capsule()).contentShape(Capsule()).onTapGesture { focused = true }
        .padding(.horizontal, Lists.pad)
    }
}

/// Rename and Delete, by their dialogs (PLS-08, PLS-09), for a playlist `name`; the rename starts from it.
private struct PlaylistDialogs: ViewModifier {
    @Binding var renaming: Bool
    @Binding var deleting: Bool
    let name: String, onRename: (String) -> Void, onDelete: () -> Void
    @State private var draft = ""
    func body(content: Content) -> some View {
        content
            .alert("Rename playlist", isPresented: $renaming) {
                TextField("Playlist name", text: $draft).accessibilityLabel("Playlist name")
                    .onChange(of: draft) { if $1.count > Lists.nameMax { draft = String($1.prefix(Lists.nameMax)) } }
                Button("Rename") { if let n = Lists.cleanName(draft) { onRename(n) } }.disabled(Lists.cleanName(draft) == nil)
                Button("Cancel", role: .cancel) {}
            }
            .confirmationDialog("Delete \(name)?", isPresented: $deleting, titleVisibility: .visible) {
                Button("Delete", role: .destructive, action: onDelete)
                Button("Cancel", role: .cancel) {}
            } message: { Text("Its tracks stay on Bandcamp; only this list goes.") }
            .onChange(of: renaming) { if $1 { draft = name } }
    }
}

private extension View {
    func playlistDialogs(renaming: Binding<Bool>, deleting: Binding<Bool>, name: String, onRename: @escaping (String) -> Void, onDelete: @escaping () -> Void) -> some View {
        modifier(PlaylistDialogs(renaming: renaming, deleting: deleting, name: name, onRename: onRename, onDelete: onDelete))
    }
}

/// My collection, Playlists (PLS): a tab's fourth page, so the title is the tab's and `header` its segmented control. The first three are the player's: reorder them by the handle.
public struct PlaylistsScreen: View {
    let all: [PlaylistSummary]
    let onCreate: (String) -> Void, onOpen: (PlaylistSummary) -> Void, onRename: (PlaylistSummary, String) -> Void, onDelete: (PlaylistSummary) -> Void, onPin: ([String]) -> Void
    let header: AnyView?
    @State private var target: PlaylistSummary?
    @State private var renaming = false
    @State private var deleting = false
    @Environment(\.dynamicTypeSize) private var type

    public init(all: [PlaylistSummary], onCreate: @escaping (String) -> Void, onOpen: @escaping (PlaylistSummary) -> Void, onRename: @escaping (PlaylistSummary, String) -> Void,
                onDelete: @escaping (PlaylistSummary) -> Void, onPin: @escaping ([String]) -> Void, header: AnyView? = nil) {
        self.all = all; self.onCreate = onCreate; self.onOpen = onOpen; self.onRename = onRename; self.onDelete = onDelete; self.onPin = onPin; self.header = header
    }

    public var body: some View {
        let top = Array(all.prefix(3)), rest = Array(all.dropFirst(3))
        List {
            VStack(alignment: .leading, spacing: 0) {
                if let header { header.padding(.horizontal, Lists.pad) }
                NewPlaylistField(onCreate: onCreate).padding(.top, 12)
                if all.isEmpty { PlaceholderText("No playlists yet. Name one above, or add a track from the player or an album.") }
            }
            .tideRow()
            if !top.isEmpty {
                SheetHead("On the player and in the car").tideRow()
                Section {
                    ForEach(Array(top.enumerated()), id: \.element.id) { i, p in
                        row(p, handle: (name: p.name, i: i, last: top.count - 1), onPut: nil)
                            .deleteDisabled(true)
                    }
                    .onMove { s, d in if let i = s.first, let b = Lists.moved(top, i, Lists.moveTarget(from: i, to: d)) { onPin(b.map(\.id)) } }
                }
            }
            if !rest.isEmpty {
                SheetHead("All playlists").tideRow()
                ForEach(rest, id: \.id) { p in row(p, handle: nil, onPut: { onPin(top.prefix(2).map(\.id) + [p.id]) }) }
            }
        }
        .listStyle(.plain).scrollContentBackground(.hidden)
        .activeEdit()
        .navigationTitle(Lists.collectionTitle).largeBar()
        .playlistDialogs(renaming: $renaming, deleting: $deleting, name: target?.name ?? "", onRename: { n in if let t = target { onRename(t, n) } }, onDelete: { if let t = target { onDelete(t) } })
        .screenBackground()
    }

    private func row(_ p: PlaylistSummary, handle: (name: String, i: Int, last: Int)?, onPut: (() -> Void)?) -> some View {
        Button { onOpen(p) } label: {
            VStack(alignment: .leading, spacing: 0) {
                Text(p.name).tide(.rowTitle).lineLimit(type.isAccessibilitySize ? 3 : 1)
                Text(Lists.tracks(p.count)).tide(.caption).foregroundStyle(Tide.textMuted)
            }
            .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, Lists.pad).padding(.vertical, 8).frame(minHeight: Tide.Size.row).contentShape(Rectangle())
        }
        .buttonStyle(ListPress())
        .contextMenu {
            Button("Rename") { target = p; renaming = true }
            if let onPut { Button("Put on the player", action: onPut) }
            Button("Delete", role: .destructive) { target = p; deleting = true }
        }
        .accessibilityAction(named: "Rename") { target = p; renaming = true }
        .accessibilityAction(named: "Delete") { target = p; deleting = true }
        .modifier(NamedAction(name: "Put on the player", run: onPut))
        .modifier(MoveActions(handle: handle) { to in if let i = handle?.i, let b = Lists.moved(Array(all.prefix(3)), i, to) { onPin(b.map(\.id)) } })
        .tideRow()
    }
}

private struct NamedAction: ViewModifier {
    let name: String, run: (() -> Void)?
    func body(content: Content) -> some View { if let run { content.accessibilityAction(named: name, run) } else { content } }
}

/// Move up and Move down, by name, for what a drag does (PLS-06, PL-04).
private struct MoveActions: ViewModifier {
    let handle: (name: String, i: Int, last: Int)?, move: (Int) -> Void
    func body(content: Content) -> some View {
        if let h = handle {
            content
                .accessibilityHint("Reorder \(h.name)")
                .accessibilityAction(named: "Move up") { if h.i > 0 { move(h.i - 1) } }
                .accessibilityAction(named: "Move down") { if h.i < h.last { move(h.i + 1) } }
        } else { content }
    }
}

/// One playlist (PL): the name, its tracks as rows to reorder and take out, and Play. `name` nil is a playlist that is gone, `loading` a page still opening.
public struct PlaylistScreen: View {
    let name: String?, tracks: [PlaylistTrack]
    let playingTrack: Int64?, starting: String?
    let onPlay: (Int) -> Void, onMove: (Int, Int) -> Void, onRemove: (PlaylistTrack) -> Void, onRename: (String) -> Void, onDelete: () -> Void
    let loading: Bool
    /// Track id to why it cannot play: dimmed and captioned, never queued.
    let unplayable: [Int64: String]
    let onArtist: (PlaylistTrack) -> Void
    let onLike: ((PlaylistTrack) -> Void)?
    @State private var renaming = false
    @State private var deleting = false
    @Environment(\.sounding) private var sounding
    @Environment(\.dynamicTypeSize) private var type

    public init(name: String?, tracks: [PlaylistTrack], playingTrack: Int64?, starting: String?, onPlay: @escaping (Int) -> Void, onMove: @escaping (Int, Int) -> Void,
                onRemove: @escaping (PlaylistTrack) -> Void, onRename: @escaping (String) -> Void, onDelete: @escaping () -> Void, loading: Bool = false,
                unplayable: [Int64: String] = [:], onArtist: @escaping (PlaylistTrack) -> Void = { _ in }, onLike: ((PlaylistTrack) -> Void)? = nil) {
        self.name = name; self.tracks = tracks; self.playingTrack = playingTrack; self.starting = starting; self.onPlay = onPlay; self.onMove = onMove; self.onRemove = onRemove
        self.onRename = onRename; self.onDelete = onDelete; self.loading = loading; self.unplayable = unplayable; self.onArtist = onArtist; self.onLike = onLike
    }

    public var body: some View {
        List {
            if loading { PlaceholderText("Opening…").tideRow() }
            else if let name {
                VStack(alignment: .leading, spacing: 0) {
                    PageHeading(text: name)
                    Text(Lists.tracks(tracks.count)).tide(.secondary).foregroundStyle(Tide.textMuted).padding(.horizontal, Lists.pad)
                    if tracks.isEmpty { PlaceholderText("Nothing in this playlist yet. Add tracks from the player or an album.") }
                    else { PlayPill(title: "Play", action: { onPlay(0) }, full: true).padding(.horizontal, Lists.pad).padding(.vertical, 16) }
                }
                .tideRow()
                ForEach(Array(tracks.enumerated()), id: \.element.trackId) { i, t in row(i, t, name) }
                    .onMove { s, d in if let i = s.first { let to = Lists.moveTarget(from: i, to: d); if to != i { onMove(i, to) } } }
            } else { PlaceholderText("This playlist is gone").tideRow() }
        }
        .listStyle(.plain).scrollContentBackground(.hidden)
        .activeEdit()
        .inlineBar()
        .toolbar {
            if name != nil {
                ToolbarItem(placement: .barTrailing) {
                    Menu {
                        Button("Rename") { renaming = true }
                        Button("Delete", role: .destructive) { deleting = true }
                    } label: { TideIcon(.more, size: 22) }.accessibilityLabel("Playlist options")
                }
            }
        }
        .playlistDialogs(renaming: $renaming, deleting: $deleting, name: name ?? "", onRename: onRename, onDelete: onDelete)
        .screenBackground()
    }

    private func row(_ i: Int, _ t: PlaylistTrack, _ name: String) -> some View {
        let playing = playingTrack == t.trackId, why = unplayable[t.trackId]
        return HStack(spacing: 0) {
            Button { if why == nil { onPlay(i) } } label: {
                HStack(spacing: 12) {
                    ArtTile(artId: t.artId, size: 44, radius: Tide.Radius.artSmall)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(t.title).tide(.rowTitle).lineLimit(type.isAccessibilitySize ? 3 : 1).foregroundStyle(playing ? Tide.accent : why != nil ? Tide.textDisabled : Tide.text)
                        if let why { Text(why).tide(.caption).foregroundStyle(Tide.textMuted).lineLimit(1) }
                        else { Text(t.artist).tide(.caption).foregroundStyle(Tide.textMuted).lineLimit(1) }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    if starting == "t\(t.trackId)" { Text("…").tide(.time).foregroundStyle(Tide.accent).accessibilityLabel("Starting") }
                }
                .padding(.vertical, 6).frame(minHeight: Tide.Size.row).contentShape(Rectangle())
            }
            .buttonStyle(ListPress()).disabled(why != nil).accessibilityValue(why ?? (playing && sounding ? "Playing" : ""))
            IconButton(.close, label: "Remove \(t.title) from \(name)") { onRemove(t) }
        }
        .padding(.leading, Lists.pad).padding(.trailing, 4)
        .playingRow(playing)
        .likeable(t.title, onLike: onLike.map { f in { f(t) } })
        .accessibilityAction(named: "Move up") { if i > 0 { onMove(i, i - 1) } }
        .accessibilityAction(named: "Move down") { if i < tracks.count - 1 { onMove(i, i + 1) } }
        .contextMenu {
            if let why { Text(why) }
            Button { onArtist(t) } label: { Text("Open \(t.artist)") }
        }
        .tideRow()
    }
}

/// The add sheet's half (ADDSHEET): New playlist, then the playlists by the last add with a divider after the third. It stays open, so a track can go into several.
/// `note` is the sheet's own snackbar ("Added to X" with Undo), shown inside it.
public struct AddToPlaylistSheet: View {
    let what: String, all: [PlaylistSummary], holding: [String: Int], needed: Int
    let onToggle: (PlaylistSummary) -> Void, onCreate: (String) -> Void
    @Binding var note: TideNote?

    public init(what: String, all: [PlaylistSummary], holding: [String: Int], needed: Int, onToggle: @escaping (PlaylistSummary) -> Void, onCreate: @escaping (String) -> Void, note: Binding<TideNote?>) {
        self.what = what; self.all = all; self.holding = holding; self.needed = needed; self.onToggle = onToggle; self.onCreate = onCreate; self._note = note
    }

    public var body: some View {
        NavigationStack {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    NewPlaylistField(onCreate: onCreate).padding(.top, 8).padding(.bottom, 8)
                    group(Array(all.prefix(3)))
                    if all.count > 3 { group(Array(all.dropFirst(3))).padding(.top, 12) }
                }
            }
            .navigationTitle("Add to playlist").navigationSubtitle(what).inlineBar()
            .toolbar { ToolbarItem(placement: .barTrailing) { Button(role: .close) { dismiss() }.tint(Tide.text) } }
            .tideNote($note)
        }
        .presentationDetents([.medium, .large]).presentationDragIndicator(.visible).presentationBackground(Tide.sheetFlat)
    }

    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var type

    private func group(_ rows: [PlaylistSummary]) -> some View {
        TideGroup {
            ForEach(Array(rows.enumerated()), id: \.element.id) { i, p in
                let n = holding[p.id] ?? 0, holds = needed > 0 && n >= needed, partly = (1..<max(needed, 1)).contains(n)
                Button { onToggle(p) } label: {
                    HStack {
                        VStack(alignment: .leading, spacing: 0) {
                            Text(p.name).tide(.rowTitle).foregroundStyle(holds ? Tide.accent : Tide.text).lineLimit(type.isAccessibilitySize ? 3 : 1)
                            Text(partly ? "\(Lists.tracks(p.count)) · \(n) of \(needed) already in it" : Lists.tracks(p.count)).tide(.caption).foregroundStyle(Tide.textMuted)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        TideIcon(holds ? .check : .plus, size: 22).foregroundStyle(holds ? Tide.accent : Tide.textMuted)
                    }
                    .padding(.horizontal, 16).padding(.vertical, 8).frame(minHeight: Tide.Size.row).contentShape(Rectangle())
                }
                .buttonStyle(ListPress()).accessibilityAddTraits(.isToggle)
                .accessibilityValue(holds ? "In this playlist" : partly ? "\(n) of \(needed) in this playlist" : "Not in this playlist")
                .overlay(alignment: .bottom) { if i < rows.count - 1 { Rectangle().fill(Tide.outline).frame(height: 0.5).padding(.leading, 16) } }
            }
        }
    }
}
