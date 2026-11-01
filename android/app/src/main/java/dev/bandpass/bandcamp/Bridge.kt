package dev.bandpass.bandcamp

import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.builtins.serializer

/** One same-origin call, run by the page's own fetch with the person's session. The path is ours; the rest is data. */
@Serializable
data class Request(
    val path: String,
    val method: String = "GET",
    val form: Map<String, String>? = null,
    val json: JsonObject? = null,
    val headers: Map<String, String>? = null,
    /** Adds the page's crumb for this path (`collect_item_cb`) to the form, read at call time and never returned. */
    val crumbFor: String? = null,
    /** Follows the path's redirect and answers the final URL as the body, never the content (the stream, impl-spec Open call 1). */
    val resolve: Boolean = false,
)

/** What the page hands back: status, content type, Retry-After and the body as text. Status 0 is a network failure. */
@Serializable
data class Reply(val id: Long, val status: Int, val type: String = "", val retryAfter: String? = null, val body: String = "")

/** The bridge between native code and the parked bandcamp.com page (impl-spec, the engine). */
object Bridge {
    const val ORIGIN = "https://bandcamp.com"
    const val NAME = "BPBridge"
    private val json = Json { ignoreUnknownKeys = true }

    /** Only Bandcamp's own top frame may talk to native code; never a band's subdomain, never an iframe. */
    fun trusted(sourceOrigin: String, isMainFrame: Boolean) = isMainFrame && sourceOrigin == ORIGIN

    fun reply(message: String): Reply? = runCatching { json.decodeFromString<Reply>(message) }.getOrNull()

    /** The request crosses as one quoted JSON string; nothing is ever interpolated into script source (SEC-1). */
    fun callScript(id: Long, request: Request) = "__bp.call($id,${json.encodeToString(String.serializer(), json.encodeToString(request))})"

    /** Installed at document start on https://bandcamp.com only. */
    val SCRIPT = """
(() => {
  if (window.__bp) return;
  const post = (m) => $NAME.postMessage(JSON.stringify(m));
  const crumb = (path) => {
    try { const v = JSON.parse(document.querySelector("meta#js-crumbs-data").getAttribute("data-crumbs"))[path];
          return typeof v === "string" && v.length > 0 && v.length < 400 ? v : null; } catch (e) { return null; }
  };
  window.__bp = {
    call: async (id, raw) => {
      try {
        const r = JSON.parse(raw);
        if (typeof r.path !== "string" || r.path[0] !== "/" || r.path.startsWith("//")) throw new Error("path");
        const init = { method: r.method || "GET", credentials: "same-origin", headers: Object.assign({ accept: "application/json" }, r.headers || {}) };
        let form = r.form;
        if (form && r.crumbFor) { const c = crumb(r.crumbFor); if (c) form = Object.assign({}, form, { crumb: c }); }
        if (form) { init.body = new URLSearchParams(form).toString(); init.headers["content-type"] = "application/x-www-form-urlencoded"; }
        else if (r.json) { init.body = JSON.stringify(r.json); init.headers["content-type"] = "application/json"; }
        if (r.resolve) {
          if (!r.path.startsWith("/stream_redirect?")) throw new Error("resolve");
          const res = await fetch(r.path, { credentials: "same-origin", headers: { range: "bytes=0-0" } });
          post({ id, status: res.status, type: res.headers.get("content-type") || "", body: res.url });
          return;
        }
        const res = await fetch(r.path, init);
        post({ id, status: res.status, type: res.headers.get("content-type") || "", retryAfter: res.headers.get("retry-after"), body: await res.text() });
      } catch (e) { post({ id, status: 0 }); }
    },
  };
})();
""".trimIndent()
}
