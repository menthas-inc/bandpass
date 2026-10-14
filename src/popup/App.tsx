// The popup: the player at a glance (004), two switches, and two subordinate lines.
// It shows what the person is playing and nothing else from the page: no id, no URL (BP-6).
import { useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { BP } from "@kit/theme";
import { IconMark } from "@kit/Glyphs/Glyphs";
import { storiesLabel } from "./labels";
import { PAGE_STATE, PageState } from "../messages";
import { getSettings, setBackground, setBuyAtMinimum, setEnabled, setRecommend, type Settings } from "../storage/settings";
import { describeProgress, describeWaiting, dismissRateLimit, readDriverState, readPassProgress, readRateLimits, ResultSchema, type DriverState, type ResultRecord } from "../recommend/stores";
import { formatBytes } from "./background";
import type { RateLimitEvent } from "../recommend/pass";
import { readState } from "../scheduler/store";
import { status as schedulerStatus, type SchedulerStatus } from "../scheduler/queue";
import { SCHEDULER } from "../scheduler/config";
import { describeBackground, describeStorage } from "./background";
import { MiniPlayer } from "@kit/MiniPlayer/MiniPlayer";
import { artUrl, PORT_POPUP, WorkerToPopup, type PopupView } from "../messages";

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

/** Is any Bandcamp tab open? Host permissions make their urls visible; no `tabs` permission. */
export async function anyBandcampTab(): Promise<boolean> {
  try { return (await browser.tabs.query({ url: "https://*.bandcamp.com/*" })).length > 0; } catch { return false; }
}

export async function readSchedulerStatus(now = Date.now()): Promise<SchedulerStatus> {
  return schedulerStatus(await readState(), now);
}
export async function readQueueLength(): Promise<number> { return (await readState()).queue.length; }
/** Everything in `chrome.storage.local`, the extension's whole footprint on the device; null when the API is absent. */
export async function readStorageBytes(): Promise<number | null> {
  try {
    const fn = (browser.storage.local as { getBytesInUse?: (k: null) => Promise<number> }).getBytesInUse;
    if (typeof fn === "function") return await fn.call(browser.storage.local, null);
    const all = await browser.storage.local.get(null);
    return JSON.stringify(all).length;
  } catch { return null; }
}

export interface PopupPort { postMessage(m: unknown): void; onMessage: { addListener(cb: (m: unknown) => void): void }; disconnect?(): void }
/** The popup's port to the worker: a view without urls, and pause/resume (004 AC-9). */
export function connectPlayer(): PopupPort | null {
  try { return browser.runtime.connect({ name: PORT_POPUP }) as unknown as PopupPort; } catch { return null; }
}

export interface AppProps {
  queryPageState?: () => Promise<PageState | undefined>;
  querySchedulerStatus?: () => Promise<SchedulerStatus>;
  queryHasTab?: () => Promise<boolean>;
  queryQueueLength?: () => Promise<number>;
  queryStorageBytes?: () => Promise<number | null>;
  connectPlayer?: () => PopupPort | null;
  openFeed?: () => void;
  /** The options page (the keyboard shortcuts, 2026-09-09). */
  openOptions?: () => void;
  /** 009 AC-5: the graph's size for Forget's confirmation; the popup is an extension page, so it may read the store. */
  queryGraphBytes?: () => Promise<number | null>;
}

/** The graph's byte estimate, read once for the confirmation line (009 AC-5). */
export async function readGraphBytes(): Promise<number | null> {
  try { const { GraphStore } = await import("../recommend/graphStore"); const s = await GraphStore.open(); const n = await s.bytes(); s.close(); return n; } catch { return null; }
}

/** The popup's Recommendations line (2026-09-10 evening, the person's ask): running with its progress, or the limit it waits on, in plain words. */

export function describeRecommendations(background: boolean, pass: { phase: string; calls: number; fans: number; buyers?: { done: number; of: number } } | null, driver: DriverState | null): string {
  if (!background) return "Recommendations · collecting needs background fetching on";
  if (pass) return `Recommendations · ${describeProgress(pass)}`;
  if (driver?.state === "waiting" && driver.reason === "budget") return `Recommendations · limit reached: the hour's ${SCHEDULER.hourlyBudget - SCHEDULER.passReserve} calls are spent${driver.until !== undefined ? `; collecting resumes at ${clock(driver.until)}` : ""}`;
  const w = describeWaiting(driver);
  if (w) return `Recommendations · ${w}`;
  return "Recommendations · waiting for a Bandcamp tab";
}
const clock = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

/** 012: the last build's model score, two lines for monitoring: the test fans, then the close ones, the person (trained on) and the reach. Figures only (BP-6). */
export function describeModel(r: Pick<ResultRecord, "settings" | "score"> | null): string[] {
  if (!r) return [];
  if (r.settings.what === "fans") return ["Fans · ranked by closeness, no learned score"];
  const name = r.settings.what === "albums" ? "Albums" : "Labels";
  const sc = r.score;
  if (!sc) return [`${name} model · not scored yet`];
  const f = (x: number) => x.toFixed(2);
  const second = [sc.close ? `close fans ${f(sc.close.recall20)}` : null, sc.person ? `you ${f(sc.person.recall20)} (trained on)` : null, `reached ${Math.round(sc.test.reached * 100)} %`].filter(Boolean).join(" · ");
  return [`${name} model · recall@20 ${f(sc.test.recall20)} ±${f(sc.test.se20)} · @100 ${f(sc.test.recall100)} · ${sc.test.cases.toLocaleString()} test fans`, second];
}
/** The newest stored result across fans: the popup knows no fan id. */
export async function readLatestResult(): Promise<ResultRecord | null> {
  try {
    const all = await browser.storage.local.get(null);
    let best: ResultRecord | null = null;
    for (const [k, v] of Object.entries(all)) { if (!k.startsWith("recommend:result:")) continue; const p = ResultSchema.safeParse(v); if (p.success && (!best || p.data.generatedAt > best.generatedAt)) best = p.data; }
    return best;
  } catch { return null; }
}

/** The popup's rate-limit line (009 AC-13): counts and times only. */
export function describeRateLimit(ev: RateLimitEvent): string {
  const at = new Date(ev.at); const hh = String(at.getHours()).padStart(2, "0"); const mm = String(at.getMinutes()).padStart(2, "0");
  const resume = new Date(ev.at + 3_600_000); const rh = String(resume.getHours()).padStart(2, "0"); const rm = String(resume.getMinutes()).padStart(2, "0");
  if (ev.kind === "429") return `Bandcamp asked us to slow down at ${hh}:${mm}; collecting resumes at ${rh}:${rm} · ${ev.runsInHour} calls that hour, one every ${Math.round(ev.intervalMs / 1000)} s`;
  if (ev.kind === "network") return `Lost the connection while collecting at ${hh}:${mm}; it retries in ten minutes`;
  return `Bandcamp's page changed at ${hh}:${mm}; collecting stopped until the next update`;
}

export function App({ queryPageState = queryActiveTab, querySchedulerStatus = readSchedulerStatus, queryHasTab = anyBandcampTab, queryQueueLength = readQueueLength, queryStorageBytes = readStorageBytes, connectPlayer: connect = connectPlayer, openFeed = () => { void browser.tabs.create({ url: "https://bandcamp.com/" }); }, openOptions = () => { void browser.runtime.openOptionsPage(); }, queryGraphBytes = readGraphBytes }: AppProps) {
  const [settings, setLocal] = useState<Settings | null>(null);
  const [query, setQuery] = useState<Query>({ pending: true });
  const [bg, setBg] = useState<{ status: SchedulerStatus; hasTab: boolean } | null>(null);
  const [player, setPlayer] = useState<PopupView | null>(null);
  const [usage, setUsage] = useState<{ bytes: number | null; queued: number } | null>(null);
  const [port, setPort] = useState<PopupPort | null>(null);
  // 009: Forget's three states, and the last rate-limit event until dismissed.
  const [forget, setForget] = useState<{ step: "idle" } | { step: "confirm"; bytes: number | null } | { step: "done"; bytes: number }>({ step: "idle" });
  const [limit, setLimit] = useState<RateLimitEvent | null>(null);
  const [passProgress, setPassProgress] = useState<{ phase: string; calls: number; fans: number } | null>(null);
  const [driver, setDriver] = useState<DriverState | null>(null);
  const [model, setModel] = useState<string[]>([]);

  useEffect(() => {
    const p = connect();
    if (!p) return;
    p.onMessage.addListener((raw) => { const m = WorkerToPopup.safeParse(raw); if (!m.success) return; if (m.data.type === "state") setPlayer(m.data.view); else if (m.data.type === "forgotten") setForget({ step: "done", bytes: m.data.bytes }); });
    try { p.postMessage({ type: "subscribe" }); } catch { /* worker asleep */ }
    setPort(p);
    return () => { try { p.disconnect?.(); } catch { /* gone */ } };
  }, [connect]);

  useEffect(() => {
    getSettings().then(setLocal);
    readRateLimits().then((r) => setLimit(r.undismissed), () => undefined);
    queryPageState().then(
      (state) => setQuery({ pending: false, state }),
      () => setQuery({ pending: false, state: undefined }),
    );
    Promise.all([querySchedulerStatus(), queryHasTab()]).then(
      ([status, hasTab]) => setBg({ status, hasTab }),
      () => setBg({ status: { kind: "idle" }, hasTab: false }),
    );
    Promise.all([queryStorageBytes(), queryQueueLength()]).then(
      ([bytes, queued]) => setUsage({ bytes, queued }),
      () => setUsage({ bytes: null, queued: 0 }),
    );
  }, [queryPageState, querySchedulerStatus, queryHasTab, queryStorageBytes, queryQueueLength]);

  // The pass moves while the popup is open: its line re-reads every three seconds (the number looked stuck, 2026-09-10).
  useEffect(() => {
    const readPass = () => { readPassProgress().then(setPassProgress, () => undefined); readDriverState().then(setDriver, () => undefined); readLatestResult().then((r) => setModel(describeModel(r)), () => undefined); };
    readPass();
    const t = setInterval(readPass, 3_000);
    return () => clearInterval(t);
  }, []);

  const enabled = settings?.enabled ?? null;
  const toggle = async (on: boolean) => {
    setLocal((s) => (s ? { ...s, enabled: on } : s));
    await setEnabled(on);
  };
  const toggleBackground = async (on: boolean) => {
    setLocal((s) => (s ? { ...s, background: on } : s));
    await setBackground(on);
  };
  const toggleRecommend = async (on: boolean) => {
    setLocal((s) => (s ? { ...s, recommend: on } : s));
    await setRecommend({ on });
  };
  // The popup's own copy moves with the press (bug 2026-09-14 evening: the controlled switch snapped back on the next repaint).
  const toggleBuyAtMinimum = async (on: boolean) => {
    setLocal((s) => (s ? { ...s, buyAtMinimum: on } : s));
    await setBuyAtMinimum(on);
  };
  const askForget = async () => { setForget({ step: "confirm", bytes: null }); const bytes = await queryGraphBytes().catch(() => null); setForget((f) => (f.step === "confirm" ? { step: "confirm", bytes } : f)); };
  const doForget = () => { try { port?.postMessage({ type: "forget" }); } catch { /* gone */ } };
  const switchRow = (label: string, checked: boolean, onChange: (on: boolean) => void) => (
    <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 44, cursor: enabled ? "pointer" : "default", borderBottom: `1px solid ${BP.ruleOchre}`, opacity: enabled ? 1 : 0.45 }}>
      <span style={{ font: `400 15px/1.5 ${BP.ui}` }}>{label}</span>
      {settings === null ? null : <input type="checkbox" role="switch" aria-label={label} checked={checked} disabled={!settings.enabled} onChange={(e) => onChange(e.target.checked)} style={{ width: 20, height: 20, accentColor: BP.ochre, margin: 0 }} />}
    </label>
  );
  const textButton = (label: string, onClick: () => void) => (
    <button type="button" onClick={onClick} style={{ minHeight: 44, margin: "-6px 0", padding: "0 8px", font: `500 13px/1.4 ${BP.ui}`, color: BP.ink, background: "transparent", border: 0, cursor: "pointer", textDecoration: "underline", textDecorationColor: BP.ochre, textUnderlineOffset: 3 }}>{label}</button>
  );

  return (
    <div style={{ width: 280, padding: "14px 16px 16px", fontFamily: BP.ui, color: BP.ink, background: BP.paper, boxSizing: "border-box" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 10 }}>
        <IconMark size={14} />
        <span style={{ font: `600 15px/1 ${BP.wordmark}`, letterSpacing: "-.3px" }}>bandpass</span>
      </div>
      {player && settings?.enabled ? (
        <MiniPlayer title={player.title} artist={player.artist} artUrl={artUrl(player.artId, 3)} playing={player.playing} needsFeed={player.needsFeed}
          onPlayPause={() => { try { port?.postMessage({ type: "command", command: player.playing ? "pause" : "resume" }); } catch { /* gone */ } }}
          onOpenFeed={openFeed} />
      ) : null}
      <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 44, cursor: "pointer", borderTop: `1px solid ${BP.ruleOchre}`, borderBottom: `1px solid ${BP.ruleOchre}` }}>
        <span style={{ font: `400 15px/1.5 ${BP.ui}` }}>Bandpass on</span>
        {enabled === null ? null : (
          <input
            type="checkbox"
            role="switch"
            aria-label="Bandpass on"
            checked={enabled}
            onChange={(e) => void toggle(e.target.checked)}
            style={{ width: 20, height: 20, accentColor: BP.ochre, margin: 0 }}
          />
        )}
      </label>
      <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 44, cursor: enabled ? "pointer" : "default", borderBottom: `1px solid ${BP.ruleOchre}`, opacity: enabled ? 1 : 0.45 }}>
        <span style={{ font: `400 15px/1.5 ${BP.ui}` }}>Background fetching</span>
        {settings === null ? null : (
          <input
            type="checkbox"
            role="switch"
            aria-label="Background fetching"
            checked={settings.background}
            disabled={!settings.enabled}
            onChange={(e) => void toggleBackground(e.target.checked)}
            style={{ width: 20, height: 20, accentColor: BP.ochre, margin: 0 }}
          />
        )}
      </label>
      {switchRow("Recommendations", settings?.recommend ?? false, (on) => void toggleRecommend(on))}
      {settings?.recommend ? (
        <p style={{ margin: "4px 0 0", minHeight: 19, font: `400 13px/1.45 ${BP.ui}`, color: driver?.state === "waiting" && driver.reason !== "done" ? BP.ink : BP.muted }} aria-live="polite">
          {describeRecommendations(settings.background, passProgress, driver)}
        </p>
      ) : null}
      {settings?.recommend ? model.map((line) => <p key={line} style={{ margin: "2px 0 0", font: `400 13px/1.45 ${BP.ui}`, color: BP.muted }}>{line}</p>) : null}
      <div style={{ minHeight: 32, display: "flex", alignItems: "center", flexWrap: "wrap", gap: 4, font: `400 13px/1.45 ${BP.ui}`, color: BP.muted }} aria-live="polite">
        {forget.step === "idle" && settings?.recommend ? textButton("Forget collected data", () => void askForget()) : null}
        {forget.step === "confirm" ? (<>
          <span>{forget.bytes === null ? "Forget the collected data?" : `Forget ${formatBytes(forget.bytes)} of collected data?`}</span>
          {textButton("Cancel", () => setForget({ step: "idle" }))}
          {textButton("Forget", doForget)}
        </>) : null}
        {forget.step === "done" ? <span>{`Freed ${formatBytes(forget.bytes)}`}</span> : null}
      </div>
      {switchRow("Buy at the minimum", settings?.buyAtMinimum ?? true, (on) => void toggleBuyAtMinimum(on))}
      {limit ? (
        <div style={{ display: "flex", alignItems: "flex-start", gap: 4, margin: "4px 0 0", font: `400 13px/1.45 ${BP.ui}`, color: BP.ink }}>
          <span>{describeRateLimit(limit)}</span>
          {textButton("Dismiss", () => { const at = limit.at; setLimit(null); void dismissRateLimit(at); })}
        </div>
      ) : null}
      <p style={{ margin: "10px 0 0", minHeight: 19, font: `400 13px/1.45 ${BP.ui}`, color: BP.muted }} aria-live="polite">
        {query.pending || enabled === null ? "" : describeTab(query.state, enabled)}
      </p>
      <p style={{ margin: "4px 0 0", minHeight: 19, font: `400 13px/1.45 ${BP.ui}`, color: BP.muted }}>
        {bg === null || settings === null ? "" : describeBackground(bg.status, { background: settings.enabled && settings.background, hasTab: bg.hasTab })}
      </p>
      <p style={{ margin: "4px 0 0", minHeight: 19, font: `400 13px/1.45 ${BP.ui}`, color: BP.muted }}>
        {usage === null ? "" : describeStorage(usage.bytes, usage.queued)}
      </p>
      <button type="button" onClick={openOptions}
        style={{ display: "block", marginTop: 10, padding: 0, minHeight: 32, font: `500 13px/1.4 ${BP.ui}`, color: BP.ink, background: "transparent", border: 0, cursor: "pointer", textDecoration: "underline", textDecorationColor: BP.ochre, textUnderlineOffset: 3 }}>
        Keyboard shortcuts
      </button>
      {/* 012: the per-algorithm metrics live on the options page of the development build. */}
      {import.meta.env.DEV ? (
        <button type="button" onClick={openOptions}
          style={{ display: "block", marginTop: 2, padding: 0, minHeight: 32, font: `500 13px/1.4 ${BP.ui}`, color: BP.ink, background: "transparent", border: 0, cursor: "pointer", textDecoration: "underline", textDecorationColor: BP.ochre, textUnderlineOffset: 3 }}>
          Recommendation metrics
        </button>
      ) : null}
    </div>
  );
}
