package dev.bandpass.spike

import android.content.Context
import android.os.PowerManager
import android.util.Log
import android.webkit.WebView
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.coroutines.resume

/** Spike 3: a WebView with no window, made inside a WorkManager job while the app is in the background. */
class HeadlessWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val pm = applicationContext.getSystemService(PowerManager::class.java)
        Log.i(TAG, "headless start interactive=${pm.isInteractive} idle=${pm.isDeviceIdleMode}")
        val result = withContext(Dispatchers.Main) {
            var web: WebView? = null
            val r = withTimeoutOrNull(90_000) {
                suspendCancellableCoroutine { cont ->
                    web = WebView(applicationContext).also { w ->
                        configure(w, inputData.getString("mode") ?: "chrome") { data -> if (cont.isActive) cont.resume(data) }
                        w.loadUrl(HOME)
                    }
                }
            }
            web?.destroy()
            r
        }
        Log.i(TAG, "headless probe ${result?.replace(Regex("\"stream\":\"[^\"]*\""), "\"stream\":\"<redacted>\"") ?: "timeout"}")
        return Result.success()
    }
}
