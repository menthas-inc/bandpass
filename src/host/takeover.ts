// The one host control Bandpass takes over (BP-1 as amended, spec 004): the play
// control on a story card's art. A capture-phase listener on the story list stops
// the click before Bandcamp's handler sees it and hands the card to us. Removing the
// listener gives the control back exactly; nothing in the page's world is touched.
import { stories, type StoryCard } from "./feed";

const ART = ".tralbum-art-container";
const AUDIO = "body > audio";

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

/** Pauses Bandcamp's own player if it is the one audio element and it is playing. */
export function pauseHostAudio(doc: Document): boolean {
  const audios = doc.querySelectorAll<HTMLMediaElement>(AUDIO);
  if (audios.length !== 1) return false;
  const a = audios[0]!;
  if (a.paused) return false;
  try { a.pause(); return true; } catch { return false; }
}
