package dev.bandpass

import android.content.Context
import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Engine
import dev.bandpass.bandcamp.Pace
import dev.bandpass.bandcamp.Pacer
import dev.bandpass.data.Db
import dev.bandpass.data.RoomPacingStore
import dev.bandpass.data.Settings
import dev.bandpass.play.Hearts
import dev.bandpass.session.Session

/** The app's one graph: the database, the engine and the pacer every Bandcamp call goes through (AC-32). */
object Bandpass {
    /** Work that outlives a screen: the backfill. */
    val scope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob() + kotlinx.coroutines.Dispatchers.Default)
    @Volatile private var pacer: Pacer? = null
    @Volatile private var hearts: Hearts? = null

    fun db(context: Context) = Db.get(context)
    fun settings(context: Context) = Settings(context.applicationContext)

    fun pacer(context: Context): Pacer = pacer ?: synchronized(this) {
        pacer ?: Engine.get(context).let { engine ->
            Pacer(caller = engine, store = RoomPacingStore(db(context).pacing()), reload = { engine.reload() })
        }.also { pacer = it }
    }

    fun hearts(context: Context): Hearts = hearts ?: synchronized(this) {
        hearts ?: Hearts(db(context)) { (Session.current.value as? Session.State.In)?.fanId }.also { hearts = it }
    }

    /** Work the person did not press: two seconds apart. */
    fun background(context: Context): Call = { pacer(context).call(it, Pace.Background) }
    /** The person's own press: one second apart. */
    fun press(context: Context): Call = { pacer(context).call(it, Pace.Press) }

}
