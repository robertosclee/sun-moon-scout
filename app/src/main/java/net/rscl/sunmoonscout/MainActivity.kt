package net.rscl.sunmoonscout

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.net.http.HttpResponseCache
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.provider.Settings
import android.view.ViewGroup
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** Hosts the web app in assets/www and gives it location, links and OpenStreetMap access. */
class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    private var live: LiveView? = null
    private var pendingLocation: Pair<String, GeolocationPermissions.Callback>? = null

    private val askLocation = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { granted ->
        pendingLocation?.let { (origin, callback) -> callback.invoke(origin, granted.values.any { it }, false) }
        pendingLocation = null
    }

    private var pendingCamera: PermissionRequest? = null
    private val askCamera = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        pendingCamera?.let { if (granted) it.grant(CAMERA) else it.deny() }
        pendingCamera = null
    }

    private var tellPage: ((Boolean) -> Unit)? = null
    private val askNotifications = registerForActivityResult(ActivityResultContracts.RequestPermission()) { tellPage?.invoke(Reminders.allowed(this)) }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        if (HttpResponseCache.getInstalled() == null) {
            try {
                HttpResponseCache.install(File(cacheDir, "http"), 100L * 1024 * 1024)
            } catch (_: IOException) {
                // The app works without the tile cache.
            }
        }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)

        web = WebView(this)
        web.setBackgroundColor(getColor(R.color.background))
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.settings.allowFileAccess = false
        web.settings.allowContentAccess = false
        web.settings.textZoom = 100
        web.webViewClient = Client()
        web.webChromeClient = Chrome()

        val root = FrameLayout(this)
        root.addView(web, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        setContentView(root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val i = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime()
            )
            view.setPadding(i.left, i.top, i.right, i.bottom)
            WindowInsetsCompat.CONSUMED
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                web.evaluateJavascript("window.appBack ? appBack() : false") { used -> if (used != "true") finish() }
            }
        })
        connectUpdater()
        live = LiveView.connect(this, web, "https://$HOME")
        connectReminders()
        // Opened from a notification: the page starts with that date.
        val date = if (savedInstanceState == null) intent.getStringExtra(Reminders.EXTRA_DATE) else null
        web.loadUrl(if (date == null) START else "$START#date=${Uri.encode(date)}")
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val date = intent.getStringExtra(Reminders.EXTRA_DATE) ?: return
        web.evaluateJavascript("window.openDate && openDate(${JSONObject.quote(date)})", null)
    }

    /**
     * The page sends {"cmd": "set", list, channel}, {"cmd": "ask"}, {"cmd": "settings"}, {"cmd": "state"} or {"cmd": "test", title, text, key}.
     * The answer is {"allowed": true or false}.
     */
    private fun connectReminders() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return
        WebViewCompat.addWebMessageListener(web, "appReminders", setOf("https://$HOME")) { _, message, _, mainFrame, reply ->
            if (!mainFrame) return@addWebMessageListener
            val json = JSONObject(message.data ?: return@addWebMessageListener)
            tellPage = { if (!isDestroyed) reply.postMessage(JSONObject().put("allowed", it).toString()) }
            when (json.getString("cmd")) {
                "set" -> Reminders.save(this, json.getJSONArray("list"), json.getString("channel"))
                "test" -> Reminders.show(this, json)
                "ask" -> if (Build.VERSION.SDK_INT >= 33 && !Reminders.allowed(this)) return@addWebMessageListener askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
                "settings" -> startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
            }
            tellPage?.invoke(Reminders.allowed(this))
        }
    }

    /** Lets the page check for and install new versions. Only our own page can reach it, not Google's frames. */
    private fun connectUpdater() {
        val updater = createUpdater(this) ?: return
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return
        WebViewCompat.addWebMessageListener(web, "appUpdater", setOf("https://$HOME")) { _, message, _, mainFrame, reply ->
            if (!mainFrame) return@addWebMessageListener
            val answer = { json: String -> runOnUiThread { if (!isDestroyed) reply.postMessage(json) } }
            when (message.data) {
                "check" -> updater.check(answer)
                "install" -> updater.install(answer)
            }
        }
    }

    override fun onPause() {
        super.onPause()
        live?.pause()
        web.onPause()
        HttpResponseCache.getInstalled()?.flush()
    }

    override fun onResume() {
        super.onResume()
        web.onResume()
        live?.resume()
        tellPage?.invoke(Reminders.allowed(this)) // it may have changed in the settings of the phone
    }

    override fun onDestroy() {
        (web.parent as? ViewGroup)?.removeView(web)
        web.destroy()
        super.onDestroy()
    }

    private inner class Client : WebViewClient() {
        private val assets = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this@MainActivity))
            .build()

        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
            if (request.url.host in OSM_HOSTS || request.url.toString().startsWith(TERRAIN)) fetchForPage(request.url.toString()) else assets.shouldInterceptRequest(request.url)

        // Links out of the app, such as Google Maps, open in their own app or the browser.
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            if (request.url.host == HOME) return false
            if (!request.isForMainFrame) return false
            if (request.url.scheme == "https") openOutside(request.url)
            return true
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            // One restart is worth trying. A second crash straight after means a restart won't help.
            val now = SystemClock.elapsedRealtime()
            if (now - lastCrash < 60_000) {
                Toast.makeText(this@MainActivity, R.string.webview_crash, Toast.LENGTH_LONG).show()
                finish()
            } else {
                recreate()
            }
            lastCrash = now
            return true
        }
    }

    private inner class Chrome : WebChromeClient() {
        /** Only our own page may use the camera, and never the microphone. */
        override fun onPermissionRequest(request: PermissionRequest) {
            when {
                request.origin.host != HOME || !request.resources.contentEquals(CAMERA) -> request.deny()
                checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED -> request.grant(CAMERA)
                else -> {
                    pendingCamera?.deny()
                    pendingCamera = request
                    askCamera.launch(Manifest.permission.CAMERA)
                }
            }
        }

        override fun onPermissionRequestCanceled(request: PermissionRequest) {
            if (pendingCamera == request) pendingCamera = null
        }

        override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
            val allowed = Uri.parse(origin).host == HOME
            when {
                !allowed -> callback.invoke(origin, false, false)
                LOCATION.any { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED } -> callback.invoke(origin, true, false)
                else -> {
                    pendingLocation = origin to callback
                    askLocation.launch(LOCATION)
                }
            }
        }
    }

    private fun openOutside(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, "No app can open this link.", Toast.LENGTH_LONG).show()
        }
    }

    /**
     * OpenStreetMap requires apps to name themselves and to cache tiles, which a WebView can't do by itself.
     * The ground heights don't allow web pages to read them, so they come this way too.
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

    private companion object {
        var lastCrash = Long.MIN_VALUE / 2
        const val HOME = WebViewAssetLoader.DEFAULT_DOMAIN
        const val START = "https://$HOME/assets/www/index.html"
        const val TERRAIN = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/"
        val OSM_HOSTS = setOf("tile.openstreetmap.org", "nominatim.openstreetmap.org")
        val CAMERA = arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
        val LOCATION = arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
    }
}
