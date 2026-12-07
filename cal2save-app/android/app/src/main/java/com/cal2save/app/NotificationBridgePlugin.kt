package com.cal2save.app

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

@CapacitorPlugin(name = "NotificationBridge")
class NotificationBridgePlugin : Plugin() {

    companion object {
        private const val TAG = "NotificationBridge"
        const val PREFS_NAME = "cal2save_notification_prefs"
        const val KEY_QUEUE = "pending_transactions_queue"
        const val KEY_WEBHOOK_URL = "webhook_url"
        const val KEY_WEBHOOK_TOKEN = "webhook_token"
        const val KEY_SYNC_TOKEN = "auto_sync_token"
        const val KEY_CLOUD_ENDPOINT = "cloud_ingest_endpoint"
        const val KEY_AUTO_NOTIFY_CAPTURE = "auto_notify_capture"
        const val KEY_PAYMENT_CARDS = "payment_cards_json"
        const val KEY_LAST_CAPTURE_AMOUNT = "last_capture_amount"
        const val KEY_LAST_CAPTURE_MERCHANT = "last_capture_merchant"
        const val KEY_LAST_CAPTURE_AT = "last_capture_at"

        const val DEFAULT_CLOUD_ENDPOINT = "https://cal2save.web.app/api/apple-pay"
        private const val MAX_QUEUE_SIZE = 100
        private val QUEUE_LOCK = Any()

        @Volatile
        private var activeInstance: NotificationBridgePlugin? = null

        /**
         * Check if React WebView is currently alive and active
         */
        fun isAppActive(): Boolean {
            val instance = activeInstance
            return instance != null && instance.bridge != null && instance.bridge.webView != null
        }

        /**
         * Dispatch notification event directly to React if active.
         * Returns true if sent directly, false if app was inactive/closed.
         */
        fun dispatchNotificationToWeb(notificationData: JSONObject): Boolean {
            val instance = activeInstance
            if (instance != null && isAppActive()) {
                try {
                    val jsObj = JSObject.fromJSONObject(notificationData)
                    instance.notifyListeners("onTransactionNotification", jsObj)
                    Log.d(TAG, "Successfully dispatched notification event to React web layer")
                    return true
                } catch (e: Exception) {
                    Log.e(TAG, "Error notifying listeners", e)
                }
            }
            return false
        }

        /**
         * Save pending transaction to SharedPreferences queue (Thread-safe + eventId deduplicated)
         */
        fun savePendingTransaction(context: Context, notificationData: JSONObject) {
            synchronized<Unit>(QUEUE_LOCK) {
                try {
                    val prefs: SharedPreferences = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    val rawQueue = prefs.getString(KEY_QUEUE, "[]") ?: "[]"
                    val existingArray = JSONArray(rawQueue)
                    val newEventId = notificationData.optString("eventId", "")

                    if (newEventId.isNotBlank()) {
                        for (i in 0 until existingArray.length()) {
                            val existingItem = existingArray.optJSONObject(i)
                            if (existingItem != null && existingItem.optString("eventId", "") == newEventId) {
                                // Already queued; update if richer metadata arrived
                                existingArray.put(i, notificationData)
                                prefs.edit().putString(KEY_QUEUE, existingArray.toString()).apply()
                                return
                            }
                        }
                    }

                    existingArray.put(notificationData)

                    // Bound queue length to MAX_QUEUE_SIZE (retain newest entries)
                    val boundedArray = if (existingArray.length() > MAX_QUEUE_SIZE) {
                        val trimmed = JSONArray()
                        val startIdx = existingArray.length() - MAX_QUEUE_SIZE
                        for (i in startIdx until existingArray.length()) {
                            trimmed.put(existingArray.get(i))
                        }
                        trimmed
                    } else {
                        existingArray
                    }

                    prefs.edit().putString(KEY_QUEUE, boundedArray.toString()).apply()
                    Log.d(TAG, "Saved pending transaction to queue (count: ${boundedArray.length()})")
                } catch (e: Exception) {
                    Log.e(TAG, "Failed to save pending transaction to SharedPreferences", e)
                }
            }
        }

        /**
         * Marks a queued eventId as cloudSynced = true after successful Cloud Function ingestion
         */
        fun markTransactionCloudSynced(context: Context, eventId: String) {
            if (eventId.isBlank()) return
            synchronized<Unit>(QUEUE_LOCK) {
                try {
                    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    val rawQueue = prefs.getString(KEY_QUEUE, "[]") ?: "[]"
                    val existingArray = JSONArray(rawQueue)
                    var modified = false
                    for (i in 0 until existingArray.length()) {
                        val item = existingArray.optJSONObject(i) ?: continue
                        if (item.optString("eventId", "") == eventId) {
                            item.put("cloudSynced", true)
                            modified = true
                        }
                    }
                    if (modified) {
                        prefs.edit().putString(KEY_QUEUE, existingArray.toString()).apply()
                    }
                } catch (e: Exception) {
                    Log.e(TAG, "Failed to mark transaction cloudSynced", e)
                }
            }
        }

        /**
         * Persist safe last-capture summary for settings UI
         */
        fun recordCaptureStats(context: Context, amount: Double, merchant: String, occurredAtIso: String) {
            try {
                val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                prefs.edit()
                    .putString(KEY_LAST_CAPTURE_AMOUNT, String.format(Locale.US, "%.2f", amount))
                    .putString(KEY_LAST_CAPTURE_MERCHANT, merchant)
                    .putString(KEY_LAST_CAPTURE_AT, occurredAtIso)
                    .apply()
            } catch (e: Exception) {
                Log.w(TAG, "Could not record capture stats", e)
            }
        }

        /**
         * Posts an instant local confirmation notification when an expense is auto-captured in background
         */
        fun showCapturedExpenseNotification(
            context: Context,
            tx: ParsedNativeTransaction,
            cloudSynced: Boolean
        ) {
            try {
                val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                val autoNotify = prefs.getBoolean(KEY_AUTO_NOTIFY_CAPTURE, true)
                if (!autoNotify) return

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    val granted = ContextCompat.checkSelfPermission(
                        context,
                        Manifest.permission.POST_NOTIFICATIONS
                    ) == PackageManager.PERMISSION_GRANTED
                    if (!granted) return
                }

                val channelId = "cal2save_auto_capture"
                val notificationManager =
                    context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    val channel = NotificationChannel(
                        channelId,
                        "קליטת הוצאות אוטומטית (Wallet)",
                        NotificationManager.IMPORTANCE_DEFAULT
                    ).apply {
                        description = "אישור מיידי בעת קליטת הוצאה חדשה מ-Google Wallet או כרטיס אשראי"
                    }
                    notificationManager.createNotificationChannel(channel)
                }

                val currencySymbol = when (tx.currency) {
                    "USD" -> "$"
                    "EUR" -> "€"
                    "GBP" -> "£"
                    else -> "₪"
                }
                val formattedAmount = String.format(Locale.US, "%.2f", tx.amount)
                val sourceLabel = when (tx.channel) {
                    "wallet" -> "Google Wallet"
                    "sms" -> "הודעת חיוב"
                    else -> "כרטיס אשראי"
                }
                val syncTag = if (cloudSynced) "סונכרן לענן" else "ממתין לסנכרון"
                val title = "⚡ נקלטה הוצאה מ-$sourceLabel: $currencySymbol$formattedAmount"
                val body = "${tx.merchant} • ${tx.category} ($syncTag) — לחץ לעריכת קטגוריה"

                val deepLinkUri = Uri.parse("cal2save://open?open_tx=${Uri.encode(tx.eventId)}")
                val intent = Intent(Intent.ACTION_VIEW, deepLinkUri, context, MainActivity::class.java).apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                }
                val pendingIntent = PendingIntent.getActivity(
                    context,
                    tx.eventId.hashCode(),
                    intent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )

                val builder = NotificationCompat.Builder(context, channelId)
                    .setSmallIcon(R.mipmap.ic_launcher)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                    .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                    .setContentIntent(pendingIntent)
                    .setAutoCancel(true)

                notificationManager.notify(tx.eventId.hashCode(), builder.build())
            } catch (e: Exception) {
                Log.w(TAG, "Could not show auto-capture notification", e)
            }
        }
    }

    override fun load() {
        super.load()
        activeInstance = this
        Log.d(TAG, "NotificationBridgePlugin loaded and active")
    }

    override fun handleOnDestroy() {
        if (activeInstance == this) {
            activeInstance = null
        }
        super.handleOnDestroy()
    }

    /**
     * Checks if notification listener permission is granted
     */
    @PluginMethod
    fun checkPermission(call: PluginCall) {
        try {
            val ctx = context ?: run {
                call.reject("Context is null")
                return
            }

            val pkgName = ctx.packageName
            val flat = Settings.Secure.getString(ctx.contentResolver, "enabled_notification_listeners")
            var isGranted = false

            if (!flat.isNullOrEmpty()) {
                val names = flat.split(":")
                for (name in names) {
                    val cn = ComponentName.unflattenFromString(name)
                    if (cn != null && cn.packageName == pkgName) {
                        isGranted = true
                        break
                    }
                }
            }

            if (!isGranted) {
                val enabledPackages = NotificationManagerCompat.getEnabledListenerPackages(ctx)
                if (enabledPackages.contains(pkgName)) {
                    isGranted = true
                }
            }

            val ret = JSObject()
            ret.put("granted", isGranted)
            call.resolve(ret)
        } catch (e: Exception) {
            Log.e(TAG, "Error in checkPermission", e)
            call.reject("Failed to check notification permission: ${e.message}")
        }
    }

    /**
     * Opens Android Notification Listener settings screen
     */
    @PluginMethod
    fun requestPermission(call: PluginCall) {
        try {
            val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            val act = activity ?: context
            act?.startActivity(intent)
            call.resolve()
        } catch (e: Exception) {
            Log.e(TAG, "Error opening notification settings", e)
            call.reject("Failed to open notification settings: ${e.message}")
        }
    }

    /**
     * Checks whether the app is exempted from Android battery optimizations (Doze / OEM background killers)
     */
    @PluginMethod
    fun checkBatteryOptimization(call: PluginCall) {
        try {
            val ctx = context ?: run {
                call.reject("Context is null")
                return
            }
            val pm = ctx.getSystemService(Context.POWER_SERVICE) as PowerManager
            val ignoring = pm.isIgnoringBatteryOptimizations(ctx.packageName)
            val ret = JSObject()
            ret.put("ignoring", ignoring)
            call.resolve(ret)
        } catch (e: Exception) {
            Log.e(TAG, "Error checking battery optimization", e)
            val ret = JSObject()
            ret.put("ignoring", false)
            call.resolve(ret)
        }
    }

    /**
     * Prompts the user to exempt Cal2Save from battery optimization for 24/7 background Wallet capture
     */
    @PluginMethod
    fun requestBatteryOptimizationExemption(call: PluginCall) {
        try {
            val ctx = context ?: run {
                call.reject("Context is null")
                return
            }
            val act = activity ?: ctx
            try {
                val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                    data = Uri.parse("package:${ctx.packageName}")
                    if (act == ctx) addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                act.startActivity(intent)
            } catch (_: Exception) {
                val fallback = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                act.startActivity(fallback)
            }
            call.resolve()
        } catch (e: Exception) {
            Log.e(TAG, "Error requesting battery exemption", e)
            call.reject("Failed to open battery settings: ${e.message}")
        }
    }

    /**
     * Zero-config sync of authenticated user's syncToken, cloud endpoint, auto-notify flag & cards
     */
    @PluginMethod
    fun syncSettings(call: PluginCall) {
        try {
            val ctx = context ?: run {
                call.reject("Context is null")
                return
            }
            val prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val editor = prefs.edit()

            if (call.hasOption("syncToken")) {
                val token = (call.getString("syncToken") ?: "").trim()
                editor.putString(KEY_SYNC_TOKEN, token)
            }
            if (call.hasOption("cloudEndpointUrl")) {
                val url = (call.getString("cloudEndpointUrl") ?: "").trim()
                if (url.isBlank() || url.startsWith("https://", ignoreCase = true)) {
                    editor.putString(KEY_CLOUD_ENDPOINT, url.ifBlank { DEFAULT_CLOUD_ENDPOINT })
                }
            }
            if (call.hasOption("autoNotifyCapture")) {
                val enabled = call.getBoolean("autoNotifyCapture", true) ?: true
                editor.putBoolean(KEY_AUTO_NOTIFY_CAPTURE, enabled)
            }
            if (call.hasOption("paymentCards")) {
                val cards = call.getArray("paymentCards")
                if (cards != null) {
                    editor.putString(KEY_PAYMENT_CARDS, cards.toString())
                }
            }

            editor.apply()
            Log.d(TAG, "Synced native auto-capture settings (hasToken=${!prefs.getString(KEY_SYNC_TOKEN, "").isNullOrBlank()})")
            call.resolve()
        } catch (e: Exception) {
            Log.e(TAG, "Error in syncSettings", e)
            call.reject("Failed to sync settings: ${e.message}")
        }
    }

    /**
     * Returns safe status/diagnostics metadata (never exposes tokens)
     */
    @PluginMethod
    fun getCaptureStats(call: PluginCall) {
        try {
            val ctx = context ?: run {
                call.reject("Context is null")
                return
            }
            val prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val pendingCount = synchronized(QUEUE_LOCK) {
                val rawQueue = prefs.getString(KEY_QUEUE, "[]") ?: "[]"
                JSONArray(rawQueue).length()
            }
            val ret = JSObject()
            ret.put("pendingCount", pendingCount)
            ret.put("hasSyncToken", !prefs.getString(KEY_SYNC_TOKEN, "").isNullOrBlank())
            ret.put("autoNotifyCapture", prefs.getBoolean(KEY_AUTO_NOTIFY_CAPTURE, true))
            ret.put("lastCapturedAmount", prefs.getString(KEY_LAST_CAPTURE_AMOUNT, "") ?: "")
            ret.put("lastCapturedMerchant", prefs.getString(KEY_LAST_CAPTURE_MERCHANT, "") ?: "")
            ret.put("lastCapturedAt", prefs.getString(KEY_LAST_CAPTURE_AT, "") ?: "")
            call.resolve(ret)
        } catch (e: Exception) {
            Log.e(TAG, "Error in getCaptureStats", e)
            call.reject("Failed to read capture stats: ${e.message}")
        }
    }

    /**
     * Returns all pending transactions stored while app was closed WITHOUT clearing them prematurely.
     * Caller must invoke acknowledgeTransactions() after persisting them.
     */
    @PluginMethod
    fun getPendingTransactions(call: PluginCall) {
        synchronized<Unit>(QUEUE_LOCK) {
            try {
                val ctx = context ?: run {
                    call.reject("Context is null")
                    return
                }

                val prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                val rawQueue = prefs.getString(KEY_QUEUE, "[]") ?: "[]"
                val jsonArray = JSONArray(rawQueue)

                val resultArray = JSArray()
                for (i in 0 until jsonArray.length()) {
                    val item = jsonArray.optJSONObject(i) ?: continue
                    resultArray.put(JSObject.fromJSONObject(item))
                }

                Log.d(TAG, "Peeked ${resultArray.length()} pending transactions from queue")

                val ret = JSObject()
                ret.put("transactions", resultArray)
                call.resolve(ret)
            } catch (e: Exception) {
                Log.e(TAG, "Error in getPendingTransactions", e)
                call.reject("Failed to get pending transactions: ${e.message}")
            }
        }
    }

    /**
     * Acknowledges and removes processed transactions from the native queue by eventId / timestamp
     */
    @PluginMethod
    fun acknowledgeTransactions(call: PluginCall) {
        synchronized<Unit>(QUEUE_LOCK) {
            try {
                val ctx = context ?: run {
                    call.reject("Context is null")
                    return
                }

                val eventIdsArr = call.getArray("eventIds")
                val timestampsArr = call.getArray("timestamps")

                val ackEventIds = mutableSetOf<String>()
                if (eventIdsArr != null) {
                    for (i in 0 until eventIdsArr.length()) {
                        val id = eventIdsArr.optString(i, "")
                        if (id.isNotBlank()) ackEventIds.add(id)
                    }
                }

                val ackTimestamps = mutableSetOf<Long>()
                if (timestampsArr != null) {
                    for (i in 0 until timestampsArr.length()) {
                        val ts = timestampsArr.optLong(i, -1L)
                        if (ts > 0L) ackTimestamps.add(ts)
                    }
                }

                val prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                val rawQueue = prefs.getString(KEY_QUEUE, "[]") ?: "[]"
                val jsonArray = JSONArray(rawQueue)
                val remaining = JSONArray()

                for (i in 0 until jsonArray.length()) {
                    val item = jsonArray.optJSONObject(i) ?: continue
                    val itemEventId = item.optString("eventId", "")
                    val itemTs = item.optLong("timestamp", -1L)
                    val matchedByEvent = itemEventId.isNotBlank() && ackEventIds.contains(itemEventId)
                    val matchedByTs = itemTs > 0L && ackTimestamps.contains(itemTs)
                    if (!matchedByEvent && !matchedByTs) {
                        remaining.put(item)
                    }
                }

                prefs.edit().putString(KEY_QUEUE, remaining.toString()).apply()
                Log.d(TAG, "Acknowledged transactions; remaining queue size: ${remaining.length()}")

                val ret = JSObject()
                ret.put("remaining", remaining.length())
                call.resolve(ret)
            } catch (e: Exception) {
                Log.e(TAG, "Error in acknowledgeTransactions", e)
                call.reject("Failed to acknowledge transactions: ${e.message}")
            }
        }
    }

    /**
     * Shows a local system notification directly on Android
     */
    @PluginMethod
    fun showLocalNotification(call: PluginCall) {
        try {
            val title = call.getString("title", "Cal2Save") ?: "Cal2Save"
            val body = call.getString("body", "") ?: ""
            val ctx = context ?: run {
                call.reject("Context is null")
                return
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                val granted = ContextCompat.checkSelfPermission(
                    ctx,
                    Manifest.permission.POST_NOTIFICATIONS
                ) == PackageManager.PERMISSION_GRANTED
                if (!granted) {
                    val ret = JSObject()
                    ret.put("success", false)
                    ret.put("reason", "permission_denied")
                    call.resolve(ret)
                    return
                }
            }

            val channelId = "cal2save_reminders"
            val notificationManager = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val channel = NotificationChannel(
                    channelId,
                    "Cal2Save תזכורות הוצאות",
                    NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = "תזכורות תקופתיות לבדיקת הוצאות וסיווג עסקאות"
                    enableVibration(true)
                }
                notificationManager.createNotificationChannel(channel)
            }

            val intent = Intent(ctx, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
            }
            val pendingIntent = PendingIntent.getActivity(
                ctx,
                0,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val builder = NotificationCompat.Builder(ctx, channelId)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(pendingIntent)
                .setAutoCancel(true)

            notificationManager.notify(System.currentTimeMillis().toInt(), builder.build())
            val ret = JSObject()
            ret.put("success", true)
            call.resolve(ret)
        } catch (e: Exception) {
            Log.e(TAG, "Error showing local notification", e)
            call.reject("Failed to show local notification: ${e.message}")
        }
    }

    /**
     * Configures webhook URL and token for background delivery
     */
    @PluginMethod
    fun configureWebhook(call: PluginCall) {
        try {
            val rawUrl = (call.getString("url", "") ?: "").trim()
            val rawToken = (call.getString("token", "") ?: "").trim()

            if (rawUrl.isNotBlank() && !rawUrl.startsWith("https://", ignoreCase = true)) {
                call.reject("Webhook URL must use https://")
                return
            }

            val ctx = context ?: run {
                call.reject("Context is null")
                return
            }

            val prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            prefs.edit()
                .putString(KEY_WEBHOOK_URL, rawUrl)
                .putString(KEY_WEBHOOK_TOKEN, rawToken)
                .apply()

            Log.d(TAG, "Webhook configured (enabled=${rawUrl.isNotBlank()}, hasToken=${rawToken.isNotBlank()})")
            call.resolve()
        } catch (e: Exception) {
            Log.e(TAG, "Error configuring webhook", e)
            call.reject("Failed to configure webhook: ${e.message}")
        }
    }
}
