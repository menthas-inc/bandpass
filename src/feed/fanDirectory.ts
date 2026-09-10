// The page session's directory of fans: a page slug to a fan id, so Bandcamp's supporter
// thumbs (links by slug) can be matched to the fans you follow (ids). Fed by the page data's
// initial thumbs and by every buyer list this tab fetches. Memory only, never stored (BP-6).
const SLUG = /^[a-z0-9_.-]{1,64}$/;
const CAP = 20_000;
let ids = new Map<string, number>();

export function rememberFans(fans: Iterable<{ id: number; slug: string }>): void {
  for (const f of fans) {
    if (!Number.isInteger(f.id) || f.id < 0 || typeof f.slug !== "string") continue;
    const slug = f.slug.toLowerCase();
    if (!SLUG.test(slug)) continue;
    if (ids.size >= CAP && !ids.has(slug)) ids = new Map(Array.from(ids).slice(Math.floor(CAP / 10)));
    ids.set(slug, f.id);
  }
}

export function fanIdOf(slug: string | null | undefined): number | undefined {
  return typeof slug === "string" ? ids.get(slug.toLowerCase()) : undefined;
}

export function resetFanDirectory(): void { ids = new Map(); }
