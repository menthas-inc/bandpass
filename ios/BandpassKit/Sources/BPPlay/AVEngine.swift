import Foundation
import AVFoundation

/// A flag read from the thread AVFoundation calls on.
private nonisolated final class Flag: @unchecked Sendable {
    private let lock = NSLock()
    private var v = false
    var value: Bool { get { lock.lock(); defer { lock.unlock() }; return v } set { lock.lock(); v = newValue; lock.unlock() } }
}

/// The real engine: one AVQueuePlayer holding the current item and the next resolved ones. A stream URL goes into an AVURLAsset and nowhere else.
final class AVEngine: PlayerEngine {
    var onEvent: ((EngineEvent) -> Void)?
    private let player = AVQueuePlayer()
    private var items: [Int: AVPlayerItem] = [:]
    private var watchers: [Int: NSKeyValueObservation] = [:]
    private var order: [Int] = []
    private var currentUid: Int?
    private let syncing = Flag()
    private var tokens: [NSKeyValueObservation] = []
    private var notes: [NSObjectProtocol] = []

    /// Ten minutes read ahead, as the Pixel does: the playing track whole and the next one begun, so a gap in the signal plays on from what is held.
    static let aheadSeconds = 600.0

    init(volume: Float = 1) {
        player.volume = volume
        player.actionAtItemEnd = .advance
        player.automaticallyWaitsToMinimizeStalling = true
        tokens.append(player.observe(\.timeControlStatus) { [weak self] p, _ in
            let sound = p.timeControlStatus == .playing
            Task { @MainActor in self?.onEvent?(.playing(sound)) }
        })
        let flag = syncing
        tokens.append(player.observe(\.currentItem) { [weak self] p, _ in
            guard !flag.value else { return }
            let id = p.currentItem.map(ObjectIdentifier.init)
            Task { @MainActor in self?.currentChanged(id) }
        })
        let nc = NotificationCenter.default
        notes.append(nc.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: nil, queue: .main) { [weak self] n in
            let id = (n.object as? AVPlayerItem).map(ObjectIdentifier.init)
            MainActor.assumeIsolated { self?.ended(id) }
        })
        notes.append(nc.addObserver(forName: .AVPlayerItemFailedToPlayToEndTime, object: nil, queue: .main) { [weak self] n in
            let id = (n.object as? AVPlayerItem).map(ObjectIdentifier.init)
            let error = n.userInfo?[AVPlayerItemFailedToPlayToEndTimeErrorKey] as? NSError
            MainActor.assumeIsolated { if let uid = self?.uid(id) { self?.onEvent?(.failed(uid, Self.causes(error))) } }
        })
    }

    isolated deinit { notes.forEach(NotificationCenter.default.removeObserver) }

    private func uid(_ id: ObjectIdentifier?) -> Int? { id.flatMap { id in items.first { ObjectIdentifier($0.value) == id }?.key } }

    private func currentChanged(_ id: ObjectIdentifier?) {
        guard let uid = uid(id) else { return }
        currentUid = uid
        order = Array(order.drop { $0 != uid })
        onEvent?(.advanced(uid))
    }

    private func ended(_ id: ObjectIdentifier?) {
        guard let uid = uid(id), order.last == uid else { return }
        order = []; currentUid = nil
        onEvent?(.finished(uid))
    }

    /// The error and what lies under it, so a lost connection under an AVFoundation error is still seen as one.
    private nonisolated static func causes(_ e: Error?) -> [Error] {
        var out: [Error] = []
        var at = e as NSError?
        while let x = at { out.append(x); at = x.userInfo[NSUnderlyingErrorKey] as? NSError }
        return out
    }

    private func make(_ e: EngineItem) -> AVPlayerItem {
        let item = AVPlayerItem(url: e.url)
        item.preferredForwardBufferDuration = Self.aheadSeconds
        Listening.attach(item)
        let uid = e.uid
        watchers[uid] = item.observe(\.status) { [weak self] i, _ in
            guard i.status == .failed else { return }
            let causes = Self.causes(i.error)
            Task { @MainActor in self?.onEvent?(.failed(uid, causes)) }
        }
        return item
    }

    func sync(_ wanted: [EngineItem]) {
        syncing.value = true
        defer { syncing.value = false }
        var objects: [AVPlayerItem] = [], reused: Set<Int> = []
        for e in wanted {
            if let have = items[e.uid] { objects.append(have); reused.insert(e.uid) } else { let i = make(e); items[e.uid] = i; objects.append(i) }
        }
        let keep = Set(wanted.map(\.uid))
        for uid in items.keys where !keep.contains(uid) { items[uid] = nil; watchers[uid] = nil }
        if let first = wanted.first, first.uid == currentUid, player.currentItem === objects.first {
            for old in player.items().dropFirst() { player.remove(old) }
            var after = player.items().first
            for item in objects.dropFirst() { player.insert(item, after: after); after = item }
        } else {
            player.removeAllItems()
            var after: AVPlayerItem?
            for (e, item) in zip(wanted, objects) {
                if reused.contains(e.uid) || e.startAt > 0 { item.seek(to: CMTime(seconds: e.startAt, preferredTimescale: 1000), completionHandler: nil) }
                player.insert(item, after: after); after = item
            }
        }
        order = wanted.map(\.uid)
        currentUid = wanted.first?.uid
    }

    func play() { player.play() }
    func pause() { player.pause() }
    func seek(_ seconds: Double) { player.seek(to: CMTime(seconds: seconds, preferredTimescale: 1000)) }
    var volume: Float { get { player.volume } set { player.volume = newValue } }
    var position: Double { let s = player.currentTime().seconds; return s.isFinite ? s : 0 }
    var duration: Double? { let s = player.currentItem?.duration.seconds; return s.flatMap { $0.isFinite && $0 > 0 ? $0 : nil } }
}
