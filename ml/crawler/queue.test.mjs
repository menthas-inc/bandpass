// The crawl queue: jobs by priority, answers kept raw and reused while fresh, paging by the answer's own
// cursor, a lease on a job in flight, and the rate gate in front of every call. Run: node --test "ml/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { Queue, classify, keyOf, nextPage, trim, readBody } from "./queue.mjs";
import { RateController } from "./rate.mjs";

const fresh = (now = 0) => { const db = new DatabaseSync(":memory:"); return new Queue(db, new RateController(), { now: () => now }); };
const json = (o) => JSON.stringify(o);

test("refuses an endpoint outside the list and a param of the wrong kind", () => {
  const q = fresh();
  assert.throws(() => q.enqueue({ endpoint: "cart_add", params: {} }), /endpoint/);
  assert.throws(() => q.enqueue({ endpoint: "band_details", params: { band_id: "x" } }), /band_id/);
  assert.throws(() => q.enqueue({ endpoint: "collection_items", params: { fan_id: 1, extra: 2 } }), /extra/);
});

test("hands out the highest priority first, one call at a time, paced by the rate", () => {
  let now = 0; const db = new DatabaseSync(":memory:"); const q = new Queue(db, new RateController(), { now: () => now });
  q.enqueue({ endpoint: "band_details", params: { band_id: 1 } });
  q.enqueue({ endpoint: "band_details", params: { band_id: 2 }, priority: 5 });
  const a = q.next();
  assert.deepEqual(a.job.params, { band_id: 2 });
  assert.equal(q.next().waitMs, 1_000);
  q.result({ id: a.job.id, status: 200, ms: 100, body: json({ id: 2 }) });
  now = 1_000;
  assert.deepEqual(q.next().job.params, { band_id: 1 });
});

test("an answer still fresh is reused without a call; an older one is asked again", () => {
  let now = 0; const db = new DatabaseSync(":memory:"); const q = new Queue(db, new RateController(), { now: () => now });
  const id = q.enqueue({ endpoint: "band_details", params: { band_id: 7 } })[0];
  const j = q.next().job; q.result({ id: j.id, status: 200, ms: 50, body: json({ id: 7 }) });
  now = 10_000;
  const again = q.enqueue({ endpoint: "band_details", params: { band_id: 7 } })[0];
  assert.equal(q.job(again).state, "done");
  assert.equal(q.job(again).response_id, q.job(id).response_id);
  const old = q.enqueue({ endpoint: "band_details", params: { band_id: 7 }, max_age_s: 5 })[0];
  assert.equal(q.job(old).state, "queued");
});

test("pages follow the answer's cursor until the pages asked for are done, cached pages included", () => {
  let now = 0; const db = new DatabaseSync(":memory:"); const q = new Queue(db, new RateController(), { now: () => now });
  q.enqueue({ endpoint: "collection_items", params: { fan_id: 9 }, pages: 2 });
  let j = q.next().job; q.result({ id: j.id, status: 200, ms: 50, body: json({ items: [], more_available: true, last_token: "t1" }) });
  now += 1_000; j = q.next().job;
  assert.deepEqual(j.params, { fan_id: 9, older_than_token: "t1" });
  q.result({ id: j.id, status: 200, ms: 50, body: json({ items: [], more_available: true, last_token: "t2" }) });
  now += 1_000;
  assert.equal(q.next().waitMs > 0, true); // two pages asked for: no third
  // Buyer lists page from the last thumb's token, through the thumbs call.
  q.enqueue({ endpoint: "collectors", params: { tralbum_type: "a", tralbum_id: 5 }, pages: 3 });
  j = q.next().job; q.result({ id: j.id, status: 200, ms: 50, body: json({ thumbs: [{ fan_id: 1, token: "x" }], more_thumbs_available: true }) });
  now += 1_000; j = q.next().job;
  assert.deepEqual(j.params, { tralbum_type: "a", tralbum_id: 5, token: "x" });
});

test("a challenge or a 429 puts the job back and tells the rate; three failures fail it; a job not answered in a minute goes back", () => {
  let now = 0; const db = new DatabaseSync(":memory:"); const rate = new RateController(); const q = new Queue(db, rate, { now: () => now });
  const [id] = q.enqueue({ endpoint: "band_details", params: { band_id: 3 } });
  let j = q.next().job;
  q.result({ id: j.id, status: 200, ms: 50, body: "<html><title>Client Challenge</title></html>" });
  assert.equal(q.job(id).state, "queued");
  assert.equal(rate.events.at(-1).reason, "challenge");
  assert.ok(rate.events.at(-1).windows.minute >= 1);
  now = rate.pausedUntil; rate.resetCeiling(now); rate.set(1_000, now);
  j = q.next().job; now += 60_001;
  assert.equal(q.next().job.id, id); // the lease ran out
  for (let i = 0; i < 3; i++) { now += 70_000; const k = q.next().job; if (k) q.result({ id: k.id, status: 0, ms: 0, body: "" }); }
  assert.equal(q.job(id).state, "failed");
});

test("classifies answers and keys them by endpoint and sorted params", () => {
  assert.equal(classify(200, "{}"), "ok");
  assert.equal(classify(200, "<title>Client Challenge</title>"), "challenge");
  assert.equal(classify(429, ""), "rate");
  assert.equal(classify(404, ""), "client");
  assert.equal(classify(503, ""), "server");
  assert.equal(classify(0, ""), "network");
  assert.equal(keyOf("band_details", { band_id: 1 }), keyOf("band_details", { band_id: 1 }));
  assert.equal(keyOf("collection_items", { older_than_token: "a", fan_id: 1 }), 'collection_items {"fan_id":1,"older_than_token":"a"}');
});

test("a fan's next page starts from the last item's own token, not last_token (which points at the twentieth)", () => {
  const items = Array.from({ length: 100 }, (_, i) => ({ token: `17915026${String(i).padStart(2, "0")}:${i + 1}:a::` }));
  const body = JSON.stringify({ items, more_available: true, last_token: items[19].token });
  assert.deepEqual(nextPage("collection_items", { fan_id: 1 }, body), { fan_id: 1, older_than_token: items[99].token });
  assert.deepEqual(nextPage("following_fans", { fan_id: 1 }, JSON.stringify({ followeers: [{}], more_available: true, last_token: "1:2:a::" })), { fan_id: 1, older_than_token: "1:2:a::" });
});

test("several fetchers take turns at the one rate; a fetcher silent for ten seconds loses its turn", () => {
  let now = 0; const db = new DatabaseSync(":memory:"); const q = new Queue(db, new RateController(), { now: () => now });
  for (let i = 1; i <= 5; i++) q.enqueue({ endpoint: "band_details", params: { band_id: i } });
  const done = (n) => q.result({ id: n.job.id, status: 200, ms: 100, body: json({ id: 1 }) });
  done(q.next("a"));
  assert.equal(q.next("b").waitMs, 1_000);
  now = 1_000;
  assert.ok(!q.next("a").job, "b's turn");
  done(q.next("b"));
  now = 2_000;
  assert.ok(!q.next("b").job, "a's turn");
  done(q.next("a"));
  now = 20_000;
  assert.ok(q.next("a").job, "b went quiet");
  assert.deepEqual(q.fetchers(now).map((f) => f.id), ["a"]);
});

test("a page keeps what the dataset and a list display need, and drops player, store and third parties' text (ml/AFTER-R3.md)", () => {
  const item = { fan_id: 1, item_type: "a", item_id: 2, tralbum_type: "a", tralbum_id: 2, album_id: 2, band_id: 3, label_id: 4, label: "L", genre_id: 5,
    purchased: "01 Oct 2026 10:00:00 GMT", added: "x", updated: "y", also_collected_count: 7, token: "1:2:a::", hidden: null, is_private: false, index: 0,
    item_title: "T", album_title: "A", band_name: "B", band_location: "C", item_url: "u", band_url: "v", item_art_id: 8, band_image_id: 9,
    featured_track: 10, featured_track_number: 1, featured_track_is_custom: false, num_streamable_tracks: 4, is_purchasable: true, sale_item_id: 11, sale_item_type: "a",
    listen_in_app_url: "big", featured_track_url: "x", featured_track_title: "x", item_art: { url: "x" }, item_art_url: "x", url_hints: {}, price: 7, currency: "USD",
    package_details: "x", merch_snapshot: {}, gift_sender_name: "someone", gift_sender_note: "note", gift_recipient_name: "r", gift_id: 1, why: "my review" };
  const body = JSON.stringify({ items: [item], more_available: true, last_token: "z", item_lookup: { a: 1 }, redownload_urls: { a: 1 },
    tracklists: { a2: [{ id: 20, track_number: 1, duration: 200.5, title: "t", file: { "mp3-128": "signed" } }] } });
  const out = JSON.parse(trim("collection_items", body));
  const keep = ["fan_id", "item_type", "item_id", "tralbum_type", "tralbum_id", "album_id", "band_id", "label_id", "label", "genre_id", "purchased", "added", "updated",
    "also_collected_count", "token", "hidden", "is_private", "index", "item_title", "album_title", "band_name", "band_location", "item_url", "band_url", "item_art_id",
    "band_image_id", "featured_track", "featured_track_number", "featured_track_is_custom", "num_streamable_tracks", "is_purchasable", "sale_item_id", "sale_item_type"];
  assert.deepEqual(Object.keys(out.items[0]).sort(), keep.sort());
  assert.deepEqual(out.tracklists, { a2: [{ id: 20, track_number: 1, duration: 200.5 }] });
  assert.deepEqual(Object.keys(out).sort(), ["items", "last_token", "more_available", "tracklists"]);
  const list = JSON.parse(trim("collectors", JSON.stringify({ thumbs: [{ fan_id: 1, username: "u", url: "https://bandcamp.com/u", name: "N", image_id: 2, mod_date: "d", token: "t",
    item_type: "a", item_id: 3, featured_track_id: 4, fav_track_title: "x", is_montage_image: false, why: "text" }], more_thumbs_available: true, reviews: [{ fan_id: 5, why: "text" }] })));
  assert.deepEqual(Object.keys(list.thumbs[0]).sort(), ["fan_id", "featured_track_id", "image_id", "item_id", "item_type", "mod_date", "name", "token", "url", "username"]);
  assert.deepEqual(list.reviews, [{ fan_id: 5 }]);
  assert.equal(list.more_thumbs_available, true);
  assert.equal(trim("collection_items", "<html>challenge</html>"), "<html>challenge</html>");
  assert.equal(trim("band_details", '{"id":1,"bio":"x"}'), '{"id":1,"bio":"x"}');
});

test("the queue stores the trimmed body and still pages from the full answer", () => {
  let now = 0; const db = new DatabaseSync(":memory:"); const q = new Queue(db, new RateController(), { now: () => now });
  q.enqueue({ endpoint: "collection_items", params: { fan_id: 1 }, pages: 2 });
  const j = q.next();
  q.result({ id: j.job.id, status: 200, ms: 10, body: JSON.stringify({ items: [{ tralbum_type: "a", tralbum_id: 2, token: "5:2:a::", why: "text" }], more_available: true, last_token: "9:9:a::" }) });
  const raw = db.prepare("select body from responses").get().body;
  assert.ok(raw instanceof Uint8Array, "stored compressed");
  assert.deepEqual(JSON.parse(readBody(raw)).items[0], { tralbum_type: "a", tralbum_id: 2, token: "5:2:a::" });
  now = 1_100;
  assert.deepEqual(q.next().job.params, { fan_id: 1, older_than_token: "5:2:a::" });
});

test("readBody reads a compressed body and an old plain one alike; a cached page still pages on", () => {
  assert.equal(readBody("plain"), "plain");
  let now = 0; const db = new DatabaseSync(":memory:"); const q = new Queue(db, new RateController(), { now: () => now });
  q.enqueue({ endpoint: "collection_items", params: { fan_id: 1 } });
  const j = q.next();
  q.result({ id: j.job.id, status: 200, ms: 10, body: JSON.stringify({ items: [{ tralbum_type: "a", tralbum_id: 2, token: "5:2:a::" }], more_available: true }) });
  q.enqueue({ endpoint: "collection_items", params: { fan_id: 1 }, pages: 2, max_age_s: 3_600 });
  now = 1_100;
  assert.deepEqual(q.next().job.params, { fan_id: 1, older_than_token: "5:2:a::" }, "the cached first page is read through readBody");
});
