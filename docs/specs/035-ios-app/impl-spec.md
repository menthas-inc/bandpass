# 035 Bandpass for iPhone: how it is built

Swift 6, SwiftUI, AVFoundation, WebKit, CarPlay, SQLite from the system. **No third-party dependency.**

## Layout

```
ios/
  Bandpass.xcodeproj     the app, the share extension
  App/                   the composition root, AppModel, navigation, CarPlay scene, background task
  Share/                 the share extension
  BandpassKit/           a Swift package; `swift test` runs it on the Mac, no simulator
    BPModel   value types and protocols only, no logic beyond small computed members
    BPHost    bandcamp/*, session/*: the only code that knows Bandcamp
    BPLogic   feed/*, and the pure parts of play/* and ui/* (PlayRules, Tracks, Library's tree, FeedModel, Weeks)
    BPData    data/*: SQLite and the stores
    BPSync    sync/*: the Bandpass server
    BPPlay    Resolver, Hearts, the player, now playing, the car's sources
    BPTheme   Tide: colours, type, icons, map, covers, the shared controls
    BPUI      the screens, each a pure view of a state struct and closures
```

Dependencies go one way: see `Package.swift`. A module sees another's work only through a type or protocol in BPModel (or a pure function in BPLogic). App wires them.

## Rules for every module

1. **The Kotlin is the specification.** Port the file, not the idea. Same type names and member names (Swift casing), so `feed/Ranking.kt`'s `Ranking.rows` is `Ranking.rows` in Swift. Same numbers, same strings to the letter, same order of checks. A comment that explains a why comes along, shortened.
2. Kotlin `Long` is `Int64` for ids and times in ms or s, `Int` elsewhere. `suspend fun` is `async`. `Got<T>` stays `Got<T>`; no thrown errors across a module line except `CancellationError`. `Flow` is `AsyncStream`.
3. Types crossing modules are `public`, `Sendable`, `Equatable` (`Hashable` where used as a key), with a public memberwise init carrying the Kotlin defaults.
4. JSON is lenient as in Kotlin: unknown fields ignored, a null or wrong-typed optional takes its default, a missing required field is `Shape`. One helper in BPModel does it.
5. **Test first.** Port the Kotlin test of each file (the list is `parity-behaviour.md` section 12) with Swift Testing, see it fail, then write the code. Fixtures are read from the repo by path from `#filePath` (`src/host/__fixtures__`, `tests/fixtures`), never copied.
6. Nothing is logged that came from Bandcamp or the server. No `print` in shipped code.
7. No abstraction, option or helper nobody calls. The shortest faithful port wins.
8. Clocks, randomness and the network are passed in. No test waits on real time.

## Decisions

- **SQLite directly**, a small wrapper in BPData (open, `user_version` migrations, prepared statements, transactions, and a change stream by table name, which stands in for Room's flows). SwiftData cannot upsert 20,000 rows in reasonable time, and a library would be a dependency for about 150 lines.
- **Screens are pure**, as on Android: a state struct in, closures out. That is what makes them testable in pictures with no login.
- **The player** is one `AVQueuePlayer` fed by our own queue. An item is made only when its stream is resolved. The next items are resolved ahead: 3 while the app is in front, up to 10 as it goes to the background, all under the Pacer, held in memory only and asked again when older than Resolver's ten minutes or refused. This is the answer to the paused web view risk and goes no further without a real phone.
- **Random orders** cannot match Android's shuffle and need not (RANK-05, RANK-10). Radio covers must match to the number (RCOV-01 to 09).
- **Sync says `phone`** as its device: the server refuses anything else (SYNC-28), and no row is lost with two phones (TWO-01 to 08). Two phones editing one playlist between syncs: the later arrival wins, as between the phone and the web.
- **The server's address** is a build setting, `SYNC_HOST` (the host alone, no scheme) in `ios/Config/Local.xcconfig` (git-ignored), read as `SyncHost` from the Info.plist; empty, the app sends nothing.
- **Glass is the system's**: `TabView` with `tabViewBottomAccessory` and `tabBarMinimizeBehavior(.onScrollDown)`, system sheets, menus and swipe actions. Our own drawing is the map, the covers, the rows, the wavy scrubber and the accent.

## Order of work

| Wave | Who | What |
|---|---|---|
| 0 | lead | this plan, the package, the Xcode project |
| 1 | Model; Theme | BPModel; BPTheme |
| 2 | Host; Logic; Data; Sync | each its module, against BPModel |
| 3 | Play; Screens A; Screens B | BPPlay; BPUI in two halves |
| 4 | lead | App: wiring, navigation, CarPlay, background, share |
| 5 | testers, lead | every parity row in the simulator, pictures against the designs and against the Pixel |

In waves 2 and 3 every agent works in its own copy of `ios/BandpassKit` and hands back only its own folder, so a half-written module never breaks another's build.

## The commit gate

`.claude/gate.sh` gets one step: when a commit touches `ios/`, `swift test` in `ios/BandpassKit` (about 20 seconds empty) and a build of the app.
