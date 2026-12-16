# 035 Bandpass for iPhone, tasks

Test first each (QUAL-3). A row id is from the two parity files.

- [x] **T1** The parity files, the designs (approved 2026-12-15), the plan
- [x] **T2** BPModel: every shared type
- [x] **T3** BPTheme: tokens, type, icons, the map, covers (RCOV pinned to Android's numbers), shared controls
- [x] **T4** BPHost: ENG, EP, PACE, session and login rules
- [x] **T5** BPLogic: RANK, TASTE, REC, LIKE, KIND, SCENE, PLAY rules and queue, the car's tree, weeks
- [x] **T6** BPData: DATA, FEED, COLL
- [x] **T7** BPSync: SYNC, against `tests/fixtures/phone-wire.json`
- [x] **T8** BPPlay: PLAY, HEART, CAR sources, reading ahead
- [x] **T9** BPUI: every screen in `parity-screens.md`
- [x] **T10** App: wiring, tabs, CarPlay, background refresh, share extension, login
- [x] **T11** The commit gate's iOS step
- [ ] **T12** Every screen in the simulator (done 2026-12-16, on real data), then beside the Pixel (2026-12-16, what differed is fixed or chosen). Open on the Pixel, by code only: the full player, the queue and the menus, a playlist's page, Find a radio, a Like this list
- [ ] **T13** The live pass: logged in, synced, hearts and playlists added and removed on the iPhone (done 2026-12-15); a playlist made and deleted on the iPhone seen to arrive and go on the Pixel (2026-12-16). Open: a heart seen arriving
- [ ] **T14** CarPlay seen running. Not possible in the simulator: Xcode 27.2 opens its CarPlay window for a cabled iPhone only ("CarPlay requires a physical iPhone", tried 2026-12-16). Needs T16 and Apple's entitlement; until then only the car's tree and sources are tested (`CarTests`, `CarPlayTests`)
- [x] **T15** Apple's CarPlay entitlement request, drafted for the person to file
- [ ] **T16** On a real iPhone, when there is one: the three points under Not provable here
- [x] **T17** Spec 036 ("Albums start on") on the iPhone (2026-12-16): unit and screen tests, First played live on For you. Real picks played live the same day: Best fit (34 of 200 albums) and Closest to the radio (182 of 200). Open: Your taste, which the server answers `404 none` for the person, on every device: it reads a fan's purchases from the Like index, which left the person's rows out (fixed in 036 A10, not live until its deploy and a night)
- [ ] **T18** The app in a window on a Mac (2026-12-16): larger text and grids that follow the window, on a Mac only; the iPhone's pages compared before and after, unchanged. Built and signed by hand, with the iPad family set for that build alone. Open: the person's look at every page in the window
