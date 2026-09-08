/** Trailing debounce: bursts of data landing every couple of seconds collapse into one pass. */
export function debounce(fn: () => void, ms: number): (() => void) & { cancel(): void } {
  let t: ReturnType<typeof setTimeout> | null = null;
  const run = () => { if (t) clearTimeout(t); t = setTimeout(() => { t = null; fn(); }, ms); };
  return Object.assign(run, { cancel: () => { if (t) clearTimeout(t); t = null; } });
}
