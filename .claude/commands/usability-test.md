---
description: Run a feature's usability scenarios on the live bandcamp.com page with the extension loaded, through Claude in Chrome.
argument-hint: <NNN-slug> [scenario ids]
---
Usability test: **$ARGUMENTS**

1. Confirm there is a current unpacked build. If the build is stale relative to the working tree, rebuild it first and say so.
2. Confirm the scenario file `docs/usability/<NNN-slug>.md` exists. If not, stop: scenarios are written by `/plan-feature`, not improvised here.
3. Tell me, in one line, that the run needs the extension loaded in the Chrome profile Claude in Chrome drives, logged in to bandcamp.com. Then proceed; the tester checks for the extension's root on the page and stops if it is absent.
4. Spawn `usability-tester` with the scenario file (or the listed scenario ids) and `docs/usability/README.md`. One agent per feature, scenarios in order.
5. Append the tester's log block to `docs/usability/log.md`, newest first, unchanged.
6. Report the ranked findings. For each CRITICAL or HIGH, say whether it is a code fix, a design change (which also needs a `design/decisions.md` entry), or a spec question for me.

Do not fix anything in this command. Fixes go through `/tweak` or `/implement`.
