package net.rscl.sunmoonscout

import android.annotation.SuppressLint
import android.content.Context
import android.net.http.HttpResponseCache
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

// What the page on the screen and the page that works in the background share.

const val HOME = WebViewAssetLoader.DEFAULT_DOMAIN
const val START = "https://$HOME/assets/www/index.html"

/** These don't allow web pages to read them, or want the app to name itself. So the app gets them for the page. */
private val FETCHED = listOf(
    "https://tile.openstreetmap.org/", "https://nominatim.openstreetmap.org/", "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/",
    "https://celestrak.org/NORAD/elements/", "https://api.wheretheiss.at/", "https://services.swpc.noaa.gov/products/", "https://tiles.openfreemap.org/"
)

/** Gives the page its own files from the app, and the hosts above. */
open class PageClient(context: Context) : WebViewClient() {
    private val assets = WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(context)).build()

    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
        val url = request.url.toString()
        return if (FETCHED.any { url.startsWith(it) }) fetchForPage(url) else assets.shouldInterceptRequest(request.url)
    }
}

@SuppressLint("SetJavaScriptEnabled")
fun setUpPage(web: WebView) {
    if (HttpResponseCache.getInstalled() == null) {
        try {
            HttpResponseCache.install(File(web.context.cacheDir, "http"), 100L * 1024 * 1024)
        } catch (_: IOException) {
            // The app works without the tile cache.
        }
    }
    web.settings.javaScriptEnabled = true
    web.settings.domStorageEnabled = true
    web.settings.allowFileAccess = false
    web.settings.allowContentAccess = false
    web.settings.textZoom = 100
}

/** {"cmd": "set", list, channel}: all notifications. {"cmd": "widget", place, items, empty}. {"cmd": "background", on}: look at the forecast while closed. */
fun takeFromPage(context: Context, json: JSONObject) {
    when (json.getString("cmd")) {
        "set" -> Reminders.save(context, json.getJSONArray("list"), json.getString("channel"))
        "widget" -> SunWidget.save(context, json)
        "background" -> Background.save(context, json.getBoolean("on"))
    }
}

/**
 * OpenStreetMap requires apps to name themselves and to cache tiles, which a WebView can't do by itself.
 * Runs on a WebView background thread.
 */
private fun fetchForPage(url: String): WebResourceResponse {
    val headers = mapOf("Access-Control-Allow-Origin" to "https://$HOME")
    try {
        val c = URL(url).openConnection() as HttpURLConnection
        c.setRequestProperty("User-Agent", "SunMoonScout/${BuildConfig.VERSION_NAME} (Android; ${BuildConfig.APPLICATION_ID})")
        c.connectTimeout = 10_000
        c.readTimeout = 15_000
        val code = c.responseCode
        val body = (if (code < 400) c.inputStream else c.errorStream)?.use { it.readBytes() } ?: ByteArray(0)
        val type = (c.contentType ?: "application/octet-stream").substringBefore(';').trim()
        return WebResourceResponse(
            type, if (type == "application/json") "utf-8" else null, code,
            c.responseMessage?.ifBlank { null } ?: "Status $code", headers, ByteArrayInputStream(body)
        )
    } catch (_: IOException) {
        return WebResourceResponse("text/plain", "utf-8", 504, "Offline", headers, ByteArrayInputStream(ByteArray(0)))
    }
}
