package dev.bandpass.data

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.core.stringSetPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.json.Json
import dev.bandpass.feed.Selection

private val Context.store by preferencesDataStore("settings")

/** The background switch (feature spec item 20). [refreshedAt]: the last refresh that landed, in ms; what "Updated 12 min ago" reads (AC-7). */
data class Prefs(val background: Boolean = true, val refreshedAt: Long = 0)

class Settings(private val context: Context) {
    // Slice A's feed switches: read once to seed the selection, never written again.
    private val unheard = booleanPreferencesKey("unheardOnly")
    private val albums = booleanPreferencesKey("albumsOnly")
    private val json = Json { ignoreUnknownKeys = true }
    private val background = booleanPreferencesKey("background")
    private val refreshed = longPreferencesKey("refreshedAt")

    private fun read(p: androidx.datastore.preferences.core.Preferences) = Prefs(p[background] ?: true, p[refreshed] ?: 0)
    val prefs: Flow<Prefs> = context.store.data.map(::read)

    suspend fun set(f: (Prefs) -> Prefs) = context.store.edit { p -> p[background] = f(read(p)).background }

    /** The feed's order, range and filters (AC-11); slice A's two switches seed it once. */
    private val selectionKey = stringPreferencesKey("selection")
    val selection: Flow<Selection> = context.store.data.map { p ->
        p[selectionKey]?.let { runCatching { json.decodeFromString(Selection.serializer(), it) }.getOrNull() }
            ?: Selection(unheardOnly = p[unheard] ?: false, albumsOnly = p[albums] ?: false)
    }
    suspend fun selection(s: Selection) = context.store.edit { it[selectionKey] = json.encodeToString(Selection.serializer(), s) }

    suspend fun refreshed(at: Long) = context.store.edit { it[refreshed] = at }

    /** The fans the person follows, from the collection summary: "K you follow" on the story line. */
    private val followingKey = stringSetPreferencesKey("following")
    val following: Flow<Set<Long>> = context.store.data.map { p -> p[followingKey].orEmpty().mapNotNull(String::toLongOrNull).toSet() }
    suspend fun following(ids: Set<Long>) = context.store.edit { it[followingKey] = ids.map(Long::toString).toSet() }
}
