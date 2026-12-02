// The listed fans' public pages, read daily through the crawl (spec 006 AC-21): the Bandpass server says who is listed, and
// this asks the queue for the first page of each one's collection and wishlist, good for a day. The queue reuses a fresh
// answer without a call, so asking again inside the day costs nothing. Deeper pages are asked only when a first page reaches
// past the one before it (more than a page bought in a day), or for a fan never read. Best effort: with the server away, or
// the crawl paused, nothing is asked and the next tick tries again. Two calls a fan a day in the usual case.
import { keyOf, readBody } from "./queue.mjs";

const LISTS = ["collection_items", "wishlist_items"];
const DAY_S = 86_400;
const PRIORITY = 50;       // ahead of the frontier: a handful of calls a day
const DEEP_PAGES = 100;    // ten thousand items
const MAX_FANS = 25;       // the list is the server's word: a wrong one cannot fill the queue
const idOf = (i) => `${i?.tralbum_type}${i?.tralbum_id}`;

export class ListedFans {
  constructor({ queue, db, fetchFans, now = Date.now }) { Object.assign(this, { queue, db, fetchFans, now }); this.seen = new Map(); }

  async tick() {
    let ids; try { ids = await this.fetchFans(); } catch { return { fans: 0 }; }
    const fans = (Array.isArray(ids) ? ids : []).filter((f) => Number.isSafeInteger(f) && f > 0).slice(0, MAX_FANS);
    for (const fan_id of fans) for (const endpoint of LISTS) {
      const ask = (pages) => this.queue.enqueue({ endpoint, params: { fan_id }, pages, max_age_s: DAY_S, requester: "listed", priority: PRIORITY });
      ask(1);
      // A read of this list still waiting in the queue (the first page not yet in, or deeper pages from before a restart) is
      // not asked for again: the queue does not notice a second job for the same page, and both would be fetched.
      if (this.db.prepare("select 1 from jobs where requester = 'listed' and endpoint = ? and state in ('queued', 'running') and json_extract(params, '$.fan_id') = ? limit 1").get(endpoint, fan_id)) continue;
      // The two newest first pages: when the newest one's oldest item is not on the one before, the pages between were never read.
      const key = keyOf(endpoint, { fan_id });
      const [newest, before] = this.db.prepare("select id, body from responses where key = ? and outcome = 'ok' order by id desc limit 2").all(key);
      if (!newest || this.seen.get(key) === newest.id) continue;
      this.seen.set(key, newest.id);
      let page; try { page = JSON.parse(readBody(newest.body)); } catch { continue; }
      if (!page.more_available || !Array.isArray(page.items) || !page.items.length) continue;
      let known = null; try { if (before) known = new Set(JSON.parse(readBody(before.body)).items.map(idOf)); } catch { known = null; }
      if (!known || !known.has(idOf(page.items.at(-1)))) ask(DEEP_PAGES);
    }
    return { fans: fans.length };
  }
}

/** Started by the crawl service when a server is set: at once, then every six hours. Returns the stop. */
export function startListed({ queue, db, fetchFans, everyMs = 6 * 3_600_000 }) {
  const listed = new ListedFans({ queue, db, fetchFans });
  const run = () => { listed.tick().catch(() => undefined); };
  const first = setTimeout(run, 60_000); const timer = setInterval(run, everyMs);
  return () => { clearTimeout(first); clearInterval(timer); };
}
