package dev.bandpass.spike

import android.net.Uri
import android.util.Log
import android.webkit.ConsoleMessage
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

const val TAG = "BPSPIKE"
const val HOME = "https://bandcamp.com/"

// Runs in the bandcamp.com page. Reports shapes only: statuses, booleans, key names; no ids, names or paths (BP-3).
// The stream url goes to native for spike 2 and is never logged.
val PROBE = """
(async () => {
  const challenge = (s) => /client challenge/i.test(s || "");
  const out = { challengeTitle: challenge(document.title), challengeBody: challenge((document.body && document.body.innerText || "").slice(0, 2000)),
    crumbs: !!document.querySelector("meta#js-crumbs-data"), pagedata: !!document.querySelector("#pagedata"), ua: navigator.userAgent };
  async function probe(name, path, init) {
    try {
      const r = await fetch(path, Object.assign({ credentials: "same-origin", headers: { accept: "application/json" } }, init || {}));
      const t = await r.text();
      let j = null; try { j = JSON.parse(t); } catch (e) {}
      out[name] = { status: r.status, json: j !== null, keys: j && typeof j === "object" ? Object.keys(j).slice(0, 8) : null, challenge: challenge(t.slice(0, 4000)) };
      return j;
    } catch (e) { out[name] = { error: String(e && e.name) }; return null; }
  }
  const album = await probe("tralbum", "/api/mobile/24/tralbum_details?band_id=858549299&tralbum_type=a&tralbum_id=429290614");
  const track = album && Array.isArray(album.tracks) && album.tracks.find((t) => t.streaming_url && t.streaming_url["mp3-128"]);
  out.stream = track ? track.streaming_url["mp3-128"] : null;
  const summary = await probe("summary", "/api/fan/2/collection_summary");
  out.loggedIn = !!(summary && summary.fan_id);
  if (out.loggedIn) await probe("feed", "/fan_dash_feed_updates", { method: "POST", headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ fan_id: String(summary.fan_id), older_than: String(Math.floor(Date.now() / 1000)) }).toString() });
  BPSpike.postMessage(JSON.stringify(out));
})();
"""

/** Shared by the visible activity and the headless worker. mode: default | stripped (no X-Requested-With) | chrome (stripped, no wv UA tokens). */
fun configure(web: WebView, mode: String, script: String = PROBE, onResult: (String) -> Unit) {
    val s = web.settings
    s.javaScriptEnabled = true
    s.domStorageEnabled = true
    s.mediaPlaybackRequiresUserGesture = false
    CookieManager.getInstance().setAcceptCookie(true)
    val headerControl = WebViewFeature.isFeatureSupported(WebViewFeature.REQUESTED_WITH_HEADER_ALLOW_LIST)
    if (mode != "default" && headerControl) WebSettingsCompat.setRequestedWithHeaderOriginAllowList(s, emptySet())
    if (mode == "chrome") s.userAgentString = s.userAgentString.replace("; wv", "").replace(" Version/4.0", "")
    val allow = if (headerControl) WebSettingsCompat.getRequestedWithHeaderOriginAllowList(s).toString() else "n/a"
    Log.i(TAG, "config mode=$mode headerControl=$headerControl allowList=$allow ua=${s.userAgentString}")
    WebViewCompat.addWebMessageListener(web, "BPSpike", setOf("https://bandcamp.com")) { _, message, _, _, _ -> message.data?.let(onResult) }
    web.webViewClient = object : WebViewClient() {
        override fun onReceivedError(view: WebView, req: android.webkit.WebResourceRequest, err: android.webkit.WebResourceError) {
            if (req.isForMainFrame) Log.w(TAG, "main frame error code=${err.errorCode} ${err.description}")
        }
        override fun onPageFinished(view: WebView, url: String) {
            CookieManager.getInstance().flush()
            val host = Uri.parse(url).host
            Log.i(TAG, "page finished host=$host challengeTitle=${view.title?.contains("challenge", true)}")
            if (host == "bandcamp.com") view.evaluateJavascript(script, null)
        }
    }
    web.webChromeClient = object : WebChromeClient() {
        override fun onConsoleMessage(m: ConsoleMessage): Boolean {
            if (m.messageLevel() == ConsoleMessage.MessageLevel.ERROR) Log.w(TAG, "console error: ${m.message().take(200)}")
            return true
        }
    }
}

// Hearts the fixture album and un-hearts it, the way src/host/wishlist.ts does (crumb from the page, one challenge replay).
// Refuses if the album is already in the collection, so it never removes a heart the person made. Reports booleans only.
val WISH = """
(async () => {
  const KEY = "a429290614", base = { item_id: "429290614", item_type: "a", band_id: "858549299" };
  const out = {};
  const summary = async () => (await (await fetch("/api/fan/2/collection_summary", { credentials: "same-origin" })).json());
  const crumbs = (() => { try { return JSON.parse(document.querySelector("meta#js-crumbs-data").getAttribute("data-crumbs")); } catch (e) { return {}; } })();
  async function post(path, form) {
    let crumb = crumbs[path] || null;
    for (let i = 0; i < 2; i++) {
      const r = await fetch("/" + path, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(crumb ? Object.assign({}, form, { crumb }) : form).toString() });
      const j = await r.json().catch(() => null);
      if (j && j.ok) return { status: r.status, ok: true, replayed: i > 0 };
      if (j && j.crumb && i === 0) { crumb = j.crumb; continue; }
      return { status: r.status, ok: false, error: j && j.error };
    }
  }
  const s0 = await summary();
  const form = Object.assign({ fan_id: String(s0.fan_id) }, base);
  out.pageCrumb = !!crumbs.collect_item_cb;
  out.before = KEY in s0.collection_summary.tralbum_lookup;
  if (out.before) { out.skipped = "already in collection"; BPSpike.postMessage(JSON.stringify(out)); return; }
  out.collect = await post("collect_item_cb", form);
  out.afterCollect = KEY in (await summary()).collection_summary.tralbum_lookup;
  out.uncollect = await post("uncollect_item_cb", form);
  out.afterUncollect = KEY in (await summary()).collection_summary.tralbum_lookup;
  BPSpike.postMessage(JSON.stringify(out));
})();
"""
