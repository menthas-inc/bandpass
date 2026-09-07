# Usability

Scenarios that `/usability-test` runs against the live bandcamp.com page with the extension loaded, and the log of what they found.

## Why this exists

A code review cannot see whether a control is findable, whether it fights the page around it, or whether a person with 1,600 items in their collection can still get to the thing they came for. An extension lives or dies on that.

## Prerequisites

- The unpacked extension loaded in the Chrome profile that Claude in Chrome drives, from the current build output.
- That profile logged in to bandcamp.com as the test fan.
- Bandcamp Enhancement Suite left installed, because that is the real environment and the two must coexist.

## Scenario format

One file per feature, `docs/usability/NNN-slug.md`, matching the spec folder.

```markdown
## S1 · Find and use <the control>

**Person:** a fan who follows ~90 artists and opens the feed daily on a laptop.
**Starts at:** https://bandcamp.com/<fan>/feed, scrolled to the top, nothing selected.
**Wants to:** <one goal in their words>.
**Done when:** <observable end state>.
**Watch for:** first thing they try, misclicks, anything Bandcamp's own controls do differently now, time to the first correct action.
**Must not:** <the host-page behaviour that has to survive, e.g. play still works, buy now still opens the item>.
```

Three to five scenarios per feature. At least one runs with the feature switched off to confirm BP-1, and at least one runs the page's own control next to ours.

## How the tester reports

Per scenario: pass / friction / fail, the path actually taken, each friction moment with a screenshot reference, and whether any Bandcamp control regressed. Then an overall ranked list, CRITICAL to LOW, each with `screen · element`, the problem, and a concrete suggestion. Findings are appended to `log.md`, newest first, under the date and the feature.

## The log

`log.md`. One block per run. A finding stays open until a commit references it or the spec says it is accepted.
