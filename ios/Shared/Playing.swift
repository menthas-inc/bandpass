import BPData
import BPHost
import BPLogic
import BPModel
import BPPlay
import BPUI
import Foundation
import Observation

/// The one player with its lock screen, its hearts and its car, and the person's play presses (Android's MainActivity play functions).
@MainActor @Observable final class Playing {
    static let shared = Playing()
    /// The device's own: the lock screen, the car, Siri and the audio session stay on it.
    let player: Player
    /// 038: this device among the fan's others.
    let link: RemoteLink
    /// Where a start goes: the other device while this one is its remote. Once that has gone quiet a start is this device's own, so none is lost to a silent player (AC-17).
    var out: any PlayerControls { if case .remote = link.role { link.remote } else { player } }
    /// What the screens draw, and what the controls and the queue's edits press: the other device's music while this is a remote or it has gone quiet (then only Play does anything).
    var shown: any PlayerControls { switch link.role { case .remote, .quiet: link.remote; case .none, .player: player } }
    let hearts: Hearts
    let library: LibrarySources
    let controls: CarControls
    let car: CarModel
    /// The release a press asked for, until sound starts or the start failed or was paused: its ring.
    private(set) var starting: String?
    /// A Play all reading its first release: the ring stays though nothing plays yet.
    private(set) var firstRead = false
    /// Hearts pressed and not yet answered, by item key.
    private(set) var pending: [String: Bool] = [:]

    /// 039 AC-4: the Mac plays in the tab that was pressed. Asked at the press, the answer turns the player to that tab's queue when the start happens; the phone has one queue.
    @ObservationIgnored var claim: () -> @MainActor () -> Void = { {} }
    /// Another tab's queue is the player's: there a press starts this tab's list, it does not resume the other's.
    @ObservationIgnored var elsewhere: () -> Bool = { false }

    /// A press on what plays pauses it, and carries it on only where it is this tab's.
    func carriesOn(_ key: String) -> Bool { ref?.releaseKey == key && (sounding || !elsewhere()) }

    @ObservationIgnored private var playGen = 0
    @ObservationIgnored private var playAllJob: Task<Void, Never>?
    @ObservationIgnored private let nowPlaying: NowPlayingCenter
    @ObservationIgnored private let g = Bandpass.shared

    private init() {
        let g = Bandpass.shared, lists = g.playlists
        let session = SystemAudioSession()
        player = g.makePlayer(session: session)
        session.observe(player)
        hearts = g.makeHearts()
        library = g.makeLibrary()
        nowPlaying = NowPlayingCenter(player: player, sink: SystemNowPlaying(), artwork: { try? await URLSession.shared.data(from: $0).0 })
        controls = CarControls(player: player, hearts: hearts, call: g.press, slots: { Self.slots(lists, $0.trackId) }, toggleSlot: { id, ref in _ = await lists.toggle(id, [ref]) })
        let (changes, feed) = AsyncStream<[PlaylistSummary]>.makeStream()
        Task { for await l in await lists.all() { feed.yield(l) } }
        car = CarModel(sources: library, player: player, lapsed: { Session.shared.current == .lapsed }, playlists: changes)
        link = RemoteLink(player: player)
        link.say = { AppModel.shared.say($0) }
        player.onChange { [weak self] in self?.settle() }
        watchLink()
    }

    /// 039 AC-50: the Mac can leave the media keys to other apps.
    func mediaKeys(_ on: Bool) { nowPlaying.on = on }

    /// The role moves the connection and is read aloud; the other device's start ending ends the row's ring.
    private func watchLink() {
        withObservationTracking { _ = (link.role, link.remote.starting) } onChange: { [weak self] in Task { @MainActor in self?.linkMoved(); self?.watchLink() } }
    }
    private func linkMoved() {
        // AC-22: becoming a remote, the player going quiet, and being a remote no longer; not each pause.
        if link.role != announced {
            if let w = link.spoken { Native.announce(w); other = link.strip(sounding: false)?.device }
            else if let was = other { Native.announce("No longer controlling \(was)"); other = nil }
            announced = link.role
        }
        if case .remote = link.role, starting != nil, !link.remote.starting, !firstRead { starting = nil }
        AppModel.shared.linkChanged()
    }
    @ObservationIgnored private var announced = RemoteLink.Role.none
    @ObservationIgnored private var other: String?

    /// The top three and whether each holds the track, as either changes.
    private static func slots(_ lists: Playlists, _ track: Int64) -> AsyncStream<[NowPlayingSlot]> {
        let (out, c) = AsyncStream<[NowPlayingSlot]>.makeStream()
        let box = SlotBox(c)
        let top = Task { @MainActor in for await v in await lists.topThree() { box.top = v; box.tell() } }
        let held = Task { @MainActor in for await v in await lists.holding([track]) { box.held = v; box.tell() } }
        c.onTermination = { _ in top.cancel(); held.cancel() }
        return out
    }

    /// The ring ends when sound starts, or when the start failed or was paused; a slow load is not a failure.
    private func settle() {
        if !firstRead, starting != nil, out.playing || !out.wantsToPlay || (out.note != nil && out.note != Player.slow && out.note != Player.noNetYet) { starting = nil }
    }

    var ref: TrackRef? { shown.current }
    /// The queue's line, with whose queue it is (AC-20).
    var source: String { switch link.role { case .remote, .quiet: link.remote.line; case .none, .player: player.source } }
    var isStarting: Bool { starting != nil || shown.starting }
    var sounding: Bool { shown.playing || isStarting }
    /// The remote's strip for the card and the player, nil while this device is the player or alone.
    var strip: RemoteStrip? {
        guard let w = link.strip(sounding: shown.wantsToPlay) else { return nil }
        return RemoteStrip(words: w.words, device: w.device, button: w.button, busy: link.moving, quiet: w.quiet, onPress: { self.claim()(); Task { await self.link.takeHere() } })
    }
    /// What the player and the mini player draw; read it where it is drawn, it changes twice a second.
    var state: PlayerState {
        PlayerState(ref: shown.current, source: source, playing: shown.playing, starting: isStarting, positionMs: Int64(shown.progress.seconds * 1000),
                    durationMs: Int64((shown.progress.duration ?? 0) * 1000), note: shown.note)
    }

    private func say(_ t: String, _ action: String? = nil, _ on: (() -> Void)? = nil) { AppModel.shared.say(t, action, on) }
    private func line(_ f: Failure?, _ words: String) -> String { AppModel.shared.failed(f, words) }

    private func startQueue(_ refs: [TrackRef], _ source: String, _ key: String, _ here: @escaping @MainActor () -> Void) {
        if refs.isEmpty { starting = nil; say("Nothing here can play"); return }
        let guest = AppModel.shared.guest
        let queue = refs.map { var t = $0; t.guest = guest; return t }
        starting = key
        settled { [self] in
            guard starting == key else { return }
            if case .remote = link.role {} else { here() }
            out.play(queue, source: source)
            // A press the other device never takes: the ring ends in five seconds (AC-8).
            if case .remote = link.role { Task { try? await Task.sleep(for: .seconds(5)); if starting == key { starting = nil } } }
        }
    }
    /// 038 AC-5: until the first answer says who plays (two seconds at most) a press waits, so it lands on the right device. What sounds here already does not wait to be paused.
    private func settled(_ press: @escaping () -> Void) {
        if link.settled || player.wantsToPlay { press(); return }
        Task { while !link.settled { try? await Task.sleep(for: .milliseconds(50)) }; press() }
    }
    /// The play control.
    func toggle() { settled { [self] in shown.toggle() } }
    /// The current release's row pauses and resumes it rather than starting it again.
    func play(_ refs: [TrackRef], _ source: String, _ key: String, here: (@MainActor () -> Void)? = nil) {
        stopPlayAll()
        if Scenes.starts(key, ref?.releaseKey, starting != nil) || !sounding && elsewhere() { startQueue(refs, source, key, here ?? claim()) } else { toggle() }
    }
    private func stopPlayAll() { playAllJob?.cancel(); playAllJob = nil; playGen += 1; firstRead = false }

    /// A press on an album's tracks goes into the queue after the playing item; the list it came from carries on after it.
    func playInQueue(_ tracks: [TrackRef], _ source: String, _ key: String) {
        let refs = tracks.map { var t = $0; t.origin = Origins.album; return t }
        if refs.isEmpty { return }
        let here = claim()
        settled { [self] in
            if case .remote = link.role {} else { here() }
            if out.queue.isEmpty { play(refs, source, key, here: here); return }
            stopPlayAll()
            out.insertAlbum(refs, source: out.source)
            starting = key
        }
    }

    /// Play all on an artist: the newest release now, then each next one's lead track as its details land, at the press pace.
    func playReleases(_ releases: [BandRelease], _ source: String, origin: String = Origins.band) {
        stopPlayAll()
        starting = releases.first?.key; firstRead = true
        let gen = playGen, src = g.releases, here = claim()
        playAllJob = Task {
            let r = await PlayAll.run(releases, origin: origin, read: { await Tracks.read(src, $0.type, $0.id, $0.bandId) },
                                      start: { refs, key, lead in await self.began(gen, refs, source, key, lead, here) },
                                      append: { ref in await self.more(gen, ref) })
            guard playGen == gen else { return }
            firstRead = false
            if case .failed(let why) = r { starting = nil; say(line(why, "Couldn't play this")) }
        }
    }
    private func began(_ gen: Int, _ refs: [TrackRef], _ source: String, _ key: String, _ lead: TrackRef?, _ here: @escaping @MainActor () -> Void) {
        guard playGen == gen else { return }
        firstRead = false
        // 036 AC-5: the first release plays on from its start, the tracks before it not played.
        let app = AppModel.shared
        var refs = refs
        if let lead, refs.first?.type == "a", let head = app.started([lead], .artist).first { refs = Picks.playFrom(refs, head, chosen: app.chosenLists.contains(.artist)) }
        startQueue(refs, source, key, here)
    }
    private func more(_ gen: Int, _ ref: TrackRef) { if playGen == gen { out.append(AppModel.shared.started([ref], .artist)) } }

    /// An album's tracks go next, behind earlier adds; with nothing queued they start. `origin`: the list the row is on. `atEnd`: the Mac's second way, behind everything.
    func addToQueue(type: String, id: Int64, bandId: Int64, title: String, origin: String = "", scene: Int64 = -1, sceneName: String = "", atEnd: Bool = false) {
        Task {
            let key = "\(type)\(id)"
            say("Adding to the queue…")
            let got = await Tracks.read(g.releases, type, id, bandId)
            var why: Failure?, refs: [TrackRef] = []
            switch got {
            case .ok(let rel): refs = Tracks.refsOf(rel, bandId: bandId).map { var t = $0; t.queued = true; t.origin = origin; t.scene = scene; t.sceneName = sceneName; t.guest = AppModel.shared.guest; return t }
            case .fail(let f): why = f
            }
            if refs.isEmpty { say(line(why, "Couldn't add this to the queue")); return }
            while !link.settled { try? await Task.sleep(for: .milliseconds(50)) }
            let queue = out.queue
            if queue.isEmpty { AppModel.shared.note = nil; play(refs, title, key); return }
            if queue.dropFirst(out.index + 1).contains(where: { $0.queued && $0.releaseKey == key }) { say("Already in the queue"); return }
            if atEnd { out.append(refs.map { var t = $0; t.queued = false; return t }) } else { out.add(refs) }
            say("Added to the queue")
        }
    }

    // ---- Radio ----

    var onAir: OnAir { let r = AppModel.shared.radio; return .of(starting: r.starting, playing: ref?.radio, index: r.index?.scenes ?? [], mine: AppModel.shared.ownRadios ?? []) }

    func startScene(_ id: Int64, _ name: String, _ rows: [RecRow], _ key: String, here: (@MainActor () -> Void)? = nil) {
        // Decision 6: the radios' one setting, from the picks held now. A guest's start counts nowhere (037 AC-4).
        let app = AppModel.shared
        if !app.guest, Scenes.starts(key, ref?.releaseKey, starting != nil) { let db = g.db; Task { await db.scenePlays.count(id, wallClockMs()) } }
        play(app.started(Recs.refs(rows, origin: Origins.scene), how: app.radiosStart.how, ask: app.radioAsk(id)).map { var t = $0; t.scene = id; t.sceneName = name; return t }, "Playing from \(name)", key, here: here)
    }
    /// Play on a radio: its rows shuffled; owned stay, played after the rest. `shown`: the rows its open list draws, played as filtered. The ring is the last press's alone.
    func playScene(_ h: SceneHit, shown: [RecRow]? = nil) {
        let app = AppModel.shared
        if app.radio.starting == h.id { return }
        app.radio.starting = h.id
        let here = claim()
        Task {
            var rows = shown
            if rows == nil { rows = await app.sceneRadio(h.id)?.rows }
            guard app.radio.starting == h.id else { return }          // another was pressed since: that press plays
            guard let rows else {
                app.radio.starting = nil
                if app.radio.refused { say(Like.line(.refused, online: app.online) ?? Scenes.away) } else { say(app.online ? Scenes.away : Net.shared.away(Scenes.away), "Retry") { self.playScene(h, shown: shown) } }
                return
            }
            // Radio albums start on: a setting other than Default asks the radio's picks now and waits for them at most a second; a later answer serves the next press.
            if let ask = app.radioAsk(h.id) { _ = await g.picks.loadWithin(ms: 1_000, fan: app.connected?.fanId, ask: ask, keys: rows.filter { $0.type == "a" }.map(\.key)) }
            guard app.radio.starting == h.id else { return }
            app.radio.starting = nil
            let list = Scenes.playable(rows, owned: app.guest ? [] : app.owned)
            if let first = list.first { startScene(h.id, h.name, list, first.key, here: here) } else { say(Scenes.nothing) }
        }
    }
    func pressRadio(_ h: SceneHit) { if onAir.playing == h.id { toggle() } else { playScene(h) } }

    // ---- Hearts ----

    func heart(_ key: String) -> HeartState {
        if let on = pending[key] { return .pending(on: on) }
        return AppModel.shared.wished.contains(key) ? .on : .off
    }
    /// `off`: what a page does once a heart is off at Bandcamp (the Wishlist drops the row).
    func press(_ item: HeartItem, retried: Bool = false, off: (() -> Void)? = nil) {
        if pending[item.key] != nil { return }
        let wasOn = AppModel.shared.wished.contains(item.key)
        pending[item.key] = !wasOn
        Task {
            let r = await hearts.toggle(g.press, item)
            pending[item.key] = nil
            switch r {
            case .ok: if wasOn { off?() }
            case .fail(let f): if retried { say(line(f, "Couldn't update your wishlist")) } else { say(line(f, "Couldn't update your wishlist"), "Retry") { self.press(item, retried: true, off: off) } }
            }
        }
    }
}

@MainActor private final class SlotBox {
    var top: [PlaylistSummary] = [], held: [String: Int] = [:]
    let out: AsyncStream<[NowPlayingSlot]>.Continuation
    init(_ out: AsyncStream<[NowPlayingSlot]>.Continuation) { self.out = out }
    func tell() { out.yield(top.map { NowPlayingSlot(id: $0.id, name: $0.name, holds: held[$0.id, default: 0] > 0) }) }
}
