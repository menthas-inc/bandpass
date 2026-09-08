// The kit names Inter Tight, Inter and IBM Plex Mono. They ship with the extension
// and register through the FontFace API, so no stylesheet enters the light DOM and
// nothing loads from a font CDN (BP-5). One registration per document; removable.
const FACES = [
  { family: "Inter Tight", file: "fonts/InterTight-600.woff2", weight: "600" },
  { family: "Inter", file: "fonts/Inter.woff2", weight: "400 500" },
  { family: "IBM Plex Mono", file: "fonts/IBMPlexMono-400.woff2", weight: "400" },
] as const;

const registered = new WeakMap<Document, { faces: FontFace[]; users: number }>();

/** Registers the faces once per document and counts users (the rail, the bar); the last remover takes them out. */
export function registerFonts(doc: Document, getURL: (path: string) => string): () => void {
  let released = false;
  const remove = () => {
    if (released) return;
    released = true;
    const entry = registered.get(doc);
    if (!entry) return;
    entry.users--;
    if (entry.users > 0) return;
    registered.delete(doc);
    for (const f of entry.faces) { try { doc.fonts.delete(f); } catch { /* cosmetic */ } }
  };
  try {
    const existing = registered.get(doc);
    if (existing) { existing.users++; return remove; }
    if (typeof FontFace === "undefined" || !doc.fonts) return remove;
    const faces: FontFace[] = [];
    for (const f of FACES) {
      const face = new FontFace(f.family, `url(${getURL(f.file)})`, { weight: f.weight, display: "swap" });
      doc.fonts.add(face);
      faces.push(face);
      face.load().catch(() => undefined);
    }
    registered.set(doc, { faces, users: 1 });
  } catch {
    // Fonts are cosmetic; the kit's fallback stack takes over (BP-1).
  }
  return remove;
}
