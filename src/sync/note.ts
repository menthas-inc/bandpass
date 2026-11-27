// 006 AC-24, 020 AC-18: the line that says when a list from the server was built. On its own, with no access to the token or
// the server: pages import it, and the module that reads the token (lists.ts) is the worker's alone.
const DAY_MS = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * AC-24, for the rail's build line. The server's list says where and when it was built ("Built on the server, 19 Nov":
 * the live pass of 2026-11-19 read "Built just now", the time of the fetch, and could not tell the server from the browser);
 * "Last built 12 Nov" when it is over three days old; that, and why, when it is a kept copy. The laptop's own list (no
 * server) says nothing while fresh, as before.
 */
export function listNote(raw: unknown, now: number): string | null {
  const o = raw as { built_at?: unknown; from_cache?: unknown; from_server?: unknown } | null;
  // Bounded at the year 2100 (as the Like answer's own time): a number no night could have is no time.
  const at = o && typeof o.built_at === "number" && o.built_at > 0 && o.built_at <= 4_102_444_800_000 ? o.built_at : null;
  const kept = Boolean(o && o.from_cache === true);
  if (at === null) return kept ? "The server did not answer" : null;
  const d = new Date(at);   // the person's own day; month names fixed here, since the platform's short names vary ("Sept")
  const said = `Last built ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  if (kept) return `${said}, the server did not answer`;
  if (now - at > 3 * DAY_MS) return said;
  return o?.from_server === true ? `Built on the server, ${d.getDate()} ${MONTHS[d.getMonth()]}` : null;
}
