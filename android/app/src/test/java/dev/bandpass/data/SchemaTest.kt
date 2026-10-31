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
        helper.createDatabase("m", 1).use { it.execSQL("INSERT INTO heard (`key`, at) VALUES ('a1', 5)") }
        helper.runMigrationsAndValidate("m", Db.VERSION, true).use { db ->
            db.query("SELECT at FROM heard WHERE `key` = 'a1'").use { c -> assertTrue(c.moveToFirst()); assertEquals(5L, c.getLong(0)) }
        }
    }
}
