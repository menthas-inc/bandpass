# 020 Like this on the server, usability scenarios

For `/usability-test`. Development build connected to the server (the Sync section reads "Synced …"), Recommendations on, a night finished on the server. S1 to S5 are slice A; S6 is slice B and waits for 021.

## S1 · Music like an album the browser has never seen

**Person:** a fan with a link from a friend, to a release outside what they usually buy.
**Starts at:** https://bandcamp.com/<fan>/feed, the Like this tab, the field empty.
**Wants to:** paste the link, press Find similar, and start listening.
**Done when:** the seed line names the release and a list of cards is drawn, each with its title, artist and art; the first card plays from its lead track.
**Watch for:** the seconds from the press to the first card; whether the content column says what is happening while it waits; whether "k of n fans who bought it also bought this" reads as a reason; whether anything on the page suggests where the list came from.
**Must not:** leave the column on "Paste a link to find music like it." during the press; read a fan page from Bandcamp; draw a card with no title.

## S2 · A release almost nobody has bought

**Person:** the same fan, with a link to a week-old release with a handful of supporters.
**Starts at:** the Like this tab with S1's list drawn.
**Wants to:** find music like the new release.
**Done when:** either a list replaces S1's, its cards reading "Fans who bought it also bought this", or the status says "Not enough fans who bought this are in Bandpass's data yet." and S1's list is still there.
**Watch for:** whether "This one is new to Bandpass. Reading who bought it…" explains the extra second; whether the sentence changes read as progress or as flapping; what a screen reader hears.
**Must not:** make more than one buyer-list call for a release (three for an artist); clear S1's list before a new one is ready.

## S3 · The server is away

**Person:** the same fan on a train, the server unreachable (the development build pointed at an address that does not answer).
**Starts at:** the Like this tab with a list drawn.
**Wants to:** find music like another link anyway.
**Done when:** within about five seconds the status says "The server did not answer." with Use this browser instead; pressing it either draws a list whose seed line ends " · from this browser" over "Built here, not on the server.", or says there are not enough fans; the earlier list stayed until then.
**Watch for:** whether the button is found and understood; where focus goes after the press; whether the person knows afterwards which list they are looking at; the 216 px rail with a sentence and a button in the status line.
**Must not:** switch source by itself; start reading fan pages; leave the person without a list they had.

## S4 · Disconnected, and Recommendations off

**Person:** a fan who disconnected this device in the Sync section.
**Starts at:** the Like this tab after Disconnect; then the popup with Recommendations switched off.
**Wants to:** use Like this as before, then turn recommendations off.
**Done when:** Find similar behaves as 019 (its counted line and Cancel for a thin seed, the browser's own list); with Recommendations off there are no tabs, no field, and Bandcamp's story list is as it was.
**Watch for:** whether the list drawn while connected stays until the next press; whether anything still mentions the server.
**Must not:** call the server with no token; leave a status line or a button behind when the tab bar goes.

## S5 · Bandcamp's own controls on a server-drawn card

**Person:** the same fan, listening down the list from S1.
**Starts at:** a card three or four down the list, its track list loaded.
**Wants to:** heart one release, open another on Bandcamp, hide a third with Not for me.
**Done when:** the heart shows on Bandcamp's own wishlist after a reload; the link opens the right release page; the hidden card leaves and stays out of the next Find similar for the same seed.
**Watch for:** a card whose title or art is wrong for the release it opens (the answer's catalogue against Bandcamp's page); a card that never gets its track list.
**Must not:** add to the cart on any press but the cart's own; open a release other than the one drawn.

## S6 · Like this from the phone (slice B)

**Person:** a fan on the phone with a track playing from the feed.
**Starts at:** the player; then a Bandcamp link in a message from a friend.
**Wants to:** hear more like what is playing; later, more like the link.
**Done when:** ••• in the player offers Like this and opens a list headed "Like <title> by <artist>"; sharing the link to Bandpass from the other app opens the same kind of list for that release.
**Watch for:** whether a long press on a feed row is discovered at all; TalkBack on the heading and the status line; the server away ("The server did not answer. · Retry"); back from the list.
**Must not:** open a list for a different release of the same name; show the action with no token; become the handler for Bandcamp links in the browser.
