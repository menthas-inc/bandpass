# 033 A scene filter on every list: usability scenarios

Web scenarios run on bandcamp.com in the person's Chrome with the development build loaded and the browser connected
to the server; phone scenarios on the Pixel with the development build, as 032's are. All need 031's atlas in service
(`GET /scenes` answering `v: 2` for the person). S4 runs with the feature off; S2 runs Bandcamp's own control next to
ours.

## S1 · Keep only my deep house on the feed

**Person:** a fan who opens the feed daily, with last night's scenes worked out.
**Starts at:** https://bandcamp.com/<fan>/feed, scrolled to the top, the rail open, no filter on.
**Wants to:** see only what in this week's feed sits in two of their scenes, then add what is in none of them.
**Done when:** "Your scenes" sits last in the rail's Filters with counts, two presses keep those albums, Not in your
scenes adds the rest, the status reads "… in 2 scenes, or none of yours", None gives the feed back.
**Watch for:** whether the group's arrival moves a row under the pointer; whether a long name is cut and readable on
hover; whether More scenes is found; whether the counts are read as "in this feed".
**Must not:** set Rebuild feed; stop play, Buy now or wishlist on a filtered card; hide anything while the server is
away.

## S2 · Another fan's collection, by my scenes

**Person:** the same fan, digging through a heavy buyer's collection.
**Starts at:** another fan's collection tab, nothing chosen in Bandpass's row.
**Wants to:** see what of this fan's first hundred sits in one of their own scenes.
**Done when:** the row's "Your scenes" line has counts over what is read, a press draws Bandpass's grid with only
those, "Show Bandcamp's grid" brings Bandcamp's back exactly.
**Watch for:** whether the press starts a long read (it must not); whether the counts are read as of what is read.
**Must not:** break Bandcamp's own "view all" button or the tabs.

## S3 · A label's catalogue, by my scenes

**Person:** the same fan, on a label's music page.
**Starts at:** `<label>.bandcamp.com/music`, Bandcamp's order.
**Wants to:** keep only the releases in one of their scenes, then play from the first.
**Done when:** the grid shows only those, their art loaded, the player's queue holds the whole grid's releases as
before; None shows every card again where it was.
**Watch for:** cards that move up without art; a featured release appearing twice.
**Must not:** change Bandcamp's own order when Bandcamp's order is chosen; break a card's link.

## S4 · Off

**Person:** the same fan, with the sync disconnected on the options page.
**Starts at:** the feed, a fan page, a band page in turn.
**Wants to:** nothing new.
**Done when:** no "Your scenes" anywhere, and no request to `/scenes/album` in the network panel.
**Must not:** leave an empty group or an empty line.

## S5 · The phone's Owned and For you

**Person:** the same fan on the Pixel.
**Starts at:** My collection, Owned.
**Wants to:** narrow Owned to one scene, then For you to two scenes in its sheet.
**Done when:** the chips under the row filter Owned at once; the For you sheet's "Your scenes" section filters the list
at once, as its other filters do; leaving the screen and coming back starts with none chosen.
**Watch for:** 48 dp hits; whether the chips crowd the existing ones.
**Must not:** log a scene name; send a query per keystroke or per scroll.
