// More like this (2026-11-17; 027): a link from any card to the person's own feed, opening one Like this list there. The
// feed's address comes from the menubar's identity (`<menu-bar page-context>` `identity.fanUsername`, on every logged-in
// page) or the page data's `menubar.fan_url`. The fragment is the list's id and nothing else: sixteen hex characters naming a
// record this device wrote (src/recommend/stores.ts), so no title, artist or pasted address is ever in the page's address,
// and a fragment this device did not write names nothing (027 AC-7, BP-6). A fragment never reaches Bandcamp.
const PARAM = "bandpass-like";
const SLUG = /^[a-z0-9_-]{1,64}$/i;
const ID = /^[0-9a-f]{16}$/;

function json(doc: Document, sel: string, attr: string): Record<string, unknown> | null {
  try { const v = JSON.parse(doc.querySelector(sel)?.getAttribute(attr) ?? "null"); return v && typeof v === "object" ? v : null; } catch { return null; }
}

/** The logged-in fan's username, whose feed a list opens on, or null when this page does not say. */
export function feedSlug(doc: Document): string | null {
  const id = (json(doc, "menu-bar", "page-context")?.identity ?? null) as { fanUsername?: unknown } | null;
  if (typeof id?.fanUsername === "string" && SLUG.test(id.fanUsername)) return id.fanUsername;
  const url = ((json(doc, "#pagedata", "data-blob")?.menubar ?? null) as { fan_url?: unknown } | null)?.fan_url;
  const m = typeof url === "string" ? /^https:\/\/bandcamp\.com\/([^/?#]+)\/?$/.exec(url) : null;
  return m && SLUG.test(m[1]!) ? m[1]! : null;
}

/** The fragment naming a list; a feed tab keeps it so a reload or Back opens that tab's own list again. */
export function likeHash(id: string): string { return `#${PARAM}=${id}`; }

/** The address of a list on the person's feed, or null with no feed known or an id that is not one. */
export function likeHref(slug: string | null, id: string): string | null {
  return slug && SLUG.test(slug) && ID.test(id) ? `https://bandcamp.com/${slug}/feed${likeHash(id)}` : null;
}

/** The id a feed was opened with, or null: anything but the fragment `likeHash` writes reads as none. */
export function readLikeLink(hash: string): string | null {
  const m = new RegExp(`^#${PARAM}=([0-9a-f]{16})$`).exec(hash);
  return m ? m[1]! : null;
}
