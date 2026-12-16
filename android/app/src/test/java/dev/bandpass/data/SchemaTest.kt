package dev.bandpass.data

import androidx.room.testing.MigrationTestHelper
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.io.File

@RunWith(RobolectricTestRunner::class)
class SchemaTest {
    private val schemas = File("schemas/${Db::class.qualifiedName}")

    /** No table can hold the session or a signed stream (AC-2): no column named for a URL, cookie, crumb or token. */
    @Test fun noColumnForASecret() {
        val files = schemas.listFiles()!!.filter { it.extension == "json" }
        assertTrue(files.isNotEmpty())
        val columns = Regex("\"columnName\"\\s*:\\s*\"([^\"]+)\"").findAll(files.joinToString { it.readText() }).map { it.groupValues[1] }.toList()
        assertTrue(columns.isNotEmpty())
        val bad = columns.filter { Regex("url|cookie|crumb|token|password", RegexOption.IGNORE_CASE).containsMatchIn(it) }
        assertEquals(emptyList<String>(), bad)
    }

    @get:Rule val helper = MigrationTestHelper(InstrumentationRegistry.getInstrumentation(), Db::class.java)

    /** Every slice installs over real data (adb install -r): v1's rows survive into the current version. */
    @Test fun v1RowsSurvive() {
        helper.createDatabase("m", 1).use {
            it.execSQL("INSERT INTO heard (`key`, at) VALUES ('a1', 5)")
            // The table v2 adds a column to: a held feed item must come through with its story fans empty (code review, slice B).
            it.execSQL("INSERT INTO feed_item (`key`, type, itemId, bandId, albumId, title, artist, artId, featuredTrackId, price, currency, purchasable, preorder, supporters, streamableTracks, newestStoryDate, kinds, fans, thumbs, enriched, attempts) VALUES ('a2', 'a', 2, 7, 2, 'T', 'A', 0, 0, 0.0, '', 1, 0, 3, 1, 100, 'fp', '5', '', 1, 0)")
        }
        helper.runMigrationsAndValidate("m", Db.VERSION, true).use { db ->
            db.query("SELECT at FROM heard WHERE `key` = 'a1'").use { c -> assertTrue(c.moveToFirst()); assertEquals(5L, c.getLong(0)) }
            db.query("SELECT fans, storyFans, supporters FROM feed_item WHERE `key` = 'a2'").use { c ->
                assertTrue(c.moveToFirst()); assertEquals("5", c.getString(0)); assertEquals("", c.getString(1)); assertEquals(3, c.getInt(2))
            }
        }
    }

    /** 006 slice D: v4's playlists come through whole with no mark on any of them, and the listen table is there (the phone's real data is at v4). */
    @Test fun v4PlaylistsSurviveWithNoMarks() {
        helper.createDatabase("p", 4).use {
            it.execSQL("INSERT INTO playlist (id, name, createdAt, updatedAt, lastAddedAt, rank) VALUES ('p1', 'Road trip', 10, 20, 30, 1)")
            it.execSQL("INSERT INTO playlist_track (playlistId, trackId, bandId, type, tralbumId, title, artist, album, artId, position, addedAt) VALUES ('p1', 5, 7, 'a', 100, 'Song', 'Artist', 'Album', 55, 0, 30)")
            it.execSQL("INSERT INTO heard (`key`, at) VALUES ('t5', 9)")
        }
        helper.runMigrationsAndValidate("p", 5, true).use { db ->
            db.query("SELECT name, updatedAt, rank, deleted FROM playlist WHERE id = 'p1'").use { c ->
                assertTrue(c.moveToFirst()); assertEquals("Road trip", c.getString(0)); assertEquals(20L, c.getLong(1)); assertEquals(1, c.getInt(2)); assertEquals(0, c.getInt(3))
            }
            db.query("SELECT title, position, removed, changedAt FROM playlist_track WHERE playlistId = 'p1' AND trackId = 5").use { c ->
                assertTrue(c.moveToFirst()); assertEquals("Song", c.getString(0)); assertEquals(0, c.getInt(1)); assertEquals(0, c.getInt(2)); assertEquals(0L, c.getLong(3))
            }
            db.query("SELECT COUNT(*) FROM listen").use { c -> assertTrue(c.moveToFirst()); assertEquals(0, c.getInt(0)) }
            db.query("SELECT COUNT(*) FROM heard").use { c -> assertTrue(c.moveToFirst()); assertEquals(1, c.getInt(0)) }
        }
    }

    /** 021: v5's rows come through whole, the list and the Not for me set start empty, and the two new columns take their defaults (the phone's real data is at v5). */
    @Test fun v5RowsSurviveIntoV6() {
        helper.createDatabase("q", 5).use {
            it.execSQL("INSERT INTO mine (`key`, owned) VALUES ('a1', 1)")
            it.execSQL("INSERT INTO listen (`key`, at, seconds, outcome) VALUES ('t5', 9, 42, 'ended')")
            it.execSQL("INSERT INTO playlist (id, name, createdAt, updatedAt, lastAddedAt, rank, deleted) VALUES ('p1', 'Road trip', 10, 20, 30, 1, 0)")
        }
        helper.runMigrationsAndValidate("q", 6, true).use { db ->
            db.query("SELECT owned, bandId FROM mine WHERE `key` = 'a1'").use { c -> assertTrue(c.moveToFirst()); assertEquals(1, c.getInt(0)); assertEquals(0L, c.getLong(1)) }
            db.query("SELECT seconds, origin FROM listen WHERE `key` = 't5'").use { c -> assertTrue(c.moveToFirst()); assertEquals(42, c.getInt(0)); assertTrue(c.isNull(1)) }
            db.query("SELECT name FROM playlist WHERE id = 'p1'").use { c -> assertTrue(c.moveToFirst()); assertEquals("Road trip", c.getString(0)) }
            db.query("SELECT COUNT(*) FROM rec").use { c -> assertTrue(c.moveToFirst()); assertEquals(0, c.getInt(0)) }
            db.query("SELECT COUNT(*) FROM negative").use { c -> assertTrue(c.moveToFirst()); assertEquals(0, c.getInt(0)) }
        }
    }

    /** The shared play contract: v6's plays come through with no album and no length, and the action queue starts empty. */
    @Test fun v6PlaysSurviveIntoV7() {
        helper.createDatabase("r", 6).use { it.execSQL("INSERT INTO listen (`key`, at, seconds, outcome, origin) VALUES ('t5', 9, 42, 'ended', 'local@1')") }
        helper.runMigrationsAndValidate("r", 7, true).use { db ->
            db.query("SELECT seconds, origin, album, duration FROM listen WHERE `key` = 't5'").use { c ->
                assertTrue(c.moveToFirst()); assertEquals(42, c.getInt(0)); assertEquals("local@1", c.getString(1)); assertTrue(c.isNull(2)); assertTrue(c.isNull(3))
            }
            db.query("SELECT COUNT(*) FROM action_queue").use { c -> assertTrue(c.moveToFirst()); assertEquals(0, c.getInt(0)) }
        }
    }

    /** 027: v7's rows come through whole and the Like this links start empty (the phone's real data is at v7). */
    @Test fun v7RowsSurviveIntoV8() {
        helper.createDatabase("s", 7).use {
            it.execSQL("INSERT INTO rec (rank, albumId, bandId, title, artist, artId, trackId, reason, isNew) VALUES (1, 100, 7, 'Album', 'Artist', 55, 5, 'why', 0)")
            it.execSQL("INSERT INTO listen (`key`, at, seconds, outcome, origin, album, duration) VALUES ('t5', 9, 42, 'ended', 'local@1', 'a100', 200)")
        }
        helper.runMigrationsAndValidate("s", 8, true).use { db ->
            db.query("SELECT albumId, title, trackId FROM rec WHERE rank = 1").use { c -> assertTrue(c.moveToFirst()); assertEquals(100L, c.getLong(0)); assertEquals("Album", c.getString(1)); assertEquals(5L, c.getLong(2)) }
            db.query("SELECT album FROM listen WHERE `key` = 't5'").use { c -> assertTrue(c.moveToFirst()); assertEquals("a100", c.getString(0)) }
            db.query("SELECT COUNT(*) FROM like_link").use { c -> assertTrue(c.moveToFirst()); assertEquals(0, c.getInt(0)) }
        }
    }

    /** 2026-12-03: how far each list was read comes through, with no whole read on record, so the first open that differs reads whole. */
    @Test fun v8ReadsSurviveIntoV9() {
        helper.createDatabase("r", 8).use { it.execSQL("INSERT INTO collection_read (list, complete, readAt) VALUES ('wishlist', 1, 42)") }
        helper.runMigrationsAndValidate("r", 9, true).use { db ->
            db.query("SELECT complete, readAt, wholeAt FROM collection_read WHERE list = 'wishlist'").use { c ->
                assertTrue(c.moveToFirst()); assertEquals(1, c.getInt(0)); assertEquals(42L, c.getLong(1)); assertEquals(0L, c.getLong(2))
            }
        }
    }

    /** 2026-12-05: rows come through unflagged and every list is read whole again on its next open, so its private and hidden items arrive. */
    @Test fun v9RowsSurviveIntoV10AndEveryListReadsWholeAgain() {
        helper.createDatabase("p", 9).use {
            it.execSQL("INSERT INTO collection_read (list, complete, readAt, wholeAt) VALUES ('fan:5', 1, 42, 42)")
            it.execSQL("INSERT INTO collection (list, `key`, type, itemId, bandId, albumId, artId, featuredTrackId, title, artist, supporters, purchasable, preorder, trackCount, price, currency, added, position, fetchedAt, kind) VALUES ('fan:5', 'a1', 'a', 1, 7, 1, 0, 9, 'Record', 'Band', 3, 1, 0, 8, 0.0, '', 1, 0, 42, 'Album')")
        }
        helper.runMigrationsAndValidate("p", 10, true).use { db ->
            db.query("SELECT complete, wholeAt FROM collection_read WHERE list = 'fan:5'").use { c -> assertTrue(c.moveToFirst()); assertEquals(0, c.getInt(0)); assertEquals(42L, c.getLong(1)) }
            db.query("SELECT title, hidden FROM collection WHERE `key` = 'a1'").use { c -> assertTrue(c.moveToFirst()); assertEquals("Record", c.getString(0)); assertEquals(0, c.getInt(1)) }
        }
    }

    /** The audit, 2026-12-14: a held pause carries whether it was Bandcamp's 429; one held before reads as the back-off. */
    @Test fun v10PacingSurvivesIntoV11() {
        helper.createDatabase("q", 10).use { it.execSQL("INSERT INTO pacing (id, hourKey, hourCount, dayKey, dayCount, pausedUntil) VALUES (0, 1, 2, 3, 4, 99)") }
        helper.runMigrationsAndValidate("q", 11, true).use { db ->
            db.query("SELECT hourCount, pausedUntil, limited FROM pacing WHERE id = 0").use { c -> assertTrue(c.moveToFirst()); assertEquals(2, c.getInt(0)); assertEquals(99L, c.getLong(1)); assertEquals(0, c.getInt(2)) }
        }
    }

    /** Nima, 2026-12-14: a held read state carries over with nothing to resume. */
    @Test fun v11ReadStateSurvivesIntoV12() {
        helper.createDatabase("r", 11).use { it.execSQL("INSERT INTO collection_read (list, complete, readAt, wholeAt) VALUES ('owned', 1, 5, 42)") }
        helper.runMigrationsAndValidate("r", 12, true).use { db ->
            db.query("SELECT complete, wholeAt, cursor, done FROM collection_read WHERE list = 'owned'").use { c ->
                assertTrue(c.moveToFirst()); assertEquals(1, c.getInt(0)); assertEquals(42L, c.getLong(1)); assertTrue(c.isNull(2)); assertEquals(0, c.getInt(3))
            }
        }
    }

    /** 034: v12's plays come through whole and no radio has a count yet (the phone's real data is at v12). */
    @Test fun v12RowsSurviveIntoV13() {
        helper.createDatabase("t", 12).use { it.execSQL("INSERT INTO heard (`key`, at) VALUES ('a1', 5)") }
        helper.runMigrationsAndValidate("t", 13, true).use { db ->
            db.query("SELECT at FROM heard WHERE `key` = 'a1'").use { c -> assertTrue(c.moveToFirst()); assertEquals(5L, c.getLong(0)) }
            db.query("SELECT COUNT(*) FROM scene_play").use { c -> assertTrue(c.moveToFirst()); assertEquals(0, c.getInt(0)) }
        }
    }

    /** 034 AC-7: v13's play counts come through, and nothing waits to be sent. */
    @Test fun v13RowsSurviveIntoV14() {
        helper.createDatabase("u", 13).use { it.execSQL("INSERT INTO scene_play (sceneId, plays, lastAt) VALUES (4, 2, 5)") }
        helper.runMigrationsAndValidate("u", 14, true).use { db ->
            db.query("SELECT plays FROM scene_play WHERE sceneId = 4").use { c -> assertTrue(c.moveToFirst()); assertEquals(2, c.getInt(0)) }
            db.query("SELECT COUNT(*) FROM misfit_queue").use { c -> assertTrue(c.moveToFirst()); assertEquals(0, c.getInt(0)) }
        }
        assertEquals(15, Db.VERSION)
    }

    /** Spec 036: a play logged before the word column keeps its row, with no word. */
    @Test fun v14PlaysSurviveWithNoWord() {
        helper.createDatabase("w", 14).use { it.execSQL("INSERT INTO listen (`key`, at, seconds, outcome) VALUES ('t5', 9, 30, 'ended')") }
        helper.runMigrationsAndValidate("w", 15, true).use { db ->
            db.query("SELECT seconds, how FROM listen WHERE `key` = 't5'").use { c -> assertTrue(c.moveToFirst()); assertEquals(30, c.getInt(0)); assertTrue(c.isNull(1)) }
        }
    }
}
