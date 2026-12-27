package net.rscl.sunmoonscout

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.hardware.GeomagneticField
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.hardware.camera2.CameraAccessException
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.os.Build
import android.provider.CalendarContract
import android.util.Base64
import android.view.Surface
import android.view.WindowManager
import android.webkit.WebView
import androidx.core.content.FileProvider
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import kotlin.concurrent.thread

/**
 * Tells the page how the phone is held and what the camera lens is like, and shares its pictures.
 *
 * The page sends {"cmd": "start", lat, lon, height, gyro}, {"cmd": "stop"}, {"cmd": "north", lat, lon, height}, {"cmd": "full", on}, {"cmd": "share", jpeg, text},
 * {"cmd": "shareText", text} or {"cmd": "calendar", title, begin, end, place, text}.
 * It gets {"type": "camera", list}, {"type": "north", declination}, {"type": "sensor", matrix, accuracy, declination}, {"type": "none"} when there is no compass,
 * or {"type": "noApp"} when no app can do what was asked.
 */
class LiveView private constructor(private val activity: Activity) : SensorEventListener {
    private val sensors = activity.getSystemService(SensorManager::class.java)
    private var rotation = sensors.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)
    private val magnet = sensors.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD)
    private var page: JavaScriptReplyProxy? = null
    private var wanted = false
    private var accuracy = -1
    private var declination = 0f
    private var lastSent = 0L
    private val raw = FloatArray(9)
    private val turned = FloatArray(9)

    fun pause() = sensors.unregisterListener(this)

    fun resume() {
        if (!wanted) return
        sensors.unregisterListener(this)
        rotation?.let { sensors.registerListener(this, it, SensorManager.SENSOR_DELAY_GAME) }
        // Read only for its accuracy, which tells when the compass needs calibrating.
        magnet?.let { sensors.registerListener(this, it, SensorManager.SENSOR_DELAY_UI) }
    }

    private fun receive(message: JSONObject) {
        when (message.getString("cmd")) {
            "north" -> send(JSONObject().put("type", "north").put("declination", declinationAt(message).toDouble()))
            "full" -> WindowCompat.getInsetsController(activity.window, activity.window.decorView).run {
                systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                val bars = WindowInsetsCompat.Type.systemBars()
                if (message.getBoolean("on")) hide(bars) else show(bars)
            }
            "start" -> {
                declination = declinationAt(message)
                val calm = if (message.optBoolean("gyro", true)) null else sensors.getDefaultSensor(Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR)
                rotation = calm ?: sensors.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)
                wanted = true
                activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                send(JSONObject().put("type", "camera").put("list", backCameras()))
                if (rotation == null) send(JSONObject().put("type", "none"))
                resume()
            }
            "stop" -> {
                wanted = false
                activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                pause()
            }
            "share" -> share(message.getString("jpeg"), message.optString("text"))
            "shareText" -> open(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, message.getString("text")), null))
            // The calendar app shows the event, and the person saves it there.
            "calendar" -> open(
                Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI)
                    .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, message.getLong("begin"))
                    .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, message.getLong("end"))
                    .putExtra(CalendarContract.Events.TITLE, message.getString("title"))
                    .putExtra(CalendarContract.Events.EVENT_LOCATION, message.getString("place"))
                    .putExtra(CalendarContract.Events.DESCRIPTION, message.getString("text"))
            )
        }
    }

    /** How far magnetic north lies east of true north, in degrees. */
    private fun declinationAt(place: JSONObject) = GeomagneticField(
        place.getDouble("lat").toFloat(), place.getDouble("lon").toFloat(), place.getDouble("height").toFloat(), System.currentTimeMillis()
    ).declination

    private fun open(intent: Intent) {
        try {
            activity.startActivity(intent)
        } catch (_: ActivityNotFoundException) {
            send(JSONObject().put("type", "noApp"))
        }
    }

    private fun send(json: JSONObject) {
        page?.postMessage(json.toString())
    }

    override fun onSensorChanged(event: SensorEvent) {
        if (event.sensor.type == Sensor.TYPE_MAGNETIC_FIELD) {
            accuracy = event.accuracy
            return
        }
        if (event.timestamp - lastSent < 30_000_000) return
        lastSent = event.timestamp
        SensorManager.getRotationMatrixFromVector(raw, event.values)
        val (x, y) = when (screenRotation()) {
            Surface.ROTATION_90 -> SensorManager.AXIS_Y to SensorManager.AXIS_MINUS_X
            Surface.ROTATION_180 -> SensorManager.AXIS_MINUS_X to SensorManager.AXIS_MINUS_Y
            Surface.ROTATION_270 -> SensorManager.AXIS_MINUS_Y to SensorManager.AXIS_X
            else -> SensorManager.AXIS_X to SensorManager.AXIS_Y
        }
        SensorManager.remapCoordinateSystem(raw, x, y, turned)
        val matrix = JSONArray()
        for (v in turned) matrix.put(v.toDouble())
        send(JSONObject().put("type", "sensor").put("matrix", matrix).put("accuracy", accuracy).put("declination", declination.toDouble()))
    }

    override fun onAccuracyChanged(sensor: Sensor, value: Int) {
        if (sensor == magnet) accuracy = value
    }

    @Suppress("DEPRECATION")
    private fun screenRotation() =
        (if (Build.VERSION.SDK_INT >= 30) activity.display else activity.windowManager.defaultDisplay)?.rotation ?: Surface.ROTATION_0

    /** Focal length and sensor size in millimetres, long side first. They give the angle the picture covers. */
    private fun backCameras(): JSONArray {
        val list = JSONArray()
        try {
            val manager = activity.getSystemService(CameraManager::class.java)
            for (id in manager.cameraIdList) {
                val c = manager.getCameraCharacteristics(id)
                if (c.get(CameraCharacteristics.LENS_FACING) != CameraCharacteristics.LENS_FACING_BACK) continue
                val focal = c.get(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS)?.firstOrNull() ?: continue
                val size = c.get(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE) ?: continue
                if (focal <= 0 || size.width <= 0 || size.height <= 0) continue
                list.put(
                    JSONObject().put("id", id).put("focal", focal.toDouble())
                        .put("width", maxOf(size.width, size.height).toDouble()).put("height", minOf(size.width, size.height).toDouble())
                )
            }
        } catch (_: CameraAccessException) {
            // The page falls back to a usual phone lens.
        }
        return list
    }

    private fun share(jpeg: String, text: String) = thread {
        val file = File(activity.cacheDir, "share/sun-moon.jpg")
        file.parentFile?.mkdirs()
        file.writeBytes(Base64.decode(jpeg, Base64.DEFAULT))
        val uri = FileProvider.getUriForFile(activity, "${BuildConfig.APPLICATION_ID}.share", file)
        val send = Intent(Intent.ACTION_SEND).setType("image/jpeg").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        if (text.isNotEmpty()) send.putExtra(Intent.EXTRA_TEXT, text)
        send.clipData = android.content.ClipData.newRawUri(null, uri) // lets the share menu show a preview
        activity.runOnUiThread { if (!activity.isDestroyed) activity.startActivity(Intent.createChooser(send, null)) }
    }

    companion object {
        /** Only our own page can reach this, not Google's frames. */
        @SuppressLint("RequiresFeature")
        fun connect(activity: Activity, web: WebView, origin: String): LiveView? {
            if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return null
            val view = LiveView(activity)
            WebViewCompat.addWebMessageListener(web, "appNative", setOf(origin)) { _, message, _, mainFrame, reply ->
                if (!mainFrame) return@addWebMessageListener
                view.page = reply
                message.data?.let { view.receive(JSONObject(it)) }
            }
            return view
        }
    }
}
