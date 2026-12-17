package dev.bandpass.play

import dev.bandpass.sync.RemoteDo
import dev.bandpass.sync.RemoteEvent
import dev.bandpass.sync.RemotePost
import dev.bandpass.sync.RemoteReply
import dev.bandpass.sync.RemoteState
import dev.bandpass.sync.RemoteTransport
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent

fun ref(id: Long, release: Long = id) = TrackRef(1, "t", release, id)

/** The clock every wait of the link runs on: nothing happens until a test moves it. */
class FakeTimers : Timers {
    var now = 0L; private set
    private class T(val at: Long, val f: () -> Unit) { var off = false }
    private val tasks = mutableListOf<T>()
    override fun after(ms: Long, f: () -> Unit): () -> Unit { val t = T(now + ms, f); tasks += t; return { t.off = true } }
    fun advance(ms: Long) {
        val end = now + ms
        while (true) {
            val t = tasks.filter { !it.off && it.at <= end }.minByOrNull { it.at } ?: break
            tasks -= t; now = maxOf(now, t.at); t.f()
        }
        now = end
    }
}

/** The server's three routes, held in a test's hand: events go in with [emit], and what the device posted or pressed is read back. */
class FakeNet(private val clock: () -> Long) : RemoteTransport {
    val posts = CopyOnWriteArrayList<RemotePost>(); val presses = CopyOnWriteArrayList<RemoteDo>(); val pressIds = CopyOnWriteArrayList<String>()
    @Volatile var reply: RemoteReply? = null
    @Volatile var pressReply: RemoteReply = RemoteReply.Ok()
    @Volatile var hold: CompletableDeferred<Unit>? = null
    @Volatile var pressHold: CompletableDeferred<Unit>? = null
    @Volatile var opens = 0
    private val streams = CopyOnWriteArrayList<Channel<RemoteEvent>>()
    override fun live(): Flow<RemoteEvent> = flow { val c = Channel<RemoteEvent>(Channel.UNLIMITED); streams += c; opens++; for (e in c) emit(e) }
    fun emit(e: RemoteEvent) { streams.lastOrNull()?.trySend(e) }
    fun close() { streams.lastOrNull()?.close() }
    override suspend fun post(post: RemotePost): RemoteReply {
        posts += post
        val at = clock()
        hold?.await()
        return reply ?: RemoteReply.Ok(AHEAD + at)
    }
    override suspend fun press(id: String, press: RemoteDo): RemoteReply {
        presses += press; pressIds += id
        pressHold?.await()
        return pressReply
    }
    companion object { const val AHEAD = 5_000_000L }
}

/** The service's player as the link sees it, on fields: what the link does to it is written down, and what a person does to it goes the way the service tells the link. */
class FakeLocal : Local {
    lateinit var link: RemoteLink
    var items = emptyList<TrackRef>(); override val queue get() = items
    override var index = 0; override var source = ""
    override var wantsToPlay = false; override var playing = false; override var starting = false
    override var note: String? = null
    override var positionMs = 0L; override var durationMs = 200_000L
    override val current get() = items.getOrNull(index)
    val calls = mutableListOf<String>()
    var carried = Moved(1, 30, true)
    var handed = 0
    class Start(val q: SavedQueue, val moved: Moved?, val paused: Boolean)
    val starts = mutableListOf<Start>()

    private fun ch(call: String = "") { if (call.isNotEmpty()) calls += call; link.changed() }
    /** A person starts sound here (the screen, the car, a headset): the service tells the link, as [startsByPerson] decides. */
    fun userStart(refs: List<TrackRef>, source: String, at: Int = 0) { items = refs; this.source = source; index = at; positionMs = 0; wantsToPlay = true; link.started(); ch() }
    fun sound(on: Boolean = true) { playing = on; ch() }
    /** The saved queue back at launch: nothing started it. */
    fun restore(refs: List<TrackRef>, at: Int = 0) { items = refs; index = at; ch() }
    /** A track that ends by itself and the next one starts. */
    fun advance() { index++; positionMs = 0; ch() }

    override fun start(q: SavedQueue, moved: Moved?, paused: Boolean) { starts += Start(q, moved, paused); items = q.items; source = q.source; index = q.index; positionMs = q.positionMs; wantsToPlay = !paused; ch("start") }
    override suspend fun carry() = carried
    override fun handedOver() { handed++ }
    override fun play(refs: List<TrackRef>, source: String, start: Int) { items = refs; this.source = source; index = start; wantsToPlay = true; ch("play(list)") }
    override fun insertAlbum(refs: List<TrackRef>, source: String) { if (items.isEmpty()) this.source = source; items = items.take(index + 1) + refs + items.drop(index + 1); ch("album") }
    override fun add(refs: List<TrackRef>) { items = items.take(index + 1) + refs.map { it.copy(queued = true) } + items.drop(index + 1); ch("add") }
    override fun append(refs: List<TrackRef>) { items = items + refs; ch("append") }
    override fun remove(i: Int) { items = items.filterIndexed { n, _ -> n != i }; if (i < index) index--; ch("remove") }
    override fun move(from: Int, to: Int) { items = items.toMutableList().also { it.add(to, it.removeAt(from)) }; ch("move") }
    override fun clear() { items = listOfNotNull(current); index = 0; ch("clear") }
    override fun jump(i: Int) { index = i; positionMs = 0; wantsToPlay = true; ch("jump") }
    override fun seek(ms: Long) { positionMs = ms; ch("seek") }
    override fun play() { wantsToPlay = true; ch("play") }
    override fun pause() { wantsToPlay = false; playing = false; ch("pause") }
    override fun toggle() { if (wantsToPlay) pause() else play() }
    override fun next() { if (index < items.lastIndex) { index++; positionMs = 0 }; ch("next") }
    override fun previous() { if (index > 0) { index--; positionMs = 0 }; ch("previous") }
    override fun albumStep(delta: Int) { ch("albumStep") }
    override fun retry() { ch("retry") }
}

/** A device on fakes: a player, a link on the rig's clock, and the server's events as the test sends them. */
class Lane(private val scope: TestScope) {
    val timers = FakeTimers(); val net = FakeNet { timers.now }; val local = FakeLocal(); val said = mutableListOf<String>()
    val link = RemoteLink(timers, { timers.now }, scope.backgroundScope).also { it.local = local; local.link = it; it.say = { s -> said += s } }

    fun quiet() = scope.runCurrent()
    fun advance(ms: Long) { timers.advance(ms); quiet() }
    fun event(b: RemoteEvent.Body, late: Long = 0) = RemoteEvent(FakeNet.AHEAD + timers.now - late, b)
    fun send(b: RemoteEvent.Body, late: Long = 0) { net.emit(event(b, late)); quiet() }
    fun state(s: RemoteState, late: Long = 0) = send(RemoteEvent.Body.State(s), late)
    fun connect() { link.connect(net); quiet() }
    fun asPlayer() { connect(); state(RemoteState(player = "Android", you = true)) }
    fun asRemote(name: String = "Pixel 9", queue: List<TrackRef> = listOf(ref(1), ref(2), ref(3)), index: Int = 0, sounding: Boolean = true, positionMs: Long = 41_000) {
        connect(); state(st(name, queue = queue, index = index, positionMs = positionMs, sounding = sounding))
    }
    fun press(id: String, d: RemoteDo, late: Long = 0) = send(RemoteEvent.Body.Press(id, "Mac", d), late)
    fun role() = link.role.value

    companion object {
        fun st(name: String, queue: List<TrackRef>? = null, index: Int = 0, positionMs: Long = 0, sounding: Boolean = true, v: Int = 1, ageMs: Long = 0, quiet: Boolean = false, did: String? = null) =
            RemoteState(player = name, queue = queue, index = index, positionMs = positionMs, sounding = sounding, v = v, ageMs = ageMs, quiet = quiet, did = did, durationMs = 200_000)
    }
}
