# Time decay: result (2026-10-18)

Full numbers are in out/full.log; the run is pinned by prereg.md and its addendum (out/prereg.sha256).

- **Pre-registered test.** h is chosen on TC train (RP3*): 365 days (train 2.21 against flat 2.05; the grid is nearly flat, 2.02 to 2.21). TC val, RP3* at h 365 minus flat: +0.10 [−0.07, +0.26] points of R@100, 2,960 cases. **K fires**: the interval includes 0.
- **Direction.** Every half-life is positive under TC, for both rankers.
  - rp3 at 365: +0.15 [+0.04, +0.28].
  - RP3* at 730: +0.18 [+0.06, +0.33].
- **Long histories (2+ pages, 1,970 TC cases; exploratory).** h 90 gives RP3* +0.48 [+0.15, +0.85], 1.70 to 2.18 (+28% relative), and rp3 +0.47 [+0.22, +0.76]. The shorter the half-life, the larger the gain.
- **RH** is negative at every h (−0.3 to −4.3), as the addendum expected: RH hides random items whatever their age.

**Reading.** Decay helps the next purchase, most for fans with long histories, but the effect is small at this scale and the pre-registered h did not clear zero. The person's history (about 1,300 albums across years) is the long-history case.

**Next.**
- Re-test on the next pin with more TC cases.
- Or test it live, as a decay arm in the extension's per-source metrics.
