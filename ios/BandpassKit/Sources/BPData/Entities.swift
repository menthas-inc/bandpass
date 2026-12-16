import BPModel

/// A row of a table, by position in `columns`: the one place a column order is written down.
protocol Stored: Sendable {
    static var table: String { get }
    static var columns: String { get }
    init(row r: Row)
    var values: [any SQLBindable] { get }
}

extension Stored {
    static var select: String { "SELECT \(columns) FROM \(table)" }
    static var upsert: String { "INSERT OR REPLACE INTO \(table) (\(columns)) VALUES (\(Array(repeating: "?", count: columns.split(separator: ",").count).joined(separator: ",")))" }
}

extension FeedItem: Stored {
    static let table = "feed_item"
    static let columns = "`key`,type,itemId,bandId,albumId,title,artist,artId,featuredTrackId,price,currency,purchasable,preorder,supporters,streamableTracks,newestStoryDate,kinds,fans,thumbs,enriched,attempts,storyFans"
    init(row r: Row) {
        self.init(key: r.text(0), type: r.text(1), itemId: r.int64(2), bandId: r.int64(3), albumId: r.int64(4), title: r.text(5), artist: r.text(6), artId: r.int64(7), featuredTrackId: r.int64(8),
                  price: r.double(9), currency: r.text(10), purchasable: r.bool(11), preorder: r.bool(12), supporters: r.int(13), streamableTracks: r.int(14), newestStoryDate: r.int64(15),
                  kinds: r.text(16), fans: r.text(17), thumbs: r.text(18), enriched: r.bool(19), attempts: r.int(20), storyFans: r.text(21))
    }
    var values: [any SQLBindable] { [key, type, itemId, bandId, albumId, title, artist, artId, featuredTrackId, price, currency, purchasable, preorder, supporters, streamableTracks, newestStoryDate, kinds, fans, thumbs, enriched, attempts, storyFans] }
}

extension Fan: Stored {
    static let table = "fan"
    static let columns = "fanId,name,imageId"
    init(row r: Row) { self.init(fanId: r.int64(0), name: r.text(1), imageId: r.int64(2)) }
    var values: [any SQLBindable] { [fanId, name, imageId] }
}

extension CollectionRow: Stored {
    static let table = "collection"
    static let columns = "list,`key`,type,itemId,bandId,albumId,artId,featuredTrackId,title,artist,supporters,purchasable,preorder,trackCount,price,currency,added,position,fetchedAt,kind,hidden"
    init(row r: Row) {
        self.init(list: r.text(0), key: r.text(1), type: r.text(2), itemId: r.int64(3), bandId: r.int64(4), albumId: r.int64(5), artId: r.int64(6), featuredTrackId: r.int64(7), title: r.text(8), artist: r.text(9),
                  supporters: r.int(10), purchasable: r.bool(11), preorder: r.bool(12), trackCount: r.int(13), price: r.double(14), currency: r.text(15), added: r.int64(16), position: r.int64(17), fetchedAt: r.int64(18),
                  kind: r.text(19), hidden: r.bool(20))
    }
    var values: [any SQLBindable] { [list, key, type, itemId, bandId, albumId, artId, featuredTrackId, title, artist, supporters, purchasable, preorder, trackCount, price, currency, added, position, fetchedAt, kind, hidden] }
}

extension CollectionRead: Stored {
    static let table = "collection_read"
    static let columns = "list,complete,readAt,wholeAt,cursor,wholeStart,done"
    init(row r: Row) { self.init(list: r.text(0), complete: r.bool(1), readAt: r.int64(2), wholeAt: r.int64(3), cursor: r.optText(4), wholeStart: r.int64(5), done: r.int(6)) }
    var values: [any SQLBindable] { [list, complete, readAt, wholeAt, cursor, wholeStart, done] }
}

extension FollowedBandRow: Stored {
    static let table = "following_band"
    static let columns = "bandId,name,imageId,followedAt,position"
    init(row r: Row) { self.init(bandId: r.int64(0), name: r.text(1), imageId: r.int64(2), followedAt: r.int64(3), position: r.int(4)) }
    var values: [any SQLBindable] { [bandId, name, imageId, followedAt, position] }
}

extension BandRow: Stored {
    static let table = "band"
    static let columns = "bandId,projection,fetchedAt"
    init(row r: Row) { self.init(bandId: r.int64(0), projection: r.text(1), fetchedAt: r.int64(2)) }
    var values: [any SQLBindable] { [bandId, projection, fetchedAt] }
}

extension Playlist: Stored {
    static let table = "playlist"
    static let columns = "id,name,createdAt,updatedAt,lastAddedAt,rank,deleted"
    init(row r: Row) { self.init(id: r.text(0), name: r.text(1), createdAt: r.int64(2), updatedAt: r.int64(3), lastAddedAt: r.int64(4), rank: r.optInt(5), deleted: r.bool(6)) }
    var values: [any SQLBindable] { [id, name, createdAt, updatedAt, lastAddedAt, rank, deleted] }
}

extension PlaylistTrack: Stored {
    static let table = "playlist_track"
    static let columns = "playlistId,trackId,bandId,type,tralbumId,title,artist,album,artId,position,addedAt,removed,changedAt"
    init(row r: Row) {
        self.init(playlistId: r.text(0), trackId: r.int64(1), bandId: r.int64(2), type: r.text(3), tralbumId: r.int64(4), title: r.text(5), artist: r.text(6), album: r.text(7), artId: r.int64(8),
                  position: r.int(9), addedAt: r.int64(10), removed: r.bool(11), changedAt: r.int64(12))
    }
    var values: [any SQLBindable] { [playlistId, trackId, bandId, type, tralbumId, title, artist, album, artId, position, addedAt, removed, changedAt] }
}

extension FeedStory: Stored {
    static let table = "feed_story"
    static let columns = "storyKey,itemKey,date"
    init(row r: Row) { self.init(storyKey: r.text(0), itemKey: r.text(1), date: r.int64(2)) }
    var values: [any SQLBindable] { [storyKey, itemKey, date] }
}

extension FeedRun: Stored {
    static let table = "feed_run"
    static let columns = "id,newest,oldest"
    init(row r: Row) { self.init(id: r.int64(0), newest: r.int64(1), oldest: r.int64(2)) }
    var values: [any SQLBindable] { [id, newest, oldest] }
}

extension ReleaseRow: Stored {
    static let table = "release"
    static let columns = "`key`,projection,fetchedAt"
    init(row r: Row) { self.init(key: r.text(0), projection: r.text(1), fetchedAt: r.int64(2)) }
    var values: [any SQLBindable] { [key, projection, fetchedAt] }
}

extension BuyersRow: Stored {
    static let table = "buyers"
    static let columns = "`key`,fanIds,complete,fetchedAt"
    init(row r: Row) { self.init(key: r.text(0), fanIds: r.text(1), complete: r.bool(2), fetchedAt: r.int64(3)) }
    var values: [any SQLBindable] { [key, fanIds, complete, fetchedAt] }
}

extension Heard: Stored {
    static let table = "heard"
    static let columns = "`key`,at"
    init(row r: Row) { self.init(key: r.text(0), at: r.int64(1)) }
    var values: [any SQLBindable] { [key, at] }
}

extension Listen: Stored {
    static let table = "listen"
    static let columns = "`key`,at,seconds,outcome,origin,album,duration,how"
    init(row r: Row) { self.init(key: r.text(0), at: r.int64(1), seconds: r.int(2), outcome: r.text(3), origin: r.optText(4), album: r.optText(5), duration: r.optInt(6), how: r.optText(7)) }
    var values: [any SQLBindable] { [key, at, seconds, outcome, origin, album, duration, how] }
}

extension QueuedAction: Stored {
    static let table = "action_queue"
    static let columns = "`key`,kind,at"
    init(row r: Row) { self.init(key: r.text(0), kind: r.text(1), at: r.int64(2)) }
    var values: [any SQLBindable] { [key, kind, at] }
}

extension QueuedMisfit: Stored {
    static let table = "misfit_queue"
    static let columns = "scene,name,`key`,track,at,reason"
    init(row r: Row) { self.init(scene: r.int64(0), name: r.text(1), key: r.text(2), track: r.int64(3), at: r.int64(4), reason: r.optText(5)) }
    var values: [any SQLBindable] { [scene, name, key, track, at, reason] }
}

extension Plays: Stored {
    static let table = "plays"
    static let columns = "trackId,count"
    init(row r: Row) { self.init(trackId: r.int64(0), count: r.int(1)) }
    var values: [any SQLBindable] { [trackId, count] }
}

extension QueueRow: Stored {
    static let table = "queue"
    static let columns = "id,state"
    init(row r: Row) { self.init(id: r.int(0), state: r.text(1)) }
    var values: [any SQLBindable] { [id, state] }
}

extension Mine: Stored {
    static let table = "mine"
    static let columns = "`key`,owned,bandId"
    init(row r: Row) { self.init(key: r.text(0), owned: r.bool(1), bandId: r.int64(2)) }
    var values: [any SQLBindable] { [key, owned, bandId] }
}

extension RecRow: Stored {
    static let table = "rec"
    static let columns = "rank,albumId,bandId,title,artist,artId,trackId,reason,isNew"
    init(row r: Row) { self.init(rank: r.int(0), albumId: r.int64(1), bandId: r.int64(2), title: r.text(3), artist: r.text(4), artId: r.int64(5), trackId: r.int64(6), reason: r.text(7), isNew: r.bool(8)) }
    var values: [any SQLBindable] { [rank, albumId, bandId, title, artist, artId, trackId, reason, isNew] }
}

extension Negative: Stored {
    static let table = "negative"
    static let columns = "kind,id,mine,seen"
    init(row r: Row) { self.init(kind: r.text(0), id: r.text(1), mine: r.bool(2), seen: r.bool(3)) }
    var values: [any SQLBindable] { [kind, id, mine, seen] }
}

extension LikeLink: Stored {
    static let table = "like_link"
    static let columns = "id,seeds,kind,bandId,title,artist,at"
    init(row r: Row) { self.init(id: r.text(0), seeds: r.text(1), kind: r.text(2), bandId: r.int64(3), title: r.text(4), artist: r.text(5), at: r.int64(6)) }
    var values: [any SQLBindable] { [id, seeds, kind, bandId, title, artist, at] }
}

extension ScenePlay: Stored {
    static let table = "scene_play"
    static let columns = "sceneId,plays,lastAt"
    init(row r: Row) { self.init(sceneId: r.int64(0), plays: r.int(1), lastAt: r.int64(2)) }
    var values: [any SQLBindable] { [sceneId, plays, lastAt] }
}

extension PacingRow: Stored {
    static let table = "pacing"
    static let columns = "id,hourKey,hourCount,dayKey,dayCount,pausedUntil,limited"
    init(row r: Row) { self.init(id: r.int(0), hourKey: r.int64(1), hourCount: r.int(2), dayKey: r.int64(3), dayCount: r.int(4), pausedUntil: r.int64(5), limited: r.bool(6)) }
    var values: [any SQLBindable] { [id, hourKey, hourCount, dayKey, dayCount, pausedUntil, limited] }
}
