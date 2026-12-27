package net.rscl.sunmoonscout

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.widget.RemoteViews
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.cos

/**
 * The next sunrise or sunset on the home screen. The page works out some weeks ahead, in the language and units of the app:
 * {place, empty, items: [{until, title, time, sub, moon, angle}]}. The widget shows the first item that is not over.
 */
class SunWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        draw(context)
        Background.plan(context)
    }

    override fun onDisabled(context: Context) = Background.plan(context)

    companion object {
        private fun store(context: Context) = context.getSharedPreferences("widget", Context.MODE_PRIVATE)
        private fun ids(context: Context) = AppWidgetManager.getInstance(context)?.getAppWidgetIds(ComponentName(context, SunWidget::class.java)) ?: IntArray(0)
        fun used(context: Context) = ids(context).isNotEmpty()

        fun save(context: Context, json: JSONObject) {
            store(context).edit().putString("data", json.toString()).apply()
            draw(context)
        }

        /** Asks the launcher to add the widget. Some launchers can't. */
        fun pin(context: Context) {
            val manager = AppWidgetManager.getInstance(context) ?: return
            if (manager.isRequestPinAppWidgetSupported) manager.requestPinAppWidget(ComponentName(context, SunWidget::class.java), null, null)
        }

        fun draw(context: Context) {
            val ids = ids(context)
            if (ids.isEmpty()) return
            val data = store(context).getString("data", null)?.let { JSONObject(it) }
            val items = data?.getJSONArray("items")
            val now = System.currentTimeMillis()
            val item = items?.let { list -> (0 until list.length()).map { list.getJSONObject(it) }.firstOrNull { it.getLong("until") > now } }
            val views = RemoteViews(context.packageName, R.layout.sun_widget)
            if (item == null) {
                views.setTextViewText(R.id.title, data?.getString("empty") ?: context.getString(R.string.widget_empty))
                for (id in listOf(R.id.time, R.id.sub, R.id.place)) views.setTextViewText(id, "")
            } else {
                views.setTextViewText(R.id.title, item.getString("title"))
                views.setTextViewText(R.id.time, item.getString("time"))
                views.setTextViewText(R.id.sub, item.getString("sub"))
                views.setTextViewText(R.id.place, data.getString("place"))
                views.setImageViewBitmap(R.id.moon, moon(context, item.getDouble("angle")))
                views.setContentDescription(R.id.moon, item.getString("moon"))
                nextAt(context, item.getLong("until"))
            }
            val open = Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            views.setOnClickPendingIntent(R.id.widget, PendingIntent.getActivity(context, 1, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
            AppWidgetManager.getInstance(context).updateAppWidget(ids, views)
        }

        /** Draws again when the sunrise or sunset is over. It need not wake the phone. */
        private fun nextAt(context: Context, at: Long) {
            val again = Intent(context, SunWidget::class.java).setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE).putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids(context))
            context.getSystemService(AlarmManager::class.java).set(
                AlarmManager.RTC, at + 1000, PendingIntent.getBroadcast(context, 1, again, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            )
        }

        /** angle: 0 new, 90 first quarter with the light on the right, 180 full. */
        private fun moon(context: Context, angle: Double): Bitmap {
            val size = (40 * context.resources.displayMetrics.density).toInt()
            val r = size / 2f
            val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(bitmap)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG)
            paint.color = 0xFF39445E.toInt()
            canvas.drawCircle(r, r, r - 1, paint)
            // The lit side is half a circle, closed by half an ellipse.
            val disc = RectF(1f, 1f, size - 1f, size - 1f)
            val bend = cos(Math.toRadians(angle)).toFloat() * (r - 1)
            val waxing = angle < 180
            val lit = Path()
            lit.addArc(disc, -90f, if (waxing) 180f else -180f)
            if (abs(bend) > 0.5f) lit.arcTo(RectF(r - abs(bend), 1f, r + abs(bend), size - 1f), 90f, if (waxing == bend > 0) -180f else 180f)
            lit.close()
            paint.color = 0xFFF2EBD3.toInt()
            canvas.drawPath(lit, paint)
            return bitmap
        }
    }
}
