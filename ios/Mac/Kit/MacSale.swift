import BPModel
import BPTheme
import BPUI
import SwiftUI

// Buying and downloading as a page, a cover, a row and the player draw them (AC-23, AC-30). Filled by slices 3 and 4.

/// The picked: what is owned can be downloaded, the rest put in the cart.
struct PickedSale: View {
    let owned: [MacItem], rest: [MacItem]
    var body: some View { EmptyView() }
}
