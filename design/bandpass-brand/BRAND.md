# Bandpass — identity spec v0.1

A Chrome extension that adds recommendation and richer functionality on top of Bandcamp. The mark is the idealised magnitude response of a bandpass filter: a flat passband between two corner frequencies, with sloped skirts either side. It also rhymes deliberately with Bandcamp's own mark, which is a single right-leaning parallelogram — same "one geometric slab, no ornament" logic, different shape and different colour.

Everything in `svg/` is the source of truth. `png/` is convenience output only.

## The mark

Construction is on a 128 unit grid, `u` = the top edge width.

| Dimension | Value | Ratio |
|---|---|---|
| Base width | 104 | 2u |
| Top width (passband) | 52 | 1u |
| Height | 68 | 1.31u |
| Skirt inset, each side | 26 | 0.5u |
| Skirt angle from vertical | 20.9° | slope 2.6:1 |

Symmetrical, flat-bottomed, sitting on the baseline. See `svg/mark-construction.svg`.

Clear space on all four sides is 0.25 × base width (26u on the 128 grid). Nothing enters it — not the wordmark, not a container edge.

### Size-specific variants

The skirt angle is *not* a straight scale-down. At small sizes the sloped edges alias into grey mush, so the skirts steepen and every vertex lands on a whole pixel. Ship these as separate assets, do not resample the 128:

| Asset | Grid | Base | Top | Height | Skirt |
|---|---|---|---|---|---|
| `mark-ochre-128.svg` | 128 | 104 | 52 | 68 | 20.9° |
| `mark-ochre-48.svg` | 48 | 38 | 20 | 26 | 19.1° |
| `mark-ochre-32.svg` | 32 | 26 | 14 | 18 | 18.4° |
| `mark-ochre-16.svg` | 16 | 14 | 8 | 9 | 18.4° |

Minimum size is 16px. Below that the passband closes up and it reads as a triangle.

Solid flat fill, always. No stroke, no outline, no gradient, no shadow — an outline at 16px turns the mark into a grey blob, and Bandcamp's own visual system has no gradients anywhere.

## Colour

| Role | Hex | Use |
|---|---|---|
| Ochre (primary) | `#BA7517` | the mark, default everywhere |
| Ochre light | `#EF9F27` | mark on dark toolbars and dark-mode UI |
| Ink | `#2C2C2A` | wordmark, body text, hairlines |
| Paper | `#F1EFE8` | knockout mark on photography or dark fills |
| Muted | `#5F5E5A` | descriptor text, secondary UI |
| Passband tint | `#BA7517` @ 22% | UI fills, hover states, the "in-band" state |

Ochre was chosen because it sits in the same family as the one saturated accent Bandcamp uses (their `#ffba00` support-the-artist mark), so it feels native to the page without borrowing the platform's identity colour.

**Never use Bandcamp's cyan** — `#629aa0` (brand) or `#0cacd7` (links). A slanted slab in the host platform's brand colour, in the toolbar of that platform's own site, is a trademark-confusion argument that makes itself. The geometry is defensible on its own as a filter response; the colour is what keeps it clearly a third-party tool.

## Typography

Two families, both variable, both free — swap in a licensed face if you'd rather, but keep the roles.

**Wordmark — Inter Tight, weight 600, all lowercase, tracking −2%.**
Set solid, no italic. Bandcamp's whole system is Helvetica Neue with no display face and no italic anywhere; Inter Tight is a grotesk that rhymes with that register without being a Helvetica clone. If you'd rather buy: Neue Haas Grotesk Display 65, Söhne Kräftig, or Basis Grotesque Medium are all correct. **Convert the final wordmark to outlines** once the face is settled — the SVGs here reference the font live so you can still edit it.

**UI — Inter, weights 400 and 500 only.** Two weights, no italic, no 600/700 in-product.

| Token | Size / line-height | Weight | Use |
|---|---|---|---|
| display | 28 / 1.2 | 500 | popup header |
| h1 | 20 / 1.3 | 500 | section titles |
| body | 15 / 1.5 | 400 | default |
| small | 13 / 1.45 | 400 | secondary |
| micro | 11 / 1.4 | 500 | labels, counts |

Sizes are deliberately dense — Bandcamp's own catalogue pages run 11–13px, and the extension has to sit inside that without looking like a different application bolted on.

**Numerics — IBM Plex Mono 400, tabular figures on.** Only for filter values and audio data: Hz, Q, BPM, key, durations. Not for prose, not for labels.

## Lockups

- `lockup-horizontal.svg` — mark left, wordmark right. Mark height = 1.3 × cap height. Gap between mark and wordmark = 0.3 × base width. Mark's bottom edge sits on the wordmark baseline.
- `lockup-stacked.svg` — for square placements, app icons, avatars.
- `lockup-with-descriptor.svg` — adds "for Bandcamp" in Inter 15/400 muted, left-aligned to the wordmark's first stem.

Minimum lockup width 96px. Below that, use the mark alone.

## Naming and legal

The product is **Bandpass**. The Chrome Web Store listing title, and the manifest `name` it comes from, is `Bandpass - Bandcamp digging tools` (`short_name` `Bandpass`; a plain hyphen, the person's call for the public release, 2026-09-14; `Bandpass on Bandcamp` before that). No em-dash in any public string: a name, a listing, a UI label. Never "Bandcamp Bandpass" and never a lockup that sets the two words at the same weight: the descriptor form is nominative fair use, the compound reads as endorsement and is what gets extensions pulled.

Bandcamp's own marks and wordmark never appear in ours. If a Bandcamp logo is needed in a screenshot or a store listing, it appears as part of a screenshot of their site, never as a graphic element beside our mark.

## Don'ts

- Don't rotate or mirror. Mirrored it's still symmetrical, but rotated it stops reading as a frequency response sitting on an axis.
- Don't round the corners. Bandcamp's cards are 0px or 16px radius with nothing in between; the mark is a hard-edged polygon and stays one.
- Don't place the ochre mark on a cyan or teal field.
- Don't add the response curve, a bell, or an EQ hump on top of it — that was a different concept and mixing them muddies both.
- Don't outline it or knock it out to a hairline version for small sizes; use the size-specific solid assets.

## Files

```
svg/  mark-ochre-{16,32,48,128}.svg   pixel-tuned icon set
      mark-ochre-ondark-128.svg       light ochre for dark surfaces
      mark-ink-128.svg                monochrome
      mark-knockout-128.svg           paper, for dark or photographic fills
      mark-construction.svg           geometry + clear space
      lockup-horizontal.svg
      lockup-horizontal-ondark.svg
      lockup-stacked.svg
      lockup-with-descriptor.svg
png/  mark-ochre-{16,32,48,128}.png   Chrome extension manifest icon sizes
      mark-ochre-512.png              store listing
      mark-ochre-ondark-128.png
build.py                              regenerates every SVG from the geometry table
```

`build.py` holds the geometry and colour constants in one place — change a value there and rebuild rather than editing SVGs by hand.
