# 037, impl-spec

## Server (built)

`GET /open/scenes/names` and `POST /open/scenes/radio` `{id}`: no token, the fan routes' own bodies and ETag. `429` past 60 asks a minute an address or
600 for everyone; body limit 1 KB. Nothing else answers without a token. The server goes out before either phone.

## Both phones, the same rules

**Who is a guest** (`LoginRules`, one pure function, tested):

| Session | Ever refreshed on this phone | The app shows |
|---|---|---|
| In | either | the full app |
| Unknown | yes | the full app (as today) |
| Unknown or logged out | no | the guest app, at once |
| logged out | yes | "Log in to Bandcamp again" with Log in and Listen to radios; after Listen to radios, the guest app until a login or the app's next cold start |

"Ever refreshed" is read before the first frame is decided: until it is known nothing but the background is drawn, so a fan never sees the guest app flash.
`openAtOnce` goes: the login page opens on a press only. Back on the login page leaves it. The player keeps playing through all of it.

**The server client.** The two radio asks take an optional token: with one, the fan route as today; with none, the `/open/` path and no `Authorization` header.
Everything else keeps its token. A guest has none even if the phone still holds one (a lapsed fan keeps theirs, unused while a guest).
The kept names file is read for everyone; the own radios' file only for a connected fan.

**A guest's plays.** A track queued by a guest carries `guest = true` with the rest of what the queue keeps of it. Where the service writes a heard mark, a listen row, or anything queued for
the sync, it writes nothing for a track with `guest` while the session is not In. A fan's own queue is recorded as today, a lapse in the middle included. A guest's
start adds no play count to a radio and asks no picks; the start is the featured track, whatever the phone's radio setting says.

**The guest app** is its own small navigation, starting at Radio, over the same screens: the pages take what they need to leave out (a nullable callback or a
`guest` flag, whichever the screen already uses for the like), not copies. The fan's state on the phone (owned, heard, filters) is not read for a guest.

**Logged in, not connected**: Radio opens (Home's tile, the tab) with the open routes, without Your radios. A guest's server words never say "Connect to the Bandpass server".

## Tests first

- The table above, row by row.
- The client: no token gives the `/open/` path and no `Authorization`; a token gives today's path.
- The service: a guest track writes no heard mark and no listen row; the same track once the session is In writes both; a fan's track after a lapse still writes.
- The guest Radio, kind, radio and player screens: Log in is there; no node for a heart, a heard mark, Settings, Your radios, More like this, playlists or the ••• menu.
- A shared Bandcamp link as a guest says to log in.
