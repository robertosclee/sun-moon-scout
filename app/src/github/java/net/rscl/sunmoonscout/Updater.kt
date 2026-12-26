package net.rscl.sunmoonscout

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.content.IntentCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors

fun createUpdater(activity: ComponentActivity): AppUpdater? = GitHubUpdater(activity)

/** Reads the newest GitHub release, downloads its APK and hands it to Android, which asks the person to confirm. */
private class GitHubUpdater(private val activity: ComponentActivity) : AppUpdater {
    private class Release(val version: String, val url: String, val sha256: String, val size: Long)
    private class UpdateException(message: String) : Exception(message)

    private val worker = Executors.newSingleThreadExecutor()
    private var release: Release? = null
    private var answer: (String) -> Unit = {}
    private val statusAction = "${BuildConfig.APPLICATION_ID}.INSTALL_STATUS"

    // Android asks once whether this app may install apps. Carry on when the person comes back with a yes.
    private val askPermission = activity.registerForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        if (activity.packageManager.canRequestPackageInstalls()) install(answer)
        else send("permission")
    }

    private val installStatus = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
                PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                    send("confirm")
                    IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java)?.let(activity::startActivity)
                }
                PackageInstaller.STATUS_SUCCESS -> Unit // Android closes the app to replace it.
                PackageInstaller.STATUS_FAILURE_ABORTED -> release?.let { send("available", "version" to it.version) }
                PackageInstaller.STATUS_FAILURE_STORAGE -> fail("There is not enough free space for the update.")
                else -> fail("Android could not install the update.")
            }
        }
    }

    init {
        ContextCompat.registerReceiver(activity, installStatus, IntentFilter(statusAction), ContextCompat.RECEIVER_NOT_EXPORTED)
        activity.lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onDestroy(owner: LifecycleOwner) {
                activity.unregisterReceiver(installStatus)
                worker.shutdownNow()
            }
        })
    }

    override fun check(answer: (String) -> Unit) {
        this.answer = answer
        run {
            val found = newestRelease()
            release = found
            if (found == null) send("none") else send("available", "version" to found.version)
        }
    }

    override fun install(answer: (String) -> Unit) {
        this.answer = answer
        if (!activity.packageManager.canRequestPackageInstalls()) {
            askPermission.launch(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${activity.packageName}")))
            return
        }
        run {
            val target = release ?: newestRelease() ?: return@run send("none")
            release = target
            handToAndroid(download(target))
        }
    }

    private fun run(work: () -> Unit) = worker.execute {
        try {
            work()
        } catch (e: UpdateException) {
            fail(e.message!!)
        } catch (_: IOException) {
            fail("The update did not load. Check the internet connection.")
        } catch (_: JSONException) {
            fail("GitHub sent an answer the app does not understand.")
        }
    }

    /** The newest release, or null when it isn't newer than this app. */
    private fun newestRelease(): Release? {
        val c = open(BuildConfig.UPDATE_URL)
        when (c.responseCode) {
            200 -> Unit
            404 -> return null // No public release.
            403, 429 -> throw UpdateException("GitHub is busy. Try again in an hour.")
            else -> throw IOException("HTTP ${c.responseCode}")
        }
        val json = JSONObject(c.inputStream.bufferedReader().use { it.readText() })
        val version = json.getString("tag_name").removePrefix("v")
        if (compareVersions(version, BuildConfig.VERSION_NAME) <= 0) return null
        val assets = json.getJSONArray("assets")
        val apk = (0 until assets.length()).map(assets::getJSONObject).firstOrNull { it.getString("name").endsWith(".apk") }
            ?: return null // The release is still being uploaded.
        val digest = apk.optString("digest")
        if (!digest.startsWith("sha256:")) throw UpdateException("This update has no checksum, so it was not installed.")
        return Release(version, apk.getString("browser_download_url"), digest.removePrefix("sha256:"), apk.getLong("size"))
    }

    private fun download(target: Release): File {
        val file = File(activity.cacheDir, "update.apk")
        val hash = MessageDigest.getInstance("SHA-256")
        val c = open(target.url)
        if (c.responseCode != 200) throw IOException("HTTP ${c.responseCode}")
        var done = 0L
        var shown = -1
        c.inputStream.use { input ->
            file.outputStream().use { output ->
                val buffer = ByteArray(64 * 1024)
                while (true) {
                    val n = input.read(buffer)
                    if (n < 0) break
                    output.write(buffer, 0, n)
                    hash.update(buffer, 0, n)
                    done += n
                    val percent = if (target.size > 0) (done * 100 / target.size).toInt().coerceAtMost(100) else 0
                    if (percent != shown) send("progress", "percent" to percent)
                    shown = percent
                }
            }
        }
        val actual = hash.digest().joinToString("") { "%02x".format(it) }
        if (!actual.equals(target.sha256, ignoreCase = true)) {
            file.delete()
            throw UpdateException("The download was damaged. Try again.")
        }
        return file
    }

    /** Android itself refuses the APK when it has another signing key or an older version code. */
    private fun handToAndroid(apk: File) {
        val installer = activity.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        params.setAppPackageName(activity.packageName)
        params.setSize(apk.length())
        val id = installer.createSession(params)
        try {
            installer.openSession(id).use { session ->
                session.openWrite("app", 0, apk.length()).use { out ->
                    apk.inputStream().use { it.copyTo(out) }
                    session.fsync(out)
                }
                // Android fills in the result, so the intent has to be mutable. It is limited to this app.
                val mutable = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
                val status = Intent(statusAction).setPackage(activity.packageName)
                session.commit(PendingIntent.getBroadcast(activity, id, status, PendingIntent.FLAG_UPDATE_CURRENT or mutable).intentSender)
            }
        } catch (e: IOException) {
            installer.abandonSession(id)
            throw UpdateException("There is not enough free space for the update.")
        } finally {
            apk.delete()
        }
    }

    private fun open(url: String) = (URL(url).openConnection() as HttpURLConnection).apply {
        setRequestProperty("User-Agent", "SunMoonScout/${BuildConfig.VERSION_NAME}")
        connectTimeout = 10_000
        readTimeout = 30_000
        useCaches = false
    }

    private fun compareVersions(a: String, b: String): Int {
        val x = a.split('.').map { it.toIntOrNull() ?: 0 }
        val y = b.split('.').map { it.toIntOrNull() ?: 0 }
        for (i in 0 until maxOf(x.size, y.size)) {
            val d = x.getOrElse(i) { 0 }.compareTo(y.getOrElse(i) { 0 })
            if (d != 0) return d
        }
        return 0
    }

    private fun fail(message: String) = send("error", "message" to message)

    private fun send(state: String, vararg extra: Pair<String, Any>) {
        val json = JSONObject().put("state", state).put("current", BuildConfig.VERSION_NAME)
        extra.forEach { (k, v) -> json.put(k, v) }
        answer(json.toString())
    }
}
