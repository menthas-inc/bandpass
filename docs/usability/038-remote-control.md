# 038 · Remote control, usability scenarios

Two devices, both connected to the server and both with the new build: the Pixel and the Mac. An iPhone (simulator) stands in for the Mac where it says so.

| # | Do | Expect |
|---|---|---|
| S1 | Play a radio on the Pixel, then open Bandpass on the Mac | Within two seconds the Mac's player shows the same track and place under "Playing on Pixel 9", and the Mac is silent |
| S2 | On the Mac: pause, play, next, drag the scrubber, remove a track from the queue | Each happens on the Pixel in about a second; the Mac shows it |
| S3 | On the Mac: press another radio, then a track inside an album, then Add to queue on a third | All of it on the Pixel, the Mac silent; the Pixel's queue reads as if pressed there |
| S4 | Press Switch here mid-track | The Pixel stops, the Mac goes on from the same place; the queue and "Playing from …" are the same; the Pixel, open, is now the remote |
| S5 | Pause on the Pixel, lock it, wait ten minutes with the Mac open | "Was playing on Pixel 9" and Carry on here; nothing plays until pressed, then from the same place |
| S6 | Leave the Mac paused at home with the app open, go out, play something on the Pixel after ten minutes | It plays on the Pixel |
| S7 | The Mac plays, the Pixel is the remote; press play on the Pixel's headphones | The same track goes on from the Pixel, and the Mac stops |
| S8 | Airplane mode on the Pixel while it plays and the Mac is its remote | The Pixel plays on from what it holds; the Mac says it isn't answering within fifteen seconds; off again, the Mac is the remote again |
| S9 | Turn "Use with my other devices" off on the Mac | No strip; the Mac's own queue is back; a press plays on the Mac and the Pixel plays on |
| S10 | One device alone, and the switch on | Nothing on screen differs from before the feature |
| S11 | VoiceOver and TalkBack through the mini player on a remote; then the largest text | The strip first, the device's name on the play control, no word at each pause; nothing cut but the name, no list row covered |

## Runs

### 2026-12-17, both real apps against a local server (an Android emulator and the iPhone 18 Pro simulator), three passes by an agent

Seen: S1; S2 both ways but for a move in the queue (the tools cannot drag its handle); S3 for a radio and a track inside an album (neither app has an Add to queue to press); S4 both ways; S7 from the
front, from the background and with an empty queue; S8 both ways, with Carry on here; S9 on both; S10 on the iPhone; a track that ends by itself; the server restarted under a paused and a playing player. A press
took 0.2 to 1.1 seconds to arrive, a move 0.5 to 1.6.

Found and fixed: the strip took three lines at the iPhone's largest text (it now stops growing at the first accessibility size: 11% of the screen, 28% with the mini player); "Paused on" for three seconds
after a move, while the other loads; up to 35 seconds before a lost connection was tried again, with music on both or a strip with no track (now 3 to 4 seconds after the server is back, when this device has something to post).

As written, and worth knowing: Carry on here starts from the last place the other reported, so it can go back some twenty seconds. Music carried on here during a cut of more than ten seconds stops again when the
connection is back, if the other device never lost its own and still plays (AC-2: the server has heard no later start).

Not seen: a queue move by hand, Play all and Switch here while it still adds, S5's ten minutes, S11 with a screen reader, real sound, a real car or headset, the Mac. They are the person's pass (038 D4).
