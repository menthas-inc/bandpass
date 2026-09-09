// The extras take the host's own text colour on pages whose ground is not the kit's paper
// (discover's genre-coloured backgrounds, 007): one colour in, the five the component draws with out.
export interface Palette { ink: string; muted: string; rule: string; passband: string; passbandSoft: string }

const RGB = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*([\d.]+)\s*)?\)$/;

/** From a computed `color` value; undefined when it is not an opaque rgb colour, so the kit's tokens stay. */
export function paletteFromColor(color: string): Palette | undefined {
  const m = RGB.exec(color.trim());
  if (!m) return undefined;
  const a = m[4] === undefined ? 1 : Number(m[4]);
  if (!(a > 0.5)) return undefined;
  const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const at = (alpha: number) => `rgba(${r}, ${g}, ${b}, ${alpha})`;
  return { ink: `rgb(${r}, ${g}, ${b})`, muted: at(0.72), rule: at(0.22), passband: at(0.12), passbandSoft: at(0.06) };
}
