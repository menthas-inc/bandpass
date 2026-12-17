package dev.bandpass.play

import dev.bandpass.sync.HttpRemote
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import dev.bandpass.play.RemoteLink.Role

/**
 * 038 B5 against the server's own code: two links on fake players over [HttpRemote]. Skipped unless REMOTE_PORT and REMOTE_TOKEN name a local `createApp`
 * (the scratchpad's real-server.mjs starts one with a test fan; nothing here reaches a real server). Each device is confined to one thread, as the app's main thread is.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class RemoteRealServerTest {
    private class Dev(val name: String, base: String, token: String) {
        val d = Dispatchers.Default.limitedParallelism(1)
        val scope = CoroutineScope(SupervisorJob() + d)
        val timers = Timers { ms, f -> val j = scope.launch { delay(ms); f() }; { j.cancel() } }
        val local = FakeLocal()
        val link = RemoteLink(timers, { System.nanoTime() / 1_000_000 }, scope).also { it.local = local; local.link = it }
        private val id = UUID.randomUUID().toString()
        val remote = HttpRemote(base, { token }, { id }, name)
        suspend fun <T> on(f: () -> T): T = withContext(d) { f() }
    }

    private suspend fun until(what: String, f: () -> Boolean) {
        repeat(400) { if (f()) return; delay(20) }
        throw AssertionError("never: $what")
    }

    @Test fun startPauseStartAnotherSwitchHereAndTheOldPlayerIsLost() = runBlocking {
        val port = System.getenv("REMOTE_PORT"); val token = System.getenv("REMOTE_TOKEN")
        assumeTrue(port != null && token != null)
        val base = "http://127.0.0.1:$port"
        val a = Dev("iPhone", base, token!!); val b = Dev("Mac", base, token)
        try {
            a.on { a.link.connect(a.remote) }; b.on { b.link.connect(b.remote) }
            until("both heard the server") { a.link.settled.value && b.link.settled.value && a.link.connected }
            a.on { a.local.userStart(listOf(ref(1), ref(2), ref(3)), "S"); a.local.sound() }
            until("B is the remote of A with its queue") { b.link.role.value == Role.Remote("iPhone") && b.link.remote.queue.map { it.trackId } == listOf(1L, 2, 3) }
            assertEquals(Role.Player, a.link.role.value)

            b.on { b.link.remote.pause() }
            until("A paused from B") { !a.local.wantsToPlay }

            b.on { b.link.remote.play(listOf(ref(4), ref(5)), "Mac's") }
            until("A started B's queue") { a.local.queue.map { it.trackId } == listOf(4L, 5) && a.local.wantsToPlay }
            a.on { a.local.sound() }
            until("B shows it sounding") { b.link.remote.queue.map { it.trackId } == listOf(4L, 5) && b.link.remote.playing }
            assertTrue(b.local.queue.isEmpty())                                                        // B's own player was never asked

            withContext(b.d) { b.link.takeHere() }
            assertTrue(b.link.role.value == Role.Player && b.local.queue.map { it.trackId } == listOf(4L, 5) && b.local.wantsToPlay)
            until("A lost the role") { a.link.role.value == Role.Remote("Mac") }
            assertFalse(a.local.wantsToPlay); assertEquals(1, a.local.handed)                          // what A played went along: no listen row there
        } finally { a.scope.cancel(); b.scope.cancel() }
    }
}
