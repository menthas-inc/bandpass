package dev.bandpass.data

import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/**
 * Spec 034 AC-5: one answer of the server's as it came, in a file beside the database, so its screen draws at once and the
 * next ask carries its tag. [read] gives its head (one line: the tag, and whose it is where it is a fan's) and its text;
 * whoever reads it checks the text as it checks the wire's. Written whole and renamed, as [FanPicks]. Not being able to
 * write is no failure: it is asked for again.
 */
class KeptAnswer(private val file: File) {
    private val lock = Mutex()

    suspend fun read(): Pair<String, String>? = withContext(Dispatchers.IO) {
        runCatching { file.readText() }.getOrNull()?.takeIf { '\n' in it }?.let { it.substringBefore('\n') to it.substringAfter('\n') }
    }

    suspend fun keep(head: String, text: String) { lock.withLock { withContext(Dispatchers.IO) {
        val tmp = File(file.path + ".tmp")
        runCatching { tmp.writeText("$head\n$text"); check(tmp.renameTo(file)) }.onFailure { tmp.delete() }
    } } }

    suspend fun forget() { lock.withLock { withContext(Dispatchers.IO) { file.delete() } } }
}
