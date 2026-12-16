# CarPlay entitlement request, for the person to file

Filed at https://developer.apple.com/contact/carplay/ while signed in as the account's holder. Apple answers by email; until it agrees, CarPlay cannot be seen anywhere (Xcode 27.2 shows it for a cabled iPhone only), and a build for a real phone must leave `com.apple.developer.carplay-audio` out of `ios/App/Bandpass.entitlements` or it will not sign.

- **App name:** Bandpass
- **Bundle identifier:** dev.bandpass
- **Category:** Audio
- **What it does:** Bandpass is a music player for people who buy music on Bandcamp. It plays the albums and tracks in the listener's own collection and wishlist, the playlists they make, and new releases bought by the fans they follow.
- **What it does in the car:** four lists (Playlists, Feed, Wishlist, Owned), each opening to albums and tracks, and the Now Playing screen with play, pause, previous, next, a wishlist heart and up to three playlist buttons. Everything uses Apple's templates. There is no text entry, no video and no browsing of the web.

Worth knowing before filing: Bandpass is not made by Bandcamp and uses endpoints Bandcamp does not document, so Apple may ask about the right to stream the content. That is also the main risk for an App Store review.
