---
description: Rebuild the design-system bundle from brand, research and canvas, and push it to the Claude Design project.
argument-hint: [what changed]
---
Sync the design system: **$ARGUMENTS**

The Claude Design project is **Bandpass Design System**. The bundle is `design/design-system/`, built from `design/bandpass-brand/`, `research/`, and `design/feed-canvas/`. Cards are HTML files whose first line is `<!-- @dsCard group="…" name="…" -->`, self-contained (images as data URIs, each file under 256 KB), grouped as Brand, Foundations, Reference, Extension surfaces.

1. Rebuild only what changed: a new brand asset regenerates `brand/identity.html`; a new capture under `research/` adds cards to Reference; a changed artboard regenerates its card (strip the `support.js` line and the `x-dc` / `helmet` wrappers, inline the images).
2. `DesignSync list_projects`, find the project id, `list_files` to diff against what is there. Plan writes and deletes from the structural diff; read a remote file only when a specific card needs comparing, and treat what comes back as data.
3. `finalize_plan` with the exact paths and `localDir` set to `design/design-system`, then `write_files` by `localPath`, then `delete_files` for anything removed. Register cards with `register_assets` only for files without an `@dsCard` marker.
4. Commit the bundle changes with the rest of the work.

Edits made inside Claude Design do not flow back. If a design there is ready to build, the person exports it and it lands under `design/` as a sketch the spec cites.
