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
}
