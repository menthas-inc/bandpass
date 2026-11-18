// More like this (2026-11-17): a link from any card to the person's own feed with Like this seeded by that card. The
// feed's address comes from the menubar's identity (`<menu-bar page-context>` `identity.fanUsername`, on every logged-in
// page) or the page data's `menubar.fan_url`; the seed travels in the fragment, so nothing about it reaches Bandcamp.
import { LikeSeedSchema, type LikeSeed } from "../messages";

const PARAM = "bandpass-like";
const SLUG = /^[a-z0-9_-]{1,64}$/i;

function json(doc: Document, sel: string, attr: string): Record<string, unknown> | null {
  try { const v = JSON.parse(doc.querySelector(sel)?.getAttribute(attr) ?? "null"); return v && typeof v === "object" ? v : null; } catch { return null; }
}

/** The logged-in fan's username, or null. */
function fanSlug(doc: Document): string | null {
  const id = (json(doc, "menu-bar", "page-context")?.identity ?? null) as { fanUsername?: unknown } | null;
  if (typeof id?.fanUsername === "string" && SLUG.test(id.fanUsername)) return id.fanUsername;
  const url = ((json(doc, "#pagedata", "data-blob")?.menubar ?? null) as { fan_url?: unknown } | null)?.fan_url;
  const m = typeof url === "string" ? /^https:\/\/bandcamp\.com\/([^/?#]+)\/?$/.exec(url) : null;
  return m && SLUG.test(m[1]!) ? m[1]! : null;
}

/** The link for a release card, or null when the person's feed is not known on this page. */
export function likeHref(doc: Document, seed: Omit<LikeSeed, "kind">): string | null {
  const slug = fanSlug(doc);
  if (!slug || !seed.key) return null;
  return `https://bandcamp.com/${slug}/feed${likeHash({ kind: "release", ...seed })}`;
}

/** The fragment naming a seed; a feed tab keeps it so a reload or Back reopens that tab's own list (2026-11-17). */
export function likeHash(seed: LikeSeed): string {
  const q = new URLSearchParams({ k: seed.key ?? "", b: String(seed.bandId), t: seed.title.slice(0, 400), a: seed.artist.slice(0, 400), ...(seed.kind !== "release" ? { n: seed.kind } : {}) });
  return `#${PARAM}=${encodeURIComponent(q.toString())}`;
}

/** The seed a feed was opened with (an artist or label one from a tab's own fragment), or null; validated as any other seed (SEC-1: its words reach the page as text only). */
export function readLikeLink(hash: string): LikeSeed | null {
  const m = new RegExp(`^#${PARAM}=(.+)$`).exec(hash);
  if (!m) return null;
  try {
    const q = new URLSearchParams(decodeURIComponent(m[1]!));
    const p = LikeSeedSchema.safeParse({ kind: q.get("n") ?? "release", key: q.get("k") || null, bandId: Number(q.get("b")), title: q.get("t") ?? "", artist: q.get("a") ?? "" });
    return p.success && (p.data.key || p.data.kind !== "release") && p.data.bandId > 0 ? p.data : null;
  } catch { return null; }
}
