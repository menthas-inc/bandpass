package dev.bandpass.data

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringSetPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.store by preferencesDataStore("settings")

/** The person's choices (feature spec items 4 and 20). Slice A: the two feed filters and the background switch. */
/** [refreshedAt]: the last refresh that landed, in ms; what "Updated 12 min ago" reads (AC-7). */
data class Prefs(val unheardOnly: Boolean = false, val albumsOnly: Boolean = false, val background: Boolean = true, val refreshedAt: Long = 0)

class Settings(private val context: Context) {
    private val unheard = booleanPreferencesKey("unheardOnly")
    private val albums = booleanPreferencesKey("albumsOnly")
    private val background = booleanPreferencesKey("background")
    private val refreshed = longPreferencesKey("refreshedAt")

    private fun read(p: androidx.datastore.preferences.core.Preferences) = Prefs(p[unheard] ?: false, p[albums] ?: false, p[background] ?: true, p[refreshed] ?: 0)
    val prefs: Flow<Prefs> = context.store.data.map(::read)

    suspend fun set(f: (Prefs) -> Prefs) = context.store.edit { p ->
        val now = f(read(p))
        p[unheard] = now.unheardOnly; p[albums] = now.albumsOnly; p[background] = now.background
    }

    suspend fun refreshed(at: Long) = context.store.edit { it[refreshed] = at }

    /** The fans the person follows, from the collection summary: "K you follow" on the story line. */
    private val followingKey = stringSetPreferencesKey("following")
    val following: Flow<Set<Long>> = context.store.data.map { p -> p[followingKey].orEmpty().mapNotNull(String::toLongOrNull).toSet() }
    suspend fun following(ids: Set<Long>) = context.store.edit { it[followingKey] = ids.map(Long::toString).toSet() }
}
