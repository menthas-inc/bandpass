// The profile (010 AC-1): the person, and each fan, as a weighted bag of bands, labels and tags. Pure. An owned item
// counts 1, a wished one WISH; a label at half where the release cache knows it; a tag at a fifth, less the more cached
// items carry it. A key the cache does not hold contributes its band alone. Closeness between two bags is their dot
// product over the square root of the fan's collection size (the fans model's size discount).
import type { Snapshot } from "./model";

export const WISH = 0.5;
export const LABEL_WEIGHT = 0.5;
export const TAG_WEIGHT = 0.2;
/** One band's (or label's) weight in closeness is capped on each side (2026-10-19): a monthly subscription series shared
    13 times otherwise outweighed six shared bands, and its subscribers filled the Fans list with identical cards. */
export const BAND_CAP = 2;

export interface Bag { bands: Map<number, number>; labels: Map<number, number>; tags: Map<string, number> }
export type TagFreq = Map<string, number>;

/** How many cached items carry each tag: the normalisation base, the same for every bag of one snapshot. */
export function tagFrequency(s: Snapshot): TagFreq {
  const f = new Map<string, number>();
  for (const tags of Object.values(s.tags ?? {})) for (const t of new Set(tags)) f.set(t, (f.get(t) ?? 0) + 1);
  return f;
}
const tagWeight = (freq: TagFreq, tag: string): number => TAG_WEIGHT / Math.log2(2 + (freq.get(tag) ?? 0));
const add = <K,>(m: Map<K, number>, k: K, w: number) => { m.set(k, (m.get(k) ?? 0) + w); };

/** The bag of some keys, each at a weight (1 by default). */
export function bagOf(s: Snapshot, keys: readonly string[], freq: TagFreq, weightOf: (key: string) => number = () => 1): Bag {
  const bag: Bag = { bands: new Map(), labels: new Map(), tags: new Map() };
  for (const key of keys) {
    const w = weightOf(key); if (w <= 0) continue;
    const band = s.bandIds?.[key] ?? s.items[key]?.bandId;
    if (band) add(bag.bands, band, w);
    const label = s.labels?.[key];
    if (label) add(bag.labels, label, w * LABEL_WEIGHT);
    for (const t of new Set(s.tags?.[key] ?? [])) add(bag.tags, t, w * tagWeight(freq, t));
  }
  return bag;
}

/** The person: owned at 1, wished at WISH, a key once. `seedKeys` narrows the owned side (Seed 90d). */
export function personBag(s: Snapshot, freq: TagFreq, seedKeys?: readonly string[]): Bag {
  const owned = new Set(seedKeys ?? s.owned);
  const keys = [...owned, ...s.wished.filter((k) => !owned.has(k))];
  return bagOf(s, keys, freq, (k) => (owned.has(k) ? 1 : WISH));
}

/** The dot product of two bags over the square root of the fan's collection size; a band's or label's weight is capped on each side. */
export function closeness(person: Bag, fan: Bag, fanTotal: number): number {
  let dot = 0;
  const capB = (w: number) => Math.min(w, BAND_CAP), capL = (w: number) => Math.min(w, BAND_CAP * LABEL_WEIGHT);
  for (const [b, w] of fan.bands) dot += capB(w) * capB(person.bands.get(b) ?? 0);
  for (const [l, w] of fan.labels) dot += capL(w) * capL(person.labels.get(l) ?? 0);
  for (const [t, w] of fan.tags) dot += w * (person.tags.get(t) ?? 0);
  return dot > 0 ? dot / Math.sqrt(Math.max(1, fanTotal)) : 0;
}
