// The one host control Bandpass takes over (BP-1 as amended, spec 004): the play
// control on a story card's art. A capture-phase listener on the story list stops
// the click before Bandcamp's handler sees it and hands the card to us. Removing the
// listener gives the control back exactly; nothing in the page's world is touched.
import { stories, type StoryCard } from "./feed";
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

/** Pauses every Bandcamp audio element that is playing (the feed has one, album pages two). */
export function pauseHostAudio(doc: Document): boolean {
  let paused = false;
  for (const a of hostAudios(doc)) {
    if (a.paused) continue;
    try { a.pause(); paused = true; } catch { /* keep going */ }
  }
  return paused;
}
