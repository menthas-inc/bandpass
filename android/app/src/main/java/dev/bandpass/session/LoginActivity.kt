package dev.bandpass.session

import android.annotation.SuppressLint
import android.content.Intent
import android.os.Bundle
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.lifecycle.lifecycleScope
import dev.bandpass.Bandpass
import dev.bandpass.bandcamp.Engine
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Summary
import kotlinx.coroutines.launch

/**
 * Bandcamp's own login page, shown on a press (feature spec item 2, AC-1). Bandpass never reads the form; the session lands in
 * the shared cookie store and is checked through the engine. Back goes back in the page and, from its first page, closes it (spec 037 AC-5): the app is still there under it.
 */
class LoginActivity : ComponentActivity() {
    private var checking = false
    private var done = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val web = WebView(this)
        Engine.harden(web.settings)
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true) // the captcha frame needs its own cookies
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = when (LoginRules.decide(request.url)) {
                LoginRules.Go.Stay -> false
                LoginRules.Go.Browser -> { if (request.isForMainFrame) runCatching { startActivity(Intent(Intent.ACTION_VIEW, request.url).addCategory(Intent.CATEGORY_BROWSABLE)) }; true }
                LoginRules.Go.Refuse -> true
            }
            override fun onPageFinished(view: WebView, url: String) {
                CookieManager.getInstance().flush()
                if (LoginRules.mayBeDone(android.net.Uri.parse(url))) check()
            }
            override fun onReceivedSslError(view: WebView, handler: android.webkit.SslErrorHandler, error: android.net.http.SslError) = handler.cancel()
        }
        web.setDownloadListener { _, _, _, _, _ -> }
        onBackPressedDispatcher.addCallback(this) { if (web.canGoBack()) web.goBack() else finish() }
        setContentView(web)
        web.loadUrl("https://bandcamp.com/login")
    }

    private fun check() {
        if (checking || done) return
        checking = true
        lifecycleScope.launch {
            val engine = Engine.get(this@LoginActivity)
            engine.reload() // pick up the new session in the parked page
            val me = Summary.fetch(Bandpass.press(this@LoginActivity))
            checking = false
            if (me is Got.Ok) { done = true; Session.loggedIn(me.value.fanId); setResult(RESULT_OK); finish() }
        }
    }

    override fun onPause() {
        CookieManager.getInstance().flush()
        super.onPause()
    }
}
