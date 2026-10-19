# After round 3: shrink the crawl database (the person's call, 2026-10-18)

The person agreed: a future app fetches price, stock, streams and the login live at runtime, so the crawl keeps only training data plus what a list needs to draw itself.

Measured on 300 collection pages: compression alone 7.9×, dropping fields alone 2.9×, both 18× (11 GB of pages to about 0.6 GB).

**Keep**
- Collection items:
  - ids: fan, item type and id, tralbum type and id, album, band, label (id and name), genre;
  - dates: purchased, added, updated;
  - also-collected count, token, hidden or private, index;
  - titles: item, album, band; band location; item and band URLs;
  - art: item art id, band image id;
  - playing and buying: featured track id, number of streamable tracks, purchasable, sale item id and type.
- Collection top level: `more_available`, `last_token`.
- Buyer lists: fan id, username, URL, name, image id, mod_date, token, item type and id; top level `more_*`.

**Drop**
- Player:
  - `listen_in_app_url`, the other `featured_track_*` fields, `tracklists`;
  - `service_*`, `redownload_urls`.
- Art duplicates: `item_art`, `item_art_url`, `item_art_ids`.
- Store and merch:
  - `price`, `currency`, `discount`, `package_details`, `merch_*`, `variant_id`;
  - `is_preorder`, `is_giftable`, `licensed_item`, `download_available`, `has_digital_download`, `require_email`;
  - subscription fields, `releases`, `release_count`, `message_count`.
- Third parties' personal text: `gift_sender_name`, `gift_sender_note`, `gift_recipient_name`, `gift_id`, and `why` (pages and buyer lists).
- Derivable or unused: `url_hints`; on buyer lists `fav_track_title`, `featured_track_id`, `is_montage_image`, `reviews`; on pages the top-level `item_lookup`, `purchase_infos`, `collectors`.

**Steps**
1. Trim on save in the crawl service, using a whitelist with a test.
2. Compress bodies, with one read helper shared by every reader: ring, graph extract, dataset builder, harness.
3. Write a compacted copy of crawl.db, verify it row for row against the original, then switch. The person deletes the old file; never delete it ourselves.
4. Delete the older snapshot (crawl-20261018T183556.db, 11 GB) once round 3's pins are no longer needed.

## Progress

**2026-10-19.**
- Step 1 is done: `trim()` in `crawler/queue.mjs` runs on every stored answer, with tests.
- The readers needed four additions to the keep list:
  - album tracklists, as track id, number and duration;
  - `featured_track_number` and `featured_track_is_custom`;
  - buyers' `featured_track_id`;
  - reviews, kept as fan ids so the count survives.
- New pages store at about 78 KB, down from 222 KB.
- Step 4 is done: three older snapshots were verified as prefixes (PINS.md) and removed. One is kept, crawl-20261019T093224.db.
- Steps 2 and 3 (compress, then rewrite the old rows into a verified copy) are still to do. They change every reader and the stored file, so they wait for the person's go-ahead.

**2026-10-19, later.**
- Steps 2 and 3 are done.
  - New answers are stored deflated (`queue.mjs`).
  - Every reader goes through one helper: `readBody` in Node, `lib/body.py` in Python (`text()`, plus `unz()` inside SQL).
  - `crawler/compact.mjs` built a compacted copy, 1.8 GB from 22 GB. It was verified row for row on all five tables (130,510 responses) and switched in as `data/crawl.db`.
- The old 22 GB file was deleted at the person's request (2026-10-19).
- The only snapshot is now crawl-20261019T153711.db (1.8 GB). The 20 GB one is recorded in PINS.md and removed.
- Not switched to the helper (old or stopped, and they fail on new rows): `policies/ring/run.py` (v0), `harness/bg_round0.py`, and the per-round scripts under `research/r0` to `research/r3`.
