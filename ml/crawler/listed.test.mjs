// The listed fans' public pages, read daily through the crawl (spec 006 AC-21). Run: node --test "ml/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { Queue } from "./queue.mjs";
import { RateController } from "./rate.mjs";
import { ListedFans } from "./listed.mjs";

const DAY = 86_400_000;
const json = (o) => JSON.stringify(o);
const item = (n) => ({ fan_id: 1, item_type: "album", item_id: n, tralbum_type: "a", tralbum_id: n, band_id: 9, token: `1:${n}:a::` });
const page = (ids, more = true) => json({ items: ids.map(item), more_available: more, last_token: `1:${ids.at(-1)}:a::` });
function setup(fans = [42]) {
  const clock = { now: 1_000_000 }; const db = new DatabaseSync(":memory:");
  const queue = new Queue(db, new RateController(), { now: () => clock.now });
  let list = fans; let down = false;
  const listed = new ListedFans({ queue, db, fetchFans: async () => { if (down) throw new Error("ECONNREFUSED"); return list; }, now: () => clock.now });
  const jobs = (state = "queued") => db.prepare("select endpoint, params, pages_left, max_age_s, requester, priority from jobs where state = ? order by id").all(state).map((j) => ({ ...j, params: JSON.parse(j.params) }));
  /** The fetcher's part: takes the next job and answers it. */
  const answer = (body) => { clock.now += 2_000; const n = queue.next(); assert.ok(n.job, "a job was due"); queue.result({ id: n.job.id, status: 200, ms: 5, body }); return n.job; };
  return { clock, db, queue, listed, jobs, answer, set: (o) => { list = o.fans ?? list; down = o.down ?? down; } };
}

test("asks for the first page of each listed fan's collection and wishlist, good for a day", async () => {
  const s = setup([42, 7]);
  assert.deepEqual(await s.listed.tick(), { fans: 2 });
  assert.deepEqual(s.jobs().map((j) => [j.endpoint, j.params.fan_id, j.pages_left, j.max_age_s, j.requester]), [
    ["collection_items", 42, 0, 86_400, "listed"], ["wishlist_items", 42, 0, 86_400, "listed"], ["collection_items", 7, 0, 86_400, "listed"], ["wishlist_items", 7, 0, 86_400, "listed"]]);
  assert.ok(s.jobs().every((j) => j.priority > 0));
});

test("an empty list, a server that is away and an id that is not one ask for nothing", async () => {
  const s = setup([]);
  assert.deepEqual(await s.listed.tick(), { fans: 0 }); assert.equal(s.jobs().length, 0);
  s.set({ down: true, fans: [42] });
  assert.deepEqual(await s.listed.tick(), { fans: 0 }); assert.equal(s.jobs().length, 0);
  s.set({ down: false, fans: ["42", -1, 1.5, null] });
  assert.deepEqual(await s.listed.tick(), { fans: 0 }); assert.equal(s.jobs().length, 0);
});

test("a fan read for the first time is read to the end", async () => {
  const s = setup(); await s.listed.tick();
  s.answer(page([30, 29, 28])); s.answer(page([5], false));        // the first pages of the collection and the wishlist
  await s.listed.tick();
  const deep = s.jobs().filter((j) => j.pages_left > 0);
  assert.deepEqual(deep.map((j) => [j.endpoint, j.params.older_than_token]), [["collection_items", "1:28:a::"]]);   // the wishlist's one page said there is no more
});

test("within the day nothing is asked again; the next day's first page that overlaps the last asks no deeper", async () => {
  const s = setup(); await s.listed.tick();
  s.answer(page([30, 29, 28], false)); s.answer(page([5], false));
  await s.listed.tick(); assert.equal(s.jobs().length, 0);                         // fresh: a job completes from the stored answer, no call
  s.clock.now += DAY + 1_000; await s.listed.tick();
  assert.deepEqual(s.jobs().map((j) => [j.endpoint, j.pages_left]), [["collection_items", 0], ["wishlist_items", 0]]);
  s.answer(page([32, 31, 30], false)); s.answer(page([5], false));                 // two new purchases; 30 was on yesterday's page
  await s.listed.tick();
  assert.equal(s.jobs().length, 0);
});

test("a first page that reaches past yesterday's asks for the pages between, once", async () => {
  const s = setup(); await s.listed.tick();
  s.answer(page([30, 29, 28], false)); s.answer(page([5], false));
  s.clock.now += DAY + 1_000; await s.listed.tick();
  s.answer(page([40, 39, 38])); s.answer(page([5], false));                        // a hundred bought in a day: none of yesterday's is on it
  await s.listed.tick();
  assert.deepEqual(s.jobs().map((j) => [j.endpoint, j.params.older_than_token, j.pages_left > 0]), [["collection_items", "1:38:a::", true]]);
  await s.listed.tick(); assert.equal(s.jobs().length, 1);                         // not asked twice for the same page
});

test("a restart while a deep read is still queued does not queue it again", async () => {
  const s = setup(); await s.listed.tick();
  s.answer(page([30, 29, 28])); s.answer(page([5], false));
  await s.listed.tick();                                             // the first read: deeper pages are queued
  const queued = s.jobs().length; assert.equal(queued, 1);
  const again = new ListedFans({ queue: s.queue, db: s.db, fetchFans: async () => [42], now: () => s.clock.now });   // the service came back up
  await again.tick(); await again.tick();
  assert.equal(s.jobs().length, queued);
});

test("a list of fans longer than the cap is cut, so a wrong server cannot fill the queue", async () => {
  const s = setup(Array.from({ length: 200 }, (_, i) => i + 1));
  assert.deepEqual(await s.listed.tick(), { fans: 25 });
  assert.equal(s.jobs().length, 50);
});
