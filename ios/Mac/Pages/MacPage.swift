import BPTheme
import BPUI
import SwiftUI

/// The page a tab shows. Made anew for each place in the history; what must outlive it is in the tab's `look`.
struct MacPage: View {
    let page: Page, tab: TabState

    /// Whether a page is drawn yet: a link to one that is not is left out of the menus rather than lead to nothing.
    static func has(_ p: Page) -> Bool {
        switch p { case .feed, .at(.album), .at(.band): true; default: false }
    }

    var body: some View {
        Group {
            switch page {
            // Home is not built: it shows the feed until it is.
            case .feed, .home: FeedPage(tab: tab)
            case .at(.album(let type, let id, let band, let track)): AlbumPage(tab: tab, type: type, id: id, band: band, track: track)
            case .at(.band(let id)): BandPage(tab: tab, id: id)
            default: Color.clear
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
