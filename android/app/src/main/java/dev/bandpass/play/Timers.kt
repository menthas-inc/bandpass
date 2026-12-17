package dev.bandpass.play

import android.os.Handler
import android.os.Looper

/** Every wait of the remote control runs on a clock it is given (038), so a test never waits. [after] answers how to cancel. */
fun interface Timers { fun after(ms: Long, f: () -> Unit): () -> Unit }

/** The app's: the main thread's own handler. */
object HandlerTimers : Timers {
    private val handler by lazy { Handler(Looper.getMainLooper()) }
    override fun after(ms: Long, f: () -> Unit): () -> Unit { val r = Runnable(f); handler.postDelayed(r, ms); return { handler.removeCallbacks(r) } }
}
