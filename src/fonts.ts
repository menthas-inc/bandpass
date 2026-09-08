// The kit names Inter Tight, Inter and IBM Plex Mono. They ship with the extension
// and register through the FontFace API, so no stylesheet enters the light DOM and
// nothing loads from a font CDN (BP-5). One registration per document; removable.
const FACES = [
  { family: "Inter Tight", file: "fonts/InterTight-600.woff2", weight: "600" },
  { family: "Inter", file: "fonts/Inter.woff2", weight: "400 500" },
  { family: "IBM Plex Mono", file: "fonts/IBMPlexMono-400.woff2", weight: "400" },
] as const;

const registered = new WeakMap<Document, FontFace[]>();

/** Registers the faces once per document. Returns a function that takes them out again. */
export function registerFonts(doc: Document, getURL: (path: string) => string): () => void {
  const remove = () => {
    const faces = registered.get(doc);
    if (!faces) return;
    registered.delete(doc);
    for (const f of faces) { try { doc.fonts.delete(f); } catch { /* cosmetic */ } }
  };
  try {
    if (registered.has(doc) || typeof FontFace === "undefined" || !doc.fonts) return remove;
    const faces: FontFace[] = [];
    for (const f of FACES) {
      const face = new FontFace(f.family, `url(${getURL(f.file)})`, { weight: f.weight, display: "swap" });
      doc.fonts.add(face);
      faces.push(face);
      face.load().catch(() => undefined);
    }
    registered.set(doc, faces);
  } catch {
    // Fonts are cosmetic; the kit's fallback stack takes over (BP-1).
  }
  return remove;
}
