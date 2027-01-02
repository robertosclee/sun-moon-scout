package net.rscl.sunmoonscout

import android.Manifest
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.CalendarContract.Calendars
import android.provider.CalendarContract.Events
import android.provider.CalendarContract.Reminders
import org.json.JSONArray
import org.json.JSONObject

/** Puts events in a calendar of the phone. Everything here needs [PERMISSIONS]. */
object PhoneCalendar {
    val PERMISSIONS = arrayOf(Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR)
    private const val OWN = "Sun Moon Scout"

    fun allowed(context: Context) = PERMISSIONS.all { context.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }

    /** The calendars that events may be added to: [{id, name, account, main}]. */
    fun list(context: Context): JSONArray {
        val out = JSONArray()
        val columns = arrayOf(Calendars._ID, Calendars.CALENDAR_DISPLAY_NAME, Calendars.ACCOUNT_NAME, Calendars.IS_PRIMARY)
        context.contentResolver.query(
            Calendars.CONTENT_URI, columns, "${Calendars.CALENDAR_ACCESS_LEVEL} >= ${Calendars.CAL_ACCESS_CONTRIBUTOR} AND ${Calendars.VISIBLE} = 1", null, null
        )?.use {
            while (it.moveToNext()) out.put(JSONObject().put("id", it.getLong(0)).put("name", it.getString(1) ?: "").put("account", it.getString(2) ?: "").put("main", it.getInt(3) == 1))
        }
        return out
    }

    /**
     * Adds the events [{title, begin, end, place, text}] with a notification so many minutes before, or none below 0.
     * calendar: an id of [list], or -1 for a calendar of this app that stays on the phone. An event that is there already is left alone.
     * Gives how many are in the calendar now.
     */
    fun add(context: Context, calendar: Long, events: JSONArray, minutes: Int, zone: String): Int {
        val resolver = context.contentResolver
        val id = if (calendar >= 0) calendar else own(context)
        var count = 0
        for (i in 0 until events.length()) {
            val e = events.getJSONObject(i)
            val begin = e.getLong("begin")
            val there = resolver.query(
                Events.CONTENT_URI, arrayOf(Events._ID), "${Events.CALENDAR_ID} = ? AND ${Events.DTSTART} = ? AND ${Events.TITLE} = ? AND ${Events.DELETED} = 0",
                arrayOf(id.toString(), begin.toString(), e.getString("title")), null
            )?.use { it.count > 0 } ?: false
            if (!there) {
                val made = resolver.insert(Events.CONTENT_URI, ContentValues().apply {
                    put(Events.CALENDAR_ID, id)
                    put(Events.TITLE, e.getString("title"))
                    put(Events.DTSTART, begin)
                    put(Events.DTEND, e.getLong("end"))
                    put(Events.EVENT_TIMEZONE, zone)
                    put(Events.EVENT_LOCATION, e.getString("place"))
                    put(Events.DESCRIPTION, e.getString("text"))
                    put(Events.HAS_ALARM, if (minutes >= 0) 1 else 0)
                }) ?: continue
                if (minutes >= 0) resolver.insert(Reminders.CONTENT_URI, ContentValues().apply {
                    put(Reminders.EVENT_ID, ContentUris.parseId(made))
                    put(Reminders.MINUTES, minutes)
                    put(Reminders.METHOD, Reminders.METHOD_ALERT)
                })
            }
            count++
        }
        return count
    }

    // Our own calendar, made the first time it is needed.
    private fun own(context: Context): Long {
        val resolver = context.contentResolver
        resolver.query(
            Calendars.CONTENT_URI, arrayOf(Calendars._ID), "${Calendars.ACCOUNT_NAME} = ? AND ${Calendars.ACCOUNT_TYPE} = ?", arrayOf(OWN, ACCOUNT_LOCAL), null
        )?.use { if (it.moveToFirst()) return it.getLong(0) }
        val uri: Uri = Calendars.CONTENT_URI.buildUpon().appendQueryParameter("caller_is_syncadapter", "true")
            .appendQueryParameter(Calendars.ACCOUNT_NAME, OWN).appendQueryParameter(Calendars.ACCOUNT_TYPE, ACCOUNT_LOCAL).build()
        val made = resolver.insert(uri, ContentValues().apply {
            put(Calendars.ACCOUNT_NAME, OWN)
            put(Calendars.ACCOUNT_TYPE, ACCOUNT_LOCAL)
            put(Calendars.NAME, OWN)
            put(Calendars.CALENDAR_DISPLAY_NAME, OWN)
            put(Calendars.CALENDAR_COLOR, 0xFFE08A00.toInt())
            put(Calendars.CALENDAR_ACCESS_LEVEL, Calendars.CAL_ACCESS_OWNER)
            put(Calendars.OWNER_ACCOUNT, OWN)
            put(Calendars.VISIBLE, 1)
            put(Calendars.SYNC_EVENTS, 1)
        })
        return ContentUris.parseId(made ?: throw IllegalStateException("No calendar"))
    }

    private const val ACCOUNT_LOCAL = "LOCAL"
}
