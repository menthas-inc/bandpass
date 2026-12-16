# 034 Radio you can browse: usability scenarios

On the Pixel, the app connected to the server, the server sending kinds.

## S1 · Play the one I always play

**Starts at:** Home, some radios started before.
**Wants to:** hear their usual radio again.
**Done when:** Radio opens with no spinner, the radio is first in Your usual, one press on its cover's button plays it,
the button turns to Pause and the name to the accent; its count is one more.
**Watch for:** a press on the button opening the radio instead; covers arriving late; the mini player covering a button.

## S2 · Something chill

**Starts at:** Radio.
**Wants to:** look through the chill radios and settle on one.
**Done when:** Chill opens, a chip narrows it, a radio opens, and Back, Back, Back goes to the narrowed page, the whole
page, then Radio, each where it was left.
**Watch for:** where the narrowed page starts; whether Back widening the page is expected; the cover's travel.

## S3 · Something new

**Starts at:** Radio.
**Done when:** Show others changes the three, one is opened and played, and coming back still shows the same three.
**Must not:** offer a radio of their own, or one played before.

## S4 · No signal

**Starts at:** the app opened fresh in airplane mode.
**Done when:** Radio draws whole from the phone; a press on Play says there is no connection.
**Must not:** show an error over a page that is there.

## S5 · A track that does not belong

**Starts at:** the full player, a radio playing.
**Done when:** ••• has Doesn't belong, a reason is typed or not, and the note says it was kept.
**Must not:** be there for a track from anywhere else; stop or skip what plays.

## S6 · Where is it playing

**Starts at:** Home, a radio playing.
**Done when:** the wave is followed from Home to the radio itself without reading a name.
**Watch for:** the wave standing still while paused.

## Runs

**2026-12-15, Pixel 9, over adb.** S1, S2 and S3 pass; S4 not run. No crash. The page draws at once, its covers a moment
after (some still bare a quarter of a second in, all drawn within two). Scrolling: 13 ms the median frame and 21 ms the
90th on Radio and on House, the same as the Feed's.

Found and fixed:
- A section's name did nothing; only the count and arrow beside it pressed. The whole row presses now.
- Opened from a radio's path, a kind was narrowed to a chip that stood past the edge of the screen. The chip that is on
  is brought on screen.

**2026-12-15, later, Pixel 9, over adb.** S5 and S6 pass, no crash, and the kept data came through the database upgrade.
UK jazz new wave played: the wave was on Home's Radio, Listening, Jazz & soul, and UK & new jazz's chip and section; the
bars changed height between frames while it played and held still paused. One report was sent with the reason "test,
ignore" (it stays on the server: skip it when the atlas is built), and the phone said it was synced after. Not read back
on the server.
