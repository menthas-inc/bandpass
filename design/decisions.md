# Design decisions

Anything with a visual result. Newest at the top, under the date. Technical decisions live in `docs/tech/decisions.md`; if a change is both, it gets an entry in both.

## Format

```markdown
### 2026-09-07 · Per-story controls sit in the actions row, not the footer
**Surface:** Host page (feed)
**Was:** Sketch placed them in the tag footer.
**Is:** They join the buy now / wishlist row, right-aligned.
**Why:** The footer is 12px grey metadata; a control there read as a tag.
**Design system impact:** Update the story-card card in the design system; none to the brand.
```

**Design system impact** is the field that matters. It is the instruction to whoever updates the design system on its next sync. `none` is a valid value; a missing field is not.

## Log
