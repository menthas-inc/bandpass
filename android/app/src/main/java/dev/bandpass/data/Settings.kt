package dev.bandpass.data

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.store by preferencesDataStore("settings")

/** The person's choices (feature spec items 4 and 20). Slice A: the two feed filters and the background switch. */
data class Prefs(val unheardOnly: Boolean = false, val albumsOnly: Boolean = false, val background: Boolean = true)

class Settings(private val context: Context) {
    private val unheard = booleanPreferencesKey("unheardOnly")
    private val albums = booleanPreferencesKey("albumsOnly")
    private val background = booleanPreferencesKey("background")

    val prefs: Flow<Prefs> = context.store.data.map { Prefs(it[unheard] ?: false, it[albums] ?: false, it[background] ?: true) }

    suspend fun set(f: (Prefs) -> Prefs) = context.store.edit { p ->
        val now = f(Prefs(p[unheard] ?: false, p[albums] ?: false, p[background] ?: true))
        p[unheard] = now.unheardOnly; p[albums] = now.albumsOnly; p[background] = now.background
    }
}
