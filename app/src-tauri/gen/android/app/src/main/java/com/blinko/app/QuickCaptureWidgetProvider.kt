package com.blinko.app

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.widget.RemoteViews

class QuickCaptureWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (appWidgetId in appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId)
        }
    }

    companion object {
        fun updateAppWidget(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetId: Int
        ) {
            val views = RemoteViews(context.packageName, R.layout.widget_quick_capture)

            views.setOnClickPendingIntent(
                R.id.btn_quick_note,
                WidgetStore.createShortcutPendingIntent(context, "quick_note", appWidgetId * 10 + 1)
            )
            views.setOnClickPendingIntent(
                R.id.btn_quick_voice,
                WidgetStore.createShortcutPendingIntent(context, "voice_recording", appWidgetId * 10 + 2)
            )
            views.setOnClickPendingIntent(
                R.id.btn_quick_todo,
                WidgetStore.createShortcutPendingIntent(context, "quick_todo", appWidgetId * 10 + 3)
            )
            views.setOnClickPendingIntent(
                R.id.btn_quick_search,
                WidgetStore.createShortcutPendingIntent(context, "search", appWidgetId * 10 + 4)
            )

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}
