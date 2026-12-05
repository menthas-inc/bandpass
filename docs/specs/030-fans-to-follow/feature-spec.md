# 030 Fans to follow, feature spec

Status: building 2026-12-05 at the person's ask, after a one-time analysis the same day ("find me people I should unfollow ... and follow 10 people you really think I should be following", then "make the precision 12x a random fan ... I need this way more accurate", then "use the current model ... put it there too. so the top is now 4 cards, 1. feed/for you 2. fans to follow/radio. build it out so it runs nightly and allows me to remove fans so I can go through the list at my own pace. clicking a fan open their page. No need for the extension"). Phone only, development build and the sideloaded phone (the store build has no server). Not reviewed by the personas: no new endpoint, no new caller of Bandcamp, one new list drawn.

## Why

Following a fan is a feed source: their purchases appear in the fan's Bandcamp feed. A good follow is a fan whose purchases the fan goes on to buy or wishlist. The night already holds everything needed to measure that, for every fan in the crawl, and to learn it.

## What it measures

- **Precision of a fan for a user.** Of fan F's purchases in a window that the user did not already own, the share the user bought or wishlisted after F did. **A random fan's** precision is the same, pooled over every fan who bought at least once a month in the year before.
- **The scorer** is gradient-boosted Poisson regression (scikit-learn, exposure-weighted) over features of the pair as of a cut: F's purchases before the user's and how many became the user's (3 years, 1 year, the last quarter, decayed, IDF-weighted), the albums they share and the user's albums F bought after the user, cosine of their collections, the share of F's last-year buys from bands the user bought, how the user's RP3beta (co-purchase walk, the user's own row left out) ranks F's last-year buys, F's activity, how early F buys, and the sizes of both. Trained on stand-in users (fans of the train and val buckets with fresh complete pages, never the locked bucket, never the listed fans), labelled by the next nine months, with three more for the user to act.
- **Measured 2026-12-05** (release v23, local runs; the analysis's scripts are not kept): on 150 held-out users, the top 10 by the scorer reached a median 11 to 15 times a random fan's precision. On the person, over four yearly windows from March 2025, 10.3, 16.0, 11.2 and 6.2 times (mean 10.9), against 6.2 times for the earlier beta-binomial rule. The night's own configuration (one model trained at the release's cut on 200 stand-ins, scored a year later) on the held-out users: median 12.5 times at the top 10, 12.7 at the top 25; 400 stand-ins gave 12.4 and 12.6, so the night keeps 200. Quarterly windows were tried and are too sparse to learn or measure on (0.25% base rate, 0 to 11 hits a quarter).

## What changes

- **AC-1 The night step.** After the lists are predicted, `python ml/local/follow.py --fans <listed>` trains the scorer on the night's release (cut one year before the release's newest purchase, 200 stand-in users, seeded) and scores each listed fan's candidates as of the release. It writes the top 200 into that fan's list file, `recs/<fan>.json`, as `fans`, beside `items`, and changes nothing else in the file. Soft: a failure leaves the lists as the predict step made them and the night is not failed (`night_report.py` SOFT).
- **AC-2 Candidates.** Fans with at least one album in common with the user who bought 12 or more in the last year, never the user, never a fan the user follows on Bandcamp (the crawl's follow list), and only fans with a known username (from a buyer list in the archive). Fans only: a band or label account is never a candidate (the collection pages are fans').
- **AC-3 An entry.** `{fan_id, username, name, score, before, per_year, image_id}`: `image_id` the fan's photo on Bandcamp's image server from the same buyer-list answer as the name (0 for none; the person, 2026-12-05: the night passes it rather than the phone reading fan pages), `score` the predicted precision, `before` how many of the user's albums F bought first, `per_year` F's purchases in the last year. Words cut to 100 characters.
- **AC-4 The server** serves the file as it does today (`GET /recs`, whole, its tag). Nothing new.
- **AC-5 The phone** reads `fans` with the list: an entry of another shape is left out, the rest stand, and a `fans` of another shape costs only the fans (For you stands). At most 200. Kept on the phone with the list, so it is there offline.
- **AC-6 Home.** The second row of home's top is Fans to follow beside Radio, both drawn as the list tiles above them: Fans to follow with three of the remaining fans' photos as its previews, Radio with a large dashed wave and nothing to press. The card says how many are left, or why there are none (not connected; no list yet).
- **AC-7 The list.** Five rows at a time, the first five not removed, in the night's order (the person, 2026-12-05: "only cut to top 5"); a row a fan: their photo, their name, `@username`, and "Bought N of yours first · M a year". A press opens `https://bandcamp.com/<username>` in Bandcamp's app or the browser. Remove takes the row off at once, with Undo on the line below; a removed fan is a Not for me of kind `fan`, synced to the server like the rest (021), and never shown again on any device, whatever the next night lists.

## Out of scope

- The extension (the person: "No need for the extension").
- Following from the app (Bandpass never follows on the person's behalf; the press opens the page where they follow).
- Unfollow suggestions.
- The night reading Not for me: removed fans stay in the file and the phone leaves them out. `shortcut:` 200 per night covers going through the list at one's own pace; if removals pass 150, the night should read the negatives.
- Keeping the scorer between nights: it is trained each night, about five minutes of the night's CPU.
