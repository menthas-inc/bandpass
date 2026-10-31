package dev.bandpass

import android.content.Context
import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Engine
import dev.bandpass.bandcamp.Pace
import dev.bandpass.bandcamp.Pacer
import dev.bandpass.data.Db
import dev.bandpass.data.RoomPacingStore
import dev.bandpass.data.Settings

/** The app's one graph: the database, the engine and the pacer every Bandcamp call goes through (AC-32). */
object Bandpass {
    @Volatile private var pacer: Pacer? = null

    fun db(context: Context) = Db.get(context)
    fun settings(context: Context) = Settings(context.applicationContext)

    fun pacer(context: Context): Pacer = pacer ?: synchronized(this) {
        pacer ?: Engine.get(context).let { engine ->
            Pacer(caller = engine, store = RoomPacingStore(db(context).pacing()), reload = { engine.reload() })
        }.also { pacer = it }
    }

    /** Work the person did not press: two seconds apart. */
    fun background(context: Context): Call = { pacer(context).call(it, Pace.Background) }
    /** The person's own press: one second apart. */
    fun press(context: Context): Call = { pacer(context).call(it, Pace.Press) }

}
