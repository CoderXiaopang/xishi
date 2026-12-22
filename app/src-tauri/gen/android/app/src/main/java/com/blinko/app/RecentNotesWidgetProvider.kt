package com.blinko.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews

class RecentNotesWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (appWidgetId in appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId)
        }
        WidgetStore.fetchFromServerAsync(context)
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == ACTION_REFRESH) {
            WidgetStore.fetchFromServerAsync(context)
        }
    }

    companion object {
        const val ACTION_REFRESH = "com.blinko.app.ACTION_NOTES_REFRESH"

        private val ROW_IDS = intArrayOf(
            R.id.note_row_0, R.id.note_row_1, R.id.note_row_2, R.id.note_row_3
        )
        private val ICON_IDS = intArrayOf(
            R.id.note_icon_0, R.id.note_icon_1, R.id.note_icon_2, R.id.note_icon_3
        )
        private val TEXT_IDS = intArrayOf(
            R.id.note_text_0, R.id.note_text_1, R.id.note_text_2, R.id.note_text_3
        )
        private val TIME_IDS = intArrayOf(
            R.id.note_time_0, R.id.note_time_1, R.id.note_time_2, R.id.note_time_3
        )

        fun updateAppWidget(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetId: Int
        ) {
            val views = RemoteViews(context.packageName, R.layout.widget_recent_notes)
            val notes = WidgetStore.getNotes(context)

            views.setOnClickPendingIntent(
                R.id.notes_header_open,
                WidgetStore.createShortcutPendingIntent(context, "open_sparks", 3000 + appWidgetId)
            )
            views.setOnClickPendingIntent(
                R.id.notes_btn_add,
                WidgetStore.createShortcutPendingIntent(context, "quick_note", 3100 + appWidgetId)
            )
            val refreshIntent = Intent(context, RecentNotesWidgetProvider::class.java).apply {
                action = ACTION_REFRESH
            }
            views.setOnClickPendingIntent(
                R.id.notes_btn_refresh,
                PendingIntent.getBroadcast(
                    context,
                    3200 + appWidgetId,
                    refreshIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
            )

            if (notes.isEmpty()) {
                views.setViewVisibility(R.id.notes_empty_text, View.VISIBLE)
                views.setViewVisibility(R.id.notes_list_container, View.GONE)
                val emptyMsg = if (WidgetStore.hasCredentials(context)) {
                    "暂无闪念，点击右上角 ＋ 记录灵感"
                } else {
                    "打开夕拾登录以同步近期闪念"
                }
                views.setTextViewText(R.id.notes_empty_text, emptyMsg)
                views.setOnClickPendingIntent(
                    R.id.notes_empty_text,
                    WidgetStore.createShortcutPendingIntent(context, "open_sparks", 3300 + appWidgetId)
                )
            } else {
                views.setViewVisibility(R.id.notes_empty_text, View.GONE)
                views.setViewVisibility(R.id.notes_list_container, View.VISIBLE)

                for (i in ROW_IDS.indices) {
                    if (i < notes.size) {
                        val item = notes[i]
                        views.setViewVisibility(ROW_IDS[i], View.VISIBLE)
                        views.setImageViewResource(
                            ICON_IDS[i],
                            if (item.type == 0) R.drawable.ic_widget_spark else R.drawable.ic_widget_note_doc
                        )
                        views.setTextViewText(TEXT_IDS[i], item.preview)
                        views.setTextViewText(TIME_IDS[i], item.timeLabel)
                        views.setOnClickPendingIntent(
                            ROW_IDS[i],
                            WidgetStore.createShortcutPendingIntent(context, "open_sparks", 3400 + appWidgetId * 10 + i)
                        )
                    } else {
                        views.setViewVisibility(ROW_IDS[i], View.GONE)
                    }
                }
            }

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}
