// The guard (specs 006 AC-3, 022 AC-5): nothing the upload strips may be in an answer that is about to be kept for good.
// Run: node --test "server/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { strip, unclean } from "./guard.mjs";

const json = (o) => JSON.stringify(o);
const STREAM = "https://bandcamp.com/stream_redirect?enc=mp3-128&track_id=11&ts=1&t=placeholder";
const page = () => ({ items: [{ tralbum_type: "a", tralbum_id: 1 }, { tralbum_type: "a", tralbum_id: 2, is_private: true }, { tralbum_type: "t", tralbum_id: 3, hidden: 1 }], tracklists: { a1: [], a2: [], t3: [] } });

test("strip takes out a stream address, what an answer says about the viewer, and a fan page's private and hidden items, and says how many went", () => {
  const details = { tracks: [{ track_id: 1, streaming_url: { "mp3-128": STREAM } }], url: STREAM, title: "T" };
  assert.equal(strip("tralbum_details", details), 2);
  assert.deepEqual(details, { tracks: [{ track_id: 1 }], title: "T" });
  const viewer = { results: [{ item_id: 1, is_owned: false, is_wishlisted: null }] };
  assert.equal(strip("discover", viewer), 2);
  assert.deepEqual(viewer, { results: [{ item_id: 1 }] });
  const p = page();
  assert.equal(strip("collection_items", p), 2);
  assert.deepEqual(p, { items: [{ tralbum_type: "a", tralbum_id: 1 }], tracklists: { a1: [] } });
});

// Spec 024, change 6 (the person, 2026-12-02): what the crawl fetches from the handover on keeps a fan page's private and
// hidden items, with their flag. The upload's own strip does not change: its answers' checksums are worked out again from
// the Mac's copy (let-go.mjs, backlog.mjs), and must come out the same.
test("asked to keep them, strip leaves a fan page's private and hidden items and their tracklists, and still takes the rest", () => {
  const p = { ...page(), items: [...page().items, { tralbum_type: "a", tralbum_id: 4, is_wishlisted: true, featured: { "mp3-128": STREAM } }] };
  assert.equal(strip("collection_items", p, { keepPrivate: true }), 2);
  assert.deepEqual(p, { items: [...page().items, { tralbum_type: "a", tralbum_id: 4, featured: {} }], tracklists: { a1: [], a2: [], t3: [] } });
});

test("a kept answer may hold a private item: unclean names only a stream address or a viewer's field", () => {
  assert.equal(unclean("wishlist_items", json(page())), null);
  assert.equal(unclean("wishlist_items", json({ items: [{ tralbum_id: 2, is_private: true, is_owned: true }] })), "a field the upload strips");
});

test("only a fan page's items are private; another answer with such a field keeps them", () => {
  const b = { items: [{ is_private: true }] };
  assert.equal(strip("band_details", b), 0);
  assert.equal(b.items.length, 1);
});

test("a clean answer is clean, an error page and an answer that is not JSON included", () => {
  assert.equal(unclean("collection_items", json({ items: [{ tralbum_type: "a", tralbum_id: 1 }], more_available: false })), null);
  assert.equal(unclean("band_details", "<html>not json</html>"), null);
  assert.equal(unclean("collection_items", '{"error":true}'), null);
});

test("an answer holding anything strip would take out is named by what it is, never by its words", () => {
  for (const [endpoint, body] of [["tralbum_details", { tracks: [{ streaming_url: { "mp3-128": STREAM } }] }], ["discover", { results: [{ is_owned: true }] }]]) {
    const said = unclean(endpoint, json(body));
    assert.equal(said, "a field the upload strips", endpoint);
  }
  for (const text of [json({ bio: "listen at https://t4.bcbits.com/stream/abc/mp3-128/1" }), json({ d: "https://example.test/x?id=1&sig=abc" }), "not json stream_redirect"]) assert.equal(unclean("band_details", text), "a stream or signed address");
});
