import BPModel

// Every query of Db.kt's DAOs, under the Kotlin names and groups, SQL copied from the annotations. A DAO call from inside
// `Database.transaction` runs on the database's own executor (nonisolated(nonsending)), so nothing gets in between its statements.
// A query that failed answers nothing and is counted by `Database.failures`; a flow is an AsyncStream that answers at subscribe.

extension Database {
    func list<E: Stored>(_ type: E.Type, _ tail: String = "", _ args: [any SQLBindable] = []) -> [E] { query(E.select + " " + tail, args) { E(row: $0) } }
    func upsert<E: Stored>(_ rows: [E]) { runAll(E.upsert, rows.map(\.values)) }
    func insertIgnore<E: Stored>(_ rows: [E]) { runAll(E.upsert.replacingOccurrences(of: "INSERT OR REPLACE", with: "INSERT OR IGNORE"), rows.map(\.values)) }
    func count(_ sql: String, _ args: [any SQLBindable] = []) -> Int { query(sql, args) { $0.int(0) }.first ?? 0 }
    func texts(_ sql: String, _ args: [any SQLBindable] = []) -> [String] { query(sql, args) { $0.text(0) } }
    /// `IN (?, ?, ...)` over any number of values, a few hundred a statement.
    func chunked<T: Sendable>(_ keys: [any SQLBindable], _ sql: (String) -> String, _ map: @Sendable (Row) -> T) -> [T] {
        stride(from: 0, to: keys.count, by: 500).flatMap { i in
            let part = Array(keys[i..<min(i + 500, keys.count)])
            return query(sql(Array(repeating: "?", count: part.count).joined(separator: ",")), part, map)
        }
    }

    // A whole table is emptied with `WHERE 1`: SQLite tells nobody of a DELETE without one, and the pages that watch the table would go on showing it.

    /// Room's `clearAllTables`.
    public func clearAllTables() {
        for t in texts("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'") { run("DELETE FROM `\(t)` WHERE 1") }
    }

    /// The account's, read from Bandcamp: gone at the Mac's log out (039 AC-50).
    static let read = ["feed_item", "feed_story", "feed_run", "release", "buyers", "mine", "fan", "collection", "collection_read", "following_band", "band", "rec"]
    /// The person's own, what still waits for our server, and Bandcamp's pace, which a log out must not start afresh.
    static let own = ["heard", "plays", "queue", "pacing", "playlist", "playlist_track", "listen", "negative", "action_queue", "like_link", "scene_play", "misfit_queue"]
    public func forgetRead() { for t in Self.read { run("DELETE FROM `\(t)` WHERE 1") } }

    public nonisolated var feed: FeedDao { FeedDao(db: self) }
    public nonisolated var cache: CacheDao { CacheDao(db: self) }
    public nonisolated var play: PlayDao { PlayDao(db: self) }
    public nonisolated var pacing: PacingDao { PacingDao(db: self) }
    public nonisolated var mine: MineDao { MineDao(db: self) }
    public nonisolated var collection: CollectionDao { CollectionDao(db: self) }
    public nonisolated var following: FollowingDao { FollowingDao(db: self) }
    public nonisolated var playlists: PlaylistDao { PlaylistDao(db: self) }
    public nonisolated var recs: RecDao { RecDao(db: self) }
    public nonisolated var negatives: NegativeDao { NegativeDao(db: self) }
    public nonisolated var likes: LikeLinkDao { LikeLinkDao(db: self) }
    public nonisolated var scenePlays: ScenePlayDao { ScenePlayDao(db: self) }
}

public struct FeedDao: Sendable {
    let db: Database
    public nonisolated(nonsending) func all() async -> AsyncStream<[FeedItem]> { await db.observe(["feed_item"]) { $0.list(FeedItem.self, "ORDER BY newestStoryDate DESC") } }
    public nonisolated(nonsending) func items(_ keys: [String]) async -> [FeedItem] { await db.chunked(keys, { "\(FeedItem.select) WHERE `key` IN (\($0))" }) { FeedItem(row: $0) } }
    public nonisolated(nonsending) func unenriched(_ n: Int) async -> [FeedItem] { await db.list(FeedItem.self, "WHERE NOT enriched ORDER BY newestStoryDate DESC LIMIT ?", [n]) }
    public nonisolated(nonsending) func upsert(_ items: [FeedItem]) async { await db.upsert(items) }
    public nonisolated(nonsending) func markEnriched(_ key: String) async { await db.run("UPDATE feed_item SET enriched = 1 WHERE `key` = ?", [key]) }
    public nonisolated(nonsending) func failedEnrich(_ key: String, _ most: Int) async { await db.run("UPDATE feed_item SET attempts = attempts + 1, enriched = (attempts + 1 >= ?) WHERE `key` = ?", [most, key]) }
    public nonisolated(nonsending) func heldStories(_ keys: [String]) async -> [String] { await db.chunked(keys, { "SELECT storyKey FROM feed_story WHERE storyKey IN (\($0))" }) { $0.text(0) } }
    public nonisolated(nonsending) func addStories(_ stories: [FeedStory]) async { await db.insertIgnore(stories) }
    public nonisolated(nonsending) func count() async -> Int { await db.count("SELECT COUNT(*) FROM feed_item") }
    public nonisolated(nonsending) func dropOldest(_ n: Int) async { await db.run("DELETE FROM feed_item WHERE `key` IN (SELECT `key` FROM feed_item ORDER BY newestStoryDate ASC LIMIT ?)", [n]) }
    public nonisolated(nonsending) func dropOrphanStories() async { await db.run("DELETE FROM feed_story WHERE itemKey NOT IN (SELECT `key` FROM feed_item)") }
    public nonisolated(nonsending) func runs() async -> [FeedRun] { await db.list(FeedRun.self, "ORDER BY newest DESC") }
    public nonisolated(nonsending) func runsFlow() async -> AsyncStream<[FeedRun]> { await db.observe(["feed_run"]) { $0.list(FeedRun.self, "ORDER BY newest DESC") } }
    /// A run with no id is new and answers the id it was given; one with an id is replaced and answers -1, as Room's @Upsert does.
    @discardableResult
    public nonisolated(nonsending) func upsertRun(_ run: FeedRun) async -> Int64 {
        if run.id == 0 { await db.run("INSERT INTO feed_run (newest, oldest) VALUES (?, ?)", [run.newest, run.oldest]); return await db.lastInsertRowid }
        await db.upsert([run]); return -1
    }
    public nonisolated(nonsending) func deleteRun(_ id: Int64) async { await db.run("DELETE FROM feed_run WHERE id = ?", [id]) }
    public nonisolated(nonsending) func putFans(_ fans: [Fan]) async { await db.upsert(fans) }
    public nonisolated(nonsending) func fans(_ ids: [Int64]) async -> [Fan] { await db.chunked(ids, { "\(Fan.select) WHERE fanId IN (\($0))" }) { Fan(row: $0) } }
    public nonisolated(nonsending) func fansFlow() async -> AsyncStream<[Fan]> { await db.observe(["fan"]) { $0.list(Fan.self) } }
    public nonisolated(nonsending) func storyFanLists() async -> [String] { await db.texts("SELECT storyFans FROM feed_item WHERE storyFans != ''") }
    public nonisolated(nonsending) func fanIds() async -> [Int64] { await db.query("SELECT fanId FROM fan") { $0.int64(0) } }
    public nonisolated(nonsending) func dropFans(_ ids: [Int64]) async { for i in stride(from: 0, to: ids.count, by: 500) { let part = Array(ids[i..<min(i + 500, ids.count)]); await db.run("DELETE FROM fan WHERE fanId IN (\(Array(repeating: "?", count: part.count).joined(separator: ",")))", part) } }
}

public struct CacheDao: Sendable {
    let db: Database
    public nonisolated(nonsending) func release(_ key: String) async -> ReleaseRow? { await db.list(ReleaseRow.self, "WHERE `key` = ?", [key]).first }
    public nonisolated(nonsending) func releases() async -> [ReleaseRow] { await db.list(ReleaseRow.self) }
    public nonisolated(nonsending) func releasesFor(_ keys: [String]) async -> [ReleaseRow] { await db.chunked(keys, { "\(ReleaseRow.select) WHERE `key` IN (\($0))" }) { ReleaseRow(row: $0) } }
    public nonisolated(nonsending) func putRelease(_ row: ReleaseRow) async { await db.upsert([row]) }
    public nonisolated(nonsending) func buyers(_ keys: [String]) async -> [BuyersRow] { await db.chunked(keys, { "\(BuyersRow.select) WHERE `key` IN (\($0))" }) { BuyersRow(row: $0) } }
    public nonisolated(nonsending) func buyersFlow() async -> AsyncStream<[BuyersRow]> { await db.observe(["buyers"]) { $0.list(BuyersRow.self) } }
    public nonisolated(nonsending) func putBuyers(_ row: BuyersRow) async { await db.upsert([row]) }
}

public struct PlayDao: Sendable {
    let db: Database
    public nonisolated(nonsending) func heardFlow() async -> AsyncStream<[String]> { await db.observe(["heard"]) { $0.texts("SELECT `key` FROM heard") } }
    /// A key already heard keeps its first time (006: the same meaning as the extension's record, and the server's).
    public nonisolated(nonsending) func heard(_ rows: [Heard]) async { await db.insertIgnore(rows) }
    /// 006: what was marked on this phone since a push.
    public nonisolated(nonsending) func heardSince(_ after: Int64) async -> [Heard] { await db.list(Heard.self, "WHERE at > ?", [after]) }
    // shortcut: albums only; a track sold on its own is heard under a `t` key like any album track, so it is not counted. Upgrade if History should hold singles.
    /// Home's week line: when each album was first heard, from `after` on.
    public nonisolated(nonsending) func heardAlbumTimes(_ after: Int64) async -> AsyncStream<[Int64]> { await db.observe(["heard"]) { $0.query("SELECT at FROM heard WHERE `key` LIKE 'a%' AND at >= ?", [after]) { $0.int64(0) } } }
    public nonisolated(nonsending) func heardAlbumCount() async -> AsyncStream<Int> { await db.observe(["heard"]) { $0.count("SELECT COUNT(*) FROM heard WHERE `key` LIKE 'a%'") } }
    /// History: every heard album, newest first, named by the feed, the collection or For you, whichever holds it.
    public nonisolated(nonsending) func history() async -> AsyncStream<[HistoryRow]> {
        await db.observe(["heard", "feed_item", "collection", "rec"]) {
            $0.query("""
                SELECT h.`key`, h.at, COALESCE(f.title, c.title, r.title) AS title, COALESCE(f.artist, c.artist, r.artist) AS artist,
                COALESCE(f.artId, c.artId, r.artId) AS artId, COALESCE(f.bandId, c.bandId, r.bandId) AS bandId
                FROM heard h
                LEFT JOIN feed_item f ON f.`key` = h.`key`
                LEFT JOIN (SELECT `key`, title, artist, artId, bandId FROM collection GROUP BY `key`) c ON c.`key` = h.`key`
                LEFT JOIN rec r ON r.albumId > 0 AND 'a' || r.albumId = h.`key`
                WHERE h.`key` LIKE 'a%' ORDER BY h.at DESC
                """) { HistoryRow(key: $0.text(0), at: $0.int64(1), title: $0.optText(2), artist: $0.optText(3), artId: $0.optInt64(4), bandId: $0.optInt64(5)) }
        }
    }
    public nonisolated(nonsending) func plays(_ trackId: Int64) async -> Plays? { await db.list(Plays.self, "WHERE trackId = ?", [trackId]).first }
    public nonisolated(nonsending) func playsFor(_ ids: [Int64]) async -> AsyncStream<[Plays]> { await db.observe(["plays"]) { d in d.chunked(ids, { "\(Plays.select) WHERE trackId IN (\($0))" }) { Plays(row: $0) } } }
    public nonisolated(nonsending) func putPlays(_ row: Plays) async { await db.upsert([row]) }
    public nonisolated(nonsending) func listen(_ row: Listen) async { await db.insertIgnore([row]) }
    /// The log is for the server, which is sent the last day's: ninety days is kept here and no more.
    public nonisolated(nonsending) func dropListens(_ before: Int64) async { await db.run("DELETE FROM listen WHERE at < ?", [before]) }
    public nonisolated(nonsending) func listensSince(_ after: Int64) async -> [Listen] { await db.list(Listen.self, "WHERE at > ? ORDER BY at", [after]) }
    public nonisolated(nonsending) func queueAction(_ row: QueuedAction) async { await db.insertIgnore([row]) }
    public nonisolated(nonsending) func actions() async -> [QueuedAction] { await db.list(QueuedAction.self, "ORDER BY at") }
    public nonisolated(nonsending) func dropActions(_ rows: [QueuedAction]) async { await db.runAll("DELETE FROM action_queue WHERE `key` = ? AND kind = ? AND at = ?", rows.map { [$0.key, $0.kind, $0.at] }) }
    public nonisolated(nonsending) func queueMisfit(_ row: QueuedMisfit) async { await db.insertIgnore([row]) }
    public nonisolated(nonsending) func misfits() async -> [QueuedMisfit] { await db.list(QueuedMisfit.self, "ORDER BY at") }
    public nonisolated(nonsending) func dropMisfits(_ rows: [QueuedMisfit]) async { await db.runAll("DELETE FROM misfit_queue WHERE scene = ? AND `key` = ? AND track = ? AND at = ?", rows.map { [$0.scene, $0.key, $0.track, $0.at] }) }
    /// The queue saved under a row: the iPhone's is 0, the Mac's one a tab (039).
    public nonisolated(nonsending) func queue(_ id: Int = 0) async -> QueueRow? { await db.list(QueueRow.self, "WHERE id = ?", [id]).first }
    public nonisolated(nonsending) func dropQueue(_ id: Int) async { await db.run("DELETE FROM queue WHERE id = ?", [id]) }
    public nonisolated(nonsending) func putQueue(_ row: QueueRow) async { await db.upsert([row]) }
}

public struct MineDao: Sendable {
    let db: Database
    public nonisolated(nonsending) func flow() async -> AsyncStream<[Mine]> { await db.observe(["mine"]) { $0.list(Mine.self) } }
    public nonisolated(nonsending) func one(_ key: String) async -> AsyncStream<Mine?> { await db.observe(["mine"]) { $0.list(Mine.self, "WHERE `key` = ?", [key]).first } }
    public nonisolated(nonsending) func count(_ owned: Bool) async -> Int { await db.count("SELECT COUNT(*) FROM mine WHERE owned = ?", [owned]) }
    public nonisolated(nonsending) func put(_ row: Mine) async { await db.upsert([row]) }
    public nonisolated(nonsending) func remove(_ key: String) async { await db.run("DELETE FROM mine WHERE `key` = ?", [key]) }
    public nonisolated(nonsending) func clear() async { await db.run("DELETE FROM mine WHERE 1") }
    public nonisolated(nonsending) func putAll(_ rows: [Mine]) async { await db.upsert(rows) }
    public nonisolated(nonsending) func replace(_ rows: [Mine]) async { await db.transaction { d in await d.mine.clear(); await d.mine.putAll(rows) } }
}

public struct CollectionDao: Sendable {
    let db: Database
    public nonisolated(nonsending) func list(_ list: String) async -> [CollectionRow] { await db.list(CollectionRow.self, "WHERE list = ? ORDER BY position", [list]) }
    public nonisolated(nonsending) func flow(_ list: String) async -> AsyncStream<[CollectionRow]> { await db.observe(["collection"]) { $0.list(CollectionRow.self, "WHERE list = ? ORDER BY position", [list]) } }
    public nonisolated(nonsending) func keys(_ list: String) async -> [String] { await db.texts("SELECT `key` FROM collection WHERE list = ?", [list]) }
    public nonisolated(nonsending) func one(_ list: String, _ key: String) async -> CollectionRow? { await db.list(CollectionRow.self, "WHERE list = ? AND `key` = ?", [list, key]).first }
    public nonisolated(nonsending) func boughtAt(_ list: String, _ at: Int64) async -> Int { await db.query("SELECT COUNT(*) FROM collection WHERE list = ? AND added = ?", [list, at]) { $0.int(0) }.first ?? 0 }
    public nonisolated(nonsending) func minPosition(_ list: String) async -> Int64? { await db.query("SELECT MIN(position) FROM collection WHERE list = ?", [list]) { $0.optInt64(0) }.first ?? nil }
    public nonisolated(nonsending) func upsert(_ rows: [CollectionRow]) async { await db.upsert(rows) }
    public nonisolated(nonsending) func dropOlder(_ list: String, _ before: Int64) async { await db.run("DELETE FROM collection WHERE list = ? AND fetchedAt < ?", [list, before]) }
    public nonisolated(nonsending) func remove(_ list: String, _ key: String) async { await db.run("DELETE FROM collection WHERE list = ? AND `key` = ?", [list, key]) }
    public nonisolated(nonsending) func read(_ list: String) async -> CollectionRead? { await db.list(CollectionRead.self, "WHERE list = ?", [list]).first }
    public nonisolated(nonsending) func readFlow(_ list: String) async -> AsyncStream<CollectionRead?> { await db.observe(["collection_read"]) { $0.list(CollectionRead.self, "WHERE list = ?", [list]).first } }
    public nonisolated(nonsending) func putRead(_ row: CollectionRead) async { await db.upsert([row]) }
    /// Spec 030: other fans' lists downloaded before `before` (a list never downloaded whole, by its last read); the person's own lists are never named so.
    public nonisolated(nonsending) func dropFans(_ before: Int64) async { await db.run("DELETE FROM collection WHERE list LIKE 'fan:%' AND list IN (SELECT list FROM collection_read WHERE list LIKE 'fan:%' AND CASE WHEN wholeAt > 0 THEN wholeAt ELSE readAt END < ?)", [before]) }
    public nonisolated(nonsending) func dropFanReads(_ before: Int64) async { await db.run("DELETE FROM collection_read WHERE list LIKE 'fan:%' AND CASE WHEN wholeAt > 0 THEN wholeAt ELSE readAt END < ?", [before]) }
    // shortcut: a wish made before this week but after an older read counts as this week's; opening Wishlist reads it and fixes it.
    /// Home's week line: wished since `afterS` by Bandcamp's own date, for what is still wished; and, once the list was read, what is wished and not in it yet, since that was wished after the read.
    public nonisolated(nonsending) func heartedSince(_ afterS: Int64) async -> AsyncStream<Int> {
        await db.observe(["collection", "mine", "collection_read"]) {
            $0.count("""
                SELECT (SELECT COUNT(*) FROM collection c JOIN mine m ON m.`key` = c.`key` AND m.owned = 0 WHERE c.list = 'wishlist' AND c.added >= ?)
                + (CASE WHEN EXISTS (SELECT 1 FROM collection_read WHERE list = 'wishlist' AND readAt > 0)
                    THEN (SELECT COUNT(*) FROM mine WHERE owned = 0 AND `key` NOT IN (SELECT `key` FROM collection WHERE list = 'wishlist')) ELSE 0 END)
                """, [afterS])
        }
    }
    /// Bought since `afterS` by Bandcamp's own date, as of the last read of Owned. Hidden and private items are never in the list, so the summary adds nothing.
    public nonisolated(nonsending) func boughtSince(_ afterS: Int64) async -> AsyncStream<Int> {
        await db.observe(["collection", "mine"]) { $0.count("SELECT COUNT(*) FROM collection c JOIN mine m ON m.`key` = c.`key` AND m.owned = 1 WHERE c.list = 'owned' AND c.added >= ?", [afterS]) }
    }
}

public struct FollowingDao: Sendable {
    let db: Database
    public nonisolated(nonsending) func all() async -> [FollowedBandRow] { await db.list(FollowedBandRow.self, "ORDER BY position") }
    public nonisolated(nonsending) func flow() async -> AsyncStream<[FollowedBandRow]> { await db.observe(["following_band"]) { $0.list(FollowedBandRow.self, "ORDER BY position") } }
    public nonisolated(nonsending) func clear() async { await db.run("DELETE FROM following_band WHERE 1") }
    public nonisolated(nonsending) func putAll(_ rows: [FollowedBandRow]) async { await db.upsert(rows) }
    public nonisolated(nonsending) func replace(_ rows: [FollowedBandRow]) async { await db.transaction { d in await d.following.clear(); await d.following.putAll(rows) } }
    /// A follow made here: first in the list, as Bandcamp lists the newest first; an unfollow takes the row out.
    public nonisolated(nonsending) func follow(_ id: Int64, name: String, imageId: Int64, at seconds: Int64) async {
        let first = await all().first?.position ?? 0
        await putAll([FollowedBandRow(bandId: id, name: name, imageId: imageId, followedAt: seconds, position: first - 1)])
    }
    public nonisolated(nonsending) func unfollow(_ id: Int64) async { await db.run("DELETE FROM following_band WHERE bandId = ?", [id]) }
    public nonisolated(nonsending) func band(_ id: Int64) async -> BandRow? { await db.list(BandRow.self, "WHERE bandId = ?", [id]).first }
    public nonisolated(nonsending) func bandsFlow() async -> AsyncStream<[BandRow]> { await db.observe(["band"]) { $0.list(BandRow.self) } }
    public nonisolated(nonsending) func putBand(_ row: BandRow) async { await db.upsert([row]) }
}

public struct PlaylistDao: Sendable {
    let db: Database
    // Every query the app draws from leaves out a deleted playlist and a removed track (v5); the sync's own are at the end.
    public nonisolated(nonsending) func all() async -> AsyncStream<[PlaylistSummary]> {
        await db.observe(["playlist", "playlist_track"]) {
            $0.query("SELECT id, name, lastAddedAt, createdAt, rank, (SELECT COUNT(*) FROM playlist_track t WHERE t.playlistId = p.id AND NOT t.removed) AS count FROM playlist p WHERE NOT p.deleted") {
                PlaylistSummary(id: $0.text(0), name: $0.text(1), count: $0.int(5), lastAddedAt: $0.int64(2), createdAt: $0.int64(3), rank: $0.optInt(4))
            }
        }
    }
    public nonisolated(nonsending) func one(_ id: String) async -> Playlist? { await db.list(Playlist.self, "WHERE id = ? AND NOT deleted", [id]).first }
    public nonisolated(nonsending) func playlists() async -> [Playlist] { await db.list(Playlist.self, "WHERE NOT deleted") }
    public nonisolated(nonsending) func put(_ p: Playlist) async { await db.upsert([p]) }
    public nonisolated(nonsending) func putAll(_ p: [Playlist]) async { await db.upsert(p) }
    public nonisolated(nonsending) func delete(_ id: String, _ at: Int64) async { await db.run("UPDATE playlist SET deleted = 1, rank = NULL, updatedAt = ? WHERE id = ?", [at, id]) }
    public nonisolated(nonsending) func tracks(_ id: String) async -> AsyncStream<[PlaylistTrack]> { await db.observe(["playlist_track"]) { $0.list(PlaylistTrack.self, "WHERE playlistId = ? AND NOT removed ORDER BY position, addedAt, trackId", [id]) } }
    public nonisolated(nonsending) func trackList(_ id: String) async -> [PlaylistTrack] { await db.list(PlaylistTrack.self, "WHERE playlistId = ? AND NOT removed ORDER BY position, addedAt, trackId", [id]) }
    public nonisolated(nonsending) func allTracks() async -> [PlaylistTrack] { await db.list(PlaylistTrack.self, "WHERE NOT removed ORDER BY playlistId, position, addedAt, trackId") }
    public nonisolated(nonsending) func putTracks(_ t: [PlaylistTrack]) async { await db.upsert(t) }
    public nonisolated(nonsending) func removeTracks(_ id: String, _ trackIds: [Int64], _ at: Int64) async {
        for i in stride(from: 0, to: trackIds.count, by: 500) {
            let part = Array(trackIds[i..<min(i + 500, trackIds.count)])
            await db.run("UPDATE playlist_track SET removed = 1, changedAt = ? WHERE playlistId = ? AND trackId IN (\(Array(repeating: "?", count: part.count).joined(separator: ","))) AND NOT removed", [at, id] + part)
        }
    }
    public nonisolated(nonsending) func clearTracks(_ id: String) async { await db.run("DELETE FROM playlist_track WHERE playlistId = ?", [id]) }
    public nonisolated(nonsending) func holding(_ trackIds: [Int64]) async -> AsyncStream<[Holding]> {
        await db.observe(["playlist_track"]) { d in
            d.chunked(trackIds, { "SELECT playlistId, COUNT(*) AS n FROM playlist_track WHERE trackId IN (\($0)) AND NOT removed GROUP BY playlistId" }) { Holding(playlistId: $0.text(0), n: $0.int(1)) }
        }
    }

    // 006: the sync's reads, marks included.
    public nonisolated(nonsending) func raw(_ id: String) async -> Playlist? { await db.list(Playlist.self, "WHERE id = ?", [id]).first }
    public nonisolated(nonsending) func ids() async -> [String] { await db.texts("SELECT id FROM playlist") }
    public nonisolated(nonsending) func changed(_ after: Int64) async -> [Playlist] { await db.list(Playlist.self, "WHERE updatedAt > ?", [after]) }
    public nonisolated(nonsending) func rawTrack(_ id: String, _ trackId: Int64) async -> PlaylistTrack? { await db.list(PlaylistTrack.self, "WHERE playlistId = ? AND trackId = ?", [id, trackId]).first }
    public nonisolated(nonsending) func changedTracks(_ after: Int64) async -> [PlaylistTrack] { await db.list(PlaylistTrack.self, "WHERE changedAt > ?", [after]) }
}

public struct RecDao: Sendable {
    let db: Database
    public nonisolated(nonsending) func all() async -> AsyncStream<[RecRow]> { await db.observe(["rec"]) { $0.list(RecRow.self, "ORDER BY rank") } }
    public nonisolated(nonsending) func list() async -> [RecRow] { await db.list(RecRow.self, "ORDER BY rank") }
    public nonisolated(nonsending) func clear() async { await db.run("DELETE FROM rec WHERE 1") }
    public nonisolated(nonsending) func putAll(_ rows: [RecRow]) async { await db.upsert(rows) }
    public nonisolated(nonsending) func replace(_ rows: [RecRow]) async { await db.transaction { d in await d.recs.clear(); await d.recs.putAll(rows) } }
}

public struct NegativeDao: Sendable {
    let db: Database
    public nonisolated(nonsending) func items() async -> AsyncStream<[String]> { await db.observe(["negative"]) { $0.texts("SELECT id FROM negative WHERE kind = 'item' AND mine") } }
    public nonisolated(nonsending) func count() async -> AsyncStream<Int> { await db.observe(["negative"]) { $0.count("SELECT COUNT(*) FROM negative WHERE mine") } }
    public nonisolated(nonsending) func held(_ kind: String) async -> Int { await db.count("SELECT COUNT(*) FROM negative WHERE mine AND kind = ?", [kind]) }
    public nonisolated(nonsending) func waiting() async -> Int { await db.count("SELECT COUNT(*) FROM negative WHERE mine != seen") }
    public nonisolated(nonsending) func all() async -> [Negative] { await db.list(Negative.self) }
    public nonisolated(nonsending) func one(_ kind: String, _ id: String) async -> Negative? { await db.list(Negative.self, "WHERE kind = ? AND id = ?", [kind, id]).first }
    public nonisolated(nonsending) func put(_ rows: [Negative]) async { await db.upsert(rows) }
    public nonisolated(nonsending) func restore(_ kind: String, _ id: String) async { await db.run("UPDATE negative SET mine = 0 WHERE kind = ? AND id = ?", [kind, id]) }
    public nonisolated(nonsending) func clear() async { await db.run("UPDATE negative SET mine = 0") }
    public nonisolated(nonsending) func deleteAll() async { await db.run("DELETE FROM negative WHERE 1") }
    public nonisolated(nonsending) func drop(_ kind: String, _ id: String) async { await db.run("DELETE FROM negative WHERE kind = ? AND id = ?", [kind, id]) }
}

public struct LikeLinkDao: Sendable {
    let db: Database
    public nonisolated(nonsending) func listed() async -> AsyncStream<[LikeLink]> { await db.observe(["like_link"]) { $0.list(LikeLink.self, "WHERE title != '' ORDER BY at DESC, id") } }
    public nonisolated(nonsending) func one(_ id: String) async -> LikeLink? { await db.list(LikeLink.self, "WHERE id = ?", [id]).first }
    /// The record of the same seed: an artist or a label by its own id, a release by what it is asked by.
    public nonisolated(nonsending) func same(_ band: Int64, _ seeds: String) async -> LikeLink? { await db.list(LikeLink.self, "WHERE bandId = ? AND (? > 0 OR seeds = ?) LIMIT 1", [band, band, seeds]).first }
    public nonisolated(nonsending) func put(_ row: LikeLink) async { await db.upsert([row]) }
    public nonisolated(nonsending) func trim(_ keep: Int) async { await db.run("DELETE FROM like_link WHERE id NOT IN (SELECT id FROM like_link ORDER BY at DESC, id LIMIT ?)", [keep]) }
}

public struct ScenePlayDao: Sendable {
    let db: Database
    public nonisolated(nonsending) func all() async -> AsyncStream<[ScenePlay]> { await db.observe(["scene_play"]) { $0.list(ScenePlay.self, "ORDER BY plays DESC, lastAt DESC") } }
    public nonisolated(nonsending) func count(_ id: Int64, _ at: Int64) async { await db.run("INSERT INTO scene_play (sceneId, plays, lastAt) VALUES (?, 1, ?) ON CONFLICT (sceneId) DO UPDATE SET plays = plays + 1, lastAt = ?", [id, at, at]) }
}

public struct PacingDao: Sendable {
    let db: Database
    public nonisolated(nonsending) func get() async -> PacingRow? { await db.list(PacingRow.self, "WHERE id = 0").first }
    public nonisolated(nonsending) func flow() async -> AsyncStream<PacingRow?> { await db.observe(["pacing"]) { $0.list(PacingRow.self, "WHERE id = 0").first } }
    public nonisolated(nonsending) func put(_ row: PacingRow) async { await db.upsert([row]) }
}
