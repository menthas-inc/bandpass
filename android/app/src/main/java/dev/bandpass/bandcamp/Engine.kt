package dev.bandpass.bandcamp

import android.annotation.SuppressLint
import android.content.Context
import android.net.Uri
import android.util.Log
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import dev.bandpass.BuildConfig
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong

/** The one place a Bandcamp request is made from (impl-spec, the engine). Anything that calls Bandcamp takes this. */
fun interface Caller {
    suspend fun call(request: Request): Reply
}

/**
 * One hidden web view parked on https://bandcamp.com, never attached to a window. Its API is suspend; the web view
 * is created and driven on the main thread whoever calls (the activity, the media service, the worker).
 */
class Engine private constructor(private val app: Context) : Caller {
    @Volatile private var web: WebView? = null
    @Volatile private var ready = CompletableDeferred<Unit>()
    private val main = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var idle: Job? = null
    private val pending = ConcurrentHashMap<Long, CompletableDeferred<Reply>>()
    private val ids = AtomicLong()

    override suspend fun call(request: Request): Reply = call(request, TIMEOUT_MS)

    /** [timeoutMs] is for the on-device test of a reply that never comes. */
    suspend fun call(request: Request, timeoutMs: Long): Reply {
        if (request.resolve) return withContext(Dispatchers.IO) {
            // The owner's redirect only: the web view's cookies for bandcamp.com (the login), read now and handed on, never kept.
            StreamRedirect.resolve(request.path, cookie = if (request.asOwner) android.webkit.CookieManager.getInstance().getCookie(Bridge.ORIGIN) else null)
        }
        val id = ids.incrementAndGet()
        val answer = CompletableDeferred<Reply>().also { pending[id] = it }
        return try {
            withTimeout(timeoutMs) {
                withContext(Dispatchers.Main.immediate) { idle?.cancel(); ensureWeb() }
                ready.await()
                withContext(Dispatchers.Main.immediate) { web!!.evaluateJavascript(Bridge.callScript(id, request), null) }
                answer.await()
            }
        } catch (e: kotlinx.coroutines.TimeoutCancellationException) {
            // The page never came up (loaded with no signal): drop it, so the next call loads it again rather than waiting on it (the subway, 2026-12-13).
            main.launch { if (!ready.isCompleted) close() }
            Reply(id, 0)
        } finally {
            pending.remove(id)
            // The logged-in page polls Bandcamp's feed by itself; close it when Bandpass is not calling (host-page review).
            main.launch { idle?.cancel(); idle = main.launch { delay(IDLE_MS); if (pending.isEmpty()) close() } }
        }
    }

    /** What the idle timer does, for the on-device test. */
    @androidx.annotation.VisibleForTesting fun closeIdle() = close()

    private fun close() {
        web?.destroy()
        web = null
        ready = CompletableDeferred()
    }

    /** Loads the parked page again (a challenge, a stale crumb). Waiting calls continue once it is ready. */
    suspend fun reload() = withContext(Dispatchers.Main.immediate) {
        ready = CompletableDeferred()
        // A page closed for idling is loaded by ensureWeb itself: a second load let the first one's finish release a call into a page about to be replaced (2026-11-03).
        web?.loadUrl(HOME) ?: ensureWeb()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun ensureWeb(): WebView = web ?: WebView(app).also { w ->
        web = w
        park(w.settings)
        WebViewCompat.addDocumentStartJavaScript(w, Bridge.SCRIPT, setOf(Bridge.ORIGIN))
        WebViewCompat.addWebMessageListener(w, Bridge.NAME, setOf(Bridge.ORIGIN)) { _, message, origin, isMainFrame, _ ->
            if (!Bridge.trusted(origin.toString(), isMainFrame)) return@addWebMessageListener
            val reply = message.data?.let(Bridge::reply) ?: return@addWebMessageListener
            pending[reply.id]?.complete(reply)
        }
        w.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = !isBandcamp(request.url)
            override fun onPageFinished(view: WebView, url: String) {
                CookieManager.getInstance().flush()
                // onPageFinished fires more than once per load: the deferred completes once; a page dropped below never completes the next one's.
                if (view === web && isBandcamp(Uri.parse(url))) ready.complete(Unit)
            }
            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: android.webkit.WebResourceError) {
                // The page itself failed (no signal, a station's sign-in page): drop it, so the next call loads it again.
                if (request.isForMainFrame && view === web) close()
            }
            override fun onReceivedSslError(view: WebView, handler: android.webkit.SslErrorHandler, error: android.net.http.SslError) = handler.cancel()
        }
        w.setDownloadListener { _, _, _, _, _ -> }
        w.loadUrl(HOME)
        Log.i(TAG, "engine start")
    }

    companion object {
        const val HOME = "https://bandcamp.com/"
        const val TIMEOUT_MS = 15_000L
        private const val IDLE_MS = 120_000L
        private const val TAG = "Bandpass"

        @Volatile private var instance: Engine? = null
        fun get(context: Context): Engine = instance ?: synchronized(this) { instance ?: Engine(context.applicationContext).also { instance = it } }

        fun isBandcamp(url: Uri) = url.scheme == "https" && url.host == "bandcamp.com" && url.port == -1

        /** The parked page makes JSON calls only: no images, which were 2.3 MB of a 4.1 MB cold load (A2, measured 2026-11-02). */
        fun park(s: WebSettings) {
            harden(s)
            s.blockNetworkImage = true
        }

        /** Shared by the engine and the login view (impl-spec, settings on both web views). */
        @SuppressLint("SetJavaScriptEnabled")
        fun harden(s: WebSettings) {
            s.javaScriptEnabled = true
            s.domStorageEnabled = true
            s.allowFileAccess = false
            s.allowContentAccess = false
            s.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            s.setSupportMultipleWindows(false)
            s.javaScriptCanOpenWindowsAutomatically = false
            s.setGeolocationEnabled(false)
            s.mediaPlaybackRequiresUserGesture = true
            if (WebViewFeature.isFeatureSupported(WebViewFeature.SAFE_BROWSING_ENABLE)) WebSettingsCompat.setSafeBrowsingEnabled(s, true)
            WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        }
    }
}
