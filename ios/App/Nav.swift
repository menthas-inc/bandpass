import BPUI
import Observation

enum AppTab: Hashable { case home, feed, radio, collection, search }
enum FeedPart: Int { case feed, forYou }
enum CollectionPart: Int { case owned, wishlist, playlists, following }

/// Where the person is on a phone: five tabs with a stack each, the player over them. The Mac's twin is ios/Mac/Nav.swift.
@MainActor @Observable final class Nav {
    var tab = AppTab.home
    var paths: [AppTab: [Route]] = [:]
    var feedPart = FeedPart.feed
    var collectionPart = CollectionPart.owned
    var playerOpen = false
    var queueOpen = false
    /// The phone has one set of choices, the kept one.
    var choices: Choices? { nil }

    func go(_ r: Route) { paths[tab, default: []].append(r) }
    func back() { _ = paths[tab]?.popLast() }
    /// The guest app and the full one each start at their own first page.
    func startOver(guest: Bool) { paths = [:]; tab = guest ? .radio : .home }
    /// 027 AC-11: a list's page, at its record's id, on a stack once: one further down takes the pages over it away with it. `from`: a link's page that gives way to its record's.
    func showLike(_ id: String, from: String?) {
        playerOpen = false; queueOpen = false
        var path = paths[tab] ?? []
        if let at = path.firstIndex(of: .like(id)) ?? from.flatMap({ path.lastIndex(of: .like($0)) }) { path.removeSubrange(at...) }
        paths[tab] = path + [.like(id)]
    }
}

extension AppModel {
    var tab: AppTab { get { nav.tab } set { nav.tab = newValue } }
    var paths: [AppTab: [Route]] { get { nav.paths } set { nav.paths = newValue } }
    var feedPart: FeedPart { get { nav.feedPart } set { nav.feedPart = newValue } }
    var collectionPart: CollectionPart { get { nav.collectionPart } set { nav.collectionPart = newValue } }
    var playerOpen: Bool { get { nav.playerOpen } set { nav.playerOpen = newValue } }
    var queueOpen: Bool { get { nav.queueOpen } set { nav.queueOpen = newValue } }
    /// From the player or the queue: they close first, as on Android.
    func leavePlayer(to r: Route) { playerOpen = false; queueOpen = false; go(r) }
    func open(_ t: AppTab) { tab = t; paths[t] = [] }
    func openFeed(_ p: FeedPart) { feedPart = p; open(.feed) }
    func openCollection(_ p: CollectionPart) { collectionPart = p; open(.collection) }
    /// Opened from Home Radio starts over: its own page, and three others to discover (034 AC-2).
    func openRadio() { radio.startOver(); open(.radio) }
}
