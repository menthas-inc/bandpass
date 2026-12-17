import BPModel
import BPTheme
import BPUI
import SwiftUI

// Buying and downloading as a page, a cover, a row and the player draw them (AC-23, AC-30).

/// Buy of a page's own record: opens the offers under it.
struct BuyButton: View {
    let item: MacItem
    @Binding var open: Bool
    var body: some View {
        let held = CartStore.shared.holds(item)
        if !AppModel.shared.owned.contains(item.key) {
            MacButton([held ? "In cart" : "Buy", held || item.cost.isEmpty ? nil : item.cost].compactMap { $0 }.joined(separator: " · "), icon: held ? .check : .cart, main: !held, on: held, big: true) { open.toggle() }.accessibilityValue(open ? "Open" : "")
        }
    }
}
/// The section a page's Buy opens.
struct BuySection: View {
    let item: MacItem
    var body: some View { BuyBox(item: item).padding(18).background(Tide.surface1.opacity(0.82), in: RoundedRectangle(cornerRadius: 20, style: .continuous)).padding(.top, 10).padding(.bottom, 34) }
}

/// The picked: what is owned can be downloaded, the rest put in the cart.
struct PickedSale: View {
    let owned: [MacItem], rest: [MacItem]
    var body: some View {
        if !owned.isEmpty { DownloadMany(items: owned) }
        if !rest.isEmpty { MacButton("Add to cart", icon: .cart) { CartStore.shared.addAll(rest) } }
    }
}

/// Filled with slice 4.
struct DownloadMany: View {
    let items: [MacItem]
    var big = false
    var then: () -> Void = {}
    var body: some View { EmptyView() }
}
