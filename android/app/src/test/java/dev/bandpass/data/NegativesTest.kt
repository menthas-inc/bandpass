package dev.bandpass.data

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import dev.bandpass.sync.Hidden
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Spec 021 (AC-9, AC-11 to AC-14): Not for me on the phone, the set and what the server has seen of it as two flags. */
@RunWith(RobolectricTestRunner::class)
class NegativesTest {
    private val db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), Db::class.java).allowMainThreadQueries().build()
    @After fun close() = db.close()
    private val set = Negatives(db)
    private suspend fun Negatives.hideAs(key: String, fan: Long) = hide(key, fan)
    private fun item(key: String) = Hidden("item", key)
    private fun fan(id: String) = Hidden("fan", id)
    private suspend fun rows() = db.negatives().all().associate { "${it.kind}:${it.id}" to "${if (it.mine) 1 else 0}${if (it.seen) 1 else 0}" }
    private suspend fun adds() = set.waiting().first
    private suspend fun removes() = set.waiting().second

    @Test fun aHideWaitsAsAnAddAndAnUndoBeforeAnySyncSendsNothing() = runTest {
        assertEquals(Hid.Done, set.hide("a1", 9))
        assertEquals(setOf("a1"), set.items.first()); assertEquals(1, set.count.first())
        assertEquals(listOf(item("a1")), adds()); assertEquals(emptyList<Hidden>(), removes())
        set.restore("a1")
        assertEquals(emptySet<String>(), set.items.first()); assertEquals(0, set.count.first())
        assertEquals(emptyList<Hidden>(), adds()); assertEquals(emptyList<Hidden>(), removes())
        set.merge(emptyList())
        assertEquals(emptyMap<String, String>(), rows())   // the 0,0 row goes at the next answer
    }

    /** Spec 030: a fan taken off Fans to follow is a Not for me of kind fan, sent like the rest, with its own Undo. */
    @Test fun aFanIsHiddenAndRestoredAsAReleaseIs() = runTest {
        assertEquals(Hid.Done, set.hideFan(42, 9)); assertEquals(Hid.Done, set.hideFan(42, 9))
        assertEquals(setOf(42L), set.fans.first()); assertEquals(emptySet<String>(), set.items.first())
        assertEquals(listOf(fan("42")), adds())
        assertEquals(Hid.NotYours, set.hideFan(43, 8))
        set.restoreFan(42); assertEquals(emptySet<Long>(), set.fans.first()); assertEquals(emptyList<Hidden>(), adds())
        set.merge(listOf(fan("7"), item("a1"))); assertEquals(setOf(7L), set.fans.first())      // hidden on another device
    }

    @Test fun theServersSetIsTakenWholeAndARemovalIsOnlyWhatWasRestoredHere() = runTest {
        set.hide("a1", 9)
        set.merge(listOf(item("a1"), item("a2"), fan("77")))
        assertEquals(mapOf("item:a1" to "11", "item:a2" to "11", "fan:77" to "11"), rows())
        assertEquals(setOf("a1", "a2"), set.items.first())          // a fan is kept and never among the items
        assertEquals(3, set.count.first())                          // and is counted
        assertEquals(emptyList<Hidden>(), adds()); assertEquals(emptyList<Hidden>(), removes())
        set.restore("a2")
        assertEquals(listOf(item("a2")), removes())
        set.merge(listOf(item("a1"), fan("77")))                     // the removal landed
        assertEquals(mapOf("item:a1" to "11", "fan:77" to "11"), rows())
        set.merge(listOf(fan("77")))                                 // a1 was restored on another device
        assertEquals(mapOf("fan:77" to "11"), rows())
    }

    @Test fun whatThePersonDidWhileTheRequestWasOutIsKept() = runTest {
        set.hide("a1", 9); set.hide("a2", 9)
        // The request carried a1 and a2. While it was out: a3 hidden, a2 undone.
        set.hide("a3", 9); set.restore("a2")
        set.merge(listOf(item("a1"), item("a2")))
        assertEquals(mapOf("item:a1" to "11", "item:a2" to "01", "item:a3" to "10"), rows())
        assertEquals(listOf(item("a3")), adds()); assertEquals(listOf(item("a2")), removes())
        // A synced entry restored while a request is out stays a removal.
        set.restore("a1"); set.merge(listOf(item("a1"), item("a2")))
        assertEquals(listOf(item("a1"), item("a2")), removes().sortedBy { it.id })
    }

    @Test fun clearRemovesEverythingTheServerHasSeenFansIncludedAndAWipedTableRemovesNothing() = runTest {
        set.belongsTo(9)                                            // as the sync does before it merges
        set.merge(listOf(item("a1"), fan("77"))); set.hide("a5", 9)
        set.clear(9)
        assertEquals(0, set.count.first()); assertEquals(emptySet<String>(), set.items.first())
        assertEquals(listOf(fan("77"), item("a1")), removes().sortedBy { it.kind })
        assertEquals(emptyList<Hidden>(), adds())
        // A hide after the Clear and before the sync is a new entry, and the answer keeps it.
        set.hide("a9", 9); set.merge(listOf(item("a8")))               // another device hid a8 meanwhile
        assertEquals(mapOf("item:a9" to "10", "item:a8" to "11"), rows())
        // An emptied table (a wipe, a rebuilt database) holds no removal at all.
        db.clearAllTables()
        assertEquals(emptyList<Hidden>(), removes()); assertEquals(emptyList<Hidden>(), adds())
    }

    /** AC-15, the security review: a set is one fan's. Another fan can neither add to it nor claim it while it holds anything, and their Clear only empties this phone. */
    @Test fun anotherFanCanNeitherHideIntoTheSetNorClaimItAndTheirClearSendsNothing() = runTest {
        assertEquals(Hid.Done, set.hideAs("a1", 9)); set.merge(listOf(item("a1"), item("a2")))
        assertEquals(Hid.NotYours, set.hideAs("a7", 12))
        assertFalse(set.belongsTo(12)); assertTrue(set.belongsTo(9))
        assertEquals(setOf("a1", "a2"), set.items.first())
        set.clear(12)                                               // connected as the other fan: nothing of fan 9's is theirs to remove
        assertEquals(emptyMap<String, String>(), rows()); assertEquals(emptyList<Hidden>(), removes())
        assertTrue(set.belongsTo(12))                               // an empty set passes to whoever connects next
        // Rows with no owner on record (the settings lost, the table kept) are nobody's to send.
        val orphan = Negatives(db); db.negatives().put(listOf(Negative("item", "a3", mine = true, seen = false)))
        assertFalse(orphan.belongsTo(9)); assertEquals(Hid.NotYours, orphan.hideAs("a4", 9))
    }

    @Test fun theSetHoldsTenThousandReleasesAndRefusesTheNext() = runTest {
        set.belongsTo(9)
        db.negatives().put((1..Negatives.CAP).map { Negative("item", "a$it", mine = true, seen = true) })
        assertEquals(Hid.Full, set.hide("a999999", 9))
        assertEquals(Hid.Done, set.hide("a5", 9))                                   // one already in the set is not a new entry
        set.restore("a5"); assertEquals(Hid.Done, set.hide("a999999", 9))
    }
}
