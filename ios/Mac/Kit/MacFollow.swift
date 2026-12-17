import BPHost
import BPModel
import BPUI
import SwiftUI

/// Follow of an artist, a label or a fan: Bandcamp's own (AC-43). It turns on the press and goes back with the reason when Bandcamp refuses.
@MainActor @Observable final class Follows {
    static let shared = Follows()
    /// On its way, by what it asked for.
    private var bands: [Int64: Bool] = [:]
    private var fans: [Int64: Bool] = [:]
    @ObservationIgnored private let app = AppModel.shared

    func on(band id: Int64) -> Bool { bands[id] ?? app.followed.contains { $0.bandId == id } }
    func on(fan id: Int64) -> Bool { fans[id] ?? app.followedFans.contains(id) }
    func busy(band id: Int64) -> Bool { bands[id] != nil }
    func busy(fan id: Int64) -> Bool { fans[id] != nil }

    func press(band id: Int64, name: String, imageId: Int64) {
        if bands[id] != nil { return }
        let want = !on(band: id), g = app.g
        bands[id] = want
        Task {
            defer { bands[id] = nil }
            switch await Who.fanId(g.press).then(async: { await Follow.band(g.press, fanId: $0, bandId: id, on: want) }) {
            case .ok(true): await g.db.following.follow(id, name: name, imageId: imageId, at: nowMs() / 1000)
            case .ok(false): await g.db.following.unfollow(id)
            case .fail(let f): app.say(app.failed(f, want ? "Couldn't follow \(name)" : "Couldn't unfollow \(name)"), "Retry") { self.press(band: id, name: name, imageId: imageId) }
            }
            // The list the button reads follows its table a moment later.
            try? await Task.sleep(for: .milliseconds(300))
        }
    }
    func press(fan id: Int64, name: String) {
        if fans[id] != nil { return }
        let want = !on(fan: id), g = app.g
        fans[id] = want
        Task {
            defer { fans[id] = nil }
            switch await Who.fanId(g.press).then(async: { await Follow.fan(g.press, fanId: $0, followId: id, on: want) }) {
            case .ok(let on): await g.settings.following(on ? app.followedFans.union([id]) : app.followedFans.subtracting([id]))
            case .fail(let f): app.say(app.failed(f, want ? "Couldn't follow \(name)" : "Couldn't unfollow \(name)"), "Retry") { self.press(fan: id, name: name) }
            }
            try? await Task.sleep(for: .milliseconds(300))
        }
    }
}
extension Got {
    fileprivate func then<U: Sendable>(async f: (T) async -> Got<U>) async -> Got<U> { switch self { case .ok(let v): await f(v); case .fail(let e): .fail(e) } }
}

struct FollowButton: View {
    let on: Bool, busy: Bool, name: String, big: Bool, press: () -> Void
    init(bandId: Int64, name: String, imageId: Int64 = 0, big: Bool = false) {
        on = Follows.shared.on(band: bandId); busy = Follows.shared.busy(band: bandId); self.name = name; self.big = big; press = { Follows.shared.press(band: bandId, name: name, imageId: imageId) }
    }
    init(fanId: Int64, name: String, big: Bool = false) {
        on = Follows.shared.on(fan: fanId); busy = Follows.shared.busy(fan: fanId); self.name = name; self.big = big; press = { Follows.shared.press(fan: fanId, name: name) }
    }
    var body: some View {
        MacButton(on ? "Following" : "Follow", icon: on ? .check : .plus, on: on, big: big, action: press).disabled(busy).accessibilityLabel("\(on ? "Following" : "Follow") \(name)").accessibilityAddTraits(.isToggle)
    }
}
