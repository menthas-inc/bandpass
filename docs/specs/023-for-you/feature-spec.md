# 023 For you, one list, feature spec

Status: built 2026-11-27 from the person's decision the same day (`ml/research/v2-models/PLAN.md`, phase 3, "Decided by the person") and their four answers at the clarify step (below). Reviewed by the project lead, UX and security; the host-page review was skipped, since no selector, endpoint, request or permission changes. The live usability pass is open. It supersedes the recommendation tab of 009, 010, 012 and 014 and replaces 015; what those specs say about the graph, the collection pass, the lead track and the logs still stands.

## Why

Four sources sat behind the rail's What control: Albums, Labels and Fans, each built in the browser from the graph the collection pass fills, and Local, the list the Bandpass server builds each night from the whole archive. The person listens to one of them. On 2026-11-27 they decided to keep that one, on the web and on the phone, under one name: **For you**. The store build is not kept for long, so the change applies to every build. The research's next model lands behind this list; nothing else competes with it.

## Decided by the person, 2026-11-27

1. With no server token, or in a build with no server, the For you tab is **hidden** until the browser is connected.
2. The rail's For you tab keeps **only the list's own rows**: What, Taste, Seed and the browser graph's lines all leave it.
3. Plays keep the origin **`local@1`**, the code the phone's For you already uses.
4. New to me **filters the 200 served now**; a second list from the night comes after 022's shadow nights and the switch.

Kept at the person's word and not reopened here: the browser's graph and its collection pass ("it can be helpful"), the Recommendations switch that turns both the pass and the tab on.

## What

- **AC-1 The tabs.** The rail offers Feed, For you and Like this. For you is offered only while this browser is connected to the Bandpass server as the signed-in fan, with a token that works. Not connected, a refused token, or a build with no server: Feed and Like this only, and nothing of For you is drawn or asked. A tab choice stored as For you draws Bandcamp's feed while the tab is hidden, and is left as stored, so it comes back with the connection. The connection is read once, at page load, before the tabs are drawn.
- **AC-2 The list.** For you draws the server's nightly list for the fan: up to 200 release cards in the server's order, each with the list's first reason ("you own 2 from this band", "new: first sold 9 days ago, 41 buys this week"), or "from your list" when it gives none. Nothing in the browser builds a list for this tab.
- **AC-3 No sources, no knobs.** Albums, Labels and Fans are gone in every build, and with them What, Taste and Seed. The rail's For you tab holds the built line ("Built on the server, 27 Nov", "Last built 12 Nov", "…, the server did not answer"), a line while the list is read ("Reading the list…") or why it could not be (in ink, as Like this draws a failure), Hidden · Clear, Unheard only, and the filter rows Purchasable, Albums only and New to me. With nothing to say the block is not drawn. The graph's own lines (fans and releases held, collecting, bands asked, Exploration) leave the tab: the pass's status stays in the popup and Exploration in Options. The footer action reads **Refresh list** and asks the server again; it is disabled while the list is read and has no Cancel, since an ask of the server cannot be recalled.
- **AC-4 New to me is a filter.** With the row on, the list keeps only releases by bands the person has nothing from, owned or wished, and does not follow (the phone's rule, 021). Its count is the number of cards it would draw. It has no list of its own.
- **AC-5 No random slot.** The list is drawn in the server's order. 014's coin is not carried over; a Build record's slots are empty.
- **AC-6 One origin.** Plays and drawn cards from For you carry `local@1`, with New to me on or off. The metrics page names it For you. Rows logged under the retired origins (`albums@014`, `labels@014`, `newtome@014`, `fans@015`) stay under their old names until they age out.
- **AC-7 Stored state.** A list stored by Albums, Labels or Fans is not drawn as For you: with nothing of its own kept, the tab reads the server's list by itself when opened. No migration: the removed choice lived only in that record. The filter rows keep what the person last set.
- **AC-12 A newer list is said, not drawn (tweak, 2026-12-03; the person, 2026-12-02: "Say a newer one is ready").** The kept list stays on screen until Refresh list is pressed. Each time the tab is drawn over a kept list (a page that opens on it, a switch to it) the browser asks the server once, quietly, whether it has another list: nothing is announced or drawn while it asks, and a check that cannot tell says nothing. When the server has one, the rail's block reads **"A newer list is ready."** under the built line and Refresh list is filled; Refresh list reads it and the line goes. One request a draw at most and one a minute at most; none while not connected (the tab is not there), while a read runs, or with nothing kept (AC-7 reads the list then). A switch to a list read over half an hour ago still reads it by itself, as before, and asks nothing beside that read.
- **AC-8 The popup** no longer shows a model score: no model is trained in the browser.
- **AC-9 The receipt** above the list is the server's sentence ("Built on the Bandpass server from purchases fans have made public on Bandcamp, yours among them. Your Bandcamp sign-in never leaves this browser."). The sentence about a model trained in the browser is gone.
- **AC-10 Kept.** The browser's graph and its collection pass, the Recommendations switch and Exploration in Options, Forget, Like this on the server and in the browser, the scene sorts, the lead-track rule, the feed's Fans like you order, Not for me, the Build and impression logs. A For you read and a Like this walk no longer wait on each other: they share no model.
- **AC-11 A refused token asks nobody.** Once the server has refused the token, neither Refresh list nor the scene scores send it again; the sync alone clears that standing.

## States

- **First open, nothing kept:** "Reading your list from the Bandpass server." Then the cards.
- **No list yet:** "No list yet. The server builds one each night.", with Refresh list.
- **A newer list on the server:** the kept list, "A newer list is ready." under its built line, Refresh list filled (AC-12).
- **Server away:** the kept copy, its built line saying "Last built 12 Nov, the server did not answer". With no kept copy: "The server did not answer", and Refresh list.
- **Everything filtered or hidden:** "Nothing left in this list. It is rebuilt every night." (the phone's words).
- **Disconnected while the tab is open:** Refresh list fails with "This browser is not connected. Check Sync on the options page."; the tab is gone at the next page load.

## Switch-off story

Recommendations off: no tab, nothing asked, Bandcamp's feed as it is. Not connected: the same for For you, with Like this still there. A failure inside the tab falls back to Bandcamp's feed, as before (BP-1).

## Out of scope

- **The night.** New to me filters the 200 served, which on the list of 2026-11-19 left about 40 (160 were by bands already owned). A second list from the night (200 albums by bands the fan owns nothing from) is planned for after 022's seven shadow nights (B13) and the switch (C7); nothing in `ml/local/recs.py` or the night's output changes here.
- **The production build reaching the server.** It still never contacts it (BP-5), so For you does not exist in the store build: it shows Feed and Like this. Whether that build may reach the server is the person's call (tasks, P1).
- **The phone**, which already has this list under this name.
- **The person cards.** With Fans gone no list carries them; their code is removed in a follow-up (tasks, C1).
- **What a card says above its reason.** A For you card still reads "Fans like you bought this." over a reason such as "new: first sold 9 days ago", and the list ends on "That's all Bandpass can rank for now": both as 015 left them, for the live pass to judge (tasks, C2).
