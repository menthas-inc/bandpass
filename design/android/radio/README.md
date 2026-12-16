# The radio covers and the sort (spec 034)

**Covers.** `covers.mjs` is the generator the approved designs were drawn with (2026-12-15, style B, its `hue` style:
one colour a kind, lines only). The phone's is `android/.../ui/Covers.kt` and `Marks.kt`, a port of it: the same seed
gives the same hills and the same hue. Change an icon in both, or in the phone's alone and say so here.

**The sort.** `server/scene-kinds.json` holds every radio's kind and subgroup, under the name it had when it was sorted:
1,324 radios, 16 kinds, 76 subgroups. `kinds-first-pass.py` gave a first sort by rules; all 1,324 were then read by hand
and 216 moved, and small subgroups folded. The file is the truth; the script is kept only to start the next one.

**When the atlas is rebuilt** (about February 2027) ids are given again, so a radio whose name is not the one it was
sorted under is sent without a kind and the phone puts it in Experimental. Sort the new names then: run the script, read
every row, write the file. Any change to the file changes the index's tag, so phones take it on their next open.

Before building it, read what people said does not belong: `node server/admin.mjs misfits` in the server's container, one
JSON line each (fan, radio id and name, track, time, reason). A row speaks of the radio by the name it had, not its id.
