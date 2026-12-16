# 034 Radio you can browse, tasks

Test first each (QUAL-3).

- [x] **T1** Every radio sorted and read by hand; the server sends kind, subgroup and catch-all (`server/scenes.test.mjs`)
- [x] **T2** The phone's tree, discover and usual (`KindsTest`), and their fields on the wire (`SceneSyncTest`)
- [x] **T3** Play counts, v12 to v13 (`SchemaTest`, `RadioKeptTest`)
- [x] **T4** The index and the own radios kept on disk (`RadioKeptTest`)
- [x] **T5** The covers, held to the approved generator's numbers, and an icon for all 76 subgroups (`CoversTest`)
- [x] **T6** Radio, Your radios, a group, a kind, the open radio's head (`RadioScreenTest`, `RadioShotsTest`)
- [x] **T7** The server deployed 2026-12-15 21:05 EST from 526594a2, then the app on the Pixel
- [x] **T8** The live pass on the Pixel, 2026-12-15 (`docs/usability/034-radio-browse.md`, Runs): two misses found and fixed
- [ ] **T9** Still to see on the phone: S4 in airplane mode, a large font size, TalkBack, and one cover's drawing time
- [x] **T10** Doesn't belong, with a reason (AC-7): the server's table, route and read (`server/state.test.mjs`, `main.test.mjs`, `admin.test.mjs`), v13 to v14 (`SchemaTest`), sent until taken (`PlaylistSyncTest`), the menu row (`PlayerScreenTest`)
- [x] **T11** The wave on every level over the playing radio (AC-8: `RadioScreenTest`, `ScreensTest`)
- [x] **T12** The server deployed 2026-12-15 21:49 EST from b79c3951, then the app on the Pixel, and both seen there (`docs/usability/034-radio-browse.md`, Runs)
