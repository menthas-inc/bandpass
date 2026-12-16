# 035 Bandpass for iPhone

Status: approved to build 2026-12-15 (designs approved by the person the same day: https://claude.ai/artifact/DNXvozM5Ei6sjFKxXif5vQ).

The Android app (018 and every spec after it), on iPhone: the same features, words and rules, with Apple's own navigation, gestures, controls and CarPlay, and Tide's colours, type and moving map.

## The contract

- `parity-screens.md` lists every screen, control, word and state; `parity-behaviour.md` everything under them. A row is done when the iPhone does the same thing. Where an older spec and the Android code disagree, the code wins.
- The designs decide layout. Where a drawing and a parity row disagree on words or on what a control does, the parity row wins.

## What the person decided (2026-12-15)

- A tab bar: Home, Feed, Radio, Collection, and Search on its own. Nothing Android's Home offers is dropped.
- Feed and For you share the Feed tab. Owned, Wishlist, Playlists and Following share Collection.
- The map behind everything is much fainter than first drawn.
- The lock screen is Apple's own player only: no heart and no playlist buttons there, so LOCK-02's heart and LOCK-03 are not built. CarPlay has both.
- iOS 26 and later.
- No iPhone to test on: everything is proven in the simulator, except what is under Not provable here.

## Differences from Android, all on purpose

| Android | iPhone |
|---|---|
| Home is the hub, with shelves | Tabs; Home keeps This week, Feed, For you, Fans to follow, Radio, History, Recent lists, Settings |
| Mini player, one row over the page | A glass player over the tab bar that tucks into it on scroll |
| Full-screen sheets | iOS sheets with grabbers; swipe down closes |
| Snackbars with an action | A short glass note above the player, same words, same action |
| TalkBack custom actions | VoiceOver custom actions, and the same actions in the row's long-press menu |
| Notification heart and playlists | None (above) |
| Android Auto | CarPlay, same four tabs, same levels and words |
| Share sheet target | A share extension offering Open and More like this (iOS cannot hand a tapped bandcamp.com link to the app), the link kept until read once |
| Voice in the car (Google Assistant) | Siri, "Play … on Bandpass", answered by the app itself (`INPlayMediaIntent`) |
| A job every 15 minutes | `BGAppRefreshTask`: iOS picks the times; refresh on open when older than 5 minutes covers the rest |
| Token sealed by the keystore | Keychain, this device only, never in a backup |

## Safety rules, carried over whole

- The Bandcamp session lives in the web view alone. No cookie, crumb or stream URL is stored or logged, and no Bandcamp call is made outside the parked page, except the stream redirect, which carries no cookie (ENG-14).
- Every call goes through the Pacer. Nothing loops.
- Like this, taste and sync send keys and ids to our server, never a session.

## Not provable here

1. **A track starting while the phone is locked or in the car with the phone asleep.** Each release needs one Bandcamp call before it plays, made in the web view, and iOS may pause a web view in the background. The app reads the next tracks ahead while it can; whether that is enough needs a real iPhone.
2. **CarPlay on a real car** needs Apple to grant the CarPlay audio entitlement. The car's screens have not been seen at all: with Xcode 27.2 CarPlay runs from a cabled iPhone only, not from the simulator.
3. Battery, and how often iOS really grants background refresh.
