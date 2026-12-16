import BPHost
import BPLogic
import BPModel
import BPPlay
import CarPlay
import Intents

/// The car (CAR-01 to CAR-13): the four lists as tabs, Apple's own player with the heart and the first three playlists, and the queue behind Up next.
final class CarPlaySceneDelegate: UIResponder, CPTemplateApplicationSceneDelegate, CPTabBarTemplateDelegate, CPNowPlayingTemplateObserver {
    private var controller: CPInterfaceController?
    private var tabs: [CPListTemplate] = []
    private var watcher: Task<Void, Never>?
    private var covers: [String: UIImage] = [:]
    /// Which draw of a list is the last: a slow answer for an older one is dropped.
    private var draws: [ObjectIdentifier: Int] = [:]
    private var p: Playing { .shared }

    func templateApplicationScene(_ scene: CPTemplateApplicationScene, didConnect controller: CPInterfaceController) {
        self.controller = controller
        tabs = CarModel.tabs.map { tab in
            let t = CPListTemplate(title: tab.title, sections: [])
            t.tabTitle = tab.title; t.userInfo = tab.id
            t.tabImage = UIImage(systemName: ["playlists": "music.note.list", "feed": "dot.radiowaves.up.forward", "wishlist": "heart", "owned": "square.stack"][tab.id] ?? "music.note")
            return t
        }
        let bar = CPTabBarTemplate(templates: tabs)
        bar.delegate = self
        controller.setRootTemplate(bar, animated: false, completion: nil)
        // The other tabs are filled when they are opened: opening Owned or Wishlist reads it from Bandcamp.
        fill(tabs[0])
        watcher = Task { [weak self] in
            for await c in Playing.shared.car.changes() { self?.changed(c.parent) }
        }
        let now = CPNowPlayingTemplate.shared
        now.add(self); now.isUpNextButtonEnabled = true; now.upNextTitle = "Queue"
        drawButtons()
        INPreferences.requestSiriAuthorization { @Sendable _ in }
    }

    func templateApplicationScene(_ scene: CPTemplateApplicationScene, didDisconnectInterfaceController controller: CPInterfaceController) {
        watcher?.cancel(); watcher = nil; self.controller = nil; tabs = []; covers = [:]; draws = [:]
        CPNowPlayingTemplate.shared.remove(self)
    }

    func tabBarTemplate(_ bar: CPTabBarTemplate, didSelect template: CPTemplate) { if let t = template as? CPListTemplate { fill(t) } }

    private func changed(_ parent: String) {
        let open = tabs + (controller?.templates.compactMap { $0 as? CPListTemplate } ?? [])
        for t in open where t.userInfo as? String == parent { fill(t) }
    }

    private func fill(_ t: CPListTemplate, then: (() -> Void)? = nil) {
        guard let parent = t.userInfo as? String else { return }
        let mark = draws[ObjectIdentifier(t), default: 0] + 1
        draws[ObjectIdentifier(t)] = mark
        Task {
            let level = await p.car.open(parent)
            defer { then?() }
            guard draws[ObjectIdentifier(t)] == mark else { return }
            switch level {
            case .rows(let rows): t.emptyViewTitleVariants = []; t.updateSections([CPListSection(items: rows.prefix(Int(CPListTemplate.maximumItemCount)).map(item))])
            case .failed(let why): t.emptyViewTitleVariants = [why]; t.updateSections([])
            }
        }
    }

    private func item(_ r: CarRow) -> CPListItem {
        let i = CPListItem(text: r.title, detailText: r.subtitle)
        i.accessoryType = r.browsable ? .disclosureIndicator : .none
        i.isEnabled = r.browsable || r.playable
        if let a = r.artURL { cover(a) { i.setImage($0) } }
        i.handler = { [weak self] _, done in
            guard let self else { done(); return }
            if r.browsable {
                let t = CPListTemplate(title: r.title, sections: [])
                t.userInfo = r.id
                self.controller?.pushTemplate(t, animated: true, completion: nil)
                self.fill(t, then: done)
            } else {
                Task {
                    switch await self.p.car.play(r.id) { case .started: self.showPlayer(); case .refused(let why): self.say(why) }
                    done()
                }
            }
        }
        return i
    }

    private func cover(_ url: String, _ set: @escaping (UIImage) -> Void) {
        if let held = covers[url] { set(held); return }
        guard let u = URL(string: url) else { return }
        Task {
            guard let d = try? await URLSession.shared.data(from: u).0, let image = UIImage(data: d) else { return }
            covers[url] = image; set(image)
        }
    }

    private func showPlayer() {
        guard let controller, !(controller.topTemplate is CPNowPlayingTemplate) else { return }
        controller.pushTemplate(CPNowPlayingTemplate.shared, animated: true, completion: nil)
    }
    private func say(_ why: String) {
        controller?.presentTemplate(CPAlertTemplate(titleVariants: [why], actions: [CPAlertAction(title: "OK", style: .default) { [weak self] _ in self?.controller?.dismissTemplate(animated: true, completion: nil) }]),
                                    animated: true, completion: nil)
    }

    /// The heart and the first three playlists, filled when the track is in them; drawn again as any of it changes.
    private func drawButtons() {
        guard controller != nil else { return }
        let c = p.controls
        withObservationTracking {
            var buttons: [CPNowPlayingButton] = []
            if p.player.current != nil, let heart = UIImage(systemName: c.heartOn ? "heart.fill" : "heart") { buttons.append(CPNowPlayingImageButton(image: heart) { _ in Task { await c.pressHeart() } }) }
            for (n, s) in c.slots.enumerated() {
                if let image = UIImage(systemName: "\(n + 1).circle\(s.holds ? ".fill" : "")") { image.accessibilityLabel = s.name; buttons.append(CPNowPlayingImageButton(image: image) { _ in Task { await c.pressSlot(n) } }) }
            }
            CPNowPlayingTemplate.shared.updateNowPlayingButtons(buttons)
        } onChange: { [weak self] in Task { @MainActor in self?.drawButtons() } }
    }

    func nowPlayingTemplateUpNextButtonTapped(_ template: CPNowPlayingTemplate) {
        let player = p.player, from = player.index
        let rows = player.queue.enumerated().dropFirst(from).prefix(Int(CPListTemplate.maximumItemCount)).map { n, ref in
            let i = CPListItem(text: ref.title, detailText: ref.artist)
            i.isPlaying = n == from
            if let a = TrackRef.artUrl(ref.artId) { cover(a) { i.setImage($0) } }
            i.handler = { [weak self] _, done in
                // The queue may have moved on since it was drawn.
                if let at = player.queue.indices.contains(n) && player.queue[n] == ref ? n : player.queue.firstIndex(of: ref) { player.jump(to: at) }
                self?.controller?.popTemplate(animated: true, completion: nil); done()
            }
            return i
        }
        controller?.pushTemplate(CPListTemplate(title: "Queue", sections: [CPListSection(items: rows)]), animated: true, completion: nil)
    }
}

/// "Play … on Bandpass" (CAR-10, CAR-11): the words search Bandcamp and the best match plays; no words resume the last queue.
final class PlayMediaHandler: NSObject, INPlayMediaIntentHandling {
    func handle(intent: INPlayMediaIntent, completion: @escaping (INPlayMediaIntentResponse) -> Void) {
        let s = intent.mediaSearch
        let words = [s?.mediaName, s?.artistName, s?.albumName].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " ")
        Task { @MainActor in
            switch await Playing.shared.car.voice(words) {
            case .started: completion(INPlayMediaIntentResponse(code: .success, userActivity: nil))
            case .refused: completion(INPlayMediaIntentResponse(code: Session.shared.current == .lapsed ? .failureRequiringAppLaunch : .failure, userActivity: nil))
            }
        }
    }
}
