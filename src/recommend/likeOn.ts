// 027 AC-4, A7: Like this on a page that draws cards. Whether it exists for this fan (Recommendations on, and this browser
// connected to the Bandpass server; a token that stopped working counts: the feed says so at a press), kept current, and More
// like this itself: the address of the list a card would open, and the press that writes that list's record.
// Off until the stored standing is read, so nothing is drawn on a guess. An id is minted when a card is drawn and nothing is
// written then; the record is written on the press (pointerdown, or Enter), before the click navigates, so the new tab's
// fragment names a record this device wrote (AC-7). A seed already among the links keeps the id it has.
import { feedSlug, likeHref } from "../host/likeLink";
import { watchConnected } from "../sync/client";
import { getSettings, onSettingsChanged, type Settings } from "../storage/settings";
import { newLikeId, onLikeLinksChanged, putLikeLink, readLikeLinks } from "./stores";

export interface LikeCards {
  on(): boolean;
  /** The address More like this opens for a card's item, or undefined while Like this is off or this page names no feed. */
  href(doc: Document, key: string): string | undefined;
  /** More like this was pressed: the list's record, ids and no words (the answer names it). */
  press(seed: { key: string; bandId: number }): void;
  stop(): void;
}

export function watchLikeOn(fanId: number, onChange: () => void): LikeCards {
  let settings: Settings | null = null; let linked = false; let last = false; let stopped = false;
  /** A seed's id: the one its link has, else the one minted for this page's card. */
  let listed = new Map<string, string>(); const minted = new Map<string, string>();
  const idOf = (key: string): string => { let id = listed.get(key) ?? minted.get(key); if (!id) { id = newLikeId(); minted.set(key, id); } return id; };
  const on = () => Boolean(settings?.enabled && settings.recommend && linked);
  const check = () => { if (stopped || on() === last) return; last = on(); try { onChange(); } catch { /* the caller's own */ } };
  const readLinks = () => { void readLikeLinks(fanId).then((links) => { if (stopped) return; const was = listed.size; listed = new Map(links.filter((l) => l.kind === "release").map((l) => [l.seeds[0]!, l.id])); if (last && (was || listed.size)) { try { onChange(); } catch { /* the caller's own */ } } }).catch(() => undefined); };
  const offSettings = onSettingsChanged((s) => { settings = s; check(); });
  const offConn = watchConnected(fanId, (c) => { linked = c !== false; check(); });
  const offLinks = onLikeLinksChanged(fanId, readLinks);
  void getSettings().then((s) => { settings = s; check(); }).catch(() => undefined);
  readLinks();
  return {
    on,
    href: (doc, key) => (on() ? likeHref(feedSlug(doc), idOf(key)) ?? undefined : undefined),
    press: (seed) => { void putLikeLink(fanId, { id: idOf(seed.key), seeds: [seed.key], kind: "release", bandId: seed.bandId, title: "", artist: "" }).catch(() => undefined); },
    stop: () => { stopped = true; offSettings(); offConn(); offLinks(); },
  };
}
