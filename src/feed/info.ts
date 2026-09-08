// What the page and the walk together know about each item on the feed: the
// supporter count Bandcamp printed and the album behind a track. Read by the
// marks and the ranking; owns no storage.
import type { PageData } from "../host/pagedata";
import type { Walk } from "./walkStore";

export interface FeedInfo {
  supportersOf(key: string): number | undefined;
  albumIdOf(key: string): number | undefined;
  absorbWalk(walk: Walk): void;
}

export function createFeedInfo(pageData: PageData | null): FeedInfo {
  const supporters = new Map<string, number>();
  const albums = new Map<string, number>();
  for (const t of pageData?.tracks ?? []) if (t.albumId) albums.set(`t${t.trackId}`, t.albumId);
  return {
    supportersOf: (key) => supporters.get(key),
    albumIdOf: (key) => (key.startsWith("a") ? Number(key.slice(1)) : albums.get(key)),
    absorbWalk(walk) {
      for (const s of walk.stories) {
        supporters.set(s.key, s.supporters);
        if (s.itemType === "t" && s.albumId) albums.set(s.key, s.albumId);
      }
    },
  };
}
