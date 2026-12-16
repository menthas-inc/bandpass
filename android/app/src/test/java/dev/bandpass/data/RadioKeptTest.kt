package dev.bandpass.data

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import java.io.File
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Spec 034 AC-1 and AC-5: what the phone keeps for Radio: how often each was started, and the server's answers. */
@RunWith(RobolectricTestRunner::class)
class RadioKeptTest {
    @get:Rule val dir = TemporaryFolder()

    @Test fun startsAreCountedMostFirstThenTheLastStarted() = runTest {
        val db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), Db::class.java).build()
        try {
            for ((id, at) in listOf(7L to 1L, 8L to 2L, 7L to 3L, 9L to 4L)) db.scenePlays().count(id, at)
            assertEquals(listOf(ScenePlay(7, 2, 3), ScenePlay(9, 1, 4), ScenePlay(8, 1, 2)), db.scenePlays().all().first())
        } finally { db.close() }
    }

    @Test fun anAnswerIsKeptWholeUnderItsHeadAndForgotten() = runTest {
        val file = File(dir.root, "scenes.txt"); val kept = KeptAnswer(file)
        assertNull(kept.read())
        kept.keep("\"1-2-ab\"", "{\"a\":\n1}")
        assertEquals("\"1-2-ab\"" to "{\"a\":\n1}", KeptAnswer(file).read())
        kept.keep("", "x"); assertEquals("" to "x", kept.read())
        file.writeText("no head"); assertNull(kept.read())                                       // another shape is none
        kept.forget(); assertNull(kept.read()); assertEquals(0, dir.root.list()!!.size)
    }
}
