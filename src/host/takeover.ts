// The one host control Bandpass takes over (BP-1 as amended, spec 004): the play
// control on a story card's art. A capture-phase listener on the story list stops
// the click before Bandcamp's handler sees it and hands the card to us. Removing the
// listener gives the control back exactly; nothing in the page's world is touched.
import { newReleases, stories, type StoryCard } from "./feed";
import { hostAudios } from "./player";

const ART = ".tralbum-art-container";

export function interceptPlay(list: HTMLOListElement, onPlay: (card: StoryCard) => void): () => void {
  const handler = (e: Event) => {
    try {
      const target = e.target as Element | null;
      const art = target?.closest?.(ART);
      if (!art || !list.contains(art)) return;
      const li = art.closest("li.story");
      const card = li ? stories(list).find((c) => c.li === li) : undefined;
      if (!card) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onPlay(card);
    } catch { /* the click goes on to Bandcamp */ }
  };
  list.addEventListener("click", handler, { capture: true });
  return () => list.removeEventListener("click", handler, { capture: true });
}

const TILE_PLAY = ".play-button, a.track_play_auxiliary";
const TILE_PREVIEW = ".preview button";
const TILE_LI = "li.new-release";

/**
 * The sidebar tiles' two ways in (004 AC-20): the play control on the art, and the Preview
 * button that would load Bandcamp's embedded player. Same shape as `interceptPlay`: capture
 * phase on the block, the listener removed on switch-off, nothing of Bandcamp's patched.
 */
export function interceptSidebarPlay(block: HTMLElement | null, onPlay: (card: StoryCard, how: "play" | "preview") => void): () => void {
  if (!block) return () => undefined;
  const handler = (e: Event) => {
    try {
      const target = e.target as Element | null;
      const play = target?.closest?.(TILE_PLAY);
      const preview = play ? null : target?.closest?.(TILE_PREVIEW);
      const hit = play ?? preview;
      if (!hit || !block.contains(hit)) return;
      const li = hit.closest(TILE_LI);
      const card = li ? newReleases(block).find((c) => c.li === li) : undefined;
      if (!card) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onPlay(card, play ? "play" : "preview");
    } catch { /* the click goes on to Bandcamp */ }
  };
  block.addEventListener("click", handler, { capture: true });
  return () => block.removeEventListener("click", handler, { capture: true });
}

/** Pauses every Bandcamp audio element that is playing (the feed has one, album pages two). */
export function pauseHostAudio(doc: Document): boolean {
  let paused = false;
  for (const a of hostAudios(doc)) {
    if (a.paused) continue;
    try { a.pause(); paused = true; } catch { /* keep going */ }
  }
  return paused;
}
