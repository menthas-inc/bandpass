// The popup: one switch and one subordinate line about the active tab.
// It never shows a name, an id or a URL from the page (BP-6).
import { useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { BP } from "@kit/theme";
import { IconMark } from "@kit/Glyphs/Glyphs";
import { storiesLabel } from "../badge/Badge";
import { PAGE_STATE, PageState } from "../messages";
import { getSettings, setEnabled } from "../storage/settings";

export function describeTab(state: PageState | undefined, enabled: boolean): string {
  if (!state) return "Not Bandcamp";
  switch (state.kind) {
    case "feed":
      return enabled && state.mounted ? `Feed · ${storiesLabel(state.stories)}` : "Feed · Bandpass is off";
    case "feed-unreadable":
      return "Feed · can't read this page";
    case "bandcamp":
      return "Bandcamp · not the feed";
  }
}

/** Asks the active tab's content script. No `tabs` permission: the url is only visible on hosts we hold. */
export async function queryActiveTab(): Promise<PageState | undefined> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return undefined;
  const raw: unknown = await browser.tabs.sendMessage(tab.id, { type: PAGE_STATE });
  const parsed = PageState.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

type Query = { pending: true } | { pending: false; state: PageState | undefined };

export function App({ queryPageState = queryActiveTab }: { queryPageState?: () => Promise<PageState | undefined> }) {
  const [enabled, setOn] = useState<boolean | null>(null);
  const [query, setQuery] = useState<Query>({ pending: true });

  useEffect(() => {
    getSettings().then((s) => setOn(s.enabled));
    queryPageState().then(
      (state) => setQuery({ pending: false, state }),
      () => setQuery({ pending: false, state: undefined }),
    );
  }, [queryPageState]);

  const toggle = async (on: boolean) => {
    setOn(on);
    await setEnabled(on);
  };

  return (
    <div style={{ width: 280, padding: "14px 16px 16px", fontFamily: BP.ui, color: BP.ink, background: BP.paper, boxSizing: "border-box" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 10 }}>
        <IconMark size={14} />
        <span style={{ font: `600 15px/1 ${BP.wordmark}`, letterSpacing: "-.3px" }}>bandpass</span>
      </div>
      <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 44, cursor: "pointer", borderTop: `1px solid ${BP.ruleOchre}`, borderBottom: `1px solid ${BP.ruleOchre}` }}>
        <span style={{ font: `400 15px/1.5 ${BP.ui}` }}>Bandpass on</span>
        {enabled === null ? null : (
          <input
            type="checkbox"
            role="switch"
            checked={enabled}
            onChange={(e) => void toggle(e.target.checked)}
            style={{ width: 20, height: 20, accentColor: BP.ochre, margin: 0 }}
          />
        )}
      </label>
      <p style={{ margin: "10px 0 0", minHeight: 19, font: `400 13px/1.45 ${BP.ui}`, color: BP.muted }} aria-live="polite">
        {query.pending || enabled === null ? "" : describeTab(query.state, enabled)}
      </p>
    </div>
  );
}
