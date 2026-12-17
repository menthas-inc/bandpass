# Bandpass

**A music discovery app for Bandcamp fans, and a running set of experiments on alternative music recommendation systems.**

Bandpass comes as a Chrome extension that sits on top of bandcamp.com, an Android app, an iPhone app and a Mac app. They are backed by a small server and a nightly ML pipeline that learns from a graph of who bought what. The apps add what the site lacks: a player that runs through a feed, a wishlist or a collection end to end, filters and marks on the feed, one-press buying, and personal recommendations. The research behind those recommendations is in the open, round by round, with every experiment that worked and every one that did not.

The extension shipped to the Chrome Web Store in September 2026 and has been built one spec at a time since then.

<p align="center">
  <img src="docs/screenshots/android-radio.webp" width="24%" alt="Radio: three new ones to try, then every kind">
  <img src="docs/screenshots/android-genre.webp" width="24%" alt="One kind, Jazz &amp; soul, with its subgroups as chips and the playing radio marked">
  <img src="docs/screenshots/android-open-radio.webp" width="24%" alt="An open radio, UK jazz new wave, and its albums">
  <img src="docs/screenshots/android-player.webp" width="24%" alt="The player">
</p>
<p align="center"><sub>Radio on Android, with no login: the front page, a genre, an open radio and the player. Every radio is a community the purchase graph found, and its cover is drawn by the app.</sub></p>

> Bandpass is an independent project. It is not made, endorsed or supported by Bandcamp.

## The recommendation research

Bandcamp's own discovery is mostly editorial and social. The question here is how far a purchase graph can go instead: a purchase on Bandcamp is a deliberate, paid choice, which makes it a far cleaner signal than a stream or a like.

- **The data.** A dataset built from public fan collections: about 330,000 fans, 37 million fan-album purchases and 2 million albums in the latest release, with purchase dates. Each nightly release is versioned, with its own data card.
- **The methods.** Graph random walks over co-purchases (RP3β), linear autoencoders (EASE), matrix factorisation (iALS), LightGCN, co-purchase community detection at several scales ("scenes"), rank fusion, a two-stage learned ranker (LightGBM LambdaRank over candidate sources), and neural retrieval models: embeddings for each album, its band, label and genre, combined per fan by a small transformer over their purchases and trained with sampled softmax, with a clock on the album side (its age and its week of sales).
- **The evaluation.** Forward in time: every model is scored on what fans actually bought after a cutoff, never on a random holdout alone, with fan-bootstrap confidence intervals, pre-registered kill criteria, and a locked set of test fans. Part of the research is about the measuring itself: the protocol can reverse the order of two models, and one data bug outweighed every architecture choice.
- **Some findings.** A learned ranker over several candidate sources more than doubles the best single list (recall@100 11.4 against 4.9), and adding the neural candidate model as one of its sources moved the served list from 9.16 to 12.10 on its first night, most of the gain on bands new to the fan. Attention over a fan's purchases beats a plain average of them as a candidate generator (recall@300 +0.9 points), and leaning away from popularity makes a source add more to the others. A fifth of what fans buy in a month did not exist at the start of the month, so there is a ceiling on what any model can reach without hearing of releases early. For "Like this", the co-purchase walk is best at what goes with a seed and the candidate model at which of those suit the fan; fused, they find half as much again as the walk alone.
- **Round 3, the latest,** asked for a list twice as good and did not get one. What it got: giving the candidate model the album's age and its week of sales lists a quarter more of what fans go on to buy in its first 100 and a fifth more in its first 300, and five more sources lengthen what the ranker can reach. Through the ranker that is +5% at 100 and +9% at 300, most of it on little-bought albums. The candidates now hold 29% of what a fan buys next and the first 100 show 13%, so the ordering, not the finding, is what stands in the way. An independent read of the round, with the places where its own rules were bent, is in [its log](ml/research/v3-2x/LOG.md).
- **An atlas of scenes.** Communities over the co-purchase graph and the candidate model's own, merged into a tree and named, make 1,324 radios in 16 kinds. As features for the ranker the scenes added nothing; as something to browse and play they became Radio. How to keep such an atlas stable while the catalogue grows is [its own study](ml/research/scenes2/PLAN.md).
- **Which track to play first.** The track a fan goes on to buy on its own is the album's most bought one 51% of the time and the one its artist features 38%. Weighing the track's buyers by how near their taste is to the fan's adds another 1.8 points, and 2.7 on albums that mix styles ([the log](ml/research/tracks2/LOG.md)).

The research log is in [`ml/research/`](ml/research/): [`FINDINGS.md`](ml/research/FINDINGS.md) is what is known today, `README.md` is the routine every round follows, and each round has its own folder with specs, results and a leaderboard ([round 2](ml/research/v2-models/LEADERBOARD.md)).

### What runs in production

- **Every week,** the candidate model (the transformer over a fan's purchases) retrains on a GPU, and the ranker refits on kept tables, replacing the served one unless it is worse.
- **Every night,** jobs on [Modal](https://modal.com) build a dataset release from the archive in Cloudflare R2, generate candidates from the candidate model, the walk, EASE and new releases, rank them with a LightGBM LambdaRank model, and write the fans' and albums' vectors with each album's hundred nearest. A second learned scorer picks fans worth following: the ones who bought what you buy a month or two before you. The night also builds the index behind "Like this".
- **The scenes atlas** is frozen between rebuilds, and new albums are placed into it every week. **The track picks** are rebuilt every week too.
- **The vectors serve several features:** "Your taste" sorts any list (a collection, a wishlist, a band's page, discover, the feed) by the fan's own score, and "Nearby albums" is a second engine for Like this beside "Fans also bought".
- **On the device,** earlier versions of the extension built a smaller graph of their own and ranked in the browser, fusing a learned ranker with the walk. The store release still does.
- **In the apps,** "For you" is the nightly list, "Like this" ranks albums near the one you are on, in three orders (the list's own, blended, your taste), and plays and skips are logged with the list and engine they came from, so the lists can be judged by what people listen to, not only by what they buy.

## What the apps do

- **A player that survives navigation.** Every Bandcamp page is a full page load, so the extension keeps the audio in an offscreen document owned by its worker. The bar at the bottom of the page is a projection of that state and reattaches on every load.
- **A feed you can filter.** A rail in the left gutter filters and orders the feed (unheard only, bought by fans you follow, purchase order, either direction), with marks on the art for what you have heard.
- **The wishlist treatment everywhere.** Tracks, play, cart and heart on your wishlist, on any fan's collection, and on a band's or a label's own page.
- **For you, Like this and playlists on the phone.** The Android app plays the nightly recommendations, shares a heard record and playlists with the browser, takes "Like this" from any Bandcamp link shared to it, and opens a tapped Bandcamp link in the app.
- **Radio.** The phones browse the atlas by kind (House, Ambient, Jazz & soul), with a cover drawn for every radio and a "Doesn't belong" report for a track that is out of place. It needs no login: without one you get the radios and the player, and nothing you play goes into a listening record.
- **Fans to follow.** The phone's Home lists the fans the night picked for you, five at a time with their photos. Each opens as a feed of their purchases, downloaded whole on the first open and kept on the device for a week, with the same orders and filters as every other list (Random included, and a filter for what they keep private).

## How it is built

| Part | What | Where |
| --- | --- | --- |
| Chrome extension | TypeScript, Preact, [WXT](https://wxt.dev), Manifest V3 | `entrypoints/`, `src/` |
| Android app | Kotlin, Media3 | `android/` |
| iPhone app | Swift 6, SwiftUI; run in the Simulator so far | `ios/` |
| Mac app | Swift 6, SwiftUI, over the iPhone app's package: tabs with a queue each, the cart, downloads of what you own | `ios/Mac/` |
| Server | Node 22 alone (`node:http`, `node:sqlite`), one container with a volume; it also holds the research crawl's queue and planner, and an operator's page at `/ops` | `server/` |
| ML pipeline | Python on Modal: dataset releases, the candidate model, the ranker, the vectors, the scenes, the track picks, fans to follow, the Like this index | `ml/jobs/`, `ml/cg/`, `ml/local/`, `ml/dataset/` |
| Research | The training and evaluation harness, and the log of every round | `ml/research/`, `ml/lib/` |
| Data collection | A rate-limited research crawler: a queue on the server and one worker (see the notice below) | `ml/crawler/`, `server/crawl.mjs` |
| Host adapters | The only code that knows Bandcamp's markup and endpoints, each with fixture tests | `src/host/` |
| Design system | Tokens and kit components, styled inline and mounted in shadow roots so the host's CSS cannot reach them | `.claude/skills/bandpass-design/` |

The adapters are built against captures of Bandcamp's real pages. Those captures are not in this repository, since they are Bandcamp's own code and the author's logged-in pages. The fixtures cut from them, in `src/host/__fixtures__/`, are.

Three facts about the host shape everything: Bandcamp's terms forbid bulk automation, its markup can change any week, and a fan's session must stay in their browser. The rules that follow are written down and enforced in `docs/constitution/principles.md`; the architecture is in `docs/tech/architecture.md`, and every technical and design call is logged in `docs/tech/decisions.md` and `design/decisions.md`.

### Built with agents, spec first

Most of this code, and most of the research runs, were written with [Claude Code](https://claude.com/claude-code), driven by workflows checked into `.claude/`. `/plan-feature` writes a feature spec, has it reviewed by several reviewer personas (`.claude/agents/`) and gated against the constitution, then breaks it into tasks. `/implement` builds it test first, with a failing test before any code. `/review` and `/usability-test` check it, the second on the live page. `/research` runs one research session by the routine in `ml/research/README.md`. Each feature's spec, plan and task list is in `docs/specs/NNN-name/`, so the reasoning behind every commit can be read next to it.

## Try it

```bash
pnpm install
pnpm prepare      # generates WXT's types
pnpm build        # the extension's production bundle in dist/chrome-mv3
```

Then in Chrome: `chrome://extensions`, turn on Developer mode, **Load unpacked**, pick `dist/chrome-mv3`, and open your Bandcamp feed. Requirements: Node 22 or newer, pnpm 11, Chrome 116 or newer, and a Bandcamp account you are logged in with.

The extension's player, filters and marks work on their own. Recommendations, the phone apps and sync need the server and the nightly pipeline; [docs/setup.md](docs/setup.md) covers each part, and [docs/local-dev.md](docs/local-dev.md) covers the day-to-day loop.

## Tests

```bash
pnpm test         # vitest with happy-dom, against fixtures cut from real pages
pnpm lint
pnpm typecheck
node --test "server/*.test.mjs" "ml/**/*.test.mjs"
```

## Privacy

The apps call Bandcamp's own endpoints as you, from your browser or the phone's web view, and keep what they learn on the device. Stream URLs are fetched fresh and never stored. The store build of the extension never contacts any server but Bandcamp's. The server receives Bandpass's own data (what you have heard, your playlists), never your Bandcamp session. The full policy is in `docs/store/privacy.md`.

## The research crawler

`ml/crawler/` is published as a record of how the research data was gathered, not as a tool to run. **Running it against bandcamp.com requires Bandcamp's express consent.** Bandcamp's terms forbid automated access to the site, and calling a website's private endpoints in bulk without permission is wrong whatever the code allows. See [docs/setup.md](docs/setup.md#the-research-crawler) before reading further, and the licence below on responsibility.

## Licence

[MIT](LICENSE). The software is provided as is, without warranty of any kind. The author accepts no responsibility for any use or misuse of this code, including any use against Bandcamp or any other site, by anyone else.
