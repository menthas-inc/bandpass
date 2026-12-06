package dev.bandpass.data

import dev.bandpass.sync.FanPick
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.int
import kotlinx.serialization.json.long
import kotlinx.serialization.json.put

/**
 * Spec 030 AC-5: the night's fans to follow as the phone keeps them, one small file beside the database, so they are there
 * offline and after a restart. Written whole and renamed: a write cut short leaves the last list. A file of another shape is none.
 */
class FanPicks(private val file: File) {
    private val state = MutableStateFlow(read())
    private val lock = Mutex()
    val list: StateFlow<List<FanPick>> = state

    suspend fun replace(list: List<FanPick>) = lock.withLock {
        withContext(Dispatchers.IO) {
            val tmp = File(file.path + ".tmp")
            tmp.writeText(buildJsonArray { list.forEach { f -> addJsonObject { put("fanId", f.fanId); put("username", f.username); put("name", f.name); put("before", f.before); put("perYear", f.perYear); put("imageId", f.imageId); put("bought", f.bought) } } }.toString())
            if (!tmp.renameTo(file)) { tmp.delete(); error("fans not kept") }
        }
        state.value = list
    }

    private fun read(): List<FanPick> = runCatching {
        if (!file.exists()) return emptyList()
        Json.parseToJsonElement(file.readText()).jsonArray.map { e ->
            val o = e as JsonObject
            fun text(k: String) = (o.getValue(k) as JsonPrimitive).also { require(it.isString) }.content
            FanPick((o.getValue("fanId") as JsonPrimitive).long, text("username"), text("name"), (o.getValue("before") as JsonPrimitive).int, (o.getValue("perYear") as JsonPrimitive).int, (o["imageId"] as? JsonPrimitive)?.long ?: 0, (o["bought"] as? JsonPrimitive)?.int ?: 0)
        }
    }.getOrDefault(emptyList())
}
