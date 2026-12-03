// 027 AC-4: whether Like this exists for this fan on this page: Recommendations on, and this browser connected to the Bandpass
// server (a token that stopped working counts: the feed says so at a press). Off until the stored standing is read, so nothing
// is drawn on a guess; then kept current, so a card's More like this appears and leaves with the connection.
import { watchConnected } from "../sync/client";
import { getSettings, onSettingsChanged, type Settings } from "../storage/settings";

export function watchLikeOn(fanId: number, onChange: () => void): { on(): boolean; stop(): void } {
  let settings: Settings | null = null; let linked = false; let last = false; let stopped = false;
  const on = () => Boolean(settings?.enabled && settings.recommend && linked);
  const check = () => { if (stopped || on() === last) return; last = on(); try { onChange(); } catch { /* the caller's own */ } };
  const offSettings = onSettingsChanged((s) => { settings = s; check(); });
  const offConn = watchConnected(fanId, (c) => { linked = c !== false; check(); });
  void getSettings().then((s) => { settings = s; check(); }).catch(() => undefined);
  return { on, stop: () => { stopped = true; offSettings(); offConn(); } };
}
