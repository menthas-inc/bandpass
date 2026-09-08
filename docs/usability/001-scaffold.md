# 001 The scaffold, usability scenarios

Feature: `docs/specs/001-scaffold/`. Protocol: `docs/usability/README.md`.

## S1 · Notice that Bandpass is there

**Person:** a fan who follows ~90 artists and opens the feed daily on a 1440 px laptop.
**Starts at:** https://bandcamp.com/<fan>/feed, scrolled to the top, extension on.
**Wants to:** confirm the extension they just installed is doing anything.
**Done when:** they point at the presence badge and read the story count without being told where to look.
**Watch for:** whether the badge is seen within a few seconds, whether it reads as part of Bandcamp or as ours, whether the count matches what they would guess.
**Must not:** cover or shift any Bandcamp element; the first story's play button, buy now and wishlist work as before.

## S2 · Turn it off, and back on

**Person:** same.
**Starts at:** the feed with the badge mounted.
**Wants to:** make Bandpass go away without uninstalling it, then bring it back.
**Done when:** the popup switch is found, the badge disappears immediately, a reload keeps it gone, the switch brings it back.
**Watch for:** time to find the toolbar icon, whether the popup's one-line description makes sense, any leftover Bandpass pixel with the switch off.
**Must not:** require a reload to remove the badge; leave any Bandpass node in the page when off (check the DOM for `data-bandpass`).

## S3 · Off the feed

**Person:** same.
**Starts at:** an album page on a `*.bandcamp.com` subdomain, then a non-Bandcamp tab.
**Wants to:** understand what the popup says when there is nothing for Bandpass to do.
**Done when:** the popup reads "Bandcamp · not the feed" on the album page and "Not Bandcamp" elsewhere, and neither page carries a Bandpass node.
**Watch for:** confusion about whether the extension is broken.
**Must not:** inject anything on either page.

## S4 · Coexistence

**Person:** same, with Bandcamp Enhancement Suite installed as in the dev profile.
**Starts at:** the feed, both extensions on.
**Wants to:** use BES's floating button and drawer as usual.
**Done when:** BES's controls open and close normally and the Bandpass badge is unaffected.
**Watch for:** overlap between the badge and any BES element in the left gutter.
**Must not:** either extension breaking the other.
