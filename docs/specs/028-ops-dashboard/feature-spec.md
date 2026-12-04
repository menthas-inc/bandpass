# 028 The operator's page, hosted, feature spec

Status: written 2026-12-02 from the person's ask and their three answers the same evening; built 2026-12-03, with a security review folded in before it went up. Live since 2026-12-03 16:50 UTC at `/ops` on the server: checked there with the real password (the page redirects to the sign-in without the cookie, a wrong password is a 401, the cookie's attributes are AC-1's, the summary answers behind it, plain http is turned to https by the host's edge). Not done: a UX review by the reviewer persona, a look on a phone. A short spec on purpose: one page, one password, nothing new stored. The how is in `impl-spec.md`.

## Why

Since spec 024 nothing of the pipeline runs on the Mac, but the only pages that show it are served by the Mac (`ml/dashboard/`, at `127.0.0.1:8787`). The person wants to look at the runs and the crawl from anywhere, on one page that reads like a data pipeline's dashboard, behind a password.

## Who

The operator, alone. No fan ever sees it and nothing about a fan is on it.

## What

One page on the Bandpass server, at `/ops`, behind a sign-in.

- **AC-1 Sign-in.** A page asks for one password. The server holds only a salted hash of it. A right password sets a cookie that is signed by the server, lasts 30 days, is not readable by scripts, is sent only over https and only to `/ops`, and is not sent on a request another site started. Sign out clears it. Changing the password, or the signing secret, signs everyone out. Where the host's edge says a request came in over plain http, nothing of `/ops` is served and no password is taken.
- **AC-2 Wrong passwords.** Ten wrong passwords in a minute from one address close the sign-in to that address for the rest of the minute, and to no other: a stranger's guessing does not lock the operator out. At most 120 passwords a minute are checked at all, whoever sends them, and the checking is done off the server's own thread. A wrong one is a 401 that says nothing about why.
- **AC-3 Nothing without the cookie.** The page's data and its one action answer 401 without a valid cookie; a cookie that is changed, expired or signed with another secret is no cookie. The operator's key, the worker's key and a fan's token open none of it, and the cookie opens nothing but `/ops`.
- **AC-4 Off unless set.** With no password hash or no signing secret on the server, every `/ops` address is a 404.
- **AC-5 What it shows,** from what the server already reports (no new measurement, nothing stored for it):
  - *at a glance:* the last night (outcome, when, how long, late or not), the model in service against the blend, the archive and its copy, the crawl's pace and whether a worker is there;
  - *the pipeline:* the latest run step by step with each step's time and peak memory; the last nights as a chart of their length, a failed one marked, with the figures of a night on hover and the same as a table;
  - *the data:* purchases, fans, albums and their medians; purchases by month; the fans' growth night over night; the sizes on the volume;
  - *the models:* recall at 100 for each variant, the model's margin over the blend, which one serves, when it was trained; recall night over night;
  - *the archive:* answers held, the last id, how far the locked copy reaches and how far behind, the re-reading's progress and anything it found wrong, free space;
  - *the crawl, in one section:* calls a minute, the last hour a bar a minute, the queue, the worker, the planner, the last events, and the configuration (the pace and its bounds, the planner's levers) as read-only values.
- **AC-6 The crawl's hands.** Pause and Resume, and the speed knobs (Slower, Faster, Reset to a call a second, Clear the ceiling, the Mac page's four; added 2026-12-04 at the person's word), from this site's own page only (a request another site started is refused, and so is a sign-out of that kind). A hand stops at a call a second and at a ceiling a failure set until it is cleared. Nothing else on the page changes anything: levers and adding jobs stay on the Mac's page, which needs the operator's key on that machine.
- **AC-7 Nothing identifying.** No fan id, name, title or address is on the page or in what it fetches: counts, times, sizes, outcomes and the names of our own steps and requesters (BP-6).
- **AC-8 It keeps itself current** (a fetch every 20 seconds while the tab is visible), says when its figures were read, and says so plainly when the server did not answer; an empty part says what is missing rather than showing a blank.
- **AC-9 It is a page of ours:** Bandpass's paper, ink and ochre, its two UI weights, sentence case; state is never told by colour alone. It reads on a phone.

## Switching it off

Unset either variable (AC-4). Replacing the signing secret signs everyone out.

## Out of scope

- The graph view (the person: later, when its build runs off the Mac).
- Levers, adding jobs, anything that writes but Pause, Resume and the speed knobs.
- More than one operator, usernames, password reset by mail.
- The Mac's pages: they stay as they are.

## Decisions (the person, 2026-12-02)

1. A password page, then a cookie; not the browser's own prompt.
2. Read-only plus Pause and Resume. 2026-12-04: the speed knobs too, to speed the crawl up by hand.
3. No graph in this version.
