// The presence badge: the filter rail's header standing alone (design/decisions.md,
// 2026-09-08). Tier 1 per the marker convention. Replaced by FilterRail in 003.
import { BP, numeric } from "@kit/theme";
import { IconMark } from "@kit/Glyphs/Glyphs";

/** The rail's width, `--rail-w` in the design system's styles.css. */
export const RAIL_WIDTH = 216;

export function storiesLabel(n: number): string {
  return `${n} ${n === 1 ? "story" : "stories"}`;
}

export function Badge({ stories }: { stories: number }) {
  const label = storiesLabel(stories);
  return (
    <div
      role="img"
      aria-label={`${label} loaded`}
      style={{
        width: RAIL_WIDTH,
        boxSizing: "border-box",
        background: BP.ground,
        border: `1px solid ${BP.hairline}`,
        borderTop: `3px solid ${BP.ochre}`,
        fontFamily: BP.ui,
        userSelect: "none",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 11px 9px", borderBottom: `1px solid ${BP.ruleOchre}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <IconMark size={14} />
          <span style={{ font: `600 15px/1 ${BP.wordmark}`, letterSpacing: "-.3px", color: BP.ink }}>bandpass</span>
        </div>
        <span style={{ ...numeric, color: BP.ink }}>{label}</span>
      </div>
    </div>
  );
}
