package com.blinko.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.Executors

data class WidgetTodoItem(
    val id: Int,
    val title: String,
    val priority: Int,
    val dueAt: String?
)

data class WidgetNoteItem(
    val id: Int,
    val preview: String,
    val type: Int,
    val timeLabel: String
)

object WidgetStore {
    private const val TAG = "XishiWidgetStore"
    private const val PREFS_NAME = "xishi_widget_data"
    private const val KEY_ENDPOINT = "endpoint"
    private const val KEY_TOKEN = "token"
    private const val KEY_TODOS = "todos_json"
    private const val KEY_NOTES = "notes_json"

    private val executor = Executors.newSingleThreadExecutor()

    private fun prefs(context: Context) =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun saveFromBridge(context: Context, payloadJson: String) {
        try {
            val obj = JSONObject(payloadJson)
            val editor = prefs(context).edit()
            val endpoint = obj.optString("endpoint", "").trim().trimEnd('/')
            val token = obj.optString("token", "").trim()
            if (endpoint.isNotEmpty()) editor.putString(KEY_ENDPOINT, endpoint)
            if (token.isNotEmpty()) editor.putString(KEY_TOKEN, token)
            if (obj.has("todos")) {
                editor.putString(KEY_TODOS, obj.getJSONArray("todos").toString())
            }
            if (obj.has("notes")) {
                editor.putString(KEY_NOTES, obj.getJSONArray("notes").toString())
            }
            editor.apply()
            Log.i(TAG, "Synced widget data from WebView (endpoint=${endpoint.isNotEmpty()}, token=${token.isNotEmpty()})")
            refreshAllWidgets(context)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to save widget data: ${e.message}")
        }
    }

    fun hasCredentials(context: Context): Boolean {
        val p = prefs(context)
        return !p.getString(KEY_ENDPOINT, "").isNullOrEmpty() &&
            !p.getString(KEY_TOKEN, "").isNullOrEmpty()
    }

    fun getTodos(context: Context): List<WidgetTodoItem> {
        val raw = prefs(context).getString(KEY_TODOS, null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            val list = mutableListOf<WidgetTodoItem>()
            for (i in 0 until arr.length()) {
                val item = arr.optJSONObject(i) ?: continue
                val id = item.optInt("id", -1)
                val title = item.optString("title", "").trim()
                if (id > 0 && title.isNotEmpty()) {
                    val dueRaw = if (item.isNull("dueAt")) null else item.optString("dueAt", "")
                    list.add(
                        WidgetTodoItem(
                            id = id,
                            title = title,
                            priority = item.optInt("priority", 0),
                            dueAt = formatShortDate(dueRaw)
                        )
                    )
                }
            }
            list
        } catch (e: Exception) {
            emptyList()
        }
    }

    fun getNotes(context: Context): List<WidgetNoteItem> {
        val raw = prefs(context).getString(KEY_NOTES, null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            val list = mutableListOf<WidgetNoteItem>()
            for (i in 0 until arr.length()) {
                val item = arr.optJSONObject(i) ?: continue
                val id = item.optInt("id", -1)
                val content = item.optString("content", "").trim()
                val title = item.optString("title", "").trim()
                val preview = cleanPreview(if (title.isNotEmpty()) title else content)
                if (id > 0 && preview.isNotEmpty()) {
                    val updated = item.optString("updatedAt", item.optString("createdAt", ""))
                    list.add(
                        WidgetNoteItem(
                            id = id,
                            preview = preview,
                            type = item.optInt("type", 0),
                            timeLabel = formatTimeOrDate(updated)
                        )
                    )
                }
            }
            list
        } catch (e: Exception) {
            emptyList()
        }
    }

    fun completeTodoAsync(context: Context, todoId: Int) {
        val appCtx = context.applicationContext
        // Optimistic local removal so checkbox feels instant
        try {
            val raw = prefs(appCtx).getString(KEY_TODOS, null)
            if (raw != null) {
                val arr = JSONArray(raw)
                val next = JSONArray()
                for (i in 0 until arr.length()) {
                    val item = arr.optJSONObject(i) ?: continue
                    if (item.optInt("id", -1) != todoId) {
                        next.put(item)
                    }
                }
                prefs(appCtx).edit().putString(KEY_TODOS, next.toString()).apply()
                refreshTodoWidgets(appCtx)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Optimistic todo remove failed: ${e.message}")
        }

        executor.execute {
            val p = prefs(appCtx)
            val endpoint = p.getString(KEY_ENDPOINT, "")?.trim()?.trimEnd('/') ?: ""
            val token = p.getString(KEY_TOKEN, "")?.trim() ?: ""
            if (endpoint.isEmpty() || token.isEmpty()) return@execute

            try {
                val body = JSONObject().apply {
                    put("id", todoId)
                    put("status", "done")
                }.toString()
                postJson("$endpoint/api/v1/todos/update", token, body)
                fetchFromServerInternal(appCtx, endpoint, token)
            } catch (e: Exception) {
                Log.e(TAG, "Failed to complete todo $todoId: ${e.message}")
            }
        }
    }

    fun fetchFromServerAsync(context: Context) {
        val appCtx = context.applicationContext
        executor.execute {
            val p = prefs(appCtx)
            val endpoint = p.getString(KEY_ENDPOINT, "")?.trim()?.trimEnd('/') ?: ""
            val token = p.getString(KEY_TOKEN, "")?.trim() ?: ""
            if (endpoint.isEmpty() || token.isEmpty()) {
                Log.w(TAG, "Skip server refresh: no credentials saved yet")
                return@execute
            }
            fetchFromServerInternal(appCtx, endpoint, token)
        }
    }

    private fun fetchFromServerInternal(context: Context, endpoint: String, token: String) {
        try {
            // 1. Fetch pending todos
            val todosReq = JSONObject().apply {
                put("status", JSONArray(listOf("todo", "doing")))
                put("limit", 15)
            }.toString()
            val todosResp = postJson("$endpoint/api/v1/todos/list", token, todosReq)
            if (todosResp != null && todosResp.trim().startsWith("[")) {
                prefs(context).edit().putString(KEY_TODOS, todosResp).apply()
            }

            // 2. Fetch recent notes
            val notesReq = JSONObject().apply {
                put("page", 1)
                put("size", 6)
                put("type", -1)
                put("isArchived", false)
                put("isRecycle", false)
            }.toString()
            val notesResp = postJson("$endpoint/api/v1/note/list", token, notesReq)
            if (notesResp != null && notesResp.trim().startsWith("[")) {
                prefs(context).edit().putString(KEY_NOTES, notesResp).apply()
            }

            refreshAllWidgets(context)
            Log.i(TAG, "Server refresh completed for widgets")
        } catch (e: Exception) {
            Log.e(TAG, "Server refresh failed: ${e.message}")
        }
    }

    private fun postJson(urlStr: String, token: String, body: String): String? {
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 8000
            readTimeout = 10000
            doOutput = true
            setRequestProperty("Content-Type", "application/json")
            setRequestProperty("Authorization", "Bearer $token")
        }
        return try {
            OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { it.write(body) }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val resp = stream?.let {
                BufferedReader(InputStreamReader(it, Charsets.UTF_8)).use { br -> br.readText() }
            }
            if (code in 200..299) resp else {
                Log.w(TAG, "HTTP $code from $urlStr: ${resp?.take(200)}")
                null
            }
        } finally {
            conn.disconnect()
        }
    }

    fun refreshAllWidgets(context: Context) {
        refreshTodoWidgets(context)
        refreshNotesWidgets(context)
    }

    fun refreshTodoWidgets(context: Context) {
        val mgr = AppWidgetManager.getInstance(context)
        val ids = mgr.getAppWidgetIds(ComponentName(context, TodoListWidgetProvider::class.java))
        for (id in ids) {
            TodoListWidgetProvider.updateAppWidget(context, mgr, id)
        }
    }

    fun refreshNotesWidgets(context: Context) {
        val mgr = AppWidgetManager.getInstance(context)
        val ids = mgr.getAppWidgetIds(ComponentName(context, RecentNotesWidgetProvider::class.java))
        for (id in ids) {
            RecentNotesWidgetProvider.updateAppWidget(context, mgr, id)
        }
    }

    fun createShortcutPendingIntent(
        context: Context,
        action: String,
        requestCode: Int
    ): PendingIntent {
        val intent = Intent(Intent.ACTION_VIEW).apply {
            data = Uri.parse("blinko://shortcut/$action")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            setClassName(context.packageName, "${context.packageName}.MainActivity")
        }
        return PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun cleanPreview(raw: String): String {
        return raw
            .replace(Regex("!\\[[^\\]]*\\]\\([^)]*\\)"), "[图片]")
            .replace(Regex("\\[([^\\]]+)\\]\\([^)]*\\)"), "$1")
            .replace(Regex("[#*_`>~]"), "")
            .replace(Regex("\\s+"), " ")
            .trim()
            .take(42)
    }

    private fun parseIsoDate(iso: String?): Date? {
        if (iso.isNullOrBlank()) return null
        val patterns = listOf(
            "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
            "yyyy-MM-dd'T'HH:mm:ss'Z'",
            "yyyy-MM-dd'T'HH:mm:ss.SSSXXX",
            "yyyy-MM-dd'T'HH:mm:ssXXX"
        )
        for (p in patterns) {
            try {
                val sdf = SimpleDateFormat(p, Locale.US).apply {
                    timeZone = TimeZone.getTimeZone("UTC")
                }
                return sdf.parse(iso)
            } catch (_: Exception) {
            }
        }
        return null
    }

    private fun formatShortDate(iso: String?): String? {
        val date = parseIsoDate(iso) ?: return null
        val fmt = SimpleDateFormat("MM/dd", Locale.getDefault())
        return fmt.format(date)
    }

    private fun formatTimeOrDate(iso: String?): String {
        val date = parseIsoDate(iso) ?: return ""
        val now = Date()
        val sameDayFmt = SimpleDateFormat("yyyyMMdd", Locale.getDefault())
        return if (sameDayFmt.format(date) == sameDayFmt.format(now)) {
            SimpleDateFormat("HH:mm", Locale.getDefault()).format(date)
        } else {
            SimpleDateFormat("MM/dd", Locale.getDefault()).format(date)
        }
    }
}
