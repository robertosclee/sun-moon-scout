package net.rscl.sunmoonscout

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebView
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

/** Every few hours the page is opened without a screen, to look at the forecast and set the notifications and the widget again. */
object Background {
    private const val JOB = 1
    private const val EVERY = 3 * 60 * 60 * 1000L
    private fun store(context: Context) = context.getSharedPreferences("background", Context.MODE_PRIVATE)

    fun save(context: Context, on: Boolean) {
        store(context).edit().putBoolean("on", on).apply()
        plan(context)
    }

    /** Runs only when there are notifications that need a forecast, or a widget. */
    fun plan(context: Context) {
        val jobs = context.getSystemService(JobScheduler::class.java)
        val wanted = store(context).getBoolean("on", false) || SunWidget.used(context)
        if (!wanted) {
            jobs.cancel(JOB)
        } else if (jobs.getPendingJob(JOB) == null) {
            jobs.schedule(
                JobInfo.Builder(JOB, ComponentName(context, BackgroundJob::class.java))
                    .setPeriodic(EVERY).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).build()
            )
        }
    }
}

class BackgroundJob : JobService() {
    private var web: WebView? = null
    private val handler = Handler(Looper.getMainLooper())

    override fun onStartJob(params: JobParameters): Boolean {
        // The open app keeps itself up to date.
        if (MainActivity.open || !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return false
        val page = try {
            WebView(this)
        } catch (_: RuntimeException) {
            return false // the WebView is being updated
        }
        web = page
        setUpPage(page)
        val finish = {
            close()
            jobFinished(params, false)
        }
        page.webViewClient = object : PageClient(this) {
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                if (web === view) finish()
                return true
            }
        }
        WebViewCompat.addWebMessageListener(page, "appReminders", setOf("https://$HOME")) { _, message, _, mainFrame, _ ->
            if (!mainFrame || web !== page) return@addWebMessageListener
            val json = JSONObject(message.data ?: return@addWebMessageListener)
            if (json.getString("cmd") == "done") handler.post { if (web === page) finish() } else takeFromPage(this, json)
        }
        handler.postDelayed({ if (web === page) finish() }, 90_000)
        page.loadUrl("$START#background")
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        close()
        return false
    }

    private fun close() {
        handler.removeCallbacksAndMessages(null)
        web?.destroy()
        web = null
    }
}
