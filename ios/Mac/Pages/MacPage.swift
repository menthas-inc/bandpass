import BPTheme
import BPUI
import SwiftUI

/// The page a tab shows. Made anew for each place in the history; what must outlive it is in the tab's `look`.
struct MacPage: View {
    let page: Page, tab: TabState
    @State private var picked = Picked()

    /// Whether a page is drawn yet: a link to one that is not is left out of the menus rather than lead to nothing.
    static func has(_ p: Page) -> Bool {
        switch p {
        case .feed: true
        case .home: HomePage.built
        case .forYou: ForYouPage.built
        case .radio: RadioPage.built
        case .collection: CollectionPage.built
        case .wishlist: WishlistPage.built
        case .playlists: PlaylistsPage.built
        case .following: FollowingPage.built
        case .fans: FansPage.built
        case .search: SearchPage.built
        case .at(let r):
            switch r {
            case .album, .band: true
            case .fan: FanPage.built
            case .playlist: PlaylistPage.built
            case .like: LikePage.built
            case .recent: RecentPage.built
            case .history: HistoryPage.built
            case .fans: false
            case .settings: SettingsPage.built
            case .scene: ScenePage.built
            case .yours: YoursPage.built
            case .group: GroupPage.built
            case .kind: KindPage.built
            }
        }
    }

    var body: some View {
        Group {
            switch page {
            case .feed: FeedPage(tab: tab)
            // Until Home is built it shows the feed.
            case .home: if HomePage.built { HomePage(tab: tab) } else { FeedPage(tab: tab) }
            case .forYou: ForYouPage(tab: tab)
            case .radio: RadioPage(tab: tab)
            case .collection: CollectionPage(tab: tab)
            case .wishlist: WishlistPage(tab: tab)
            case .playlists: PlaylistsPage(tab: tab)
            case .following: FollowingPage(tab: tab)
            case .fans, .at(.fans): FansPage(tab: tab)
            case .search: SearchPage(tab: tab)
            case .at(.album(let type, let id, let band, let track)): AlbumPage(tab: tab, type: type, id: id, band: band, track: track)
            case .at(.band(let id)): BandPage(tab: tab, id: id)
            case .at(.fan(let id)): FanPage(tab: tab, id: id)
            case .at(.playlist(let id)): PlaylistPage(tab: tab, id: id)
            case .at(.like(let id)): LikePage(tab: tab, id: id)
            case .at(.recent): RecentPage(tab: tab)
            case .at(.history): HistoryPage(tab: tab)
            case .at(.settings): SettingsPage(tab: tab)
            case .at(.scene(let id)): ScenePage(tab: tab, id: id)
            case .at(.yours): YoursPage(tab: tab)
            case .at(.group(let name)): GroupPage(tab: tab, name: name)
            case .at(.kind(let i, let sub)): KindPage(tab: tab, at: i, sub: sub)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .overlay(alignment: .bottom) { PickBar(picked: picked) }
        .environment(picked)
    }
}
