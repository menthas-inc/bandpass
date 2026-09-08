# Architecture

> The shape, not the schedule. Detailed choices are in `decisions.md`; the stack is in `stack.md`.

## Components

- **Content script** (per bandcamp.com page load). Reads the page through the host adapters, mounts the kit at the zones direction 1A chose (`FilterRail` fixed in the left gutter, `PlayerBar` fixed at the bottom with its drawers, `FeedReceipt` above the story list, `StoryBadge` and `TrackCount` on the art), each in its own shadow root, and forwards actions to the worker. It has no network code of its own beyond same-origin Bandcamp calls the adapters make on the person's behalf. It fails closed: any error inside a Bandpass root is caught there and the page is untouched (BP-1).
- **Host adapters** (`src/host/`). The only code that knows Bandcamp's selectors, page data keys and endpoints. One module per page or surface, each with a fixture test (BP-4). They rate-limit and back off.
- **Background service worker.** The message hub, the only client of our server, the owner of alarms, of the sync queue, and of the background scheduler that runs every Bandcamp request a person did not directly trigger. Holds nothing in memory that matters (BP-8).
- **Playback** (pending the continuity decision in `decisions.md`). Recommended shape: an offscreen document owned by the worker holds the `<audio>` element and the queue; the in-page `PlayerBar` is a projection of that state and re-attaches on every page load, so music survives navigation.
- **Side panel.** Not in the current design. Reserved as the fallback host for playback if the offscreen route fails review.
- **Popup.** Toggles and status. Closes on blur, so nothing that needs attention lives here.
- **Storage.** `chrome.storage` and IndexedDB, written first, synced later (BP-7).
- **Server.** Accounts, sync, and features that need a server. Receives Bandpass data only (BP-3, BP-6).

## The path an action takes

1. The person clicks a Bandpass control: a chip on a card, a row in the rail, a transport button on the bar.
2. The content script resolves the item through the feed adapter (item id, band id, tralbum key from the card's data attributes, or the page's `track_list` entry) and sends a typed message to the worker.
3. The worker writes the local state first and answers, so the UI updates at once.
4. If the action touches Bandcamp (a wishlist toggle, older stories), the adapter performs that call from the page context with the person's session and a crumb read from the page, and reports the outcome.
5. If the state syncs, the worker enqueues it; the sync loop drains the queue when the server is reachable and marks items pending until then.

## Boundaries

- Bandcamp credentials cross no boundary: they stay in the page context and the browser's cookie jar (BP-3).
- Untrusted data crosses into the DOM only as text or through an escaping renderer (SEC-1).
- The manifest is the permission boundary and changes only with a spec line justifying it (BP-5).
- The adapter folder is the change boundary for anything Bandcamp moves (BP-4).

## Scale posture

One person, one browser, a collection in the low thousands. Everything list-shaped is paged locally. Background enrichment goes through one scheduler with a budget, so the request rate is bounded by the scheduler, not by how much the person owns. The server's load is one sync queue per person, small and bursty.
