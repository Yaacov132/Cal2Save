package com.cal2save.app

import android.app.Notification
import android.content.ComponentName
import android.content.Context
import android.content.SharedPreferences
import android.os.Build
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class FinanceNotificationListener : NotificationListenerService() {

    companion object {
        private const val TAG = "FinanceNotification"

        // Short deduplication window for exact duplicate status bar events (3 seconds)
        private const val DEDUP_WINDOW_MS = 3_000L

        // In-memory cache for fast deduplication checking
        private val recentEvents = mutableMapOf<String, Long>()

        // Automatic expenses are captured ONLY from digital wallet payment notifications.
        // SMS apps, bank apps and credit-card apps are intentionally excluded: promotional
        // SMS such as "50 ₪ discount at Zara" were being recorded as expenses.
        private val WALLET_PACKAGES = setOf(
            "com.google.android.apps.walletnfcrel",  // Google Wallet
            "com.google.android.gms",                // Google Play Services (legacy tap-to-pay notifications, channel-gated below)
            "com.samsung.android.spay",              // Samsung Wallet / Samsung Pay
            "com.samsung.android.spayfw"             // Samsung Pay framework
        )

        private val HTTP_EXECUTOR = Executors.newFixedThreadPool(2)
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        Log.i(TAG, "FinanceNotificationListener connected to Android NotificationManager")
    }

    override fun onListenerDisconnected() {
        super.onListenerDisconnected()
        Log.w(TAG, "FinanceNotificationListener disconnected — requesting automatic rebind")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            try {
                requestRebind(ComponentName(this, FinanceNotificationListener::class.java))
            } catch (e: Exception) {
                Log.e(TAG, "Failed to requestRebind", e)
            }
        }
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        super.onNotificationPosted(sbn)
        if (sbn == null) return

        val packageName = sbn.packageName ?: return

        // 1. Package Filter Check
        // Exact match only: no SMS, bank or card apps, and no fuzzy "pay"/"wallet" substring matching.
        if (!WALLET_PACKAGES.contains(packageName)) return

        val notification = sbn.notification ?: return
        val extras: Bundle = notification.extras ?: return

        // Ignore ongoing / group summary silent notifications
        if ((notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0) return

        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim() ?: ""
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim() ?: ""
        val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()?.trim() ?: ""
        val subText = extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString()?.trim() ?: ""
        val titleBig = extras.getCharSequence("android.title.big")?.toString()?.trim() ?: ""
        val summaryText = extras.getCharSequence(Notification.EXTRA_SUMMARY_TEXT)?.toString()?.trim() ?: ""

        val combinedContent = "$title $text $bigText $subText $titleBig $summaryText".trim()
        if (combinedContent.isBlank()) return

        // Security guard: suppress OTP / 2FA verification messages
        if (NativeTransactionParser.isOtpOrSensitive(combinedContent)) {
            Log.d(TAG, "Suppressed sensitive OTP/2FA notification from $packageName")
            return
        }

        // Special handling for Google Play Services (com.google.android.gms)
        if (packageName == "com.google.android.gms") {
            val lower = combinedContent.lowercase()
            val channelId = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                notification.channelId?.lowercase() ?: ""
            } else ""
            val isTapAndPay = channelId.contains("tap_and_pay") ||
                channelId.contains("wallet") ||
                channelId.contains("payment")
            // Play Services posts many unrelated notifications; accept only Wallet / tap-to-pay ones.
            val isPaymentRelated = isTapAndPay ||
                lower.contains("google pay") ||
                lower.contains("google wallet") ||
                lower.contains("ארנק google") ||
                lower.contains("ארנק גוגל")
            if (!isPaymentRelated) return
        }

        // 2. Exact content deduplication within 3 seconds (avoids system double-trigger)
        val contentHash = "$packageName|$title|$text|$bigText|$subText".hashCode().toString()
        val now = System.currentTimeMillis()
        val postTime = if (sbn.postTime > 0L) sbn.postTime else now

        synchronized(recentEvents) {
            cleanOldDedupEntries(now)
            val lastHashTime = recentEvents["hash_$contentHash"]
            if (lastHashTime != null && (now - lastHashTime) < DEDUP_WINDOW_MS) {
                Log.d(TAG, "Suppressed rapid duplicate notification within 3s")
                return
            }
            recentEvents["hash_$contentHash"] = now
        }

        // 3. On-Device Zero-Leak Parsing: Reject non-financial SMS/chats/promos/incoming transfers immediately
        val parsed = NativeTransactionParser.parse(
            packageName = packageName,
            title = title,
            text = text,
            bigText = bigText,
            subText = subText,
            titleBig = titleBig,
            summaryText = summaryText,
            postTimeMillis = postTime,
            nowMillis = now
        ) ?: run {
            Log.d(TAG, "Ignored non-expense notification from $packageName")
            return
        }

        Log.i(TAG, "Captured expense from $packageName (channel=${parsed.channel}, amount=${parsed.amount})")

        // Build enriched JSON payload (using exact sbn.postTime-derived occurredAt)
        val jsonPayload = JSONObject().apply {
            put("packageName", packageName)
            put("title", title)
            put("text", text)
            put("bigText", bigText)
            put("subText", subText)
            put("titleBig", titleBig)
            put("summaryText", summaryText)
            put("timestamp", parsed.timestampMillis)
            put("occurredAt", parsed.occurredAtIso)
            put("capturedAt", parsed.capturedAtIso)
            put("eventId", parsed.eventId)
            put("amount", parsed.amount)
            put("currency", parsed.currency)
            put("merchant", parsed.merchant)
            put("category", parsed.category)
            put("channel", parsed.channel)
            put("paymentMethod", parsed.paymentMethod)
            if (parsed.cardLast4 != null) put("cardLast4", parsed.cardLast4)
            if (parsed.cardLabel != null) put("cardLabel", parsed.cardLabel)
            put("cloudSynced", false)
        }

        NotificationBridgePlugin.recordCaptureStats(
            applicationContext,
            parsed.amount,
            parsed.merchant,
            parsed.occurredAtIso
        )

        // 4. Fast Path: Dispatch directly to active React WebView
        val sentDirectly = NotificationBridgePlugin.dispatchNotificationToWeb(jsonPayload)
        if (sentDirectly) {
            return
        }

        // 5. Background / Closed App Path:
        // Persist in thread-safe ACK queue AND immediately ingest to Cloud Firestore in background
        Log.d(TAG, "App inactive/closed; persisting to queue & syncing to Cal2Save cloud")
        NotificationBridgePlugin.savePendingTransaction(applicationContext, jsonPayload)
        syncToCloudAndWebhook(applicationContext, parsed, jsonPayload)
    }

    private fun cleanOldDedupEntries(now: Long) {
        val iterator = recentEvents.entries.iterator()
        while (iterator.hasNext()) {
            val entry = iterator.next()
            if ((now - entry.value) > DEDUP_WINDOW_MS) {
                iterator.remove()
            }
        }
    }

    /**
     * Automatically posts parsed expense to Cal2Save Cloud Function when app is closed,
     * and triggers optional user-configured HTTPS webhook.
     */
    private fun syncToCloudAndWebhook(
        context: Context,
        parsed: ParsedNativeTransaction,
        rawPayload: JSONObject
    ) {
        HTTP_EXECUTOR.execute {
            val prefs: SharedPreferences = context.getSharedPreferences(
                NotificationBridgePlugin.PREFS_NAME,
                Context.MODE_PRIVATE
            )
            val syncToken = (prefs.getString(NotificationBridgePlugin.KEY_SYNC_TOKEN, "") ?: "").trim()
            val cloudEndpoint = (prefs.getString(
                NotificationBridgePlugin.KEY_CLOUD_ENDPOINT,
                NotificationBridgePlugin.DEFAULT_CLOUD_ENDPOINT
            ) ?: NotificationBridgePlugin.DEFAULT_CLOUD_ENDPOINT).trim()

            var cloudSynced = false

            if (syncToken.length >= 16 && cloudEndpoint.startsWith("https://", ignoreCase = true)) {
                try {
                    val cloudBody = JSONObject().apply {
                        put("amount", parsed.amount)
                        put("currency", parsed.currency)
                        put("merchant", parsed.merchant)
                        put("card", parsed.cardLabel ?: "")
                        put("cardLast4", parsed.cardLast4 ?: "")
                        put("date", parsed.occurredAtIso)
                        put("occurredAt", parsed.occurredAtIso)
                        put("eventId", parsed.eventId)
                        put("source", "wallet")
                        put("channel", parsed.channel)
                        put("paymentMethod", parsed.paymentMethod)
                    }

                    val responseCode = postJsonHttps(cloudEndpoint, syncToken, cloudBody.toString())
                    if (responseCode in 200..299) {
                        cloudSynced = true
                        NotificationBridgePlugin.markTransactionCloudSynced(context, parsed.eventId)
                        Log.i(TAG, "Background cloud ingestion succeeded (HTTP $responseCode)")
                    } else {
                        Log.w(TAG, "Background cloud ingestion returned HTTP $responseCode")
                    }
                } catch (e: Exception) {
                    Log.e(TAG, "Background cloud ingestion failed (will sync on next app open)", e)
                }
            }

            // Show instant confirmation notification (when app is closed)
            NotificationBridgePlugin.showCapturedExpenseNotification(context, parsed, cloudSynced)

            // Optional custom user webhook
            val webhookUrl = (prefs.getString(NotificationBridgePlugin.KEY_WEBHOOK_URL, "") ?: "").trim()
            val webhookToken = (prefs.getString(NotificationBridgePlugin.KEY_WEBHOOK_TOKEN, "") ?: "").trim()
            if (webhookUrl.isNotBlank() && webhookUrl.startsWith("https://", ignoreCase = true)) {
                try {
                    val code = postJsonHttps(webhookUrl, webhookToken, rawPayload.toString())
                    Log.d(TAG, "Custom webhook response status: $code")
                } catch (e: Exception) {
                    Log.e(TAG, "Failed to send notification to custom webhook", e)
                }
            }
        }
    }

    private fun postJsonHttps(endpointUrl: String, bearerToken: String, bodyJson: String): Int {
        val url = URL(endpointUrl)
        val conn = url.openConnection() as HttpURLConnection
        return try {
            conn.requestMethod = "POST"
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8")
            conn.connectTimeout = 10_000
            conn.readTimeout = 10_000
            conn.doOutput = true

            if (bearerToken.isNotBlank()) {
                conn.setRequestProperty("Authorization", "Bearer $bearerToken")
            }

            OutputStreamWriter(conn.outputStream, "UTF-8").use { writer ->
                writer.write(bodyJson)
                writer.flush()
            }

            conn.responseCode
        } finally {
            conn.disconnect()
        }
    }
}
