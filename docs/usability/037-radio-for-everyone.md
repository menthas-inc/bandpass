# 037 · Radio without a login, usability scenarios

Both phones. Until the server's open routes are deployed, run against a local server (a debug Android build takes `http://10.0.2.2`; the iPhone app takes https only).

| # | Do | Expect |
|---|---|---|
| S1 | Open the app on a phone never logged in | Radio at once: the mark, Log in at the top right, three radios to discover, Dance and Listening. No login page, no flash of the full app |
| S2 | Press Play on a radio, then lock the phone | Sound in a few seconds; the lock screen has play, next and previous, and no heart |
| S3 | Open the player | Scrubber, transport, Queue, Share. No heart, playlists or •••; the names and the cover open nothing |
| S4 | Open a radio, press a row, open Order | The row plays. Order has Most supporters, Newest, Random and no filters |
| S5 | Press Log in, then close the page | Bandcamp's login page; closing it returns to Radio and the sound never stops |
| S6 | Log in for real | The full app on Home, its feed loading; the radio still plays; nothing is marked as heard |
| S7 | Log out (or let the login lapse), then press Listen to radios | "Log in to Bandcamp again" first; then the guest app, with no Your usual and no Your radios |
| S8 | Share a Bandcamp link to the app as a guest | One sentence: log in first |
| S9 | Airplane mode, open the app as a guest | The kept radios are drawn; with none kept, one line and Retry |

## Runs

**2026-12-16, iPhone (simulator) and Android (emulator), against a local server with real albums.** iPhone: S1, S3, S4 and S5 pass, S7 from a kept "ever refreshed" mark. Android: S1, S3 and S5 pass; S4's page and its row of controls seen, Order not opened. On both the phone's own record stayed empty (no heard mark, no listen row, no radio count) and the streams played with no account.
Found and fixed: Android's player service refused every play while logged out ("Log in on your phone"); Filters on a guest's list now says Order; Android's large Pause was pale on the accent.
Not run: S2's lock screen by eye (the Android session has no heart or playlist buttons), S6 (needs a real login), S8, S9.
