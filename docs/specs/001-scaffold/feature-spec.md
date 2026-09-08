# 001 The scaffold, feature spec

Status: reviewed 2026-09-08 (project-lead, host-page, security, ux). The how is in `impl-spec.md`.

## Why

Nothing can be tried in a browser yet. The design is done, the harness is in place, and every feature spec after this one needs a place to land: an extension that loads in Chrome, draws one Bandpass-owned block on the feed from the real kit, remembers one setting, and proves the gates before anything real is built. The goal is a build that can be loaded unpacked today and rebuilt in seconds, so design and code can be iterated on the live page together.

## What

A Chrome extension called Bandpass that, on a bandcamp.com fan feed:

1. Mounts one Bandpass-owned block, the **presence badge**, exactly where the filter rail will later stand, drawn as the rail's own header: the mark, the wordmark, and a live count of the stories loaded on the page. Tier 1 per the marker convention. It exists so the pipeline can be seen working; the rail replaces it in 003.
2. Reads that count through a **feed adapter**, the only code that touches Bandcamp's markup. The adapter also decides whether a page is the feed.
3. Has a **popup** with one switch, Bandpass on or off, and one subordinate line saying what Bandpass sees on the active tab.
4. Keeps the switch in local extension storage. Turning it off removes every Bandpass node from every open Bandcamp tab at once, with no reload; turning it on mounts again the same way. The content script always runs on bandcamp.com and idles when off.
5. Ships the **dev loop**: one command runs a watch build to a fixed folder that Chrome loads unpacked; a source change is picked up on the next page reload.

Nothing else. No player, no rail, no reordering, no page data, no Bandcamp requests, no server, no background scheduler, no service worker. Those are specs 002 to 005; this one is the ground they stand on.

## Acceptance criteria

Badge:

- **AC-1** At a viewport wide enough for the gutter to hold the rail (975 + 2 × (8 + 216) = 1423 px or wider), on a fan feed with the extension on, exactly one presence badge is present after load: fixed, `left: 8px`, top aligned to `#dash-container`, 216 px wide, in the gutter and never overlapping Bandcamp's 975 px block. Below that width no badge is mounted, and the media query mounts or unmounts it live. *The design handoff says the rail hides "below about 1250 px"; at 1250 the gutter is 137 px and a 216 px rail overlaps the first story, so the number is corrected here and flagged to the designer in `design/decisions.md`.*
- **AC-2** The badge reads "N stories" where N is the number of story items in the story list, and it updates when the list changes (older stories loaded, new stories polled in). A found list with no items reads "0 stories".
- **AC-3** The badge is the rail header as the kit draws it: 3 px ochre top edge, hairline border, warm ground, the mark at 14 px, the wordmark in Inter Tight 600. The count is set in ink, not ochre. Nothing in it is interactive and nothing in it is in the tab order; the count carries an accessible name.
- **AC-4** Running the content script a second time on the same document leaves exactly one badge, keyed on the host element, not on module state. A host left behind by a previous extension load is removed before mounting.
- **AC-5** If the page is the feed by URL but the story list cannot be found, nothing mounts and nothing is thrown to the page; one id-free, name-free debug line is logged in development builds only.
- **AC-6** Every Bandpass node is inside a shadow root under one host element carrying `data-bandpass`; the host is appended to `body`, never into a Bandcamp container. No Bandpass stylesheet or `<style>` exists in the light DOM, and the manifest declares no content-script CSS. Fonts are registered through the FontFace API from bundled files only while the badge is mounted, and removed with it.

Popup:

- **AC-7** The popup shows a native switch (`role="switch"`, visible label, visible focus, row at least 44 px tall) reflecting the stored setting; default on. Toggling writes the setting; every open Bandcamp tab reacts through a storage change, no message carries the value.
- **AC-8** Below the switch, one muted line describes the active tab: "Feed · N stories" / "Feed · 1 story" / "Feed · Bandpass is off" / "Feed · can't read this page" / "Bandcamp · not the feed" / "Not Bandcamp". The popup learns this by asking the tab's content script; a tab with no content script is "Not Bandcamp". No name, id or URL from the page appears in the popup.

Manifest and permissions:

- **AC-9** The production manifest matches a committed expected manifest exactly: `permissions` is `["storage"]`, `host_permissions` is `["https://*.bandcamp.com/*"]`, content script `matches` the same, `web_accessible_resources` is the font files matched to the same pattern only, with `use_dynamic_url` so the install cannot be fingerprinted by a page, `content_security_policy.extension_pages` is `script-src 'self'; object-src 'self'`, and there is no `background`, `tabs`, `scripting`, `activeTab`, `externally_connectable`, `optional_permissions` or MAIN-world script. The build fails on any difference.
- **AC-10** With the extension off, or on any page that is not the feed, the page contains no Bandpass node.

Gates and loop:

- **AC-11** The adapter's feed detection and story selector are covered by a test against a fixture cut from the captured snapshot, and the test fails if the selector stops matching.
- **AC-12** `pnpm test`, `pnpm lint` and `pnpm typecheck` pass from a fresh clone after `pnpm install`; the pre-commit gate runs them; lint fails on `innerHTML`, `insertAdjacentHTML` and `dangerouslySetInnerHTML`.
- **AC-13** The kit compiles from `.claude/skills/bandpass-design/kit/` directly. There is no second copy.
- **AC-14** `pnpm dev` produces the unpacked extension at a fixed path documented in `docs/local-dev.md`; a source change is reflected after a page reload without re-adding the extension.
- **AC-15** The production content-script bundle size is measured by the build and recorded in `docs/tech/decisions.md`. Above 200 KB minified, `preact/compat` is adopted before 002.

## The switch-off story

Off means gone. The storage change removes the host element in every open tab, which removes the shadow root and everything in it, and the content script idles on the next load. Bandcamp's page is then what it shipped, apart from the content script having run and exited.

## Out of scope

- Any kit component beyond the glyph, theme and the rail header's composition.
- Reading `#pagedata` or any window global. 002 adds page data with a re-capture that keeps a redacted blob as a fixture.
- Calling any Bandcamp endpoint; the background scheduler; the offscreen document; the server; sync; accounts; custom artist domains; Firefox.
- Playwright end-to-end runs. The live check is the usability pass.

## What the design does not answer

The presence badge is not a designed component; it is the rail header standing alone, logged in `design/decisions.md` so the designer knows it exists and that the rail replaces it.

## Open, needing a call before the work it touches

None. The preact/compat threshold (AC-15) is the one decision this spec was assigned, and it is taken.

## What the review changed

Dropped the username from the badge and page data from the scope entirely; dropped the second kit copy for a direct build path; replaced the pushed toggle with a storage change; pinned the badge to the rail's geometry and added the 1250 px rule; made the count live; added the off and unreadable states to the popup line; bundled fonts through FontFace instead of a remote import; widened the manifest gate from permissions to the whole manifest and tightened the host pattern to https; added the bundle measurement; added the stale-host cleanup; set the count in ink for contrast. Deliberately not taken: an end-to-end Playwright run (002 or later), and a service worker (nothing in 001 needs one).
