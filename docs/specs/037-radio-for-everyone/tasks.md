# 037 · tasks

- [x] **A1** The neutral values in `tokens.json` and both transcriptions. First test: `TideTokensTest` on both phones.
- [x] **A2** Radio covers near graphite; the background's colour cap. First test: the cap in `CoverLinesTest`, the tones in `CoversTest`.
- [x] **B1** `GET /open/scenes/names`, `POST /open/scenes/radio`. First test: both answer with no token what the fan routes answer; every other fan route still says 401; the 61st ask in a minute from one address says 429.
- [x] **C1** Android: Radio on the open routes with no token (AC-7, AC-10).
- [x] **C2** Android: the guest app (AC-1 to AC-6, AC-11).
- [x] **D1** iPhone: as C1.
- [x] **D2** iPhone: as C2.
- [ ] **F1** Both apps seen running, guest and logged in (`docs/usability/037-radio-for-everyone.md`). Guest seen on both 2026-12-16; open: a real login from the guest app (S6), then S2, S8 and S9 on the person's phones.
- [ ] **F2** Deploy the server (the person's word first), then the phones. Right after the server: 61 asks in a minute from one machine, each with another made-up `X-Real-IP`, must end in `429`; if they do not, the meter counts by the last `X-Forwarded-For` hop instead (security review, 2026-12-16).
  *Server deployed 2026-12-16 3:08 PM EST from 5bceeff0 (`railway up`). Read live: 1,324 radios and one radio's 200 albums with no token, an id the list leaves out 404, the fan routes 401. The 61 forged asks: `429` from the 58th, the three before them counted, so the edge names the address and the meter stands. On the Pixel over wireless debugging 3:13 PM EST, release build of 5bceeff0, installed over the app and not opened by us. Open: Play's internal track, a real iPhone.*
