# 006 The server, usability scenarios

For slice B (the Sync section and the heard record) and slice C (the lists read from the server). Development build, with a token made by the operator for the test fan and the phone app connected to the same fan. The server is real; nothing here is mocked.

## S1 · Connect this device

**Person:** the operator on their second laptop, development build freshly loaded, heard record empty.
**Starts at:** the extension's options page, scrolled to the top.
**Wants to:** "make this laptop know what I have already heard."
**Done when:** the Sync section reads "Synced just now", and a feed opened afterwards shows the heard chip lit on releases played on the first laptop.
**Watch for:** whether the Sync section is found without scrolling past it; what they do when the field vanishes after the paste; whether "First sync running" is seen at all; a wrong token pasted first (the line must say what to do).
**Must not:** show the token again anywhere; move or hide any card on an open feed tab while the first sync lands.

## S2 · A mark arrives from the phone

**Person:** a fan with the feed open on the laptop, Unheard only on in the collection row of a fan page in a second tab.
**Starts at:** https://bandcamp.com/<fan>/feed, a card visible whose release is unheard; the phone in hand.
**Wants to:** play that release on the phone for ten seconds, then come back to the laptop.
**Done when:** after the next page load on the laptop, that card's heard chip is lit; on the fan page tab the card is still there, chip lit, until they change a filter.
**Watch for:** how long until the chip lights; whether anything on screen jumps; whether they expect it to light without a reload.
**Must not:** re-sort or remove a card under the reader (BP-1); stop or restart what is playing in the bar.

## S3 · Disconnected

**Person:** the same fan, after pressing Disconnect this device.
**Starts at:** the options page, Sync section reading "Not connected"; then the feed.
**Wants to:** use Bandpass as before.
**Done when:** every heard chip lit before the disconnect is still lit, a new play lights its chip, Local and Your scenes work from the laptop's own service when it runs, and the network panel shows no request to the server across a feed load, a play and a fan page.
**Watch for:** any line on a Bandcamp page that mentions sync; whether Disconnect reads as "delete".
**Must not:** lose a local mark; leave a pending-changes count growing with nowhere to go.

## S4 · Bandcamp's own player, then the phone

**Person:** a fan on a release's own page on an artist's subdomain.
**Starts at:** https://<artist>.bandcamp.com/album/<slug>, nothing playing in Bandpass's bar.
**Wants to:** press play on Bandcamp's own player, listen past three seconds, then open the phone app.
**Done when:** the release shows as heard on the phone's feed row after the app comes to the front.
**Watch for:** Bandcamp's player behaving exactly as without Bandpass; the time from the play to the mark on the phone.
**Must not:** send a play count to Bandcamp from Bandpass; delay Bandcamp's play button.

## S5 · The server does not answer

**Person:** a connected fan with a list fetched yesterday.
**Starts at:** the feed, What set to Local, with the server stopped by the operator.
**Wants to:** build the Local list and mark two releases heard.
**Done when:** the list draws from the kept answer with "Last built <date>, the server did not answer."; both chips light at once; the options page reads "2 changes waiting. Cannot reach the server."; after the server returns and one page load, it reads "Synced just now".
**Watch for:** any spinner that waits on the server; whether the stale line is read.
**Must not:** block a press, show an error dialog, or retry in a loop (one attempt per trigger).
