package dev.bandpass.play

import dev.bandpass.sync.RemoteDo
import dev.bandpass.sync.RemoteEvent
import dev.bandpass.sync.RemotePost
import dev.bandpass.sync.RemoteReply
import dev.bandpass.sync.RemoteState
import dev.bandpass.sync.RemoteTransport
import kotlin.coroutines.resume
import kotlinx.coroutines.CancellableContinuation
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.takeWhile
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.coroutineContext

/** The real player, as the link needs it: the screens' face, and what a move does to it. The service's is [SessionControls] on its ExoPlayer; a test's is a fake. */
interface Local : PlayerControls {
    /** A queue at its place, from another device or the last one known. [moved] (Switch here) puts the other's play in place of a new one; [paused] moves music that was paused and leaves it so (AC-15). */
    fun start(q: SavedQueue, moved: Moved?, paused: Boolean)
    /** What this device gives up with the track it plays: read once it is paused. */
    suspend fun carry(): Moved
    /** Given up to another device: what it played goes with the track, so no listen row is written here (AC-11). */
    fun handedOver()
}

/** What the link stands on before the service has a player: nothing queued, nothing sounding. */
object NoLocal : Local {
    override val index = 0; override val source = ""; override val wantsToPlay = false; override val playing = false; override val starting = false; override val note: String? = null
    override val positionMs = 0L; override val durationMs = 0L; override val queue = emptyList<TrackRef>(); override val current: TrackRef? = null
    override fun start(q: SavedQueue, moved: Moved?, paused: Boolean) {}
    override suspend fun carry() = Moved(0, 0, false)
    override fun handedOver() {}
    override fun play(refs: List<TrackRef>, source: String, start: Int) {}
    override fun insertAlbum(refs: List<TrackRef>, source: String) {}
    override fun add(refs: List<TrackRef>) {}
    override fun append(refs: List<TrackRef>) {}
    override fun remove(i: Int) {}
    override fun move(from: Int, to: Int) {}
    override fun clear() {}
    override fun jump(i: Int) {}
    override fun seek(ms: Long) {}
    override fun play() {}
    override fun pause() {}
    override fun toggle() {}
    override fun next() {}
    override fun previous() {}
    override fun albumStep(delta: Int) {}
    override fun retry() {}
}

/**
 * Spec 038: this device's place among its fan's devices, and the one held connection that tells it. As the player it posts what it plays and does the presses it is sent;
 * as a remote it shows the player's state through [remote] and sends the presses. One a process, all on the main thread as the player is; every wait runs on the clock it is given.
 * The service gives it the real player's changes ([changed], [started]) and holds it while this phone is the player; the activity holds it while it is in front.
 */
class RemoteLink(private val timers: Timers, private val mono: () -> Long, private val scope: CoroutineScope) {
    enum class Why { Answering, Over }
    sealed interface Role {
        data object None : Role
        data object Player : Role
        data class Remote(val name: String) : Role
        data class Quiet(val name: String, val why: Why) : Role
    }
    /** The strip's words (AC-20): what is said, the device's name in it, and the one button. */
    data class Words(val words: String, val device: String, val button: String, val quiet: Boolean = false)

    /** What a screen reader is told when the role changes (AC-22): whether it plays is not known in the moment of a loss, so it is not said. */
    val spoken: String? get() = when (val r = role.value) { is Role.Remote -> "Now controlling ${r.name}"; is Role.Quiet -> strip(false)?.words; else -> null }

    private val _role = MutableStateFlow<Role>(Role.None)
    val role: StateFlow<Role> = _role
    private val _moving = MutableStateFlow(false)
    /** Switch here is under way: the button's ring. */
    val moving: StateFlow<Boolean> = _moving
    private val _settled = MutableStateFlow(true)
    /** False from the connection until the first answer (two seconds at most): a start waits for it (AC-5). */
    val settled: StateFlow<Boolean> = _settled
    val remote = RemoteControls(timers, mono)
    /** The real player; the service sets it while it has one. */
    var local: Local = NoLocal
    /** The app's snack line, while a screen is on. */
    var say: (String) -> Unit = {}
    val connected get() = transport != null

    private class Answer(val id: String, val no: Boolean, val moved: Moved?)

    private var transport: RemoteTransport? = null
    private var job: Job? = null
    private var sending: Job? = null
    private var epoch = 0
    /** The smallest (this clock - the server's) seen on this connection: a press far above it is late (AC-8). */
    private var skew: Long? = null
    private val seen = ArrayDeque<String>()
    private var v = 1
    private var lastQueue: List<TrackRef> = emptyList()
    private var needQueue = true
    /** When the person started sound here (this clock), until the server has it. Past ten seconds it is no claim any more: another device's start may be the later one (AC-2). */
    private var claimAt: Long? = null
    private val claiming get() = claimAt?.let { mono() - it < CLAIM_MS } ?: false
    /** The server's clock at this device's last claim and at its last loss: what was said before them may still arrive, on the other connection. */
    private var claimedAt = 0L
    private var lostAt = 0L
    private var dirty = false
    private var scheduled = false
    private var flushing = false
    private val answers = ArrayDeque<Answer>()
    private var watched = false
    private var beat: (() -> Unit)? = null
    private var gone: (() -> Unit)? = null
    private var fresh: (() -> Unit)? = null
    private var settling: (() -> Unit)? = null
    /** Ends the wait before the next try of a connection that got nothing: an answered post says the server is there again. */
    private var reopen: (() -> Unit)? = null
    private var yielding: (() -> Unit)? = null
    /** The presses done on the real player are not starts by the person. */
    private var doing = 0
    private val waiters = mutableMapOf<String, CancellableContinuation<RemoteState?>>()
    private val holders = mutableSetOf<String>()

    init {
        remote.out = { id, d -> send(id, d) }
        remote.say = { say(it) }
        remote.takeOver = { scope.launch { takeHere(play = true) } }
    }

    /** What the screens draw and what the transport and queue controls press; and [out], where a start goes. They differ only while the other is quiet: a start is then this device's own (AC-17). */
    fun shown(own: PlayerControls?): PlayerControls? = if (role.value is Role.Remote || role.value is Role.Quiet) remote else own
    fun out(own: PlayerControls?): PlayerControls? = if (role.value is Role.Remote) remote else own

    fun strip(sounding: Boolean): Words? = when (val r = role.value) {
        is Role.Remote -> Words("${if (sounding) "Playing" else "Paused"} on ${r.name}", r.name, "Switch here")
        is Role.Quiet -> Words(if (r.why == Why.Answering) "${r.name} isn't answering" else "Was playing on ${r.name}", r.name, "Carry on here", quiet = true)
        Role.None, Role.Player -> null
    }

    // ---- The connection ----

    /** Who has a reason to be connected (the activity in front, the service while this is the player); the last to let go disconnects. */
    fun hold(who: String, on: Boolean, open: () -> RemoteTransport?) {
        if (on) holders += who else holders -= who
        if (holders.isEmpty()) disconnect() else if (!connected) open()?.let(::connect)
    }

    fun connect(t: RemoteTransport) {
        // A start with no connection yet made this the player; the claim goes out with the first answer, if it still wants to play.
        val started = if (local.wantsToPlay) claimAt else null
        disconnect()
        if (started != null) { claimAt = started; _role.value = Role.Player }
        transport = t; _settled.value = false
        settling = timers.after(SETTLE_MS) { _settled.value = true }
        val mine = epoch
        job = scope.launch { run(t, mine) }
    }

    /** Off, or out of reach for good: the player says it is closing (AC-3), a remote gets its own queue back (AC-19). */
    fun disconnect() {
        epoch++; job?.cancel(); job = null
        for (t in listOf(beat, gone, fresh, settling, yielding)) t?.invoke()
        beat = null; gone = null; fresh = null; settling = null; yielding = null
        val t = transport
        if (role.value == Role.Player && t != null) scope.launch { t.post(RemotePost(end = true)) }
        transport = null; _role.value = Role.None; _settled.value = true; _moving.value = false
        claimAt = null; claimedAt = 0; lostAt = 0; dirty = false; answers.clear(); watched = false; needQueue = true; seen.clear()
        waiters.values.forEach { it.resume(null) }
        waiters.clear()
        remote.reset()
    }

    /** Opens the stream, reads it, and opens it again: at once after a long one, else after 1, 2, 4 seconds up to 30 (impl-spec, the wire). */
    private suspend fun run(t: RemoteTransport, mine: Int) {
        var wait = 1_000L
        while (coroutineContext.isActive && epoch == mine) {
            skew = null; needQueue = true
            val opened = mono()
            var got = false
            t.live().takeWhile { epoch == mine }.collect { got = true; handle(it) }
            if (epoch != mine) return
            needQueue = true
            (role.value as? Role.Remote)?.let { r -> if (gone == null) gone = timers.after(GONE_MS) { gone = null; become(Role.Quiet(r.name, Why.Answering)); remote.live = false } }
            // One that ends at once each time (two devices restored from one backup share an id) is opened less and less.
            if (got && mono() - opened > 10_000) { wait = 1_000; continue }
            suspendCancellableCoroutine { c ->
                val cancel = timers.after(wait) { if (c.isActive) c.resume(Unit) }
                c.invokeOnCancellation { cancel() }
                reopen = if (got) null else ({ if (c.isActive) { cancel(); c.resume(Unit) } })
            }
            reopen = null
            wait = minOf(wait * 2, 30_000)
        }
    }

    // ---- What the server says ----

    private fun handle(e: RemoteEvent) {
        val diff = mono() - e.now
        skew = minOf(skew ?: diff, diff)
        settling?.invoke(); _settled.value = true; gone?.invoke(); gone = null
        when (val b = e.body) {
            is RemoteEvent.Body.State -> state(b.s, e.now)
            is RemoteEvent.Body.Press -> pressed(b.id, b.from, b.d, late = diff - (skew ?: diff) > LATE_MS)
            is RemoteEvent.Body.Watched -> { watched = b.on; if (b.on) { dirty = true; kick() }; rearm() }
            is RemoteEvent.Body.Lost -> if (e.now >= claimedAt) { lostAt = e.now; lost(b.to) }
            RemoteEvent.Body.Beat -> {}
        }
    }

    private fun state(s: RemoteState, now: Long) {
        fresh?.invoke(); fresh = null
        if (s.you) { become(Role.Player); remote.reset(); needQueue = true; dirty = true; kick(); return }
        // The person has just started sound here: the server has yet to read that, and says who it was before.
        if (claiming) { needQueue = true; dirty = true; kick(); return }
        val name = s.player
        if (name != null) {
            if (now <= claimedAt) return
            // Silent already when this device came: it was no remote of it, so there is no offer (AC-18). The queue comes once and is kept for when it answers.
            if (s.quiet && role.value == Role.None) { remote.apply(s); return }
            stop(name)
            become(if (s.quiet) Role.Quiet(name, Why.Answering) else Role.Remote(name))
            remote.apply(s)
            s.did?.let { waiters.remove(it)?.resume(s) }
            return
        }
        // A deploy forgot a paused player, and a paused post alone takes no role.
        if (s.fresh && role.value == Role.Player && !local.wantsToPlay) { claimAt = mono(); needQueue = true; dirty = true; kick(); return }
        when (val r = role.value) {
            is Role.Remote -> if (s.fresh) {
                // A deploy: what is shown stays a little, as the player reconnects and posts again.
                fresh = timers.after(GONE_MS) { fresh = null; become(Role.Quiet(r.name, Why.Over)); remote.live = false }
            } else { become(Role.Quiet(s.was ?: r.name, Why.Over)); remote.live = false }
            is Role.Quiet -> { become(Role.Quiet(s.was ?: r.name, Why.Over)); remote.live = false }
            Role.Player, Role.None -> {
                become(Role.None)
                if (local.playing || local.wantsToPlay) { needQueue = true; dirty = true; kick() }
            }
        }
    }

    private fun become(r: Role) { _role.value = r; rearm() }

    /** While a remote watches, the player posts every ten seconds, so the server knows it is there (impl-spec, is the player there). */
    private fun rearm() {
        beat?.invoke(); beat = null
        if (!watched || role.value != Role.Player) return
        beat = timers.after(BEAT_MS) { dirty = true; kick(); rearm() }
    }

    /** Another device has the music: this one is paused, a call's later resume included. */
    private fun stop(name: String) {
        val was = local.playing || local.wantsToPlay
        if (was || role.value == Role.Player || role.value == Role.None) act { local.pause() }
        if (was) say("Paused · now playing on $name")
    }

    private fun lost(to: String) {
        if (yielding != null) { yielding?.invoke(); yielding = null; local.handedOver() }      // what it played went along: no listen row here (AC-11)
        else stop(to)
        become(Role.Remote(to)); remote.reset()
    }

    // ---- The player's own starts ----

    /** The person started sound here (a press, the lock screen, the car, a headset); never the system's own: a restore, a track ending, audio focus. */
    fun started() { if (local.queue.isNotEmpty()) claim() }

    /** A list picked in the car or asked for by voice is about to be set: it plays here, so the play that follows is not the other device's music. */
    fun startedElsewhere() = claim()

    /** The service's own play after a wait (the network, a pause of calls): nothing while the music is on another device, and no start of the person's. */
    fun again(play: () -> Unit) { if (role.value is Role.None || role.value is Role.Player) act(play) }

    private fun claim() {
        if (doing > 0 || role.value == Role.Player) return
        claimAt = mono(); become(Role.Player); remote.reset()
    }

    /** A play from a controller that is not this app's own screen, while this device is a remote (AC-12): the music shown goes on from here instead. True when it did, and the play is refused. */
    fun playByOther(): Boolean {
        if (role.value !is Role.Remote && role.value !is Role.Quiet) return false
        scope.launch { takeHere(play = true) }
        return true
    }

    private fun act(f: () -> Unit) { doing++; try { f() } finally { doing-- } }

    // ---- The presses it is sent (the player) ----

    private fun pressed(id: String, from: String, d: RemoteDo, late: Boolean) {
        if (id in seen) return
        seen.addLast(id); if (seen.size > 50) seen.removeFirst()
        if (late) return
        var no = false
        fun edit(at: Int, f: () -> Unit) { if (at == currentV()) f() else no = true }
        when (d) {
            RemoteDo.Play -> { act { local.play() }; say("Playing from $from") }
            RemoteDo.Pause -> { act { local.pause() }; say("Paused from $from") }
            RemoteDo.Next -> act { local.next() }
            RemoteDo.Previous -> act { local.previous() }
            RemoteDo.Retry -> act { local.retry() }
            is RemoteDo.AlbumStep -> act { local.albumStep(d.by) }
            is RemoteDo.Seek -> act { local.seek(d.ms) }
            is RemoteDo.Jump -> edit(d.v) { act { local.jump(d.at) } }
            is RemoteDo.Remove -> edit(d.v) { act { local.remove(d.at) } }
            is RemoteDo.Move -> edit(d.v) { act { local.move(d.from, d.to) } }
            is RemoteDo.Clear -> edit(d.v) { act { local.clear() } }
            is RemoteDo.Start -> { act { local.start(d.queue, null, false) }; say("Playing from $from") }
            // The list it goes into is the player's own, and so is that list's line.
            is RemoteDo.Album -> { act { local.insertAlbum(d.refs, if (local.queue.isEmpty()) d.source else local.source) }; say("Playing from $from") }
            is RemoteDo.Add -> act { if (d.next) local.add(d.refs) else local.append(d.refs) }
            RemoteDo.Yield -> {
                val was = local.wantsToPlay
                act { local.pause() }
                scope.launch {
                    val moved = local.carry()
                    answers += Answer(id, false, moved)
                    // Nobody claimed in five seconds: nothing moved, and what played plays on (AC-15).
                    yielding = timers.after(YIELD_MS) { yielding = null; if (was) act { local.play() } }
                    kick()
                }
                return
            }
        }
        answers += Answer(id, no, null); kick()
    }

    // ---- What it posts (the player) ----

    /** The real player changed: one post a turn of the loop. */
    fun changed() { if (transport != null) { dirty = true; kick() } }

    /** Changes in one turn of the run loop are one post. */
    private fun kick() {
        if (scheduled) return
        scheduled = true
        scope.launch { flush() }
    }

    /** One post in flight at a time, in order; what is posted is the state as it is when its turn comes, so the newest wins. */
    private suspend fun flush() {
        scheduled = false
        if (flushing) return
        flushing = true
        try {
            val mine = epoch
            while (true) {
                val t = transport ?: break
                val p: RemotePost?
                if (answers.isNotEmpty()) { dirty = false; p = build(answers.removeFirst()) } else if (dirty) { dirty = false; p = build(null) } else break
                if (p == null) continue
                val r = t.post(p)
                if (epoch != mine) { dirty = true; kick(); return }
                reply(r, p)
            }
        } finally { flushing = false }
    }

    private fun currentV(): Int {
        val q = local.queue
        if (q != lastQueue) { v++; lastQueue = q; needQueue = true }
        return v
    }

    private fun build(a: Answer?): RemotePost? {
        val q = local.queue
        // A start whose list is still to be set ends nothing.
        if (q.isEmpty()) return if (role.value == Role.Player && !claiming) RemotePost(end = true) else null
        // shortcut: past 5,000 tracks the server would refuse the queue; such a device is not offered to its others, page the queue if anyone has one.
        if (q.size > MAX_TRACKS) return null
        val version = currentV()
        val sounding = local.playing && local.wantsToPlay; val starting = local.starting
        // A device that is not the player and not sounding says nothing (the server would refuse it, and a remote's paused queue is its own).
        if (!(a != null || claiming || role.value == Role.Player || sounding || starting)) return null
        val claim = claiming
        return RemotePost(claim = claim, v = version, sounding = sounding, starting = starting, index = local.index, positionMs = local.positionMs, durationMs = local.durationMs, note = local.note ?: "",
            queue = q.takeIf { needQueue || claim }, source = if (needQueue || claim) local.source else "",
            did = a?.id, no = a?.no ?: false, plays = a?.moved?.plays ?: 0, playedS = a?.moved?.playedS ?: 0, heard = a?.moved?.heard ?: false)
    }

    private fun reply(r: RemoteReply, p: RemotePost) {
        if (r != RemoteReply.Failed) reopen?.invoke()
        when (r) {
            is RemoteReply.Ok -> {
                if (p.claim) { claimAt = null; claimedAt = r.now } else if (r.now < lostAt) return
                if (p.end) { become(Role.None); return }
                // A queue that changed while this one was on its way is still to be sent.
                if (p.queue != null && p.v == v) needQueue = false
                if (p.claim || p.sounding || role.value == Role.Player) become(Role.Player)
            }
            is RemoteReply.Conflict -> {
                claimAt = null
                val name = r.player ?: "another device"
                stop(name)
                // The server sends the player's state with this, and the stream may have brought it first.
                if (role.value is Role.Remote) return
                become(Role.Remote(name)); remote.reset()
            }
            RemoteReply.Failed -> if (claiming) timers.after(RETRY_MS) { dirty = true; kick() }
        }
    }

    // ---- The presses it sends (a remote) ----

    /** Presses go one after another, in the order pressed: a jump after a remove must not overtake it. */
    private fun send(id: String, d: RemoteDo) {
        val t = transport ?: return remote.refused(id)
        val before = sending
        sending = scope.launch {
            before?.join()
            // Given up on while it waited behind another: it must not be done after all (AC-8).
            if (!remote.waits(id)) return@launch
            if (t.press(id, d) is RemoteReply.Ok) return@launch
            remote.refused(id); waiters.remove(id)?.resume(null)
        }
    }

    /**
     * Switch here (a remote) and Carry on here (the player went quiet): the queue this device holds starts here at the place, and this device claims before the track has loaded (AC-15, AC-17).
     * [play]: a Play pressed on this device's own controls plays, where Switch here leaves paused music paused (AC-12).
     */
    suspend fun takeHere(play: Boolean = false) {
        when (val r = role.value) {
            is Role.Remote -> {
                if (_moving.value || remote.queue.isEmpty()) return
                _moving.value = true
                try {
                    val was = remote.wantsToPlay
                    val id = remote.ask(RemoteDo.Yield, quiet = true)
                    val answered: RemoteState? = suspendCancellableCoroutine { c ->
                        waiters[id] = c
                        timers.after(YIELD_MS) { waiters.remove(id)?.resume(null) }
                    }
                    if (answered == null || answered.no || remote.queue.isEmpty()) { say("Couldn't move the music here. It's still on ${r.name}."); return }
                    val q = SavedQueue(remote.source, remote.queue, answered.index, answered.positionMs)
                    claim()
                    local.start(q, Moved(answered.plays, answered.playedS, answered.heard), paused = !was && !play)
                } finally { _moving.value = false }
            }
            is Role.Quiet -> {
                if (remote.queue.isEmpty()) return
                val q = SavedQueue(remote.source, remote.queue, remote.index, remote.positionMs)
                claim()
                local.start(q, null, false)
            }
            Role.None, Role.Player -> return
        }
    }

    private companion object {
        const val LATE_MS = 5_000L; const val MAX_TRACKS = 5_000; const val CLAIM_MS = 10_000L; const val SETTLE_MS = 2_000L; const val GONE_MS = 15_000L
        const val BEAT_MS = 10_000L; const val YIELD_MS = 5_000L; const val RETRY_MS = 2_000L
    }
}

/** Only the person's own start claims (AC-2): not audio focus lost and returned (a call), a headset unplugged or a track ending. */
fun startsByPerson(playWhenReady: Boolean, reason: Int) = playWhenReady && reason == androidx.media3.common.Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST
