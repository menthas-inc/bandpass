# 020 Like this on the server, feature spec

Status: reviewed 2026-11-19 (project lead, UX, host page, security), the person's four answers folded in; the gate is at the end. Product-level; the how is in `impl-spec.md`. Builds on 019 (the Like this tab, its field, its cards, the one-seed walk) and 006 (the server, the token, the nightly, the archive). Two slices: **A, the server and the extension**, which ships alone; **B, the phone**, which waits for 021 (the phone's recommendation list and Not for me, planned beside this spec) and cannot be built before it.

> **Superseded in part by 027 slice 0 (built 2026-12-03):** AC-12's fallback, AC-14's "Use this browser instead", AC-18's browser lines and AC-19 no longer hold: there is no walk in the browser, every failure's one button is Try again, and not connected there is no Like this tab and no More like this (`docs/specs/027-like-this-pages/`).

> **Superseded in part by 027 slice A (built 2026-12-03):** AC-7a's one ask in flight is three a fan (four walks in all); AC-21 and AC-26's kept list is gone (nothing of a result is written to the device); the answer names its seed (`seed: { type, title, artist }`).

It needs 006's slice B (tokens) and slice C (a night that finishes) running. It **supersedes one line of 006's out of scope**: "Ranking on request, Like this from the server, any model in the request path (the person chose the nightly list)." The person, 2026-11-19: "let's start specing like this to be server side as well."

## Why

Like this answers from the browser's own graph: about five thousand fans, chosen around the person. A seed outside that neighbourhood is thin, so the tab reads up to twenty of the seed's buyers from Bandcamp first, a call at a time, and the person waits a minute or more in front of an empty column (019's live pass: 100 seconds; the 2026-11-19 pass: 45). The list that comes out is built from twenty fans. Worst case, one press is 25 to 27 Bandcamp calls.

The server already holds what that read is trying to gather: the crawl's archive, 25.8 million purchases by 199,480 fans across 1.36 million albums, rebuilt into a dataset every night. A seed's buyers are in it far more often than in one browser's graph, with their collections whole. Asking the server turns a minute of paced reading into one answer and at most seven Bandcamp calls, usually one, and gives the phone, which has no graph at all, the same feature.

## What

### Before anything is built

- **AC-0** An offline comparison on the dataset **chooses the ranking and measures what the server adds. It does not gate the build:** the wait and the phone are the reasons to build, and the write-up says so in those words. Each candidate is given one seed album and nothing about the fan; no condition may choose its fans by the case fan's history (019's flaw). Conditions:
  - *What the server adds:* the same ranker (019's walk, β 0.2) from the seed's twenty newest buyers, which is what a browser has, against all the seed's buyers the archive holds. This is the number that justifies the spec.
  - *Ask-time rankers, over all the buyers:* the walk at β 0.2 and at other penalties; a plain count of what the seed's buyers bought; the count normalised by each album's popularity (cosine, Jaccard); a walk that weights a buyer's recent purchases more.
  - *Reference only, never a winner:* the research's item-to-item EASE, which needs a matrix built ahead; and popularity in the whole crawl.
  - *The buyers-supplied case* (AC-9): the chosen ranker from up to 200 buyers of whom the archive knows the pages but not the purchase of the seed.
  Measured as recall@20 and @100 of what held-out fans bought in the thirty days after the seed, paired bootstrap, 2,000 cases in each of three buckets by the seed's buyers in the archive (under 20, 20 to 200, over 200), with the smallest difference each bucket can resolve stated beside its numbers.
- **AC-1** The ranking built is the ask-time candidate with the best recall@100 in the middle bucket; a tie within the resolvable difference goes to the plain count, the simplest. Numbers, the choice, its parameters and the server-against-browser difference are written to `AC-0.md` in this folder, and the person reads them before the build starts. **Run 2026-11-19 and read by the person the same day.** The ranking is the walk with a fan's recent purchases weighted more (a one-year decay). The person kept 019's popularity penalty of 0.2, by ear, over the 0 that measured best; and took the comparison's two other proposals, which AC-3, AC-5 and AC-9 now carry.

### Slice A: the server's answer

- **AC-2** A connected device asks the server for music like a seed and gets one ranked list back: up to 500 albums, each with what a card needs to draw without asking Bandcamp (its id and type, title, artist, band id, label id and release date when known, art id, how many fans in the archive bought it), a score, and for a seed walked from the archive's own buyers, how many of them bought it. The seed is one of: an album; a track (counted as its album when the archive knows the album, as itself otherwise); or a set of up to twenty albums, which is how an artist or a label is asked for (AC-8). The route takes ids and nothing a browser alone has, so the phone asks the same way.
- **AC-3** The answer comes within five seconds, enforced by the server itself, or the device is told the server could not answer in time; it is never a shortened list. A seed with a great many buyers is answered from its 2,000 newest, so a repeat press that night gives the same list and nothing has to be stored to make it so. The answer says how many buyers it looked at.
- **AC-4** The list leaves out the seed's own albums. It is not filtered by anything about the person: what they own or have hidden is taken out on the device (AC-11).
- **AC-5** The answer says how well the server knows the seed: how many of its buyers the archive holds a page for. From five it carries a list (AC-0: five buyers already give more than twice what popularity does, and 019 answers such seeds today). Under twenty it is also flagged as one the device may improve (AC-9); the person never sees the flag. Under five there is no list.
- **AC-6** The server's data is as fresh as the last finished night. An answer carries that night's date as a number; the device formats it and shows "Last built 12 Nov" only when it is more than three days old, in 006's words. A server with no finished night answers that it has no data yet.
- **AC-7** The server keeps no record of what was asked. Testable as: after a request, no id from its body is in the data volume, in the server's log, or in the answer beyond the list itself. To hold that: the ask is a POST and every id travels in the body, never in a path, a query string, a header or an ETag; the log line is the route, the status, the time taken, the fan and counts; a refusal names the field and never echoes a value; an unexpected failure is logged as a code with no body and no stack; buyer ids supplied with a thin seed (AC-9) live for that one request and are written nowhere, the archive and the crawl included. Stated plainly as a limit: the server still sees the ask when it is made, and the play log (006 AC-30) carries the origin `like@`, so "no record" means no record of seeds, not that listening to a Like list is invisible.
- **AC-7a** Limits, each refused whole when broken: a body of 64 KB; at most 20 seed ids and 200 buyer ids, each a positive whole number; one request in flight per fan; 30 a minute per fan; and for requests that supply buyers, 100 a day per fan.
- **AC-7b** The answer is computed inside the one existing service: no second always-on process, no model resident beyond a stated memory ceiling, and no request that stops the server answering syncs and its health check while it runs. Before this slice is called done, a measured 95th-percentile time for a seed in each bucket, the minutes the index adds to a night and the revised monthly bill are written over 006's cost table (as 006 AC-26).

### Slice A: asking, what the device does

- **AC-8** Resolving the seed stays on the device, as 019 does it: the pasted link is parsed locally and looked up with Bandcamp's own search, at most three calls a press as 019's lookup makes. An album or a track is sent as its id. An artist or a label is sent as the ids of its releases the device knows (from its graph, or from one discography call under 010's daily band cap), at most the twenty newest; the list then leaves out everything by that band, or on that label where the device knows the label.
- **AC-9** When the server flags a thin seed, the device reads who bought it from Bandcamp, on the person's press and under the shared scheduler: the first page only of the buyer list for the id that was sent (a folded track's album, an unfolded track's own), one call, up to 500 buyers; for an artist or a label, the lists of its three newest releases, so at most three calls. It sends the first 200 fan ids in Bandcamp's order with the seed and asks once more. Supplied fans count only as a set: when the server holds a page for twenty or more of them it walks from them, an album returned only when at least three of them bought it and with no per-album count, so one fan's purchases cannot be read out by asking twice; with fewer it leaves them aside and answers from the archive's own buyers as in AC-5. The device draws the second answer's list, or the first's when the second has none or the buyer list could not be read. Fewer than five buyers known after all that: "Not enough fans who bought this are in Bandpass's data yet." and the previous list stays. No fan page is read from Bandcamp for a seed on a connected device, and a repeat press within the buyer list's thirty-day cache reads nothing.
- **AC-10** What leaves the device for a request is the seed's ids (album, track, band), and for a thin seed the ids alone of fans on its public buyer list: never a name, a slug or a photo id from Bandcamp's answer, never the pasted address, never a title, never anything from the person's collection, wishlist, feed or hidden list, never a cookie or crumb (BP-3). The buyer list is public and the read is the person's own pressed one, as in 019; sending its ids to the person's own server is new, is the person's decision of 2026-11-19, and amends two earlier lines for this one request on a connected device: 019 AC-17 ("nothing about the seed leaves the device") and 006's Never-sent list, which named buyer lists. A device that is not connected sends nothing, as before.
- **AC-11** The device takes out what the person owns and what they hid with Not for me, applies 019's caps (three per band and, where it knows labels, three per label, per page of twenty) and keeps up to 200. If nothing is left: "Everything similar is already yours or hidden." with Hidden · Clear. The kept list and its seed are never-sync, as 019's.
- **AC-12** The server's list is the only source on a connected device, short of AC-13's press. A device that is not connected keeps 019 exactly as it is. Connecting or disconnecting takes effect at the next Find similar; the list on screen stays until then.
- **AC-13** What the server says back is checked before any of it is used (006 AC-23): at most 500 entries, every id and count a whole number in range, text fields cut to the lengths a card draws and drawn as text, the date and the ranking version parsed and never rendered as the server wrote them. An answer of another shape is no answer; the previous list stays. A single entry of another shape is left out and the rest of the list stands (the person, 2026-11-19: one bad row must not cost the list); a list in which no entry is sound is no answer. Every Bandcamp address on a card is built by the device's own adapter from ids (BP-4).
- **AC-14** When the server cannot give a list, the status line says which, in a sentence that is true for the case, each with one button after it, **Use this browser instead**:
  - unreachable, an error, or five seconds gone: "The server did not answer."
  - the token refused: "This device is no longer connected. Check Sync on the options page." The device then stops asking until a token is pasted again (006 AC-10).
  - the limit reached: "Too many requests just now. Try again in a minute."
  - a press while another of this fan's is still being answered (a second tab): "A Find similar is already running.", with no button.
  - no finished night: "No data yet. The server builds it overnight."
  The button runs 019's walk over the browser's graph as it stands: no Bandcamp reads, no counted line, no Cancel. If the graph barely knows the seed it says 019's "Not enough fans who bought this are in Bandpass's data yet." While a Recs Build runs it says 019's "A Recs build is running." Pressing it replaces the sentence with "Using this browser's own data." and focus moves to Find similar. Nothing switches by itself (BP-7: the feature works with the server away, and the person chooses).
- **AC-15** Worst case on Bandcamp for one press on a connected extension: three search calls, one discography call, three buyer-list calls, seven in all; a release seed the server knows costs the lookup only; a link already resolved and a buyer list already cached cost none. Nothing runs in the background and nothing repeats on a timer. The tab asks the worker and the worker asks the server, as every server call does; the server allows no bandcamp.com origin.

### Slice A: what the person sees in the extension

- **AC-16** The tab, its field, its footer, its colour, its cards, the album run, Reset and Hidden · Clear are 019's, unchanged. A card draws its title, artist and art from the answer with no Bandcamp call. Its track list and its supporters load as every Recs and Like card's do today, through the shared scheduler and its cap of 120 a page session: unchanged from 019, and not part of a press's count in AC-15.
- **AC-17** While a press is running the content column shows the status line's words in place of "Paste a link to find music like it.", and a tab opened by More like this opens on "Finding similar…" in the column, not on the empty state. The status reads "Finding similar…" while the server is asked. For a thin seed it reads "This one is new to Bandpass. Reading who bought it…" during the buyer-list read; a scheduler backoff or a spent hourly budget replaces that with its own wait, as 019 AC-12. The live region announces the first and the last line of a press, not the return to "Finding similar…".
- **AC-18** A card's reason reads "k of n fans who bought it also bought this", n being the buyers the server looked at; for a list walked from supplied buyers it reads "Fans who bought it also bought this", with no number. The seed line reads as today. A list built by AC-14's button gains " · from this browser" on the seed line and, in the freshness line's place, "Built here, not on the server."; both survive a reload with the list. A kept list shown while the server is away reads "Last built 12 Nov, the server did not answer." (006 AC-24).
- **AC-19** On a connected device a running Recs Build never disables Find similar and a Find similar never disables Build feed; 019 AC-8's two refusals are retired there, except through AC-14's button.
- **AC-20** Plays from the list carry the origin `like@` and the server's ranking version, matched against a short pattern before it is stored, so the play log can tell the server's list from the browser's.
- **AC-21** The list, its seed and its source survive a navigation and a reload until the next Find similar or Reset, as 019 AC-16.

### Slice B: the phone (after 021)

- **AC-22** Every surface that shows a release offers **Like this**: a long press on a feed, collection, wishlist, search-result or playlist row opens a sheet with it first, the player's ••• sheet lists it, and a band's or label's page carries it as a row action beside Play all (sent as AC-8's set from the releases the page shows). Each is at least 48 dp and spoken "Like this, <title>". The phone holds the ids already: nothing is pasted, no search runs, and Bandcamp is not called.
- **AC-23** A Bandcamp link shared to the app as text from another app, or pasted into the search screen's field, opens the same list. The text is cut to 2 KB and parsed by the app; only a release, artist or label address is taken; it is resolved with the app's Bandcamp search under its pacer and accepted only when a result's own address equals it, host and path, as the extension requires. The text is never fetched, never logged, never sent to the Bandpass server. Anything else says "Paste a link to an album, a track, an artist or a label." without repeating what was shared. The app takes shared text only: it does not register as a handler for Bandcamp's own links. *Amended 2026-12-05 (the person: "if they click on a bandcamp track, album, ... it open bandpass"):* the app handles `*.bandcamp.com` release and artist links, unverified (turned on under Open by default), and opens them on its own album or artist screen, found by the same lookup; what the lookup cannot find opens in the browser. An artist's own domain cannot be declared and still comes in by Share.
- **AC-24** A thin seed reads the buyer list's first page once through the phone's pacer, on the press, and asks again (AC-9). The phone never reads fan pages for this.
- **AC-25** The answer opens 021's list screen under the heading "Like <title> by <artist>", which takes focus on arrival, with a polite live region below it, in Tide's own accent. Drawing the rows, the owned and heard marks, Not for me and the kept last list are 021's; taking out the owned and the hidden happens on the phone (AC-11), and AC-13's checks apply.
- **AC-26** With no token on the phone, Like this is offered nowhere. With the server away: "The server did not answer. · Retry", the last list for that seed staying under it when there is one, and the heading and that line alone when there is not. A refused token says the Sync section's own line and stops asking. With Bandcamp's calls paused on the phone, a release the app already shows still works; only a shared link cannot be resolved, and says the pause's own line.

## States

- **Nothing yet (extension):** 019's line, until the first press. **Phone:** the action is there; the list screen opens on "Finding similar…".
- **Asking:** "Finding similar…". **Thin seed:** "This one is new to Bandpass. Reading who bought it…".
- **Bandcamp is slowing us (thin seed or lookup):** 019's lines, "Bandcamp asked Bandpass to slow down · resumes in 4 min" and "Band limit reached for today"; on the phone, its paused line and its challenge line.
- **Thin after the read:** "Not enough fans who bought this are in Bandpass's data yet."
- **All owned or hidden:** "Everything similar is already yours or hidden." with Hidden · Clear.
- **Server:** the four sentences of AC-14, each with its button (extension) or Retry (phone).
- **Old data:** "Last built 12 Nov"; away with a kept list, "Last built 12 Nov, the server did not answer."
- **From this browser:** " · from this browser" and "Built here, not on the server."
- **Bandcamp changed:** 019's sentence for search; for the buyer list, "Bandcamp's buyer list changed; Like this cannot read who bought this until Bandpass is updated." A seed the server already knows still answers.
- Every status and failure line goes through the rail's one live region; on the phone, through the list screen's.

## Switch-off story

Recommendations off (extension): no tabs, no field, no call to Bandcamp or to the server. Disconnect: Like this goes back to 019 in the browser at the next press, with nothing lost. The store build never contacts the server and is unchanged; no manifest or permission line changes on either platform. On the phone, disconnecting removes the action and leaves the last list readable until its screen is left. A failure anywhere in the asking stays in the tab or on the phone's list screen: the feed, the Recs tab, the player and Bandcamp's page are as before. Server side, removing the route changes nothing else: it reads what the night builds and writes nothing.

## Out of scope

- A device with no token asking the server, and the store build.
- The server reading Bandcamp. It cannot (a client that is not a browser gets Bandcamp's challenge page) and must not; thin seeds go through the device.
- Handing thin seeds' buyers to the Mac's crawl so the next ask is not thin: it would mean the server remembering what was asked (AC-7). Its own decision later.
- A precomputed neighbour table for every album (the matrix reference of AC-0): a nightly artifact nobody has costed.
- An "always use this browser" preference: the source follows the connection, and AC-14's button is per press.
- Mixing the seed with the person's taste, several unrelated seeds, a fan as the seed, a list of past seeds.
- The Recs tab's other lists (Albums, Labels, Fans) moving to the server.
- The phone's rows, marks, Not for me and list screen themselves: 021.

## Decided by the person (2026-11-19)

- A seed the server knows too little about: the device reads the buyer list and sends those fan ids; the server walks.
- The server replaces the in-browser walk on a connected device; an unconnected one keeps 019.
- The extension and the phone in the same spec.
- A few rankers are compared offline before the build. After it: "keep penalty, do the other 2": the popularity penalty stays 0.2; a list from five known buyers; a popular seed's newest 2,000 buyers.
- Titles and art for the cards come from the archive's fan pages as well as from releases' own answers, kept by album and never beside a fan id; one catalogue serves this spec and 021 ("let's go with your recommended option A").

## Reviews (2026-11-19)

Folded in: the catalogue fields in the answer, so a card needs no Bandcamp call (project lead, host page); the buyers-supplied walk answering only as a set, with no counts, a floor of three and a daily limit, after the security review showed that two asks could read one fan's purchases out of the archive; "keeps no record" made testable and the play log's correlation stated; request limits and the server's own deadline; the answer checked as untrusted; four true sentences in place of one "did not answer" (UX); the button's meaning fixed as the graph as it stands, with no Bandcamp read (project lead; UX had proposed the full 019 read with its minute, not taken: it brings back the wait this spec removes); the thin path for artists, labels and tracks and its call counts (host page, UX); the content column no longer lying during a press (UX, 019's open finding); the phone's actions as a long-press sheet, since no row has an overflow (UX); the share target as shared text only with an exact address match (host page, security); AC-0 measuring what the server adds and no longer posing as a gate (project lead); the superseded line of 006 and the amended lines named (project lead, security); the phone cut to five criteria that lean on 021 for everything drawn.

Not taken: dropping the buyers-supplied path altogether (the person chose it; it is bounded instead); a per-seed cache on the server (the sample is derived, nothing is kept).

## Reviews of the build (2026-11-19, slice A)

Code, security, UX and host-page reviews of the two build commits. Folded in: a list from more than one seed answers as a set (no count, no score, the floor of three), since an added seed could add exactly one fan and so read that fan's purchases out by the counts (security; AC-18's "k of n" is therefore a single release's reason only); no score on any set walk; the log line without the seed's buyer count; four walks at once at most; every state of a server ask names its seed, so another tab neither reads Bandcamp for it nor loses its own press to it (host page, UX, code); a page that chose the server is never given the browser's walk unasked (code); a refused token asks nothing of Bandcamp either (host page); the connection read before the lookup; the button's walk has no Cancel and a refused press keeps the button and focus (UX); the server's sentence never twice, one over the other (UX); "Finding similar…" not announced after "Looking it up…" (UX).

**Decided by the person, 2026-11-19, after these reviews:**

- **The supplied-buyers path stays as AC-9 wrote it.** Known and accepted: whoever holds a listed fan's token composes the fan set, so with two known buyers of an album among twenty supplied, adding a third fan makes that album appear or not, which says whether that fan bought it. Counts and scores no longer leak; presence does. Only listed fans hold tokens and the rows are public collections; the gate's BP-3 line stands on that reading. The alternatives offered and not taken: dropping the path, a floor that grows with the set, ten supplied requests a day.
- **Singles and albums known only by their tracks get their titles** (they were about one purchase in seven, and absent from every server list): the dataset's parse names them, in a new singles part and as `track` rows of the words part, and 021's phone list gains the same album titles.
- **The answer carries each release's lead track**, for the phone's rows (slice B).
- **A fresh server list says where it was built:** "Built on the server, 19 Nov" under the field, the Recs tab's own words; "Last built 12 Nov" once the night is over three days old. This amends AC-6, which showed nothing while fresh.
- **Two lines made true:** an artist or label with no releases reads "Bandcamp lists no releases for this artist or label. Paste one of their release links."; the band limit met while a thin seed's buyers are read reads "Band limit reached for today · asking with what Bandpass has", so the bare line always means the press ended.
- **The design system is kept in this repository from now on**; the Claude Design project is being retired, so nothing is owed to it.
- **No Cancel while the server is asked.** The ask cannot be recalled, so the footer stays Find similar, greyed, as it does for Use this browser instead; Cancel remains 019's, for the walk this browser can stop.
- **One bad entry does not cost the list:** AC-13 is amended above.

## Constitution gate (2026-11-19)

- **BP-1** compliant: nothing new is drawn on the host page beyond 019's tab; every failure stays in the tab and the story list returns on any tab switch (switch-off story).
- **Background work** compliant: no background task. Every Bandcamp call is the person's press, under the shared scheduler and 010's band cap, seven at most (AC-15).
- **BP-3** compliant as amended in 006, with one reading recorded: ids of fans on a public buyer list are identifiers, not session material and not the person's collection, feed or purchases; they are held for one request (AC-7, AC-10). The archive is not served from one fan to another: the answer is albums, never fans, and the supplied path answers only as a set (AC-9). The person accepted sending the ids on 2026-11-19.
- **BP-4** compliant: no new selector or endpoint; search, the buyer list and the discography are existing adapters; the phone's search adapter gains two fields with a fixture (AC-23).
- **BP-5** compliant: no permission added; the server origin is the development build's own (006).
- **BP-6** compliant: no seed, album or fan id in a log; titles travel only in the answer's body and onto the card (AC-7, AC-13).
- **BP-7** (SHOULD) compliant: the server away leaves the previous list and offers the browser's own (AC-14); the phone keeps its last list (AC-26).
- **BP-8** (SHOULD) compliant: an ask holds no state; a worker restart mid-ask lands on "The server did not answer."
- **BP-9** (SHOULD) compliant: 019's deep blue on the extension, Tide's accent on the phone, no new token.
- **SEC-1, SEC-2** compliant: the answer is checked and drawn as text (AC-13); the route is behind the fan's token and its limits (AC-7a).
- **QUAL-3, QUAL-4** apply to the build: each task starts red; the usability scenarios are in `docs/usability/020-like-this-server.md`.

GATE: PASS
