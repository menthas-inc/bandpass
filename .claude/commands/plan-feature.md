---
description: Plan a feature end to end. Spec, multi-perspective review, constitution gate, impl-spec, tasks and usability scenarios.
argument-hint: <feature description>
---
Plan the feature: **$ARGUMENTS**

Work through these phases. Pause for my input where noted.

## 1. Feature spec, the what and why
Read `docs/specs/README.md` for the format and pick the next NNN. Read `research/<page>/*_REFERENCE.md` for every page the feature touches, so the spec describes what the page actually has. If the feature has a visual result, read the canvas sketch and the kit under `.claude/skills/bandpass-design/kit/` before writing anything.

Draft `docs/specs/NNN-slug/feature-spec.md`: why, what, acceptance criteria (AC-n, testable), the switch-off story, out of scope. No tech choices yet.

## 2. Clarify
Identify ambiguities and edge cases. Ask me the open questions in one batch. Fold the answers into the spec.

## 3. Multi-perspective review
Spawn these agents in parallel, each in its own context, to review the feature-spec:
- `project-lead`, product coherence, complexity, host-page exposure, high-altitude technical judgment
- `ux-reviewer`, design fidelity, harmony with the host page, flow, missing states
- `host-page-reviewer`, selectors and endpoints the feature will depend on, request behaviour, permissions
- `security-reviewer`, injection, message trust, egress, session safety

Synthesize their findings and revise the feature-spec to resolve them. Report what you changed and what you deliberately did not.

## 4. Constitution gate
Audit the revised feature-spec yourself against every principle in `docs/constitution/principles.md`, read fresh. For each relevant principle state compliant, violated or not-applicable, with one line of evidence. A violated MUST is CRITICAL and blocks. A violated SHOULD is a flag needing a stated justification.

Pay particular attention to the ones this product gets wrong most easily:
- BP-1, does the page still work with the feature off, and when our code throws?
- Background work, does every fetch the person did not trigger go through the scheduler, with a stated rate, backoff and budget?
- BP-3 and BP-6, does anything about the session or the person's music leave the browser?

End the phase with a single line: `GATE: PASS` or `GATE: BLOCKED (open MUST violations: <ids>)`. Do not continue while a MUST is open.

## 5. Impl-spec, the how
Write `docs/specs/NNN-slug/impl-spec.md`: surfaces and tracks, **Host page dependencies**, **Data and sync**, **Permissions**, interfaces and message schemas, failure modes, edge cases, and a constitution check saying which principles apply and how they are satisfied. The three named sections are required and their formats are in `docs/specs/README.md`. Write Host page dependencies before the code design, so the adapter and its fixture fall out of it.

Ground every choice in `docs/tech/`. If the feature depends on one of the open decisions at the bottom of `docs/tech/decisions.md`, say so explicitly rather than assuming an answer.

Design it the ponytail way. Run every new piece (table, endpoint, job, dependency, abstraction, config) down the `ponytail` ladder and stop at the first rung that holds: not needed, already in this codebase, platform or stdlib, an installed dependency, new code. Add a short **Reuse and skips** section: each new piece with its rung (name the path or package), then what you deliberately left out. A limit you knowingly accept names its upgrade trigger, and the code for it will carry a `shortcut:` comment.

Then run `project-lead` on the impl-spec as the tech lead review. Fold its concerns into the spec, or say why not.

## 6. Tasks
Write `docs/specs/NNN-slug/tasks.md`: ordered testable tasks (setup, adapter and fixture, feature, surfaces, tests, usability), each citing the acceptance criteria and principles it satisfies and **naming the test it starts with** (QUAL-3). Split by track (Host page, Side panel, Popup, Background, Server) where the feature touches more than one.

## 7. Usability scenarios
If the feature has a visual result, write `docs/usability/NNN-slug.md` in the format in `docs/usability/README.md`: three to five scenarios, one with the feature switched off, one exercising the neighbouring Bandcamp control.

End by listing the artifact paths and any unresolved SHOULD-level flags.
