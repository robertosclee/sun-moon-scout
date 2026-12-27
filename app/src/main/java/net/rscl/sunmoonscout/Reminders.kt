package net.rscl.sunmoonscout

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

/**
 * Notifications for saved dates. The page works out all of them and sends the whole list on each change:
 * [{at, until, key, title, text}], times in milliseconds. at: when to show it. until: too late to be of use. key: the date a tap opens.
 * They are kept here, because Android forgets its alarms when the phone restarts. Only the first one has an alarm, which sets the next.
 */
object Reminders {
    private const val CHANNEL = "dates"
    const val EXTRA_DATE = "date"

    private fun store(context: Context) = context.getSharedPreferences("reminders", Context.MODE_PRIVATE)
    private fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)

    fun save(context: Context, list: JSONArray, channelName: String) {
        store(context).edit().putString("list", list.toString()).putString("channel", channelName).apply()
        showDue(context)
    }

    fun allowed(context: Context) = manager(context).areNotificationsEnabled() &&
        (Build.VERSION.SDK_INT < 33 || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) &&
        manager(context).getNotificationChannel(CHANNEL)?.importance != NotificationManager.IMPORTANCE_NONE

    /** Shows what is due and sets the alarm for the next one. */
    @Synchronized
    fun showDue(context: Context) {
        val now = System.currentTimeMillis()
        val list = JSONArray(store(context).getString("list", "[]"))
        val later = JSONArray()
        var next = Long.MAX_VALUE
        for (i in 0 until list.length()) {
            val item = list.getJSONObject(i)
            val at = item.getLong("at")
            if (at > now) {
                later.put(item)
                next = minOf(next, at)
            } else if (item.getLong("until") > now) {
                show(context, item)
            }
        }
        store(context).edit().putString("list", later.toString()).apply()
        setAlarm(context, next)
    }

    @SuppressLint("MissingPermission", "ScheduleExactAlarm") // without the permission it falls back to a time that Android may move a little
    private fun setAlarm(context: Context, at: Long) {
        val alarms = context.getSystemService(AlarmManager::class.java)
        val intent = PendingIntent.getBroadcast(
            context, 0, Intent(context, ReminderReceiver::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        when {
            at == Long.MAX_VALUE -> alarms.cancel(intent)
            Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms() -> alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
            else -> alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
        }
    }

    /** One notification per date: the later one takes the place of the earlier one. */
    fun show(context: Context, item: JSONObject) {
        val notifications = manager(context)
        notifications.createNotificationChannel(
            NotificationChannel(CHANNEL, store(context).getString("channel", null) ?: "Saved dates", NotificationManager.IMPORTANCE_HIGH)
        )
        val key = item.getString("key")
        val open = Intent(context, MainActivity::class.java).setAction("date:$key").putExtra(EXTRA_DATE, key)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        val text = item.getString("text")
        val notification = Notification.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(context.getColor(R.color.accent))
            .setContentTitle(item.getString("title"))
            .setContentText(text.lineSequence().first())
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setCategory(Notification.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
            .build()
        notifications.notify(key, 1, notification)
    }
}

/** Runs at the time of a notification, and after a restart, an update of the app or a change of the clock. */
class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        Reminders.showDue(context)
        SunWidget.draw(context)
    }
}
