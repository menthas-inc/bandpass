package dev.bandpass.spike

import android.app.Activity
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.webkit.CookieManager
import android.webkit.WebStorage
import android.webkit.WebView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.work.Constraints
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.workDataOf
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

// adb shell am start -S -n dev.bandpass.spike/.MainActivity --es mode chrome [--ez clear true] [--es action headless --ei delay 60]
class MainActivity : Activity() {
    private var player: ExoPlayer? = null
    private lateinit var status: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val mode = intent.getStringExtra("mode") ?: "chrome"
        if (intent.getStringExtra("action") == "headless") {
            val delay = intent.getIntExtra("delay", 60).toLong()
            WorkManager.getInstance(this).enqueue(OneTimeWorkRequestBuilder<HeadlessWorker>().setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).setInitialDelay(delay, TimeUnit.SECONDS).setInputData(workDataOf("mode" to mode)).build())
            Log.i(TAG, "headless enqueued in ${delay}s mode=$mode")
            finish()
            return
        }
        if (intent.getBooleanExtra("clear", false)) {
            CookieManager.getInstance().removeAllCookies(null)
            WebStorage.getInstance().deleteAllData()
            Log.i(TAG, "cleared cookies and storage")
        }
        nativeControl()
        status = TextView(this).apply { text = "mode=$mode"; setPadding(24, 48, 24, 8) }
        val web = WebView(this)
        if (intent.getStringExtra("action") == "wishlist") configure(web, mode, WISH) { data -> Log.i(TAG, "wish $data") }
        else configure(web, mode) { data -> onProbe(data) }
        setContentView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(status)
            addView(web, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))
        })
        web.loadUrl(HOME)
    }

    private fun onProbe(data: String) {
        val j = JSONObject(data)
        val stream = j.optString("stream").takeIf { it.startsWith("https://") }
        j.remove("stream")
        j.put("streamFound", stream != null)
        Log.i(TAG, "probe $j")
        status.text = "challenge=${j.optBoolean("challengeBody")} loggedIn=${j.optBoolean("loggedIn")} tralbum=${j.optJSONObject("tralbum")?.optInt("status")} feed=${j.optJSONObject("feed")?.optInt("status")}"
        if (stream != null && player == null) testStream(stream)
    }

    /** The control: a plain non-browser client on the same phone and network, expected to get the challenge. */
    private fun nativeControl() = thread {
        try {
            val c = URL(HOME).openConnection() as HttpURLConnection
            val body = (if (c.responseCode < 400) c.inputStream else c.errorStream)?.bufferedReader()?.readText()?.take(4000) ?: ""
            Log.i(TAG, "native control status=${c.responseCode} challenge=${body.contains("client challenge", true)}")
        } catch (e: Exception) { Log.w(TAG, "native control ${e.javaClass.simpleName}") }
    }

    /** Spike 2: native clients on the signed stream url. The url itself is never logged. */
    private fun testStream(url: String) {
        thread {
            try {
                val c = URL(url).openConnection() as HttpURLConnection
                c.instanceFollowRedirects = true
                c.setRequestProperty("Range", "bytes=0-4095")
                val bytes = c.inputStream.readBytes().size
                Log.i(TAG, "stream native GET status=${c.responseCode} type=${c.contentType} finalHost=${c.url.host} bytes=$bytes")
            } catch (e: Exception) { Log.w(TAG, "stream native GET ${e.javaClass.simpleName}") }
        }
        val p = ExoPlayer.Builder(this).build().also { player = it }
        p.volume = 0.3f
        p.addListener(object : Player.Listener {
            override fun onPlaybackStateChanged(state: Int) { Log.i(TAG, "exo state=$state position=${p.currentPosition}") }
            override fun onIsPlayingChanged(isPlaying: Boolean) { Log.i(TAG, "exo playing=$isPlaying") }
            override fun onPlayerError(error: PlaybackException) { Log.w(TAG, "exo error=${error.errorCodeName} cause=${error.cause?.javaClass?.simpleName}") }
        })
        p.setMediaItem(MediaItem.fromUri(url))
        p.prepare()
        p.play()
        Handler(Looper.getMainLooper()).postDelayed({ Log.i(TAG, "exo after 8s position=${p.currentPosition} playing=${p.isPlaying}"); p.stop() }, 8000)
    }

    override fun onPause() {
        CookieManager.getInstance().flush()
        super.onPause()
    }

    override fun onDestroy() {
        player?.release()
        super.onDestroy()
    }
}
