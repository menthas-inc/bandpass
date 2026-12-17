package dev.bandpass.play

import dev.bandpass.sync.RemoteDo
import dev.bandpass.sync.RemoteState
import java.util.UUID
import kotlinx.coroutines.flow.MutableStateFlow

/**
 * Spec 038: the player of another device, with the face of this one's ([PlayerControls]): what the server last said, and every press sent to the wire.
 * It resolves and loads nothing (AC-14); the queue it shows is the other's, and the device's own is untouched (AC-19).
 * The place is read as of now, never ticked: where the player said it was, and while it sounds the time since.
 */
class RemoteControls(private val timers: Timers, private val mono: () -> Long) : PlayerControls {
    override var index = 0; private set
    override var queue: List<TrackRef> = emptyList(); private set
    override var note: String? = null; private set
    var name = ""; private set
    /** The line the player says its queue came from; it moves with the music (AC-15). */
    override var source = ""; private set
    private var sounding = false
    private var reported = false
    /** A start or a step is out and not yet answered: its ring (AC-8). */
    private var waiting = false
    private var v = 0
    private var baseMs = 0L
    private var cameAt = 0L
    override var durationMs = 0L; private set

    /** False while the player is quiet: its place stands still, and only Play (Carry on here) does anything. */
    var live = true
        set(on) { if (field && !on) { baseMs = positionMs; cameAt = mono() }; field = on }
    /** Counts what the screens read changing, so they draw it at once and not at the next tick. */
    val changes = MutableStateFlow(0)
    private fun bump() { changes.value++ }
    internal var out: (String, RemoteDo) -> Unit = { _, _ -> }
    internal var say: (String) -> Unit = {}
    internal var takeOver: () -> Unit = {}

    /** The same line as a remote draws it (AC-20); nothing when this is no remote. */
    val line get() = if (name.isEmpty()) "" else if (source.isEmpty()) "Playing on $name" else "$source · on $name"
    override val wantsToPlay get() = live && (sounding || reported)
    override val playing get() = live && sounding
    override val starting get() = live && ((reported && !sounding) || waiting)
    override val current get() = queue.getOrNull(index)
    override val positionMs get() = (baseMs + if (sounding && live) mono() - cameAt else 0L).let { if (durationMs > 0) minOf(it, durationMs) else it }

    /** Still waited for: not yet answered nor given up on. */
    internal fun waits(id: String) = id in pending

    private class Pending(val rings: Boolean, val quiet: Boolean, val edit: Boolean, val cancel: () -> Unit, val undo: (() -> Unit)?)
    private val pending = mutableMapOf<String, Pending>()

    // ---- What the server says ----

    internal fun apply(s: RemoteState) {
        s.player?.let { name = it }
        s.queue?.let { queue = it; source = s.source }
        index = if (s.index in queue.indices) s.index else 0
        v = s.v; sounding = s.sounding; reported = s.starting; note = s.note.ifEmpty { null }
        baseMs = s.positionMs + if (s.sounding) s.ageMs else 0L; cameAt = mono(); durationMs = s.durationMs
        live = !s.quiet
        bump()
        s.did?.let { did ->
            pending.remove(did)?.let { p ->
                p.cancel(); refresh()
                if (s.no && !p.quiet) say(if (p.edit) "The queue changed on $name. Try again." else "$name didn't take that. Nothing changed.")
            }
        }
    }

    /** The role ended or changed: nothing of the other's is kept. */
    internal fun reset() {
        pending.values.forEach { it.cancel() }
        pending.clear(); waiting = false
        queue = emptyList(); index = 0; source = ""; note = null; name = ""; sounding = false; reported = false; v = 0; live = true
        baseMs = 0; durationMs = 0
        bump()
    }

    private fun refresh() { waiting = pending.values.any { it.rings } }

    // ---- Presses ----

    /** One press, answered by its `did` or given up on after five seconds (AC-8). [undo] puts back what was drawn at once. */
    internal fun ask(d: RemoteDo, rings: Boolean = false, quiet: Boolean = false, edit: Boolean = false, undo: (() -> Unit)? = null): String {
        val id = UUID.randomUUID().toString()
        pending[id] = Pending(rings, quiet, edit, timers.after(5_000) { refused(id) }, undo)
        refresh(); bump(); out(id, d)
        return id
    }

    /** Not taken: the five seconds, or a server that said no. */
    internal fun refused(id: String) {
        val p = pending.remove(id) ?: return
        p.cancel(); p.undo?.invoke(); refresh(); bump()
        if (!p.quiet) say("$name didn't take that. Nothing changed.")
    }

    override fun play(refs: List<TrackRef>, source: String, start: Int) {
        if (refs.isEmpty()) return
        ask(RemoteDo.Start(SavedQueue(source, refs, start.coerceIn(0, refs.size - 1), 0)), rings = true)
    }
    override fun insertAlbum(refs: List<TrackRef>, source: String) { if (refs.isNotEmpty()) ask(RemoteDo.Album(refs, source), rings = true) }
    override fun add(refs: List<TrackRef>) { if (refs.isNotEmpty()) ask(RemoteDo.Add(refs, next = true)) }
    override fun append(refs: List<TrackRef>) { if (refs.isNotEmpty()) ask(RemoteDo.Add(refs, next = false)) }
    override fun remove(i: Int) { if (live) ask(RemoteDo.Remove(v, i), edit = true) }
    override fun move(from: Int, to: Int) { if (live) ask(RemoteDo.Move(v, from, to), edit = true) }
    override fun clear() { if (live) ask(RemoteDo.Clear(v), edit = true) }
    override fun jump(i: Int) { if (live) ask(RemoteDo.Jump(v, i), rings = true, edit = true) }
    /** Drawn at once, and put back when it was not taken. */
    override fun seek(ms: Long) {
        if (!live) return
        val was = baseMs to cameAt
        baseMs = maxOf(0, ms); cameAt = mono()
        ask(RemoteDo.Seek(baseMs), undo = { baseMs = was.first; cameAt = was.second })
    }
    override fun play() { if (live) ask(RemoteDo.Play, rings = true) else takeOver() }
    override fun pause() { if (live) ask(RemoteDo.Pause) }
    override fun toggle() { if (wantsToPlay) pause() else play() }
    override fun next() { if (live) ask(RemoteDo.Next, rings = true) }
    override fun previous() { if (live) ask(RemoteDo.Previous, rings = true) }
    override fun albumStep(delta: Int) { if (live) ask(RemoteDo.AlbumStep(delta), rings = true) }
    override fun retry() { if (live) ask(RemoteDo.Retry, rings = true) }
}
