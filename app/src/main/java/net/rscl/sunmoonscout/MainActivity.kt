package net.rscl.sunmoonscout

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.net.http.HttpResponseCache
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.provider.Settings
import android.view.ViewGroup
import android.util.Log
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

/** Hosts the web app in assets/www and gives it location, links and OpenStreetMap access. */
class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    private lateinit var root: FrameLayout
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

    private var afterCalendar: (() -> Unit)? = null
    private val askCalendar = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { afterCalendar?.invoke() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)

        web = WebView(this)
        setUpPage(web)
        web.webViewClient = Client()
        web.webChromeClient = Chrome()

        root = FrameLayout(this)
        root.addView(web, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        setContentView(root)
        showLook()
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
        connectCalendar()
        // Opened from a notification or with a shared text: the page starts with that.
        val date = if (savedInstanceState == null) wanted(intent) else null
        val page = "$START?dark=${if (phoneDark()) 1 else 0}"
        web.loadUrl(if (date == null) page else "$page#date=${Uri.encode(date)}")
    }

    private fun phoneDark() = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES

    /** The space around the page, and the icons at the top of the screen, in the look that the page asked for last: "light", "dark" or "system". */
    private fun showLook() {
        val look = getPreferences(MODE_PRIVATE).getString("look", "dark")
        val dark = if (look == "system") phoneDark() else look != "light"
        val style = if (dark) SystemBarStyle.dark(Color.TRANSPARENT) else SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
        enableEdgeToEdge(style, style)
        val color = getColor(if (dark) R.color.background else R.color.background_light)
        root.setBackgroundColor(color)
        web.setBackgroundColor(color)
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        showLook()
        web.evaluateJavascript("window.phoneDark && phoneDark(${phoneDark()})", null)
    }

    /** The date of a notification, or a text that another app shares with this one. */
    private fun wanted(intent: Intent): String? =
        if (intent.action == Intent.ACTION_SEND) intent.getStringExtra(Intent.EXTRA_TEXT)?.let { "text|" + it.take(2000) } else intent.getStringExtra(Reminders.EXTRA_DATE)

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val date = wanted(intent) ?: return
        web.evaluateJavascript("window.openDate && openDate(${JSONObject.quote(date)})", null)
    }

    /**
     * The page sends {"cmd": "calendars"} and gets {"list": ...}, or {"denied": true}. It sends {"cmd": "add", calendar, list, minutes, zone} and gets {"added": number}.
     * See [PhoneCalendar]. The phone asks for permission the first time.
     */
    private fun connectCalendar() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return
        WebViewCompat.addWebMessageListener(web, "appCalendar", setOf("https://$HOME")) { _, message, _, mainFrame, reply ->
            if (!mainFrame) return@addWebMessageListener
            val json = JSONObject(message.data ?: return@addWebMessageListener)
            val work = {
                val answer = JSONObject()
                try {
                    if (!PhoneCalendar.allowed(this)) answer.put("denied", true)
                    else if (json.getString("cmd") == "calendars") answer.put("list", PhoneCalendar.list(this))
                    else answer.put("added", PhoneCalendar.add(this, json.getLong("calendar"), json.getJSONArray("list"), json.getInt("minutes"), json.getString("zone")))
                } catch (e: RuntimeException) { // some phones have no calendar storage, or a broken one
                    Log.w("Calendar", e)
                    answer.put("failed", true)
                }
                if (!isDestroyed) reply.postMessage(answer.toString())
            }
            if (PhoneCalendar.allowed(this)) work() else {
                afterCalendar = work
                askCalendar.launch(PhoneCalendar.PERMISSIONS)
            }
        }
    }

    /**
     * The page sends {"cmd": "ask"}, {"cmd": "settings"}, {"cmd": "state"}, {"cmd": "pin"} (add the widget), {"cmd": "look", look}, {"cmd": "test", title, text, key},
     * or what [takeFromPage] knows.
     * The answer is {"allowed": true or false}.
     */
    private fun connectReminders() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return
        WebViewCompat.addWebMessageListener(web, "appReminders", setOf("https://$HOME")) { _, message, _, mainFrame, reply ->
            if (!mainFrame) return@addWebMessageListener
            val json = JSONObject(message.data ?: return@addWebMessageListener)
            tellPage = { if (!isDestroyed) reply.postMessage(JSONObject().put("allowed", it).toString()) }
            when (json.getString("cmd")) {
                "test" -> Reminders.show(this, json)
                "ask" -> if (Build.VERSION.SDK_INT >= 33 && !Reminders.allowed(this)) return@addWebMessageListener askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
                "pin" -> SunWidget.pin(this)
                "look" -> {
                    getPreferences(MODE_PRIVATE).edit().putString("look", json.getString("look")).apply()
                    showLook()
                }
                "settings" -> startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
                else -> takeFromPage(this, json)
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

    override fun onStart() {
        super.onStart()
        open = true
    }

    override fun onStop() {
        super.onStop()
        open = false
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

    private inner class Client : PageClient(this) {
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

    companion object {
        /** True while the app is on the screen. */
        var open = false
            private set
        private var lastCrash = Long.MIN_VALUE / 2
        private val CAMERA = arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
        private val LOCATION = arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
    }
}
