// The crawl queue: jobs by priority, answers kept raw and reused while fresh, paging by the answer's own
// cursor, a lease on a job in flight, and the rate gate in front of every call. Run: node --test "ml/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { Queue, ENDPOINTS, validate, classify, keyOf, nextPage, trim, readBody } from "./queue.mjs";
import { RateController } from "./rate.mjs";
import { Archive } from "./archive.mjs";
import { sha } from "./wire.mjs";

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

test("one call in flight: no job is handed out while one is out, whoever asks, until it is answered or its minute is up (024 AC-7)", () => {
  let now = 0; const db = new DatabaseSync(":memory:"); const q = new Queue(db, new RateController(), { now: () => now });
  for (let i = 1; i <= 3; i++) q.enqueue({ endpoint: "band_details", params: { band_id: i } });
  const a = q.next();
  now = 5_000;   // the rate would allow another; the call that is out does not
  assert.deepEqual(q.next(), { waitMs: 250 });
  assert.deepEqual(q.next("another-worker"), { waitMs: 250 });
  q.result({ id: a.job.id, status: 200, ms: 100, body: json({ id: 1 }) });
  const b = q.next();
  assert.deepEqual(b.job.params, { band_id: 2 });
  now = 5_000 + 61_000;   // never answered: its lease ends, and it is the one handed out again
  assert.equal(q.next().job.id, b.job.id);
});

test("a batch of jobs is taken whole or not at all, a thousand at most", () => {
  const q = fresh(); const count = () => q.db.prepare("select count(*) n from jobs").get().n;
  const good = (i) => ({ endpoint: "band_details", params: { band_id: i } });
  assert.throws(() => q.enqueue([good(1), good(2), { endpoint: "cart_add", params: {} }, good(3)]), /endpoint/);
  assert.equal(count(), 0);
  assert.throws(() => q.enqueue(Array.from({ length: 1_001 }, (_, i) => good(i))), /thousand/);
  assert.equal(count(), 0);
  assert.equal(q.enqueue(Array.from({ length: 1_000 }, (_, i) => good(i))).length, 1_000);
});

test("a release's details are kept without their prose (about, credits): date and tags stay (the person, 2026-11-24)", () => {
  const q = fresh();
  const [id] = q.enqueue({ endpoint: "tralbum_details", params: { band_id: 9, tralbum_type: "a", tralbum_id: 5 } });
  const kept = { id: 5, type: "a", release_date: 1762923738, tags: [{ name: "Dance", norm_name: "dance", isloc: false }], tracks: [{ track_id: 1, title: "t" }] };
  const j = q.next().job; q.result({ id: j.id, status: 200, ms: 50, body: json({ ...kept, about: "prose", credits: "prose" }) });
  assert.deepEqual(q.detail(id).response.body, kept);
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

// 006 slice E (AC-33): the next page's cursor outlives the body.
test("an answer's cursor is kept as it lands: the next page's token, or '' when the read ends there", () => {
  let now = 0; const db = new DatabaseSync(":memory:"); const q = new Queue(db, new RateController(), { now: () => now });
  q.enqueue({ endpoint: "collection_items", params: { fan_id: 1 } }, { endpoint: "band_details", params: { band_id: 2 } }, { endpoint: "collectors", params: { tralbum_type: "a", tralbum_id: 5 } });
  let j = q.next().job; q.result({ id: j.id, status: 200, ms: 10, body: json({ items: [{ token: "5:2:a::" }], more_available: true, last_token: "9:9:a::" }) });
  now += 1_000; j = q.next().job; q.result({ id: j.id, status: 200, ms: 10, body: json({ id: 2 }) });
  now += 1_000; j = q.next().job; q.result({ id: j.id, status: 200, ms: 10, body: json({ thumbs: [{ fan_id: 1, token: "x" }], more_thumbs_available: true }) });
  assert.deepEqual(db.prepare("select next from responses order by id").all().map((r) => r.next), ["5:2:a::", "", "x"]);
});

test("a fresh answer with no body and a stored cursor continues a paged read; with neither, the job is asked again, never marked done", () => {
  let now = 0; const db = new DatabaseSync(":memory:"); const q = new Queue(db, new RateController(), { now: () => now });
  q.enqueue({ endpoint: "collection_items", params: { fan_id: 1 } }, { endpoint: "collection_items", params: { fan_id: 2 } }, { endpoint: "band_details", params: { band_id: 3 } });
  for (const body of [{ items: [{ token: "5:2:a::" }], more_available: true }, { items: [{ token: "6:2:a::" }], more_available: true }, { id: 3 }]) { const j = q.next().job; q.result({ id: j.id, status: 200, ms: 10, body: json(body) }); now += 1_000; }
  // The bodies go (E4); fan 2's answer is from before the column, so it has no cursor either.
  db.exec("update responses set body = ''; update responses set next = null where key like '%\"fan_id\":2%'");
  const [a, b, c] = q.enqueue({ endpoint: "collection_items", params: { fan_id: 1 }, pages: 2 }, { endpoint: "collection_items", params: { fan_id: 2 }, pages: 2 }, { endpoint: "band_details", params: { band_id: 3 } });
  assert.equal(q.job(a).state, "done");
  assert.equal(q.job(c).state, "done", "an answer whose read ended there is still an answer");
  assert.equal(q.job(b).state, "queued", "no body and no cursor: asked again");
  assert.deepEqual(db.prepare("select params from jobs where parent = ?").all(a).map((r) => JSON.parse(r.params)), [{ fan_id: 1, older_than_token: "5:2:a::" }]);
  assert.equal(db.prepare("select count(*) n from jobs where parent = ?").get(b).n, 0);
});

test("a database from before the column works as it did: nothing is added to it by the queue", () => {
  let now = 0; const db = new DatabaseSync(":memory:");
  db.exec("create table responses(id integer primary key, endpoint text not null, key text not null, params text not null, fetched_at integer not null, status integer not null, ms integer not null, outcome text not null, body text not null)");
  const q = new Queue(db, new RateController(), { now: () => now });
  q.enqueue({ endpoint: "collection_items", params: { fan_id: 1 }, pages: 2 });
  const j = q.next().job; q.result({ id: j.id, status: 200, ms: 10, body: json({ items: [{ token: "5:2:a::" }], more_available: true }) });
  now += 1_000;
  assert.deepEqual(q.next().job.params, { fan_id: 1, older_than_token: "5:2:a::" });
  q.enqueue({ endpoint: "collection_items", params: { fan_id: 1 }, pages: 2, max_age_s: 3_600 });
  assert.equal(db.prepare("select count(*) n from jobs where state = 'done'").get().n, 2, "the cached page is reused from its body");
  assert.deepEqual(db.prepare("pragma table_info(responses)").all().map((c) => c.name).includes("next"), false);
});

test("stored answers after an id come oldest first with their bodies parsed, whoever asked; a body that is gone is null", () => {
  let now = 0; const db = new DatabaseSync(":memory:"); const q = new Queue(db, new RateController(), { now: () => now });
  q.enqueue({ endpoint: "band_details", params: { band_id: 1 }, requester: "a" }, { endpoint: "band_details", params: { band_id: 2 }, requester: "b" }, { endpoint: "band_details", params: { band_id: 3 } });
  for (const n of [1, 2, 3]) { const j = q.next().job; q.result({ id: j.id, status: 200, ms: 10, body: json({ id: n }) }); now += 1_000; }
  db.exec("update responses set body = '' where id = 3");
  assert.deepEqual(q.answers(1, 10), [
    { id: 2, endpoint: "band_details", params: { band_id: 2 }, fetched_at: 1_000, outcome: "ok", body: { id: 2 } },
    { id: 3, endpoint: "band_details", params: { band_id: 3 }, fetched_at: 2_000, outcome: "ok", body: null }]);
  assert.deepEqual(q.answers(0, 1).map((a) => a.id), [1]);
});

test("a job's detail carries its answer; an answer whose body the Mac let go of says it is on the server", () => {
  let now = 0; const db = new DatabaseSync(":memory:"); const q = new Queue(db, new RateController(), { now: () => now });
  const [id, waiting] = q.enqueue({ endpoint: "band_details", params: { band_id: 1 } }, { endpoint: "band_details", params: { band_id: 2 } });
  const j = q.next().job; q.result({ id: j.id, status: 200, ms: 10, body: json({ id: 1 }) });
  assert.deepEqual(q.detail(id).response, { status: 200, outcome: "ok", fetched_at: 0, body: { id: 1 } });
  assert.equal(q.detail(waiting).response, null);
  assert.equal(q.detail(99), null);
  db.exec("update responses set body = ''");
  const gone = q.detail(id).response;
  assert.equal(gone.body, null);
  assert.match(gone.gone, /on the Bandpass server/);
});

// Spec 024 AC-3: the queue's endpoint names and the host adapter's (src/host/research.ts) are one list, held by one fixture.
test("the endpoint names are the ones the host adapter's fixture maps to requests", async () => {
  const { readFileSync } = await import("node:fs");
  const fixture = JSON.parse(readFileSync(new URL("../src/host/__fixtures__/research-requests.json", import.meta.url), "utf8"));
  assert.deepEqual([...new Set(fixture.cases.map((c) => c.endpoint))].sort(), Object.keys(ENDPOINTS).sort());
  for (const c of fixture.cases) validate(c.endpoint, c.params);
});

// ---- spec 024 slice A: the queue on the server, beside the archive it stores into ----
const STREAM = "https://bandcamp.com/stream_redirect?enc=mp3-128&track_id=11&ts=1&t=placeholder";
/** The server's queue on an empty file: the archive first, as main.mjs builds them. */
function served(o = {}) {
  const t = { now: 1_000_000 }; const db = new DatabaseSync(":memory:"); const archive = new Archive(db); const rate = new RateController();
  const q = new Queue(db, rate, { now: () => t.now, archive, ...o });
  const count = (table) => db.prepare(`select count(*) n from ${table}`).get().n;
  return { t, db, archive, rate, q, count };
}
const page = (n, more = true) => json({ items: Array.from({ length: n }, (_, i) => ({ tralbum_type: "a", tralbum_id: i + 1, token: `1:${i + 1}:a::` })), more_available: more, last_token: "1:20:a::" });

test("the server's queue makes no answers table of its own: the archive's, with its checksum, is the only one", () => {
  const db = new DatabaseSync(":memory:");
  new Queue(db, new RateController(), { archive: { add: () => 1 } });   // even built first, on an empty file
  const tables = () => db.prepare("select name from sqlite_master where type = 'table' order by name").all().map((r) => r.name);
  assert.deepEqual(tables(), ["answer_job", "calls", "jobs", "kv"]);
  new Archive(db);
  assert.ok(db.prepare("pragma table_info(responses)").all().some((c) => c.name === "sha"));
});

test("an answer the archive already holds, as the upload stored it, completes a job without a call and pages on from its cursor (024 AC-8)", () => {
  const { t, archive, q, db } = served();
  archive.add({ endpoint: "collection_items", key: keyOf("collection_items", { fan_id: 7 }), params: json({ fan_id: 7 }), fetched_at: t.now - 60_000, status: 200, ms: 50, outcome: "ok", requesters: ["listed"], priority: 50, text: page(100) });
  const [id] = q.enqueue({ endpoint: "collection_items", params: { fan_id: 7 }, pages: 2 });
  assert.equal(q.job(id).state, "done");
  const next = db.prepare("select params, state, parent from jobs where id != ?").get(id);
  assert.deepEqual([JSON.parse(next.params), next.state, next.parent], [{ fan_id: 7, older_than_token: "1:100:a::" }, "queued", id]);
});

test("a handout carries a lease and the server's time; the answer is stored once, as the job's and the clock's, with who brought it (024 AC-12)", () => {
  const { t, q, archive, db, count } = served();
  const [id] = q.enqueue({ endpoint: "band_details", params: { band_id: 3 }, requester: "bg-ring1", priority: -1 });
  const { job } = q.next();
  assert.match(job.lease, /^[0-9a-f]{32}$/);
  assert.equal(job.now, t.now);
  t.now += 400;
  // What a worker sends beyond the status, the time and the text is not read.
  q.result({ id, lease: job.lease, status: 200, ms: 120, body: '{"id":3}', endpoint: "collectors", key: "forged", outcome: "client", fetched_at: 1 }, { keyNo: 4 });
  const [r] = archive.rows(1, 1);
  assert.deepEqual({ ...r, body: readBody(r.body) }, { id: 1, endpoint: "band_details", key: keyOf("band_details", { band_id: 3 }), params: '{"band_id":3}', fetched_at: t.now, status: 200, ms: 120, outcome: "ok", requesters: '["bg-ring1"]', priority: -1, body: '{"id":3}', sha: sha('{"id":3}') });
  assert.deepEqual({ ...db.prepare("select * from answer_job").get() }, { response_id: 1, job_id: id, key_no: 4, at: t.now });
  assert.deepEqual([q.job(id).state, q.job(id).response_id], ["done", 1]);
  q.result({ id, lease: job.lease, status: 200, ms: 120, body: '{"id":3}' });   // the same answer again
  assert.equal(count("responses"), 1);
});

test("an answer under no lease this queue gave is nothing: not stored, not counted, not told to the rate (024 AC-12)", () => {
  const { q, rate, count } = served();
  const [id] = q.enqueue({ endpoint: "band_details", params: { band_id: 3 } });
  const { job } = q.next();
  // A worker's key cannot be made a lever on the rate: a made-up 429 for a job it does not hold pauses nothing.
  for (const lease of [undefined, "", "0".repeat(32), job.lease.slice(1)]) assert.deepEqual(q.result({ id, lease, status: 429, ms: 100, body: "", retryAfterMs: 3_600_000 }), { outcome: "unleased", stored: false });
  assert.deepEqual(q.result({ id: 999, lease: job.lease, status: 429, ms: 100, body: "" }), { outcome: "unleased", stored: false });
  assert.deepEqual([count("responses"), count("calls"), rate.paused(1_000_000), q.unleased], [0, 0, false, 5]);
  assert.equal(q.job(id).state, "running");
});

test("an answer that arrives after its lease ended is counted once and not stored: a late 429 still pauses the crawl (024 AC-9)", () => {
  const { t, q, rate, count } = served();
  const [id] = q.enqueue({ endpoint: "band_details", params: { band_id: 3 } });
  const { job } = q.next();
  t.now += 61_000; const again = q.next();   // the lease ended; the job is out again under a new one
  assert.notEqual(again.job.lease, job.lease);
  assert.deepEqual(q.result({ id, lease: job.lease, status: 429, ms: 100, body: "" }), { outcome: "rate", stored: false });   // the first call's answer, late
  assert.equal(count("calls"), 1);
  assert.ok(rate.paused(t.now));
  assert.equal(rate.events.at(-1).reason, "rate");
  assert.deepEqual(q.result({ id, lease: job.lease, status: 429, ms: 100, body: "" }), { outcome: "unleased", stored: false });   // once
  t.now += 61_000; q.next(); assert.ok(q.spent.has(again.job.lease));   // the second lease ended too
  t.now += 6 * 60_000; q.next();
  assert.ok(!q.spent.has(again.job.lease));   // an ended lease is remembered five minutes, no longer
});

test("a page's cursor that is not a cursor queues nothing: what an answer says is checked like what a person asks", () => {
  const { q, count } = served();
  const [id] = q.enqueue({ endpoint: "collectors", params: { tralbum_type: "a", tralbum_id: 2 }, pages: 3 });
  const { job } = q.next();
  q.result({ id, lease: job.lease, status: 200, ms: 100, body: json({ thumbs: [{ fan_id: 1, token: { $ne: "x".repeat(5_000) } }], more_thumbs_available: true }) });
  assert.equal(q.job(id).state, "done");
  assert.equal(count("jobs"), 1);
});

test("an answer too deep to read fails its job and stores nothing; the crawl goes on", () => {
  const { t, q, rate, count } = served();
  const [id] = q.enqueue({ endpoint: "band_details", params: { band_id: 3 } });
  const { job } = q.next();
  assert.deepEqual(q.result({ id, lease: job.lease, status: 200, ms: 100, body: `${'{"a":'.repeat(20_000)}1${"}".repeat(20_000)}` }), { outcome: "unreadable", stored: false });
  assert.deepEqual([count("responses"), q.job(id).state, q.job(id).error, rate.paused(t.now)], [0, "failed", "unreadable", false]);
});


test("storing an answer, its record and its job's end is one step: a failure leaves none of them", () => {
  const { q, db, count } = served();
  const [id] = q.enqueue({ endpoint: "band_details", params: { band_id: 3 } });
  const { job } = q.next();
  db.exec("drop table answer_job");
  assert.throws(() => q.result({ id, lease: job.lease, status: 200, ms: 100, body: '{"id":3}' }));
  assert.equal(count("responses"), 0);
  assert.equal(q.job(id).state, "running");
});

test("an answer in which a stream address is left is refused, its job failed and the crawl paused for a person to look (024 AC-11)", () => {
  const { t, q, rate, count } = served();
  const [id] = q.enqueue({ endpoint: "tralbum_details", params: { band_id: 1, tralbum_type: "a", tralbum_id: 2 } });
  const { job } = q.next();
  assert.deepEqual(q.result({ id, lease: job.lease, status: 200, ms: 100, body: json({ tracks: [{ streaming_url: { "mp3-128": STREAM } }] }) }), { outcome: "dirty", stored: false });
  assert.equal(count("responses"), 0);
  assert.deepEqual([q.job(id).state, q.job(id).error], ["failed", "dirty"]);
  assert.ok(rate.pausedUntil >= t.now + 23 * 3_600_000);
  assert.deepEqual(rate.events.at(-1), { at: t.now, type: "dirty", job: id });
});

test("a fan page with a private item is stored with it, trimmed like any other (024 change 6)", () => {
  const { q, archive } = served();
  const [id] = q.enqueue({ endpoint: "collection_items", params: { fan_id: 7 } });
  const { job } = q.next();
  q.result({ id, lease: job.lease, status: 200, ms: 100, body: json({ items: [{ tralbum_type: "a", tralbum_id: 1, is_private: true, token: "1:1:a::", gift_note: "x" }], more_available: false }) });
  assert.deepEqual(JSON.parse(archive.get(1).text).items, [{ tralbum_type: "a", tralbum_id: 1, is_private: true, token: "1:1:a::" }]);
});

test("below the free space it is told to keep, nothing is handed out", () => {
  let free = 10; const { q } = served({ free: () => free, minFree: 5 });
  q.enqueue({ endpoint: "band_details", params: { band_id: 3 } });
  free = 4;
  assert.deepEqual(q.next(), { waitMs: 60_000 });
  free = 6;
  assert.ok(q.next().job);
});
