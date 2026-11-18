package dev.bandpass.sync

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import dev.bandpass.data.Db
import dev.bandpass.data.Heard
import dev.bandpass.data.Settings
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Spec 006: where the phone keeps the sync's token and standing, and the heard table's first-heard rule. */
@RunWith(RobolectricTestRunner::class)
class SyncStoreTest {
    private val context = ApplicationProvider.getApplicationContext<android.content.Context>()
    /** Stands in for the Keystore, which the JVM tests do not have: reversible, and visibly not the token. */
    private val box = object : TokenBox {
        override fun seal(token: String) = "sealed:" + token.reversed()
        override fun open(sealed: String) = sealed.removePrefix("sealed:").reversed()
    }
    private val token = "bp_" + "a".repeat(40) + "xyz"

    @Test fun theTokenRestsSealed_andTheStandingIsKeptWithIt() = runTest {
        val settings = Settings(context, box); val store = settings.syncStore
        assertNull(settings.sync.first()); assertNull(store.token())
        assertTrue(store.connect(token, SyncState(9)))
        assertEquals(token, store.token()); assertEquals(SyncState(9), settings.sync.first())
        // What rests in the preferences is what the box sealed, not the token: a second box, reading the same store, is handed the sealed form.
        val seen = ArrayList<String>()
        Settings(context, object : TokenBox { override fun seal(token: String): String? = null; override fun open(sealed: String): String? { seen += sealed; return null } }).syncStore.token()
        assertEquals(listOf("sealed:" + token.reversed()), seen)
        store.save(SyncState(9, 4, 5, 6)); assertEquals(SyncState(9, 4, 5, 6), Settings(context, box).sync.first())
        store.clear()
        assertNull(store.token()); assertNull(settings.sync.first())
        store.save(SyncState(9)); assertNull(settings.sync.first())                       // no token, no standing
    }

    @Test fun aTokenThatCannotBeSealedIsNotKept() = runTest {
        val store = Settings(context, object : TokenBox { override fun seal(token: String): String? = null; override fun open(sealed: String): String? = null }).syncStore
        assertFalse(store.connect(token, SyncState(9))); assertNull(store.state())
    }

    @Test fun aKeyHeardTwiceKeepsItsFirstTime_andSinceReadsWhatCameAfter() = runTest {
        val db = Room.inMemoryDatabaseBuilder(context, Db::class.java).allowMainThreadQueries().build()
        try {
            db.play().heard(listOf(Heard("a1", 100), Heard("t2", 200)))
            db.play().heard(listOf(Heard("a1", 999), Heard("a3", 300)))
            assertEquals(setOf("a1", "t2", "a3"), db.play().heardFlow().first().toSet())
            assertEquals(listOf(Heard("t2", 200), Heard("a3", 300)), db.play().heardSince(150).sortedBy { it.at })
            assertEquals(emptyList<Heard>(), db.play().heardSince(999))                   // a1 kept 100, not 999
        } finally { db.close() }
    }
}
