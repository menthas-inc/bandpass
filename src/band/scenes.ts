// 017: a band or label page's cards in the person's scene order (development build). Pure.
/** Closest to the person's scenes first (reversed: furthest first); a release the scores do not cover last either way; ties keep the page's order. */
export function sceneOrder<T extends { type: "a" | "t"; tralbumId: number }>(cards: readonly T[], scores: Map<number, number>, reversed: boolean): T[] {
  const dir = reversed ? -1 : 1;
  return cards.map((c, i) => ({ c, i, v: c.type === "a" ? scores.get(c.tralbumId) : undefined }))
    .sort((a, b) => (a.v === undefined || b.v === undefined ? (a.v === undefined ? 1 : 0) - (b.v === undefined ? 1 : 0) || a.i - b.i : dir * (b.v - a.v) || a.i - b.i))
    .map((x) => x.c);
}
