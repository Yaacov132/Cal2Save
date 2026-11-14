package com.cal2save.app

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.provider.Settings
import android.util.Log
import androidx.core.app.NotificationManagerCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONArray
import org.json.JSONObject

@CapacitorPlugin(name = "NotificationBridge")
class NotificationBridgePlugin : Plugin() {

    companion object {
        private const val TAG = "NotificationBridge"
        const val PREFS_NAME = "cal2save_notification_prefs"
        const val KEY_QUEUE = "pending_transactions_queue"
        const val KEY_WEBHOOK_URL = "webhook_url"
        const val KEY_WEBHOOK_TOKEN = "webhook_token"
        private const val MAX_QUEUE_SIZE = 100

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
         * Save pending transaction to SharedPreferences queue when app is closed/in background
         */
        fun savePendingTransaction(context: Context, notificationData: JSONObject) {
            try {
                val prefs: SharedPreferences = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                val rawQueue = prefs.getString(KEY_QUEUE, "[]") ?: "[]"
                val existingArray = JSONArray(rawQueue)
                existingArray.put(notificationData)

                // Bound queue length to MAX_QUEUE_SIZE (retain newest entries) to prevent unbounded SharedPreferences growth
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

            // Also double check with NotificationManagerCompat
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
     * Returns and drains all pending transactions stored while app was closed
     */
    @PluginMethod
    fun getPendingTransactions(call: PluginCall) {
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
                val item = jsonArray.getJSONObject(i)
                resultArray.put(JSObject.fromJSONObject(item))
            }

            // Clear the queue after retrieving
            prefs.edit().putString(KEY_QUEUE, "[]").apply()
            Log.d(TAG, "Retrieved and cleared ${resultArray.length()} pending transactions")

            val ret = JSObject()
            ret.put("transactions", resultArray)
            call.resolve(ret)
        } catch (e: Exception) {
            Log.e(TAG, "Error in getPendingTransactions", e)
            call.reject("Failed to get pending transactions: ${e.message}")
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

            val channelId = "cal2save_reminders"
            val notificationManager = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as android.app.NotificationManager

            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                val channel = android.app.NotificationChannel(
                    channelId,
                    "Cal2Save תזכורות הוצאות",
                    android.app.NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = "תזכורות תקופתיות לבדיקת הוצאות וסיווג עסקאות"
                    enableVibration(true)
                }
                notificationManager.createNotificationChannel(channel)
            }

            val intent = Intent(ctx, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
            }
            val pendingIntent = android.app.PendingIntent.getActivity(
                ctx,
                0,
                intent,
                android.app.PendingIntent.FLAG_UPDATE_CURRENT or android.app.PendingIntent.FLAG_IMMUTABLE
            )

            val builder = androidx.core.app.NotificationCompat.Builder(ctx, channelId)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(androidx.core.app.NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(androidx.core.app.NotificationCompat.PRIORITY_HIGH)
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
