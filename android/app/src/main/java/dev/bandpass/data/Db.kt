package dev.bandpass.data

import android.content.Context
import androidx.room.AutoMigration
import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

// impl-spec, Data and sync. Never stored: cookies, crumbs, stream URLs, the password (SchemaTest).

/** One entry per item, the desktop's rule: the same release in several stories is one row. */
@Entity(tableName = "feed_item", indices = [Index("newestStoryDate")])
data class FeedItem(
    @PrimaryKey val key: String,
    val type: String, val itemId: Long, val bandId: Long, val albumId: Long,
    val title: String, val artist: String, val artId: Long, val featuredTrackId: Long,
    val price: Double, val currency: String, val purchasable: Boolean, val preorder: Boolean,
    val supporters: Int, val streamableTracks: Int,
    val newestStoryDate: Long,
    /** Story kinds seen for this item, comma-separated (nr, np, fp). */
    val kinds: String,
    /** Fan ids of the buyers shown on its stories, newest first, comma-separated. */
    val fans: String,
    /** Photo id per shown buyer, "fanId:imageId" comma-separated, at most six. */
    val thumbs: String,
    /** Whether the release and buyers calls for this item are done (or given up after three tries). */
    val enriched: Boolean = false,
    val attempts: Int = 0,
    /** v2: fan ids of the stories' own buyers (Who bought), unlike [fans], which also holds the shown supporters. */
    @ColumnInfo(defaultValue = "") val storyFans: String = "",
)

/** v2: a fan's name and photo, from the feed's `fan_info`, for Who bought. Public profile data, never logged. */
@Entity(tableName = "fan")
data class Fan(@PrimaryKey val fanId: Long, val name: String, val imageId: Long)

/** v2: one owned or wished item (feature spec item 10), in Bandcamp's own order by [position], newest at 0. */
@Entity(tableName = "collection", primaryKeys = ["list", "key"], indices = [Index("list", "position")])
data class CollectionRow(
    val list: String, override val key: String, override val type: String, val itemId: Long, val bandId: Long, override val albumId: Long, val artId: Long,
    val featuredTrackId: Long, val title: String, val artist: String, override val supporters: Int, override val purchasable: Boolean, val preorder: Boolean,
    val trackCount: Int, val price: Double, val currency: String, val added: Long, val position: Long, val fetchedAt: Long,
    /** v4: Album, Track, Subscription, Package; empty until the list is read again. */
    @ColumnInfo(defaultValue = "") val kind: String = "",
    /** v10: private or hidden on the fan's page (the person, 2026-12-05); false until the list is read again. */
    @ColumnInfo(defaultValue = "0") override val hidden: Boolean = false,
) : dev.bandpass.feed.Rankable

/** v2: how far a list has been read: [complete] once a first read reached the end; a Stop leaves it false. v9: [wholeAt], when a read last took the whole list. */
@Entity(tableName = "collection_read")
data class CollectionRead(
    @PrimaryKey val list: String, val complete: Boolean, val readAt: Long, @androidx.room.ColumnInfo(defaultValue = "0") val wholeAt: Long = 0,
    /** v12: a whole read cut short goes on from here: the next page's cursor, when it started, and how many it had read. */
    val cursor: String? = null, @androidx.room.ColumnInfo(defaultValue = "0") val wholeStart: Long = 0, @androidx.room.ColumnInfo(defaultValue = "0") val done: Int = 0,
)

/** v2: a band or label the person follows, in follow order by [position], newest follow at 0. */
@Entity(tableName = "following_band")
data class FollowedBandRow(@PrimaryKey val bandId: Long, val name: String, val imageId: Long, val followedAt: Long, val position: Int)

/** v2: a band's or label's page as `Bands` projects it, as JSON, with when it was read. */
@Entity(tableName = "band")
data class BandRow(@PrimaryKey val bandId: Long, val projection: String, val fetchedAt: Long)

/** v3: a playlist of Bandpass's own (feature spec item 15). [rank] is set on the three the person pinned by dragging (AC-28). */
@Entity(tableName = "playlist")
data class Playlist(
    // A UUID and [updatedAt], so a later sync with the extension can match and merge (the person, 2026-11-02).
    @PrimaryKey val id: String, val name: String, val createdAt: Long, val updatedAt: Long, val lastAddedAt: Long, val rank: Int? = null,
    /** v5 (006 AC-27): a deleted playlist is kept as a mark, so the sync can tell the other devices. No query but the sync's reads it. */
    @ColumnInfo(defaultValue = "0") val deleted: Boolean = false,
)

/** v3: one track in a playlist, once each, with the words and art id that draw it offline. Never a URL. */
@Entity(tableName = "playlist_track", primaryKeys = ["playlistId", "trackId"], indices = [Index("trackId")])
data class PlaylistTrack(
    val playlistId: String, val trackId: Long, val bandId: Long, val type: String, val tralbumId: Long,
    val title: String, val artist: String, val album: String, val artId: Long, val position: Int, val addedAt: Long,
    /** v5 (006 AC-27): a track taken out is kept as a mark. [changedAt]: when the row last changed on this phone, 0 for a row as the server sent it. */
    @ColumnInfo(defaultValue = "0") val removed: Boolean = false, @ColumnInfo(defaultValue = "0") val changedAt: Long = 0,
)

/** A playlist with its track count, as the lists draw it. */
data class PlaylistSummary(val id: String, val name: String, val count: Int, val lastAddedAt: Long, val createdAt: Long, val rank: Int?)

/** How many of some tracks a playlist holds: the sheet's filled state. */
data class Holding(val playlistId: String, val n: Int)

@Entity(tableName = "feed_story", indices = [Index("itemKey")])
data class FeedStory(@PrimaryKey val storyKey: String, val itemKey: String, val date: Long)

/** A contiguous run of the feed that is held; the gap between two runs is what "Load" fills. */
@Entity(tableName = "feed_run")
data class FeedRun(@PrimaryKey(autoGenerate = true) val id: Long = 0, val newest: Long, val oldest: Long)

/** A release's projection (no URL), as JSON, with when it was read. */
@Entity(tableName = "release")
data class ReleaseRow(@PrimaryKey val key: String, val projection: String, val fetchedAt: Long)

@Entity(tableName = "buyers")
data class BuyersRow(@PrimaryKey val key: String, val fanIds: String, val complete: Boolean, val fetchedAt: Long)

/** History: a heard album and the words the phone holds for it; null where nothing here names it. */
data class HistoryRow(val key: String, val at: Long, val title: String?, val artist: String?, val artId: Long?, val bandId: Long?)

@Entity(tableName = "heard")
data class Heard(@PrimaryKey val key: String, val at: Long)

/** v5 (006 AC-30): one play that crossed the heard mark, written when it ends. Sent to the server, never fetched. Ids and numbers only. */
@Entity(tableName = "listen", primaryKeys = ["key", "at"])
data class Listen(
    val key: String, val at: Long, val seconds: Int, val outcome: String,
    /** v6 (021): the list the play was started from, as its short code; null for every other play. */
    val origin: String? = null,
    /** v7 (the shared play contract): the album as `a{id}`, and the track's length in whole seconds; null when not known, and on every play logged before v7. */
    val album: String? = null, val duration: Int? = null,
    /** v15 (036 AC-12): how the track was chosen, one of five words; null for a track chosen by hand and every play before v15. */
    val how: String? = null,
)

/** v7: a wishlist add made here, kept until the server's action log took it. Ids and a time only. */
@Entity(tableName = "action_queue", primaryKeys = ["key", "kind", "at"])
data class QueuedAction(val key: String, val kind: String, val at: Long)

/** v14 (034 AC-7): a track that does not belong in the radio it played from, kept until the server took it. [name]: the radio's, as it was; [reason]: the person's words, if any. */
@Entity(tableName = "misfit_queue", primaryKeys = ["scene", "key", "track", "at"])
data class QueuedMisfit(val scene: Long, val name: String, val key: String, val track: Long, val at: Long, val reason: String? = null)

@Entity(tableName = "plays")
data class Plays(@PrimaryKey val trackId: Long, val count: Int)

/** The queue as JSON of track refs (ids only), its index and position. One row. */
@Entity(tableName = "queue")
data class QueueRow(@PrimaryKey val id: Int = 0, val state: String)

/** The person's own collection keys from the summary: owned or wished. Replaced whole on each summary read. */
@Entity(tableName = "mine")
data class Mine(
    @PrimaryKey val key: String, val owned: Boolean,
    /** v6 (021): the item's band, from the summary, for New to me; 0 when the summary gave none, and until the next refresh. */
    @ColumnInfo(defaultValue = "0") val bandId: Long = 0,
)

/**
 * v6 (021): one album of a list of recommendations with the words that draw it, in the list's order by [rank]. The server's
 * nightly list is kept here as last fetched; 0 and "" stand for what the list did not hold. Never a URL.
 * 025 AC-18: a row with no album is a track sold on its own, and its [trackId] is the item itself.
 */
@Entity(tableName = "rec")
data class RecRow(
    @PrimaryKey val rank: Int, val albumId: Long, val bandId: Long, val title: String, val artist: String,
    val artId: Long, val trackId: Long, val reason: String, val isNew: Boolean,
) {
    val type get() = if (albumId > 0) "a" else "t"
    val itemId get() = if (albumId > 0) albumId else trackId
    val key get() = "$type$itemId"
    /** A row needs its title, its band and its lead track (021 feature spec item 4). */
    val drawable get() = title.isNotEmpty() && bandId > 0 && trackId > 0
}

/**
 * v6 (021): Not for me, the set and what the server has seen of it in one table, so they are lost together. [mine]: the
 * entry is in this phone's set. [seen]: the server's set held it at its last answer. A removal is a row with seen and not
 * mine, which only a restore or a Clear makes. [kind]: item or fan; fans are kept and synced, never drawn.
 */
@Entity(tableName = "negative", primaryKeys = ["kind", "id"])
data class Negative(val kind: String, val id: String, val mine: Boolean, val seen: Boolean)

/**
 * v8 (027): one of the last twenty Like this requests made on this phone: what was asked by, and the words that name it.
 * Never a result: a list is asked for again each time. [seeds]: the item keys asked by, comma-separated. [kind]: `b` for an
 * artist or a label, whose own id is [bandId] (0 for a release); for a release, what the server said it answered for, `a`
 * an album or `t` a track, and empty until it said. [title] is empty until an answer named the seed; such a record is an
 * address and is not listed.
 */
@Entity(tableName = "like_link")
data class LikeLink(@PrimaryKey val id: String, val seeds: String, val kind: String, val bandId: Long, val title: String, val artist: String, val at: Long)

/** Spec 034 AC-1: how often a radio was started on this phone, and when last. It stays on the phone. */
@Entity(tableName = "scene_play")
data class ScenePlay(@PrimaryKey val sceneId: Long, val plays: Int, val lastAt: Long)

@Entity(tableName = "pacing")
data class PacingRow(@PrimaryKey val id: Int = 0, val hourKey: Long, val hourCount: Int, val dayKey: Long, val dayCount: Int, val pausedUntil: Long,
    @ColumnInfo(defaultValue = "0") val limited: Boolean = false)

@Dao
interface FeedDao {
    @Query("SELECT * FROM feed_item ORDER BY newestStoryDate DESC") fun all(): Flow<List<FeedItem>>
    @Query("SELECT * FROM feed_item WHERE `key` IN (:keys)") suspend fun items(keys: List<String>): List<FeedItem>
    @Query("SELECT * FROM feed_item WHERE NOT enriched ORDER BY newestStoryDate DESC LIMIT :n") suspend fun unenriched(n: Int): List<FeedItem>
    @Upsert suspend fun upsert(items: List<FeedItem>)
    @Query("UPDATE feed_item SET enriched = 1 WHERE `key` = :key") suspend fun markEnriched(key: String)
    @Query("UPDATE feed_item SET attempts = attempts + 1, enriched = (attempts + 1 >= :most) WHERE `key` = :key") suspend fun failedEnrich(key: String, most: Int)
    @Query("SELECT storyKey FROM feed_story WHERE storyKey IN (:keys)") suspend fun heldStories(keys: List<String>): List<String>
    @Insert(onConflict = OnConflictStrategy.IGNORE) suspend fun addStories(stories: List<FeedStory>)
    @Query("SELECT COUNT(*) FROM feed_item") suspend fun count(): Int
    @Query("DELETE FROM feed_item WHERE `key` IN (SELECT `key` FROM feed_item ORDER BY newestStoryDate ASC LIMIT :n)") suspend fun dropOldest(n: Int)
    @Query("DELETE FROM feed_story WHERE itemKey NOT IN (SELECT `key` FROM feed_item)") suspend fun dropOrphanStories()
    @Query("SELECT * FROM feed_run ORDER BY newest DESC") suspend fun runs(): List<FeedRun>
    @Query("SELECT * FROM feed_run ORDER BY newest DESC") fun runsFlow(): Flow<List<FeedRun>>
    @Upsert suspend fun upsertRun(run: FeedRun): Long
    @Query("DELETE FROM feed_run WHERE id = :id") suspend fun deleteRun(id: Long)
    @Upsert suspend fun putFans(fans: List<Fan>)
    @Query("SELECT * FROM fan WHERE fanId IN (:ids)") suspend fun fans(ids: List<Long>): List<Fan>
    @Query("SELECT * FROM fan") fun fansFlow(): Flow<List<Fan>>
    @Query("SELECT storyFans FROM feed_item WHERE storyFans != ''") suspend fun storyFanLists(): List<String>
    @Query("SELECT fanId FROM fan") suspend fun fanIds(): List<Long>
    @Query("DELETE FROM fan WHERE fanId IN (:ids)") suspend fun dropFans(ids: List<Long>)
}

@Dao
interface CacheDao {
    @Query("SELECT * FROM release WHERE `key` = :key") suspend fun release(key: String): ReleaseRow?
    @Query("SELECT * FROM release") suspend fun releases(): List<ReleaseRow>
    @Query("SELECT * FROM release WHERE `key` IN (:keys)") suspend fun releasesFor(keys: List<String>): List<ReleaseRow>
    @Upsert suspend fun putRelease(row: ReleaseRow)
    @Query("SELECT * FROM buyers WHERE `key` IN (:keys)") suspend fun buyers(keys: List<String>): List<BuyersRow>
    @Query("SELECT * FROM buyers") fun buyersFlow(): Flow<List<BuyersRow>>
    @Upsert suspend fun putBuyers(row: BuyersRow)
}

@Dao
interface PlayDao {
    @Query("SELECT `key` FROM heard") fun heardFlow(): Flow<List<String>>
    /** A key already heard keeps its first time (006: the same meaning as the extension's record, and the server's). */
    @Insert(onConflict = OnConflictStrategy.IGNORE) suspend fun heard(rows: List<Heard>)
    /** 006: what was marked on this phone since a push. */
    @Query("SELECT * FROM heard WHERE at > :after") suspend fun heardSince(after: Long): List<Heard>
    // shortcut: albums only; a track sold on its own is heard under a `t` key like any album track, so it is not counted. Upgrade if History should hold singles.
    /** Home's week line: when each album was first heard, from [after] on. */
    @Query("SELECT at FROM heard WHERE `key` LIKE 'a%' AND at >= :after") fun heardAlbumTimes(after: Long): Flow<List<Long>>
    @Query("SELECT COUNT(*) FROM heard WHERE `key` LIKE 'a%'") fun heardAlbumCount(): Flow<Int>
    /** History: every heard album, newest first, named by the feed, the collection or For you, whichever holds it. */
    @Query("""SELECT h.`key`, h.at, COALESCE(f.title, c.title, r.title) AS title, COALESCE(f.artist, c.artist, r.artist) AS artist,
        COALESCE(f.artId, c.artId, r.artId) AS artId, COALESCE(f.bandId, c.bandId, r.bandId) AS bandId
        FROM heard h
        LEFT JOIN feed_item f ON f.`key` = h.`key`
        LEFT JOIN (SELECT `key`, title, artist, artId, bandId FROM collection GROUP BY `key`) c ON c.`key` = h.`key`
        LEFT JOIN rec r ON r.albumId > 0 AND 'a' || r.albumId = h.`key`
        WHERE h.`key` LIKE 'a%' ORDER BY h.at DESC""") fun history(): Flow<List<HistoryRow>>
    @Query("SELECT * FROM plays WHERE trackId = :trackId") suspend fun plays(trackId: Long): Plays?
    @Query("SELECT * FROM plays WHERE trackId IN (:ids)") fun playsFor(ids: List<Long>): Flow<List<Plays>>
    @Upsert suspend fun putPlays(row: Plays)
    @Insert(onConflict = OnConflictStrategy.IGNORE) suspend fun listen(row: Listen)
    /** The log is for the server, which is sent the last day's: ninety days is kept here and no more. */
    @Query("DELETE FROM listen WHERE at < :before") suspend fun dropListens(before: Long)
    @Query("SELECT * FROM listen WHERE at > :after ORDER BY at") suspend fun listensSince(after: Long): List<Listen>
    @Insert(onConflict = OnConflictStrategy.IGNORE) suspend fun queueAction(row: QueuedAction)
    @Query("SELECT * FROM action_queue ORDER BY at") suspend fun actions(): List<QueuedAction>
    @androidx.room.Delete suspend fun dropActions(rows: List<QueuedAction>)
    @Insert(onConflict = OnConflictStrategy.IGNORE) suspend fun queueMisfit(row: QueuedMisfit)
    @Query("SELECT * FROM misfit_queue ORDER BY at") suspend fun misfits(): List<QueuedMisfit>
    @androidx.room.Delete suspend fun dropMisfits(rows: List<QueuedMisfit>)
    @Query("SELECT * FROM queue WHERE id = 0") suspend fun queue(): QueueRow?
    @Upsert suspend fun putQueue(row: QueueRow)
}

@Dao
interface MineDao {
    @Query("SELECT * FROM mine") fun flow(): Flow<List<Mine>>
    @Query("SELECT * FROM mine WHERE `key` = :key") fun one(key: String): Flow<Mine?>
    @Query("SELECT COUNT(*) FROM mine WHERE owned = :owned") suspend fun count(owned: Boolean): Int
    @Upsert suspend fun put(row: Mine)
    @Query("DELETE FROM mine WHERE `key` = :key") suspend fun remove(key: String)
    @Query("DELETE FROM mine") suspend fun clear()
    @Upsert suspend fun putAll(rows: List<Mine>)
    @androidx.room.Transaction suspend fun replace(rows: List<Mine>) { clear(); putAll(rows) }
}

@Dao
interface CollectionDao {
    @Query("SELECT * FROM collection WHERE list = :list ORDER BY position") suspend fun list(list: String): List<CollectionRow>
    @Query("SELECT * FROM collection WHERE list = :list ORDER BY position") fun flow(list: String): Flow<List<CollectionRow>>
    @Query("SELECT * FROM collection WHERE list = :list AND `key` = :key") suspend fun one(list: String, key: String): CollectionRow?
    @Query("SELECT COUNT(*) FROM collection WHERE list = :list AND added = :at") suspend fun boughtAt(list: String, at: Long): Int
    @Query("SELECT `key` FROM collection WHERE list = :list") suspend fun keys(list: String): List<String>
    @Query("SELECT MIN(position) FROM collection WHERE list = :list") suspend fun minPosition(list: String): Long?
    @Upsert suspend fun upsert(rows: List<CollectionRow>)
    @Query("DELETE FROM collection WHERE list = :list AND fetchedAt < :before") suspend fun dropOlder(list: String, before: Long)
    @Query("DELETE FROM collection WHERE list = :list AND `key` = :key") suspend fun remove(list: String, key: String)
    @Query("SELECT * FROM collection_read WHERE list = :list") suspend fun read(list: String): CollectionRead?
    @Query("SELECT * FROM collection_read WHERE list = :list") fun readFlow(list: String): Flow<CollectionRead?>
    @Upsert suspend fun putRead(row: CollectionRead)
    /** Spec 030: other fans' lists downloaded before [before] (a list never downloaded whole, by its last read); the person's own lists are never named so. */
    @Query("DELETE FROM collection WHERE list LIKE 'fan:%' AND list IN (SELECT list FROM collection_read WHERE list LIKE 'fan:%' AND CASE WHEN wholeAt > 0 THEN wholeAt ELSE readAt END < :before)") suspend fun dropFans(before: Long)
    @Query("DELETE FROM collection_read WHERE list LIKE 'fan:%' AND CASE WHEN wholeAt > 0 THEN wholeAt ELSE readAt END < :before") suspend fun dropFanReads(before: Long)
    /**
     * Home's week line: wished since [afterS] by Bandcamp's own date, for what is still wished; and, once the list was read,
     * what is wished and not in it yet, since that was wished after the read.
     */
    // shortcut: a wish made before this week but after an older read counts as this week's; opening Wishlist reads it and fixes it.
    @Query("""SELECT (SELECT COUNT(*) FROM collection c JOIN mine m ON m.`key` = c.`key` AND m.owned = 0 WHERE c.list = 'wishlist' AND c.added >= :afterS)
        + (CASE WHEN EXISTS (SELECT 1 FROM collection_read WHERE list = 'wishlist' AND readAt > 0)
            THEN (SELECT COUNT(*) FROM mine WHERE owned = 0 AND `key` NOT IN (SELECT `key` FROM collection WHERE list = 'wishlist')) ELSE 0 END)""")
    fun heartedSince(afterS: Long): Flow<Int>
    /** Bought since [afterS] by Bandcamp's own date, as of the last read of Owned. Hidden and private items are never in the list, so the summary adds nothing. */
    @Query("SELECT COUNT(*) FROM collection c JOIN mine m ON m.`key` = c.`key` AND m.owned = 1 WHERE c.list = 'owned' AND c.added >= :afterS")
    fun boughtSince(afterS: Long): Flow<Int>
}

@Dao
interface FollowingDao {
    @Query("SELECT * FROM following_band ORDER BY position") suspend fun all(): List<FollowedBandRow>
    @Query("SELECT * FROM following_band ORDER BY position") fun flow(): Flow<List<FollowedBandRow>>
    @Query("DELETE FROM following_band") suspend fun clear()
    @Upsert suspend fun putAll(rows: List<FollowedBandRow>)
    @androidx.room.Transaction suspend fun replace(rows: List<FollowedBandRow>) { clear(); putAll(rows) }
    @Query("SELECT * FROM band WHERE bandId = :id") suspend fun band(id: Long): BandRow?
    @Query("SELECT * FROM band") fun bandsFlow(): Flow<List<BandRow>>
    @Upsert suspend fun putBand(row: BandRow)
}

@Dao
interface PlaylistDao {
    // Every query the app draws from leaves out a deleted playlist and a removed track (v5); the sync's own are at the end.
    @Query("SELECT id, name, lastAddedAt, createdAt, rank, (SELECT COUNT(*) FROM playlist_track t WHERE t.playlistId = p.id AND NOT t.removed) AS count FROM playlist p WHERE NOT p.deleted")
    fun all(): Flow<List<PlaylistSummary>>
    @Query("SELECT * FROM playlist WHERE id = :id AND NOT deleted") suspend fun one(id: String): Playlist?
    @Query("SELECT * FROM playlist WHERE NOT deleted") suspend fun playlists(): List<Playlist>
    @Upsert suspend fun put(p: Playlist)
    @Upsert suspend fun putAll(p: List<Playlist>)
    @Query("UPDATE playlist SET deleted = 1, rank = NULL, updatedAt = :at WHERE id = :id") suspend fun delete(id: String, at: Long)
    @Query("SELECT * FROM playlist_track WHERE playlistId = :id AND NOT removed ORDER BY position, addedAt, trackId") fun tracks(id: String): Flow<List<PlaylistTrack>>
    @Query("SELECT * FROM playlist_track WHERE playlistId = :id AND NOT removed ORDER BY position, addedAt, trackId") suspend fun trackList(id: String): List<PlaylistTrack>
    @Query("SELECT * FROM playlist_track WHERE NOT removed ORDER BY playlistId, position, addedAt, trackId") suspend fun allTracks(): List<PlaylistTrack>
    @Upsert suspend fun putTracks(t: List<PlaylistTrack>)
    @Query("UPDATE playlist_track SET removed = 1, changedAt = :at WHERE playlistId = :id AND trackId IN (:trackIds) AND NOT removed") suspend fun removeTracks(id: String, trackIds: List<Long>, at: Long)
    @Query("DELETE FROM playlist_track WHERE playlistId = :id") suspend fun clearTracks(id: String)
    @Query("SELECT playlistId, COUNT(*) AS n FROM playlist_track WHERE trackId IN (:trackIds) AND NOT removed GROUP BY playlistId") fun holding(trackIds: List<Long>): Flow<List<Holding>>

    // 006: the sync's reads, marks included.
    @Query("SELECT * FROM playlist WHERE id = :id") suspend fun raw(id: String): Playlist?
    @Query("SELECT id FROM playlist") suspend fun ids(): List<String>
    @Query("SELECT * FROM playlist WHERE updatedAt > :after") suspend fun changed(after: Long): List<Playlist>
    @Query("SELECT * FROM playlist_track WHERE playlistId = :id AND trackId = :trackId") suspend fun rawTrack(id: String, trackId: Long): PlaylistTrack?
    @Query("SELECT * FROM playlist_track WHERE changedAt > :after") suspend fun changedTracks(after: Long): List<PlaylistTrack>
}

@Dao
interface RecDao {
    @Query("SELECT * FROM rec ORDER BY rank") fun all(): Flow<List<RecRow>>
    @Query("SELECT * FROM rec ORDER BY rank") suspend fun list(): List<RecRow>
    @Query("DELETE FROM rec") suspend fun clear()
    @Insert suspend fun putAll(rows: List<RecRow>)
    @androidx.room.Transaction suspend fun replace(rows: List<RecRow>) { clear(); putAll(rows) }
}

@Dao
interface NegativeDao {
    @Query("SELECT id FROM negative WHERE kind = 'item' AND mine") fun items(): Flow<List<String>>
    @Query("SELECT COUNT(*) FROM negative WHERE mine") fun count(): Flow<Int>
    @Query("SELECT COUNT(*) FROM negative WHERE mine AND kind = :kind") suspend fun held(kind: String): Int
    @Query("SELECT COUNT(*) FROM negative WHERE mine != seen") suspend fun waiting(): Int
    @Query("SELECT * FROM negative") suspend fun all(): List<Negative>
    @Query("SELECT * FROM negative WHERE kind = :kind AND id = :id") suspend fun one(kind: String, id: String): Negative?
    @Upsert suspend fun put(rows: List<Negative>)
    @Query("UPDATE negative SET mine = 0 WHERE kind = :kind AND id = :id") suspend fun restore(kind: String, id: String)
    @Query("UPDATE negative SET mine = 0") suspend fun clear()
    @Query("DELETE FROM negative") suspend fun deleteAll()
    @Query("DELETE FROM negative WHERE kind = :kind AND id = :id") suspend fun drop(kind: String, id: String)
}

@Dao
interface LikeLinkDao {
    @Query("SELECT * FROM like_link WHERE title != '' ORDER BY at DESC, id") fun listed(): Flow<List<LikeLink>>
    @Query("SELECT * FROM like_link WHERE id = :id") suspend fun one(id: String): LikeLink?
    /** The record of the same seed: an artist or a label by its own id, a release by what it is asked by. */
    @Query("SELECT * FROM like_link WHERE bandId = :band AND (:band > 0 OR seeds = :seeds) LIMIT 1") suspend fun same(band: Long, seeds: String): LikeLink?
    @Upsert suspend fun put(row: LikeLink)
    @Query("DELETE FROM like_link WHERE id NOT IN (SELECT id FROM like_link ORDER BY at DESC, id LIMIT :keep)") suspend fun trim(keep: Int)
}

@Dao
interface ScenePlayDao {
    @Query("SELECT * FROM scene_play ORDER BY plays DESC, lastAt DESC") fun all(): Flow<List<ScenePlay>>
    @Query("INSERT INTO scene_play (sceneId, plays, lastAt) VALUES (:id, 1, :at) ON CONFLICT (sceneId) DO UPDATE SET plays = plays + 1, lastAt = :at") suspend fun count(id: Long, at: Long)
}

@Dao
interface PacingDao {
    @Query("SELECT * FROM pacing WHERE id = 0") suspend fun get(): PacingRow?
    @Query("SELECT * FROM pacing WHERE id = 0") fun flow(): Flow<PacingRow?>
    @Upsert suspend fun put(row: PacingRow)
}

/** v4 adds a row's kind: Owned and Wishlist read whole on their next open to fill it. */
/** v10: every list is read whole again on its next open, so the private and hidden items it never kept arrive. */
class ReadAllListsAgain : androidx.room.migration.AutoMigrationSpec {
    override fun onPostMigrate(db: androidx.sqlite.db.SupportSQLiteDatabase) { db.execSQL("UPDATE collection_read SET complete = 0") }
}

class ReadListsAgain : androidx.room.migration.AutoMigrationSpec {
    override fun onPostMigrate(db: androidx.sqlite.db.SupportSQLiteDatabase) { db.execSQL("UPDATE collection_read SET complete = 0 WHERE list IN ('owned', 'wishlist')") }
}

/** exportSchema with the JSON checked in; every step from v1 an auto-migration; never destructive (impl-spec). */
@Database(
    entities = [
        FeedItem::class, FeedStory::class, FeedRun::class, ReleaseRow::class, BuyersRow::class, Heard::class, Plays::class, QueueRow::class, Mine::class, PacingRow::class,
        Fan::class, CollectionRow::class, CollectionRead::class, FollowedBandRow::class, BandRow::class,
        Playlist::class, PlaylistTrack::class, Listen::class, RecRow::class, Negative::class, QueuedAction::class, LikeLink::class, ScenePlay::class, QueuedMisfit::class,
    ],
    version = Db.VERSION,
    exportSchema = true,
    autoMigrations = [AutoMigration(from = 1, to = 2), AutoMigration(from = 2, to = 3), AutoMigration(from = 3, to = 4, spec = ReadListsAgain::class), AutoMigration(from = 4, to = 5), AutoMigration(from = 5, to = 6), AutoMigration(from = 6, to = 7), AutoMigration(from = 7, to = 8), AutoMigration(from = 8, to = 9), AutoMigration(from = 9, to = 10, spec = ReadAllListsAgain::class), AutoMigration(from = 10, to = 11), AutoMigration(from = 11, to = 12), AutoMigration(from = 12, to = 13), AutoMigration(from = 13, to = 14), AutoMigration(from = 14, to = 15)],
)
abstract class Db : RoomDatabase() {
    abstract fun feed(): FeedDao
    abstract fun cache(): CacheDao
    abstract fun play(): PlayDao
    abstract fun pacing(): PacingDao
    abstract fun mine(): MineDao
    abstract fun collection(): CollectionDao
    abstract fun following(): FollowingDao
    abstract fun playlists(): PlaylistDao
    abstract fun recs(): RecDao
    abstract fun negatives(): NegativeDao
    abstract fun likes(): LikeLinkDao
    abstract fun scenePlays(): ScenePlayDao

    companion object {
        const val VERSION = 15
        @Volatile private var instance: Db? = null
        fun get(context: Context): Db = instance ?: synchronized(this) {
            instance ?: Room.databaseBuilder(context.applicationContext, Db::class.java, "bandpass.db").build().also { instance = it }
        }
    }
}
