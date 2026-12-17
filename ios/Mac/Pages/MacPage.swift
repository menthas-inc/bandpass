import BPTheme
import BPUI
import SwiftUI

/// The page a tab shows. Made anew for each place in the history; what must outlive it is in the tab's `look`.
struct MacPage: View {
    let page: Page, tab: TabState
    var body: some View {
        Text("Bandpass").mac(.page).frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
