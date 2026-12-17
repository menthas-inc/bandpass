import Foundation
import Testing
@testable import BPHost

/// 039 AC-27: Bandcamp's checkout in a window of the app.
@Suite struct CheckoutTests {
    private func opens(_ s: String) -> Bool { Checkout.opens(URL(string: s)!) }
    private func over(_ s: String) -> Bool { Checkout.over(URL(string: s)!) }

    @Test func itStartsAtBandcampsOwnCheckout() {
        #expect(Checkout.start.host == "bandcamp.com" && Checkout.start.scheme == "https" && Checkout.start.path == "/cart/checkout_start")
        #expect(Checkout.opens(Checkout.start)); #expect(!Checkout.over(Checkout.start))
    }

    /// A card's bank asks on an address of its own, so any site is let in, but never without its lock.
    @Test func everySiteWithALockAndNothingElse() {
        for s in ["https://www.paypal.com/checkoutnow?token=1", "https://hooks.stripe.com/3d_secure", "https://acs.somebank.example/challenge", "about:blank", "about:srcdoc"] { #expect(opens(s), "\(s)") }
        for s in ["http://bandcamp.com/", "file:///etc/hosts", "javascript:alert(1)", "data:text/html,x", "bandpass://login", "itms-apps://x", "https://bandcamp.com@evil.example/", "https:///x"] { #expect(!opens(s), "\(s)") }
    }

    /// Bandcamp sends the person back to its front page when they leave the checkout: the window has nothing more to show.
    @Test func backAtTheFrontPageItIsOver() {
        #expect(over("https://bandcamp.com/")); #expect(over("https://bandcamp.com/?from=checkout")); #expect(over("https://bandcamp.com"))
        for s in ["https://bandcamp.com/cart/checkout_booboo?err=-5", "https://bandcamp.com/download?id=1", "https://somebody.bandcamp.com/", "https://www.paypal.com/"] { #expect(!over(s), "\(s)") }
    }
}
