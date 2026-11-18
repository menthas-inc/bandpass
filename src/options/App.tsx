// The options page (2026-09-09): the keyboard shortcuts, one row per action, rebound by
// pressing the row and then a key. Local storage only; nothing from any page (BP-6).
import { useEffect, useState } from "react";
import { BP } from "@kit/theme";
import { IconMark } from "@kit/Glyphs/Glyphs";
import { describeKey, labelKey } from "../player/keys";
import { ACTIONS, DEFAULT_SHORTCUTS, getShortcuts, onShortcutsChanged, resetShortcuts, setShortcuts, type ShortcutAction, type Shortcuts } from "../storage/shortcuts";
import { EXPLORE_LEVELS, getSettings, onSettingsChanged, setRecommend, type ExploreLevel, type Settings } from "../storage/settings";
import { SCHEDULER } from "../scheduler/config";
import { MetricsSection } from "./Metrics";
import { SyncSection } from "./Sync";
import { ResearchSection } from "./Research";

export const LABELS: Record<ShortcutAction, string> = {
  toggle: "Play / pause",
  nextTrack: "Next track",
  prevTrack: "Previous track",
  nextRelease: "Next release in the run",
  prevRelease: "Previous release in the run",
  seekForward: "Seek forward 15 s",
  seekBack: "Seek back 15 s",
};

/** 009 AC-3a: each level's cost in one line, from the table the pass reads. */
export const EXPLORE_LABELS: Record<ExploreLevel, { name: string; cost: string }> = Object.fromEntries((["light", "normal", "wide"] as const).map((l) => {
  const t = SCHEDULER.recommendExplore[l];
  // 012: the hop keeps a close fan's follow list (ids, one call) and reads no followed fan's page; a share of the cap goes to exploration fans.
  const hop = t.followed === 0 ? "no follow lists" : `the follow lists of fans sharing ${t.close} or more`;
  const breadth = t.explore > 0 ? `, ${t.explore === 0.2 ? "a fifth" : `${Math.round(t.explore * 100)} %`} of them read for breadth` : "";
  return [l, { name: l === "light" ? "Light" : l === "normal" ? "Normal" : "Wide", cost: `${t.fanCap.toLocaleString()} fans, ${t.perItem} buyers per item, ${hop}${breadth}` }];
})) as Record<ExploreLevel, { name: string; cost: string }>;

const RULE = `1px solid ${BP.ruleOchre}`;
const row = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, minHeight: 44, borderBottom: RULE } as const;

export function App() {
  const [s, setS] = useState<Shortcuts | null>(null);
  const [listening, setListening] = useState<ShortcutAction | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);

  useEffect(() => {
    getShortcuts().then(setS);
    return onShortcutsChanged(setS);
  }, []);
  useEffect(() => {
    getSettings().then(setSettings);
    return onSettingsChanged(setSettings);
  }, []);
  const chooseExplore = (explore: ExploreLevel) => { setSettings((p) => (p ? { ...p, recommendExplore: explore } : p)); void setRecommend({ explore }); };

  useEffect(() => {
    if (!listening) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); setListening(null); return; }
      const key = describeKey(e);
      if (!key) return; // a bare modifier: keep listening
      e.preventDefault();
      const action = listening;
      setListening(null);
      setS((prev) => (prev ? { ...prev, keys: { ...prev.keys, [action]: key } } : prev));
      void setShortcuts({ keys: { [action]: key } });
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [listening]);

  const patch = (p: Parameters<typeof setShortcuts>[0]) => {
    setS((prev) => (prev ? { ...prev, ...(p.enabled !== undefined ? { enabled: p.enabled } : {}), ...(p.digitsSeek !== undefined ? { digitsSeek: p.digitsSeek } : {}), keys: { ...prev.keys, ...(p.keys ?? {}) } } : prev));
    void setShortcuts(p);
  };
  const reset = () => { setS(DEFAULT_SHORTCUTS); setListening(null); void resetShortcuts(); };
  const clashes = (a: ShortcutAction) => !!s && ACTIONS.some((b) => b !== a && s.keys[b] === s.keys[a]);

  return (
    <div style={{ maxWidth: 520, margin: "0 auto", padding: "28px 24px 40px", fontFamily: BP.ui, color: BP.ink, boxSizing: "border-box" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 6 }}>
        <IconMark size={14} />
        <span style={{ font: `600 15px/1 ${BP.wordmark}`, letterSpacing: "-.3px" }}>bandpass</span>
      </div>
      <h1 style={{ margin: "0 0 4px", font: `500 20px/1.3 ${BP.ui}` }}>Keyboard shortcuts</h1>
      <p style={{ margin: "0 0 18px", font: `400 13px/1.45 ${BP.ui}`, color: BP.muted }}>
        They work on any bandcamp.com page while Bandpass has a track loaded, and never while you type in a field. Press a row, then the key you want.
      </p>
      {s ? (
        <div style={{ background: BP.ground, border: `1px solid ${BP.hairline}`, borderTop: `3px solid ${BP.ochre}`, padding: "0 14px" }}>
          <label style={{ ...row, cursor: "pointer" }}>
            <span style={{ font: `400 15px/1.5 ${BP.ui}` }}>Keyboard shortcuts on</span>
            <input type="checkbox" role="switch" aria-label="Keyboard shortcuts on" checked={s.enabled} onChange={(e) => patch({ enabled: e.target.checked })} style={{ width: 20, height: 20, accentColor: BP.ochre, margin: 0 }} />
          </label>
          {ACTIONS.map((a) => {
            const on = listening === a;
            const label = labelKey(s.keys[a]);
            return (
              <div key={a} style={{ ...row, opacity: s.enabled ? 1 : 0.45 }}>
                <span style={{ font: `400 15px/1.5 ${BP.ui}`, display: "flex", flexDirection: "column" }}>
                  <span>{LABELS[a]}</span>
                  {clashes(a) ? <span style={{ font: `400 12px/1.4 ${BP.ui}`, color: BP.muted }}>Also bound to another action</span> : null}
                </span>
                <button type="button" onClick={() => setListening(on ? null : a)} aria-label={`${LABELS[a]}: ${label}`} aria-pressed={on}
                  style={{ minHeight: 44, minWidth: 96, padding: "0 12px", font: `500 13px/1 ${BP.mono}`, color: BP.ink, cursor: "pointer", border: 0,
                    background: on ? BP.ochreLight : "transparent", boxShadow: on ? "none" : `inset 0 0 0 1px ${BP.hairline}` }}>
                  {on ? "Press a key…" : label}
                </button>
              </div>
            );
          })}
          <div style={{ ...row, opacity: s.enabled ? 1 : 0.45 }}>
            <span style={{ font: `400 15px/1.5 ${BP.ui}` }}>Seek back or forward 20 s</span>
            <span style={{ minWidth: 96, padding: "0 12px", boxSizing: "border-box", textAlign: "center", font: `500 13px/1 ${BP.mono}`, color: BP.ink }}>{"< >"}</span>
          </div>
          <div style={{ ...row, opacity: s.enabled ? 1 : 0.45 }}>
            <span style={{ font: `400 15px/1.5 ${BP.ui}` }}>Play the album from its first track</span>
            <span style={{ minWidth: 96, padding: "0 12px", boxSizing: "border-box", textAlign: "center", font: `500 13px/1 ${BP.mono}`, color: BP.ink }}>`</span>
          </div>
          <label style={{ ...row, cursor: "pointer", opacity: s.enabled ? 1 : 0.45 }}>
            <span style={{ font: `400 15px/1.5 ${BP.ui}` }}>0 to 9 seek to 0 % to 90 % of the track</span>
            <input type="checkbox" aria-label="0 to 9 seek to 0 % to 90 % of the track" checked={s.digitsSeek} onChange={(e) => patch({ digitsSeek: e.target.checked })} style={{ width: 20, height: 20, accentColor: BP.ochre, margin: 0 }} />
          </label>
          <div style={{ ...row, borderBottom: 0, justifyContent: "flex-end" }}>
            <button type="button" onClick={reset} style={{ minHeight: 32, padding: "0 10px", font: `500 12px/1 ${BP.ui}`, color: BP.ink, background: "transparent", border: 0, boxShadow: `inset 0 0 0 1px ${BP.hairline}`, cursor: "pointer" }}>Reset to defaults</button>
          </div>
        </div>
      ) : null}
      <h1 style={{ margin: "28px 0 4px", font: `500 20px/1.3 ${BP.ui}` }}>Recommendations</h1>
      <p style={{ margin: "0 0 18px", font: `400 13px/1.45 ${BP.ui}`, color: BP.muted }}>
        Exploration is how much of Bandcamp the collection pass reads on your behalf: the fans it keeps, the buyers it follows per record, and whether it looks one hop further. A change applies at the next tick; a smaller level lets go of what no longer fits.
      </p>
      {settings ? (
        <div role="radiogroup" aria-label="Exploration" style={{ background: BP.ground, border: `1px solid ${BP.hairline}`, borderTop: `3px solid ${BP.ochre}`, padding: "0 14px" }}>
          {EXPLORE_LEVELS.map((l, i) => (
            <label key={l} style={{ ...row, cursor: "pointer", borderBottom: i === EXPLORE_LEVELS.length - 1 ? 0 : RULE }}>
              <span style={{ display: "flex", flexDirection: "column", font: `400 15px/1.5 ${BP.ui}` }}>
                <span>{EXPLORE_LABELS[l].name}</span>
                <span style={{ font: `400 12px/1.4 ${BP.ui}`, color: BP.muted }}>{EXPLORE_LABELS[l].cost}</span>
              </span>
              <input type="radio" name="explore" aria-label={`${EXPLORE_LABELS[l].name}: ${EXPLORE_LABELS[l].cost}`} checked={settings.recommendExplore === l} onChange={() => chooseExplore(l)} style={{ width: 20, height: 20, accentColor: BP.ochre, margin: 0 }} />
            </label>
          ))}
        </div>
      ) : null}
      {/* 012: the per-algorithm metrics, in the development build only. */}
      {import.meta.env.DEV ? <><SyncSection /><MetricsSection /><ResearchSection /></> : null}
    </div>
  );
}
