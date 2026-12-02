// What must not leave the Mac (spec 006 AC-3), shared by the upload (ml/crawler/upload.mjs) and the copy to the bucket
// (seal.mjs, spec 022 AC-5), so there is one list of it.

export const FAN_PAGES = new Set(["collection_items", "wishlist_items"]);
/** The guard, broad on purpose: any trace of a stream address or a signed one in what is about to leave stops it for a person to look. */
export const GUARD = /stream_redirect|mp3-128|bcbits\.com\/stream|[?&]sig=/;
/** What is removed, narrow on purpose: a stream address as a value, not any text that mentions one (a bio stays, and trips the guard). */
const STREAM_URL = /^https?:\/\/\S*(stream_redirect|bcbits\.com\/stream)/;
const STREAM_KEY = /^(streaming_url|mp3-(128|v0|320))$/;
// What an answer says about whoever asked. From a census of `is_*` keys over the stored answers (2026-11-17): the first four in
// discover, the last two in the follow lists. A new endpoint gets the same census before its answers go up.
const VIEWER = new Set(["is_wishlisted", "is_owned", "is_following_band", "is_following_discover_spec", "is_following", "is_subscribed"]);

/** Removes in place; answers how many fields went. */
function scrub(v) {
  if (Array.isArray(v)) return v.reduce((n, x) => n + scrub(x), 0);
  if (!v || typeof v !== "object") return 0;
  let n = 0;
  for (const [k, x] of Object.entries(v)) {
    if (STREAM_KEY.test(k) || VIEWER.has(k) || (typeof x === "string" && STREAM_URL.test(x))) { delete v[k]; n++; }
    else n += scrub(x);
  }
  return n;
}

/**
 * A parsed answer, in place: a fan page's private and hidden items, stream addresses and the viewer's fields go. How many went.
 * `keepPrivate` (spec 024, the person, 2026-12-02): what the crawl fetches from the handover on keeps private and hidden
 * items, flag and all. The upload passes nothing and strips them as it always has: let-go.mjs and backlog.mjs work its
 * answers' checksums out again from the Mac's copy, and those must come out as they were sent.
 */
export function strip(endpoint, b, { keepPrivate = false } = {}) {
  let removed = 0;
  if (!keepPrivate && FAN_PAGES.has(endpoint) && Array.isArray(b.items)) {
    const gone = b.items.filter((i) => i?.is_private || i?.hidden);
    b.items = b.items.filter((i) => !(i?.is_private || i?.hidden));
    if (b.tracklists && typeof b.tracklists === "object") for (const i of gone) delete b.tracklists[`${i.tralbum_type}${i.tralbum_id}`];
    removed += gone.length;
  }
  return removed + scrub(b);
}

/**
 * Null when nothing that must not be kept is in a stored text; else what it is, never its words (022 AC-5). A private or
 * hidden item may be there since spec 024; a stream address or a viewer's field may not.
 */
export function unclean(endpoint, text) {
  let b; try { b = JSON.parse(text); } catch { b = undefined; }
  if (b && typeof b === "object" && strip(endpoint, b, { keepPrivate: true })) return "a field the upload strips";
  return GUARD.test(text) ? "a stream or signed address" : null;
}
