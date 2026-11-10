// Random orders (the person, 2026-11-10): each item draws its place from its key and a seed, so a shuffle holds still
// while the list is read again and an item arriving leaves the others where they were. A new seed is a reshuffle.

export const newSeed = (): number => Math.floor(Math.random() * 2 ** 32) >>> 0;

/** FNV-1a over the key, seeded, then murmur3's finaliser: neighbouring keys land far apart. */
export function shuffleValue(key: string, seed: number): number {
  let h = (0x811c9dc5 ^ seed) >>> 0;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0;
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

export function shuffled<T>(items: readonly T[], keyOf: (t: T) => string, seed: number): T[] {
  return items.map((t, i) => ({ t, i, v: shuffleValue(keyOf(t), seed) })).sort((a, b) => a.v - b.v || a.i - b.i).map((x) => x.t);
}
