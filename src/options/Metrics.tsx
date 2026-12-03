// The per-algorithm metrics (012), on the options page of the development build: for each list a play
// started from, over thirty days, the albums played, listen time per album, full listens, early skips,
// and the shares wishlisted, carted and bought after. Read from the listen log, the action log and the
// person's own purchases; nothing leaves the device (BP-6).
import { useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { BP } from "@kit/theme";
import { readImpressions, readMetrics, report, type OriginRow } from "../recommend/metrics";
import { getRelease } from "../feed/releaseCache";

const DAY = 86_400_000;
const WINDOW = 30 * DAY;
const RULE = `1px solid ${BP.ruleOchre}`;

export const originLabel = (origin: string): string => {
  if (origin === "feed") return "Bandcamp feed";
  if (origin === "other") return "Elsewhere";
  const [what, version] = origin.split("@");
  // 027 AC-21: a Like this list by its engine and its order.
  const like = what === "like" ? /^027\.([1-6])$/.exec(version ?? "") : null;
  if (like) { const n = Number(like[1]) - 1; return `Like this · ${["Fans also bought", "Nearby albums"][Math.floor(n / 3)]} · ${["List order", "Blended", "Your taste"][n % 3]}`; }
  // 026 AC-15: a list in taste order is that list, by your taste (Like this has its own codes, 027).
  if (version === "026" && what !== "like") return `${originLabel(what!)}, by your taste`;
  // 023: `local` is For you, the server's list; the retired lists keep their names until their rows age out.
  const name = what === "newtome" ? "New to me" : what === "local" ? "For you" : `${what![0]!.toUpperCase()}${what!.slice(1)}`;
  return `${name}${version ? ` ${version}` : ""}`;
};

/** The newest person's report: their collection summary, their action log, the listen log, a track folded into its album. */
export async function readReport(now = Date.now()): Promise<OriginRow[]> {
  const all = await browser.storage.local.get(null);
  let fanId = 0, newest = -1, purchases: Record<string, number> = {};
  for (const [k, v] of Object.entries(all)) {
    if (!k.startsWith("collection:")) continue;
    const c = v as { writtenAt?: number; purchasedAt?: Record<string, number> };
    if ((c.writtenAt ?? 0) > newest) { newest = c.writtenAt ?? 0; fanId = Number(k.slice("collection:".length)); purchases = c.purchasedAt ?? {}; }
  }
  const { actions } = await readMetrics(fanId);
  const impressions = await readImpressions(fanId);
  const { GraphStore } = await import("../recommend/graphStore");
  const s = await GraphStore.open();
  try {
    const listens = await s.listens(now - WINDOW);
    const recent = Object.fromEntries(Object.entries(purchases).filter(([, at]) => at >= now - WINDOW));
    const keys = [...new Set([...listens.map((l) => l.key), ...actions.map(([k]) => k), ...Object.keys(recent)])].filter((k) => k[0] === "t");
    // 027: the graph's items are gone; a track's album comes from the release cache.
    // shortcut: a track whose release was never cached counts on its own; upgrade if the report's rows show it.
    const album = new Map<string, string>();
    for (const k of keys) { const rel = await getRelease(k, now).catch(() => null); if (rel?.albumId) album.set(k, `a${rel.albumId}`); }
    return report({ now, windowMs: WINDOW, listens, actions, purchases: recent, albumOf: (k) => album.get(k) ?? k, impressions });
  } finally { s.close(); }
}

const pct = (x: number) => `${Math.round(x * 100)} %`;
const mins = (s: number) => { const m = Math.floor(s / 60), r = Math.round(s % 60); return m ? `${m}m ${r}s` : `${r}s`; };
const COLUMNS: Array<[string, (r: OriginRow) => string]> = [
  ["Shown", (r) => r.shown.toLocaleString()], ["Albums", (r) => r.albums.toLocaleString()], ["Listen", (r) => mins(r.listenSeconds)], ["Full", (r) => pct(r.fullListens)], ["Early skip", (r) => pct(r.earlySkips)],
  ["Wishlist", (r) => pct(r.wishlisted)], ["Cart", (r) => pct(r.carted)], ["Bought", (r) => pct(r.bought)],
];

export function MetricsSection({ load = readReport }: { load?: () => Promise<OriginRow[]> }) {
  const [rows, setRows] = useState<OriginRow[] | null>(null);
  useEffect(() => { load().then(setRows, () => setRows([])); }, [load]);
  const cell = { padding: "8px 6px", font: `400 13px/1.4 ${BP.ui}`, textAlign: "right" as const, borderBottom: RULE };
  return (
    <section aria-label="Recommendation metrics">
      <h1 style={{ margin: "28px 0 4px", font: `500 20px/1.3 ${BP.ui}` }}>Recommendation metrics</h1>
      <p style={{ margin: "0 0 12px", font: `400 13px/1.45 ${BP.ui}`, color: BP.muted }}>
        Cards drawn from each list and plays started from it in the last 30 days, plays three seconds or more, run included. Listen is per album; full is a play to the end; an early skip is an album never played past 30 seconds. Wishlist and cart count within seven days of the play, bought within thirty; each goes to the album's latest play before it.
      </p>
      {rows === null ? null : rows.length === 0 ? <p style={{ font: `400 13px/1.45 ${BP.ui}` }}>Nothing played from a list in the last 30 days yet.</p> : (
        <table style={{ width: "100%", borderCollapse: "collapse", background: BP.ground, borderTop: `3px solid ${BP.ochre}` }}>
          <thead><tr><th style={{ ...cell, textAlign: "left", fontWeight: 500 }}>Source</th>{COLUMNS.map(([h]) => <th key={h} style={{ ...cell, fontWeight: 500 }}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.origin}><td style={{ ...cell, textAlign: "left" }}>{originLabel(r.origin)}</td>{COLUMNS.map(([h, f]) => <td key={h} style={cell}>{f(r)}</td>)}</tr>)}</tbody>
        </table>
      )}
    </section>
  );
}
