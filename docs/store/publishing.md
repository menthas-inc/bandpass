# Publishing Bandpass

The path: an unlisted Chrome Web Store item for the beta, flipped to public on the same item later. The listing text, permission justifications and privacy policy live in this folder; the dashboard is a paste target.

## Once

1. **Developer account.** https://chrome.google.com/webstore/devconsole with the Google account that will own the item for good. One-time registration fee, two-step verification on the account is required. Set the publisher name and a contact email under Account; the email is verified and shown on the listing.
2. **Privacy policy URL.** Publish `privacy.md` somewhere stable and public, fill in the contact line first. A public gist is enough for the beta (https://gist.github.com/menthas/cb8577ef190b4c2d67675b96613077de); a page on our own domain later, same URL kept if possible. No email in the policy: the store listing carries the contact.
3. **Manifest name.** `name` is `Bandpass on Bandcamp` and `short_name` `Bandpass` (`BRAND.md`, Naming and legal). The store title comes from the manifest, not the dashboard. Update `manifest.expected.json` in the same change.

## Every release

1. Bump `version` in `package.json`. The store rejects a version that does not increase.
2. `pnpm wxt zip` produces `dist/bandpass-<version>-chrome.zip` from the production build. Then `pnpm check:manifest`: the dev-only `tabs`, `scripting` and localhost entries must not be in it.
3. Dashboard, the item, Package, Upload new package.
4. Store listing: paste from `listing.md` if it changed. Screenshots live in `screenshots/`, 1280x800 PNG: the discover page playing, the wishlist grid with tracks, the queue drawer, the feed with the rail. Retake them when the UI changes: a 1440-wide window, the page scrolled so no profile header shows, other fans' names and avatars blurred before capture, the capture cropped to 16:10 and scaled. Never a Bandcamp logo as a graphic element beside the mark.
5. Privacy practices: justifications from `listing.md`, the data-use boxes, the three certifications, the policy URL, the reviewer instructions. The dashboard keeps them between versions; re-check when permissions or storage change.
6. Distribution: Unlisted for the beta, all regions, free.
7. Submit for review. A single-host, no-remote-code item is usually through in hours to two days; the first submission from a new account can take longer. Approved versions auto-update installed copies within a few hours.

## The beta

- Send testers the item's store link. Unlisted means the link installs, search does not find it.
- Feedback goes to a place we read: the repo's issues, or a form. The store's support tab is a poor channel.
- When Bandcamp's markup breaks something, the fix is a normal release above; there is no fast lane, so keep the gates green on main.

## Going public

Distribution, visibility Public, on the same item. Same extension id, so testers keep their local state. Before that: spec 006 decides whether anything leaves the device, and if it does, `privacy.md`, the data-use boxes and the CSP change first.
