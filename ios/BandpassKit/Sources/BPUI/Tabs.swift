import BPModel
import Foundation
import Observation

/// What a tab shows: the sidebar's pages and everything that can be opened from them.
public enum Page: Hashable, Sendable, Codable {
    case home, feed, forYou, radio, collection, wishlist, playlists, following, fans, search, at(Route)
    /// `at(.fans)` never: the fans page has its own case.
    public init(_ r: Route) { self = r == .fans ? .fans : .at(r) }
}

/// One tab (039 AC-3): its own history, its own place in it, its own choices, and how each page of the history looks.
@Observable public final class TabState: Identifiable {
    /// What the page at one place in the history looks like, kept while the tab lives.
    public struct Look {
        /// How far down the page was, in points.
        public var scroll: Double?
        public var table = false
        public var query = ""
        public var list: ListSelection?
        /// The part of the page shown (a segment, the wishlist's grid), and the one thing on it in view (the wish being looked at).
        public var part: String?, on: String?
        public init() {}
    }

    public let id: Int
    public private(set) var history: [Page]
    public private(set) var place: Int
    /// Parallel to `history`: an entry dropped from the history drops its look.
    private var looks: [Look]
    public var choices: Choices

    init(id: Int, history: [Page] = [.home], place: Int = 0, choices: Choices) {
        self.id = id; self.history = history; self.place = place; self.choices = choices
        looks = history.map { _ in Look() }
    }

    public var page: Page { history[place] }
    public var canGoBack: Bool { place > 0 }
    public var canGoForward: Bool { place < history.count - 1 }
    public var look: Look { get { looks[place] } set { looks[place] = newValue } }

    /// Where a page was when it left the window: told by then the tab may be at another place, so it says which it was.
    public func scrolled(to y: Double, _ page: Page, place p: Int) { if history.indices.contains(p), history[p] == page { looks[p].scroll = y } }

    /// Drops what was ahead; going to the page already shown does nothing.
    public func go(_ p: Page) {
        guard p != page else { return }
        history.removeSubrange((place + 1)...); looks.removeSubrange((place + 1)...)
        history.append(p); looks.append(Look()); place += 1
    }
    public func back() { if canGoBack { place -= 1 } }
    public func forward() { if canGoForward { place += 1 } }
}

/// The window's tabs (039 AC-2, AC-3, AC-8). Ids are never used twice.
@Observable public final class Tabs {
    public private(set) var all: [TabState]
    public private(set) var frontId: Int
    /// What a new tab copies its choices from.
    public var kept: Choices
    /// The tab whose queue the player held at the last save; one closed while it played is not in `all`, and its queue goes at the next start.
    public let active: Int?
    /// The file could not be read: the app keeps it aside as `tabs.bad.json`.
    public let unreadable: Bool
    private var next: Int
    /// Which tab opened which, so a tab opened behind goes after those already opened from the same one, as in a browser.
    @ObservationIgnored private var openedBy: [Int: Int] = [:]

    private static let kept = 50
    private struct File: Codable {
        struct Saved: Codable { var id: Int, history: [Page], place: Int }
        var tabs: [Saved], front: Int, next: Int, active: Int?
    }

    public var front: TabState { all.first { $0.id == frontId } ?? all[0] }

    public init(_ data: Data?, kept: Choices) {
        self.kept = kept
        var bad = false, file: File?
        if let data { do { file = try JSONDecoder().decode(File.self, from: data) } catch { bad = true } }
        var seen = Set<Int>(), tabs: [TabState] = []
        for s in file?.tabs ?? [] where seen.insert(s.id).inserted {
            let h = s.history.isEmpty ? [Page.home] : s.history
            tabs.append(TabState(id: s.id, history: h, place: min(max(s.place, 0), h.count - 1), choices: kept.copy()))
        }
        var next = max(file?.next ?? 1, (tabs.map(\.id).max() ?? 0) + 1)
        if tabs.isEmpty { tabs = [TabState(id: next, choices: kept.copy())]; next += 1 }
        all = tabs; self.next = next
        frontId = tabs.contains { $0.id == file?.front } ? file!.front : tabs[0].id
        active = file?.active
        unreadable = bad
    }

    /// Only ids, histories (50 long at most), places, the front, `next` and the tab the player holds.
    public func saved(active: Int?) -> Data {
        let tabs = all.map { t -> File.Saved in
            let start = max(0, min(t.history.count - Self.kept, t.place))
            return .init(id: t.id, history: Array(t.history[start...].prefix(Self.kept)), place: t.place - start)
        }
        return (try? JSONEncoder().encode(File(tabs: tabs, front: frontId, next: next, active: active))) ?? Data()
    }

    /// A new tab goes right after the front one, after any already opened from it.
    @discardableResult public func open(_ page: Page, behind: Bool) -> TabState {
        let t = TabState(id: next, history: [page], choices: kept.copy())
        next += 1
        let from = front.id
        var at = all.firstIndex { $0.id == from }! + 1
        while at < all.count, openedBy[all[at].id] == from { at += 1 }
        all.insert(t, at: at); openedBy[t.id] = from
        if !behind { frontId = t.id }
        return t
    }

    /// The last one cannot be closed: it goes to Home with a fresh history. Closing the front one shows the next, else the one before.
    public func close(_ id: Int) {
        guard let i = all.firstIndex(where: { $0.id == id }) else { return }
        if all.count == 1 { all = [TabState(id: next, choices: kept.copy())]; next += 1; frontId = all[0].id; return }
        all.remove(at: i)
        if id == frontId { frontId = all[min(i, all.count - 1)].id }
    }

    public func select(_ id: Int) { if all.contains(where: { $0.id == id }) { frontId = id } }
    /// 1 to 8 by place, 9 the last.
    public func select(number n: Int) {
        if n == 9 { frontId = all[all.count - 1].id } else if (1...8).contains(n), n <= all.count { frontId = all[n - 1].id }
    }
    public func move(_ id: Int, to place: Int) {
        guard let i = all.firstIndex(where: { $0.id == id }) else { return }
        all.insert(all.remove(at: i), at: min(max(place, 0), all.count))
    }
}
