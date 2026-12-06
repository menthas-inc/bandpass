# 032 Scene radio on the phone: usability scenarios

Run on the person's Pixel with the development build installed through adb, connected to the server with the person's
token, driven with `adb shell input`, screenshots and logcat, as 021's are. The app has no host page; S4 runs with the
feature off (disconnected), and S3 runs the neighbouring control, For you's list screen, which the scene list reuses.

## S1 · Put on my kind of thing

**Person:** a fan who buys deep house and Detroit techno, with last night's scenes worked out.
**Starts at:** Home, the app just opened.
**Wants to:** start a radio of one of their own scenes without typing.
**Done when:** the Radio tile is found and opens a list whose top rows are shaded with counts, and Play on one starts sound.
**Watch for:** whether the shaded rows read as "mine"; whether the count is understood; time from press to sound.
**Must not:** make a server call per row drawn; log a scene name.

## S2 · Find a scene by a few words

**Person:** the same fan, thinking of "that Detroit groovy house thing".
**Starts at:** the Radio screen.
**Wants to:** type "detroit house groove", then "groo detr" in a new order, and play what comes up.
**Done when:** results follow each keystroke, own scenes first and shaded, and a press on a row opens its list under its name and sentence.
**Watch for:** whether partial words are expected to work; whether one-label scenes at the bottom are understood; the "No scene matches" line.
**Must not:** send what was typed anywhere (logcat and the server log hold no query).

## S3 · The scene's list, as For you's

**Person:** the same fan, in a scene's list.
**Starts at:** a scene list opened from Radio.
**Wants to:** turn on Unheard only, hide one album with Not for me, play from the fifth row.
**Done when:** each works as on For you; the hidden album is gone from the radio's next Play too.
**Watch for:** whether owned albums in the list surprise; whether the heading tells which scene this is.
**Must not:** change For you's filters.

## S4 · Off

**Person:** the same fan after Disconnect this device.
**Starts at:** Home.
**Wants to:** see what happened to Radio.
**Done when:** the tile reads "Not connected" and does not open.
**Must not:** call the server after Disconnect.
