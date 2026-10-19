---
description: On-demand deep review. Bugs, design fidelity, host-page resilience, security, and constitution adherence.
argument-hint: [scope: diff | path | feature NNN-slug] (default: uncommitted diff)
---
Deep review of: **$ARGUMENTS** (default: the current uncommitted diff).

Run the panel in parallel and synthesize. Do not review inline yourself:
- `code-reviewer`, ponytail-review: bugs, scale, tests, speed, lean, plus test-first discipline.
- `ux-reviewer`, design fidelity, host harmony, states, accessibility. Skip only if nothing is visible.
- `host-page-reviewer`, selectors, endpoints, request behaviour, permissions, Manifest V3 fit. Skip only if the change touches neither `src/host/`, the manifest, a content script nor a Bandcamp call.
- `security-reviewer`, injection, message trust, storage, our server, egress, session safety.

Then do the constitution pass yourself: audit the change against every principle in `docs/constitution/principles.md`, read fresh. For each relevant principle, state compliant, violated or not-applicable with one line of evidence.

Merge everything into one report, deduplicated, ordered by severity (CRITICAL to LOW). For each finding: `file:line`, the issue, the principle or AC it touches, and a concrete fix. List what the reviewers said needs a live usability pass. End with a single line: `GATE: PASS` or `GATE: BLOCKED (open MUST violations: <ids>)`.

Do not fix anything unless I ask.
