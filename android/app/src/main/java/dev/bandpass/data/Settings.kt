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
import dev.bandpass.sync.KeystoreBox
import dev.bandpass.sync.SyncState
import dev.bandpass.sync.SyncStore
import dev.bandpass.sync.TokenBox
import kotlinx.coroutines.flow.first

private val Context.store by preferencesDataStore("settings")

/** The background switch (feature spec item 20). [refreshedAt]: the last refresh that landed, in ms; what "Updated 12 min ago" reads (AC-7). */
data class Prefs(val background: Boolean = true, val refreshedAt: Long = 0)

class Settings(private val context: Context, private val box: TokenBox = KeystoreBox) {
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

    /** 021: the For you list's three filters, remembered across launches (AC-6). */
    private val recSelectionKey = stringPreferencesKey("recSelection")
    val recSelection: Flow<dev.bandpass.feed.RecSelection> = context.store.data.map { p ->
        p[recSelectionKey]?.let { runCatching { json.decodeFromString(dev.bandpass.feed.RecSelection.serializer(), it) }.getOrNull() } ?: dev.bandpass.feed.RecSelection()
    }
    suspend fun recSelection(s: dev.bandpass.feed.RecSelection) = context.store.edit { it[recSelectionKey] = json.encodeToString(dev.bandpass.feed.RecSelection.serializer(), s) }

    /** Spec 036 AC-8: "Albums start on", one choice a list, kept across restarts and apart from the filters. A name that is no longer offered reads as the list's default. */
    val starts: Flow<Map<dev.bandpass.feed.PickList, dev.bandpass.feed.Start>> = context.store.data.map { p ->
        dev.bandpass.feed.PickList.entries.associateWith { l -> p[stringPreferencesKey("start.${l.code}")]?.let { n -> l.offers.firstOrNull { it.name == n } } ?: l.default }
    }
    /** Which lists the person has chosen on: one never touched starts as today even where its default reads Featured (AC-8). */
    val chosen: Flow<Set<dev.bandpass.feed.PickList>> = context.store.data.map { p -> dev.bandpass.feed.PickList.entries.filter { p[stringPreferencesKey("start.${it.code}")] != null }.toSet() }
    suspend fun start(list: dev.bandpass.feed.PickList, s: dev.bandpass.feed.Start) = context.store.edit { it[stringPreferencesKey("start.${list.code}")] = s.name }
    /** Spec 036, decision 4: one setting for every radio. */
    val radioStart: Flow<dev.bandpass.feed.RadioStart> = context.store.data.map { p ->
        dev.bandpass.feed.RadioStart.entries.firstOrNull { it.name == p[stringPreferencesKey("radioStart")] } ?: dev.bandpass.feed.RadioStart.Default
    }
    suspend fun radioStart(r: dev.bandpass.feed.RadioStart) = context.store.edit { it[stringPreferencesKey("radioStart")] = r.name }

    /** 038 AC-24: "Use with my other devices". shortcut: nothing is switched on for the person until spec 038's task D3, so the default is on in a debug build and off elsewhere; then it is on. */
    val devices: Flow<Boolean> = context.store.data.map { it[booleanPreferencesKey("devices")] ?: dev.bandpass.BuildConfig.DEBUG }
    suspend fun devices(on: Boolean) = context.store.edit { it[booleanPreferencesKey("devices")] = on }
    /** A random id this device made once: not a secret, it opens nothing (AC-27). */
    suspend fun deviceId(): String {
        var id = ""
        context.store.edit { p -> id = p[stringPreferencesKey("deviceId")] ?: java.util.UUID.randomUUID().toString().also { p[stringPreferencesKey("deviceId")] = it } }
        return id
    }

    /** The fans the person follows, from the collection summary: "K you follow" on the story line. */
    private val followingKey = stringSetPreferencesKey("following")
    val following: Flow<Set<Long>> = context.store.data.map { p -> p[followingKey].orEmpty().mapNotNull(String::toLongOrNull).toSet() }
    suspend fun following(ids: Set<Long>) = context.store.edit { it[followingKey] = ids.map(Long::toString).toSet() }

    /** 021: the fan the Not for me set on this phone was made as (AC-15). It outlives a Disconnect, as the set does. */
    private val negativesFanKey = longPreferencesKey("negativesFan")
    val negativesFan: FanBox = object : FanBox() {
        override suspend fun get(): Long? = context.store.data.first()[negativesFanKey]
        override suspend fun set(fan: Long) { context.store.edit { it[negativesFanKey] = fan } }
    }

    // 006: the sync's token, sealed by the box so this file never holds it as text, and the sync's standing. Kept together or not at all.
    private val syncToken = stringPreferencesKey("syncToken")
    private val syncState = stringPreferencesKey("syncState")
    private fun state(p: androidx.datastore.preferences.core.Preferences): SyncState? =
        if (p[syncToken] == null) null else p[syncState]?.let { runCatching { json.decodeFromString(SyncState.serializer(), it) }.getOrNull() }
    /** What the admin screen's Sync section reads; never the token. */
    val sync: Flow<SyncState?> = context.store.data.map(::state)
    val syncStore: SyncStore = object : SyncStore {
        override suspend fun token(): String? = context.store.data.first()[syncToken]?.let(box::open)
        override suspend fun state(): SyncState? = state(context.store.data.first())
        override suspend fun connect(token: String, state: SyncState): Boolean {
            val sealed = box.seal(token) ?: return false
            context.store.edit { it[syncToken] = sealed; it[syncState] = json.encodeToString(SyncState.serializer(), state) }
            return true
        }
        override suspend fun save(state: SyncState) { context.store.edit { if (it[syncToken] != null) it[syncState] = json.encodeToString(SyncState.serializer(), state) } }
        override suspend fun clear() { context.store.edit { it.remove(syncToken); it.remove(syncState) } }
    }
}
