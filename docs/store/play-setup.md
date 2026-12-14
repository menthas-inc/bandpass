# Play Console setup for the Android app

Draft answers, 2026-12-14, for Bandpass (`dev.bandpass`) under the your developer account developer account, Dashboard, "Finish setting up your app". Edit here first, paste there second.

Why this exists: the app is still a **Draft app** in Play Console. Until these tasks are done and the app is sent for review, Play does not serve it: testers on the internal track get "Item not found", and internal app sharing refuses uploads ("needs to be published before you can use internal app sharing").

Lines marked **[you]** are declarations only the owner can make.

## Let us know about the content of your app

**Privacy policy.** Publish `privacy-android.md` (fill in its contact line first), for example as a second public gist, and give that URL. Not the extension's gist: it says there is no server.

**App access (sign-in details).** "All or some functionality is restricted." The whole app needs a Bandcamp login, and the reviewer needs one. **[you]** Give a Bandcamp fan account the reviewer can use (username and password, not your own), with these instructions:

> Bandpass needs a Bandcamp fan account. On first open, log in on Bandcamp's own page shown in the app with the account below. Home shows the fan's feed; tap any item to play it. Collection and Wishlist are under the tabs. Sync under Settings is optional and needs a token; the app works fully without it.

**Ads.** No, the app has no ads.

**Content rating.** Category: probably "All other app types" (a music player for Bandcamp; it is not a game or a social app). Users cannot talk to each other or share content inside the app. No location sharing. The app adds items to the user's Bandcamp cart; checkout happens on Bandcamp, so answer "No" to digital purchases inside the app, unless the form counts the cart. **[you]** The music and cover art come unfiltered from Bandcamp and can be explicit. Answer the "unrestricted internet or user content" question truthfully; it will likely rate the app Teen or Mature, which is fine for this audience.

**Target audience and content.** 18 and over only. Not designed for children; no appeal to children.

**Data safety.**

- Does the app collect or share any of the required user data types? **Yes** (sync sends data to our server).
- Is all collected data encrypted in transit? **Yes** (HTTPS only; `usesCleartextTraffic=false`).
- Do you provide a way for users to request that their data is deleted? **Yes**, by request to the contact in the policy. There is no in-app account to delete: the sync token is issued by the developer, and the Bandcamp account is Bandcamp's.
- Data types, each **Collected**, **not Shared**, **optional** (only with sync on), **processed ephemerally: no**:
  - Personal info, **User IDs**: the Bandcamp fan id. Purpose: app functionality.
  - App activity, **App interactions**: plays, heard record, wishlist and cart presses, Not for me. Purposes: app functionality, personalization.
  - App activity, **Other user-generated content**: playlist names and their tracks. Purpose: app functionality.
  - App activity, **In-app search history**: no. Web browsing: no. Location, contacts, photos, files, health, financial info, messages, device ids: no.
- Not shared: the hosts (Railway, Modal, Cloudflare R2) are service providers acting for the developer, which Play does not count as sharing.

**Government apps.** No.

**Financial features.** None. (The app adds to a Bandcamp cart; payment is Bandcamp's own checkout.)

**Health.** No health features.

## Manage how your app is organized and presented

**App category.** Music & Audio. **Tags:** music player, music discovery.

**Contact details.** **[you]** An email is required and shown publicly; a website is optional.

**Store listing.** Name: `Bandpass` (30 max; no em-dash anywhere public, `BRAND.md`).

Short description (80 max):

> A player, playlists and recommendations for your Bandcamp collection

Full description:

> Bandpass is a player for Bandcamp fans. Log in with your Bandcamp account and play your feed, your collection and your wishlist, make playlists, and keep listening in the background and in the car with Android Auto.
>
> ● Your feed, sorted and filtered, with what you have already heard marked
> ● Your collection and wishlist, every track one tap away
> ● Playlists across everything you own or want
> ● Wishlist and add to cart without leaving the player
> ● Optional recommendations, "For you" and "More like this", when you connect sync
>
> Bandpass is an independent project and is not affiliated with Bandcamp. Your Bandcamp password never reaches Bandpass: you log in on Bandcamp's own page.

Graphics: app icon 512x512 (from `design/bandpass-brand/png/`), feature graphic 1024x500 (the lockup on paper, no Bandcamp marks), at least two phone screenshots (Home, the player; other fans' names blurred as for the extension). **[you]** Screenshots need taking on the Pixel.

## Then

Publishing overview, "Send app for review". The expectation (not yet seen) is that once the app leaves Draft, the internal track and internal app sharing both serve it. Recheck with the join link on a tester's phone, and update `android/README.md`'s Play internal testing section with what was true.
