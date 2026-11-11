// Bandcamp's menubar cart count (2026-11-11). The menubar is a shadow-DOM app we never
// reach into; it listens on the document for its own cart's event, so an add of ours
// sends the same event with the count plus one. The count starts from what the page
// was served (`<menu-bar page-context>` cart.cartItemCount, else pagedata cart_quantity)
// and follows Bandcamp's own cart events. Observed live on the wishlist 2026-11-11;
// research/wishlist/WISHLIST_REFERENCE.md.
export const CART_EVENT = "menubarEvents.onCartQuantityChanged";

type Json = { cart?: { cartItemCount?: unknown } | null; cart_quantity?: unknown } | null;
function served(doc: Document): number {
  for (const [sel, attr, pick] of [
    ["menu-bar", "page-context", (j: Json) => j?.cart?.cartItemCount],
    ["#pagedata", "data-blob", (j: Json) => j?.cart_quantity],
  ] as const) {
    try {
      const n = pick(JSON.parse(doc.querySelector(sel)?.getAttribute(attr) ?? "null"));
      if (typeof n === "number" && Number.isInteger(n) && n >= 0) return n;
    } catch { /* the next source */ }
  }
  return 0;
}

// shortcut: an add from another tab since this page loaded is not counted until a reload or Bandcamp's own cart event; read the cart if that matters.
export function cartCount(doc: Document): { added(): void; stop(): void } {
  let count: number | null = null;
  const follow = (e: Event) => { const n = (e as CustomEvent).detail?.count; if (typeof n === "number" && n >= 0) count = n; };
  doc.addEventListener(CART_EVENT, follow);
  return {
    added() {
      try { doc.dispatchEvent(new CustomEvent(CART_EVENT, { detail: { count: (count ?? served(doc)) + 1 } })); } catch { /* never the page's problem */ }
    },
    stop() { doc.removeEventListener(CART_EVENT, follow); },
  };
}
