import BPModel
import Foundation
import SQLite3
import Testing
@testable import BPData

/// What a table keeps and how the database moves forward. Android's SchemaTest walks Room's migrations 1 to 14; iOS starts at 14 as its version 1,
/// so what is pinned here is the tables themselves, the defaults a row takes, and the `user_version` steps that come after.
struct SchemaTests {
    struct Column: Equatable { var name: String, type: String, notNull: Bool, dflt: String?, pk: Int }

    func columns(_ db: Database, _ table: String) async -> [Column] {
        await db.query("SELECT name, type, \"notnull\", dflt_value, pk FROM pragma_table_info(?)", [table]) { Column(name: $0.text(0), type: $0.text(1), notNull: $0.bool(2), dflt: $0.optText(3), pk: $0.int(4)) }
    }

    /// No table can hold the session or a signed stream (AC-2): no column named for a URL, cookie, crumb or token.
    @Test func noColumnForASecret() async {
        let db = memoryDb()
        let all = await db.texts("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
        #expect(all.count == 24)
        var names: [String] = []
        for t in all { names += await columns(db, t).map(\.name) }
        #expect(!names.isEmpty)
        #expect(names.filter { $0.range(of: "url|cookie|crumb|token|password", options: [.regularExpression, .caseInsensitive]) != nil } == [])
    }

    /// iOS's tables are Android's version 15 (iOS's version 2): the same names, columns, types, nullability, defaults, keys and indices, read from the checked-in Room schema.
    @Test func theTablesAreAndroidsVersionFifteen() async throws {
        let json = try Data(contentsOf: repoRoot().appendingPathComponent("android/app/schemas/dev.bandpass.data.Db/15.json"))
        let entities = try #require(JSONValue(parsing: String(decoding: json, as: UTF8.self))?["database"]?["entities"]?.array)
        #expect(entities.count == 24)
        let db = memoryDb()
        for e in entities {
            let table = try #require(e["tableName"]?.string)
            let fields = try #require(e["fields"]?.array)
            let keys = try #require(e["primaryKey"]?["columnNames"]?.array).compactMap(\.string)
            let ours = await columns(db, table)
            #expect(ours.map(\.name) == fields.compactMap { $0["columnName"]?.string }, "\(table)")
            for (c, f) in zip(ours, fields) {
                #expect(c.type == f["affinity"]?.string, "\(table).\(c.name)")
                #expect(c.notNull == (f["notNull"]?.bool ?? false) || keys == [c.name] && f["notNull"]?.bool == true, "\(table).\(c.name)")
                let d = f["defaultValue"]?.string
                #expect(c.dflt == (d == nil || d == "NULL" ? nil : d), "\(table).\(c.name)")
                #expect((c.pk > 0) == keys.contains(c.name), "\(table).\(c.name)")
            }
            let theirIndices = (e["indices"]?.array ?? []).compactMap { $0["name"]?.string }.sorted()
            let ourIndices = await db.texts("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND name NOT LIKE 'sqlite_%'", [table]).sorted()
            #expect(ourIndices == theirIndices, "\(table)")
        }
        #expect(Database.version == 2)
    }

    /// A row written with only the columns an older app knew takes the defaults of the later ones (the feed's story fans, the collection's kind and hidden flag, the read state's resume point, a playlist's marks, the pause's flag).
    @Test func aRowTakesTheDefaultsOfTheColumnsItNeverNamed() async throws {
        let db = memoryDb()
        await db.run("INSERT INTO feed_item (`key`, type, itemId, bandId, albumId, title, artist, artId, featuredTrackId, price, currency, purchasable, preorder, supporters, streamableTracks, newestStoryDate, kinds, fans, thumbs, enriched, attempts) VALUES ('a2', 'a', 2, 7, 2, 'T', 'A', 0, 0, 0.0, '', 1, 0, 3, 1, 100, 'fp', '5', '', 1, 0)")
        let item = try #require(await db.feed.items(["a2"]).first)
        #expect(item.fans == "5" && item.storyFans == "" && item.supporters == 3)

        await db.run("INSERT INTO collection (list, `key`, type, itemId, bandId, albumId, artId, featuredTrackId, title, artist, supporters, purchasable, preorder, trackCount, price, currency, added, position, fetchedAt) VALUES ('fan:5', 'a1', 'a', 1, 7, 1, 0, 9, 'Record', 'Band', 3, 1, 0, 8, 0.0, '', 1, 0, 42)")
        let row = try #require(await db.collection.list("fan:5").first)
        #expect(row.title == "Record" && row.kind == "" && row.hidden == false)

        await db.run("INSERT INTO collection_read (list, complete, readAt) VALUES ('wishlist', 1, 42)")
        let read = try #require(await db.collection.read("wishlist"))
        #expect(read == CollectionRead(list: "wishlist", complete: true, readAt: 42, wholeAt: 0, cursor: nil, wholeStart: 0, done: 0))

        await db.run("INSERT INTO playlist (id, name, createdAt, updatedAt, lastAddedAt, rank) VALUES ('p1', 'Road trip', 10, 20, 30, 1)")
        await db.run("INSERT INTO playlist_track (playlistId, trackId, bandId, type, tralbumId, title, artist, album, artId, position, addedAt) VALUES ('p1', 5, 7, 'a', 100, 'Song', 'Artist', 'Album', 55, 0, 30)")
        let p = try #require(await db.playlists.raw("p1")), t = try #require(await db.playlists.rawTrack("p1", 5))
        #expect(p.name == "Road trip" && p.updatedAt == 20 && p.rank == 1 && p.deleted == false)
        #expect(t.title == "Song" && t.removed == false && t.changedAt == 0)

        await db.run("INSERT INTO mine (`key`, owned) VALUES ('a1', 1)")
        await db.run("INSERT INTO listen (`key`, at, seconds, outcome) VALUES ('t5', 9, 42, 'ended')")
        await db.run("INSERT INTO pacing (id, hourKey, hourCount, dayKey, dayCount, pausedUntil) VALUES (0, 1, 2, 3, 4, 99)")
        #expect(await db.mine.count(true) == 1)
        #expect(await db.play.listensSince(0) == [Listen(key: "t5", at: 9, seconds: 42, outcome: "ended", origin: nil, album: nil, duration: nil)])
        #expect(await SQLitePacingStore(db).load() == PacingState(hourKey: 1, hourCount: 2, dayKey: 3, dayCount: 4, pausedUntil: 99, limited: false))
    }

    /// A stored entity reads back as it went in, every field of it (the one place a column order is written down).
    @Test func everyEntityRoundTrips() async {
        let db = memoryDb()
        let item = FeedItem(key: "a1", type: "a", itemId: 1, bandId: 2, albumId: 3, title: "T", artist: "A", artId: 4, featuredTrackId: 5, price: 6.5, currency: "USD", purchasable: true, preorder: true, supporters: 7,
                            streamableTracks: 8, newestStoryDate: 9, kinds: "nr,fp", fans: "1,2", thumbs: "1:2", enriched: true, attempts: 2, storyFans: "1")
        await db.feed.upsert([item]); #expect(await db.feed.items(["a1"]) == [item])
        let coll = CollectionRow(list: "owned", key: "t1", type: "t", itemId: 1, bandId: 2, albumId: 3, artId: 4, featuredTrackId: 5, title: "T", artist: "A", supporters: 6, purchasable: true, preorder: true, trackCount: 7, price: 8.5, currency: "EUR",
                                 added: 9, position: 10, fetchedAt: 11, kind: "Track", hidden: true)
        await db.collection.upsert([coll]); #expect(await db.collection.list("owned") == [coll])
        let read = CollectionRead(list: "owned", complete: true, readAt: 1, wholeAt: 2, cursor: "c", wholeStart: 3, done: 4)
        await db.collection.putRead(read); #expect(await db.collection.read("owned") == read)
        let track = PlaylistTrack(playlistId: "p", trackId: 1, bandId: 2, type: "a", tralbumId: 3, title: "T", artist: "A", album: "B", artId: 4, position: 5, addedAt: 6, removed: true, changedAt: 7)
        await db.playlists.putTracks([track]); #expect(await db.playlists.rawTrack("p", 1) == track)
        let rec = RecRow(rank: 3, albumId: 0, bandId: 2, title: "T", artist: "A", artId: 4, trackId: 5, reason: "why", isNew: true)
        await db.recs.replace([rec]); #expect(await db.recs.list() == [rec]); #expect(rec.key == "t5")
        let misfit = QueuedMisfit(scene: 4, name: "Radio", key: "a1", track: 2, at: 3, reason: "no")
        await db.play.queueMisfit(misfit); await db.play.queueMisfit(misfit); #expect(await db.play.misfits() == [misfit])
        await db.play.dropMisfits([misfit]); #expect(await db.play.misfits().isEmpty)
        let like = LikeLink(id: "i", seeds: "a1", kind: "b", bandId: 9, title: "T", artist: "A", at: 1)
        await db.likes.put(like); #expect(await db.likes.one("i") == like)
        let listen = Listen(key: "t1", at: 5, seconds: 6, outcome: "ended", origin: "feed", album: "a2", duration: 200)
        await db.play.listen(listen); await db.play.listen(listen); #expect(await db.play.listensSince(0) == [listen])
        await db.play.dropListens(6); #expect(await db.play.listensSince(0).isEmpty)
        let run = FeedRun(newest: 5, oldest: 3)
        #expect(await db.feed.upsertRun(run) == 1); #expect(await db.feed.runs() == [FeedRun(id: 1, newest: 5, oldest: 3)])
    }

    // ---- the steps after version 1 (the Room migrations' place) ----

    @Test func aFileMovesForwardByUserVersionKeepingItsRows() async throws {
        let file = tempDir().appendingPathComponent("steps.db").path
        let one = [["CREATE TABLE a (x INTEGER NOT NULL)"]]
        let two = one + [["ALTER TABLE a ADD COLUMN y INTEGER NOT NULL DEFAULT 7"]]
        let d1 = try Database(path: file, migrations: one)
        await d1.run("INSERT INTO a (x) VALUES (3)")
        let d2 = try Database(path: file, migrations: two)
        #expect(await d2.query("SELECT x, y FROM a") { [$0.int(0), $0.int(1)] } == [[3, 7]])
        #expect(await d2.query("PRAGMA user_version") { $0.int(0) } == [2])
        // Opened again at the same version, nothing is run twice; a file from a newer app is refused, never rewritten.
        _ = try Database(path: file, migrations: two)
        #expect(throws: DatabaseError.self) { _ = try Database(path: file, migrations: one) }
    }

    /// SchemaTest.kt, 14 to 15 (spec 036): a listen row of the first version survives with `how` null, and a row can then say how.
    @Test func aListenRowFromBeforeSurvivesWithNoWord() async throws {
        let file = tempDir().appendingPathComponent("v1.db").path
        let v1 = try Database(path: file, migrations: [Schema.steps[0]])
        await v1.run("INSERT INTO listen (`key`, at, seconds, outcome) VALUES ('t5', 9, 42, 'ended')")
        let now = try Database(path: file)
        #expect(await now.play.listensSince(0) == [Listen(key: "t5", at: 9, seconds: 42, outcome: "ended")])
        #expect(await now.play.listensSince(0).first?.how == nil)
        await now.play.listen(Listen(key: "t6", at: 10, seconds: 3, outcome: "skipped", how: "close"))
        #expect(await now.play.listensSince(0).map(\.how) == [nil, "close"])
    }

    @Test func aFileDatabaseIsWalAndKeptOutOfBackups() async throws {
        let url = tempDir().appendingPathComponent("bandpass.db")
        let db = try Database(url: url)
        await db.feed.upsert([FeedItem(key: "a1", type: "a", itemId: 1, bandId: 1, albumId: 1, title: "", artist: "", artId: 0, featuredTrackId: 0, price: 0, currency: "", purchasable: true, preorder: false, supporters: 0, streamableTracks: 0,
                                       newestStoryDate: 1, kinds: "", fans: "", thumbs: "")])
        #expect(await db.texts("PRAGMA journal_mode") == ["wal"])
        #expect(try url.resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup == true)
        #expect(await db.failures == 0)
    }
}

struct DatabaseTests {
    let db = memoryDb()

    @Test func twentyThousandFeedRowsUpsertInWellUnderASecond() async {
        let rows = (0..<20_000).map { i in
            FeedItem(key: "a\(i)", type: "a", itemId: Int64(i), bandId: 7, albumId: Int64(i), title: "Title \(i)", artist: "Artist", artId: 55, featuredTrackId: 9, price: 7.5, currency: "USD", purchasable: true, preorder: false,
                     supporters: i % 300, streamableTracks: 8, newestStoryDate: Int64(1_790_000_000 + i), kinds: "nr,fp", fans: "1,2,3", thumbs: "1:2,3:4", enriched: i % 2 == 0, attempts: 0, storyFans: "1,2")
        }
        let start = ContinuousClock.now
        await db.feed.upsert(rows)
        let took = ContinuousClock.now - start
        print("BPDATA upsert of 20000 feed rows: \(took)")
        #expect(await db.feed.count() == 20_000)
        #expect(took < .seconds(1))
        let again = ContinuousClock.now
        await db.feed.upsert(rows)   // the same keys again replace in place
        print("BPDATA second upsert of the same 20000 rows: \(ContinuousClock.now - again)")
        #expect(await db.feed.count() == 20_000)
        #expect(await db.feed.unenriched(10).count == 10)
    }

    @Test func aTransactionIsOneCommitOrNone() async {
        await db.transaction { d in await d.mine.put(Mine(key: "a1", owned: true)); await d.mine.put(Mine(key: "a2", owned: true)) }
        #expect(await db.mine.count(true) == 2)
        // A statement that fails inside rolls the whole body back, and is counted; nothing is thrown.
        await db.transaction { d in await d.mine.put(Mine(key: "a3", owned: true)); d.run("INSERT INTO nowhere VALUES (1)") }
        #expect(await db.mine.count(true) == 2)
        #expect(await db.failures == 1)
        #expect(await db.lastError?.operation == "prepare")
    }

    @Test func aChangeStreamFiresAtSubscribeAndAfterACommitOnItsTablesOnly() async {
        var it = await db.changes(of: ["mine"]).makeAsyncIterator()
        #expect(await it.next() != nil)                    // at subscribe
        await db.feed.markEnriched("a1")                   // another table: nothing
        await db.transaction { d in await d.mine.put(Mine(key: "a1", owned: true)); await d.mine.put(Mine(key: "a2", owned: true)); await d.mine.remove("a1") }   // three writes, one commit
        #expect(await it.next() != nil)
    }

    @Test func aChangeStreamStaysQuietForOtherTablesAndForARolledBackWrite() async {
        await db.feed.upsert([FeedItem(key: "a1", type: "a", itemId: 1, bandId: 1, albumId: 1, title: "", artist: "", artId: 0, featuredTrackId: 0, price: 0, currency: "", purchasable: true, preorder: false, supporters: 0, streamableTracks: 0,
                                       newestStoryDate: 1, kinds: "", fans: "", thumbs: "")])
        let w = Watch(await db.changes(of: ["mine"]))
        #expect(await w.until(1))
        await db.feed.markEnriched("a1")                                   // another table, a row that is there
        await db.transaction { d in await d.mine.put(Mine(key: "a1", owned: true)); d.run("INSERT INTO nowhere VALUES (1)") }   // rolled back
        await db.feed.upsert([FeedItem(key: "a2", type: "a", itemId: 2, bandId: 1, albumId: 2, title: "", artist: "", artId: 0, featuredTrackId: 0, price: 0, currency: "", purchasable: true, preorder: false, supporters: 0, streamableTracks: 0, newestStoryDate: 1, kinds: "", fans: "", thumbs: "")])   // a later commit elsewhere must not carry the rolled-back write's table
        await w.settle()
        #expect(w.log.count == 1)
        await db.mine.put(Mine(key: "a2", owned: true))
        #expect(await w.until(2))
    }

    @Test func observeAnswersNowThenAfterEachChangeAndCoalescesWhatPilesUp() async {
        var it = await db.mine.flow().makeAsyncIterator()
        #expect(await it.next() == [])
        await db.mine.put(Mine(key: "a1", owned: true))
        #expect(await it.next() == [Mine(key: "a1", owned: true)])
        // Several commits before the reader looks are one answer, the latest.
        for i in 2...5 { await db.mine.put(Mine(key: "a\(i)", owned: false)) }
        #expect(await it.next()?.count == 5)
    }

    @Test func aListOfAnyLengthIsAskedInChunks() async {
        await db.mine.putAll((0..<1_200).map { Mine(key: "a\($0)", owned: true) })
        await db.cache.putBuyers(BuyersRow(key: "a7", fanIds: "1", complete: true, fetchedAt: 0))
        #expect(await db.cache.buyers((0..<1_200).map { "a\($0)" }).count == 1)
        await db.feed.upsert([FeedItem(key: "a5", type: "a", itemId: 5, bandId: 1, albumId: 5, title: "", artist: "", artId: 0, featuredTrackId: 0, price: 0, currency: "", purchasable: true, preorder: false, supporters: 0, streamableTracks: 0, newestStoryDate: 1, kinds: "", fans: "", thumbs: "")])
        #expect(await db.feed.items((0..<1_200).map { "a\($0)" }).map(\.key) == ["a5"])
        await db.feed.putFans((0..<1_200).map { Fan(fanId: Int64($0), name: "f", imageId: 0) })
        await db.feed.dropFans((0..<1_100).map(Int64.init))
        #expect(await db.feed.fanIds().count == 100)
    }
}
