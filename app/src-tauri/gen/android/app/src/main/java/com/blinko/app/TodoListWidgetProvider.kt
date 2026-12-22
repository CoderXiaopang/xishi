package com.blinko.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews

class TodoListWidgetProvider : AppWidgetProvider() {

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
        when (intent.action) {
            ACTION_REFRESH -> {
                WidgetStore.fetchFromServerAsync(context)
            }
            ACTION_COMPLETE_TODO -> {
                val todoId = intent.getIntExtra(EXTRA_TODO_ID, -1)
                if (todoId > 0) {
                    WidgetStore.completeTodoAsync(context, todoId)
                }
            }
        }
    }

    companion object {
        const val ACTION_REFRESH = "com.blinko.app.ACTION_TODO_REFRESH"
        const val ACTION_COMPLETE_TODO = "com.blinko.app.ACTION_TODO_COMPLETE"
        const val EXTRA_TODO_ID = "todo_id"

        private val ROW_IDS = intArrayOf(
            R.id.todo_row_0, R.id.todo_row_1, R.id.todo_row_2, R.id.todo_row_3, R.id.todo_row_4
        )
        private val CHECK_IDS = intArrayOf(
            R.id.todo_check_0, R.id.todo_check_1, R.id.todo_check_2, R.id.todo_check_3, R.id.todo_check_4
        )
        private val TITLE_IDS = intArrayOf(
            R.id.todo_title_0, R.id.todo_title_1, R.id.todo_title_2, R.id.todo_title_3, R.id.todo_title_4
        )
        private val DUE_IDS = intArrayOf(
            R.id.todo_due_0, R.id.todo_due_1, R.id.todo_due_2, R.id.todo_due_3, R.id.todo_due_4
        )

        fun updateAppWidget(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetId: Int
        ) {
            val views = RemoteViews(context.packageName, R.layout.widget_todo_list)
            val todos = WidgetStore.getTodos(context)

            views.setTextViewText(R.id.todo_count_badge, todos.size.toString())

            // Header opens Tasks page
            views.setOnClickPendingIntent(
                R.id.todo_header_open,
                WidgetStore.createShortcutPendingIntent(context, "open_todos", 2000 + appWidgetId)
            )
            // Add button opens quick todo
            views.setOnClickPendingIntent(
                R.id.todo_btn_add,
                WidgetStore.createShortcutPendingIntent(context, "quick_todo", 2100 + appWidgetId)
            )
            // Refresh button fetches latest from NAS
            val refreshIntent = Intent(context, TodoListWidgetProvider::class.java).apply {
                action = ACTION_REFRESH
            }
            views.setOnClickPendingIntent(
                R.id.todo_btn_refresh,
                PendingIntent.getBroadcast(
                    context,
                    2200 + appWidgetId,
                    refreshIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
            )

            if (todos.isEmpty()) {
                views.setViewVisibility(R.id.todo_empty_text, View.VISIBLE)
                views.setViewVisibility(R.id.todo_list_container, View.GONE)
                val emptyMsg = if (WidgetStore.hasCredentials(context)) {
                    "今日待办已全部完成 ✨"
                } else {
                    "打开夕拾登录以同步待办"
                }
                views.setTextViewText(R.id.todo_empty_text, emptyMsg)
                views.setOnClickPendingIntent(
                    R.id.todo_empty_text,
                    WidgetStore.createShortcutPendingIntent(context, "open_todos", 2300 + appWidgetId)
                )
            } else {
                views.setViewVisibility(R.id.todo_empty_text, View.GONE)
                views.setViewVisibility(R.id.todo_list_container, View.VISIBLE)

                for (i in ROW_IDS.indices) {
                    if (i < todos.size) {
                        val item = todos[i]
                        views.setViewVisibility(ROW_IDS[i], View.VISIBLE)
                        val prefix = when (item.priority) {
                            3 -> "!! "
                            2 -> "! "
                            else -> ""
                        }
                        views.setTextViewText(TITLE_IDS[i], prefix + item.title)

                        if (!item.dueAt.isNullOrEmpty()) {
                            views.setViewVisibility(DUE_IDS[i], View.VISIBLE)
                            views.setTextViewText(DUE_IDS[i], item.dueAt)
                        } else {
                            views.setViewVisibility(DUE_IDS[i], View.GONE)
                        }

                        // Clicking checkbox marks todo done directly via API
                        val completeIntent = Intent(context, TodoListWidgetProvider::class.java).apply {
                            action = ACTION_COMPLETE_TODO
                            putExtra(EXTRA_TODO_ID, item.id)
                        }
                        views.setOnClickPendingIntent(
                            CHECK_IDS[i],
                            PendingIntent.getBroadcast(
                                context,
                                2400 + appWidgetId * 10 + i,
                                completeIntent,
                                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                            )
                        )
                        // Clicking title opens Tasks page
                        views.setOnClickPendingIntent(
                            TITLE_IDS[i],
                            WidgetStore.createShortcutPendingIntent(context, "open_todos", 2500 + appWidgetId * 10 + i)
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
