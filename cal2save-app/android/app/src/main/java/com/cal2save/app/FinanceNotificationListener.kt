package com.cal2save.app

import android.app.Notification
import android.content.Context
import android.content.SharedPreferences
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.regex.Pattern

class FinanceNotificationListener : NotificationListenerService() {

    companion object {
        private const val TAG = "FinanceNotification"

        // Short deduplication window for exact duplicate status bar events (3 seconds)
        private const val DEDUP_WINDOW_MS = 3_000L

        // In-memory cache for fast deduplication checking
        // Key: Content Hash -> Timestamp
        private val recentEvents = mutableMapOf<String, Long>()

        // Whitelisted package names for Google Wallet, Israeli Banks, Credit Cards & SMS
        private val WHITELISTED_PACKAGES = setOf(
            "com.google.android.apps.walletnfcrel",   // Google Wallet
            "com.google.android.gms",                // Google Play Services (Tap to Pay)
            "com.google.android.apps.nbu.paisa.user", // Google Pay
            "com.google.commerce.tapandpay",
            "com.samsung.android.spay",              // Samsung Pay / Wallet
            "com.samsung.android.raja.service",
            "com.ideomobile.cal",                    // Cal (כאל)
            "com.max.mobile",                        // Max (מקס)
            "com.isracard.isracard",                 // Isracard (ישראכרט)
            "com.ideomobile.hapoalim",               // Bank Hapoalim
            "il.co.bankhapoalim.bfirst",
            "com.ideomobile.leumi",                  // Bank Leumi
            "il.co.discountbank",                    // Discount Bank
            "com.ideomobile.mizrahi",                // Mizrahi Tefahot
            "com.fibi.mobile",                       // FIBI
            "com.onezero.bank",                      // One Zero
            "com.leumi.pepper",                      // Pepper
            "com.bsecure.bit",                       // Bit
            "com.paybox.client",                     // Paybox
            "com.google.android.apps.messaging",     // Google Messages (SMS)
            "com.samsung.android.messaging",         // Samsung Messages (SMS)
            "com.android.mms",                       // Android Default MMS/SMS
            "com.android.messaging",
            "com.truecaller"                         // Truecaller
        )

        private val PAYMENT_KEYWORDS = listOf(
            "שולם", "תשלום", "חיוב", "חויב", "עסקה", "אושרה", "בסך", "בסכום", "שילמת",
            "paid", "payment", "charged", "purchase", "transaction",
            "₪", "ש\"ח", "ש״ח", "שח", "ils", "$", "€"
        )

        // Never queue or transmit OTP / 2FA codes / password notifications
        private val SENSITIVE_OTP_KEYWORDS = listOf(
            "קוד אימות", "קוד חד פעמי", "קוד חד-פעמי", "קוד סודי", "קוד אבטחה",
            "סיסמה חד", "סיסמת אימות", "verification code", "one-time password",
            "one time password", "security code", "otp", "passcode", "2fa", "mfa"
        )

        private val HTTP_EXECUTOR = Executors.newFixedThreadPool(2)
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        super.onNotificationPosted(sbn)
        if (sbn == null) return

        val packageName = sbn.packageName ?: return

        // 1. Package Filter Check
        val isWhitelisted = WHITELISTED_PACKAGES.contains(packageName) ||
                packageName.contains("wallet", ignoreCase = true) ||
                packageName.contains("pay", ignoreCase = true) ||
                packageName.contains("messaging", ignoreCase = true) ||
                packageName.contains("mms", ignoreCase = true) ||
                packageName.contains("bank", ignoreCase = true)

        if (!isWhitelisted) {
            return
        }

        val notification = sbn.notification ?: return
        val extras: Bundle = notification.extras ?: return

        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim() ?: ""
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim() ?: ""
        val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()?.trim() ?: ""
        val subText = extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString()?.trim() ?: ""
        val titleBig = extras.getCharSequence("android.title.big")?.toString()?.trim() ?: ""
        val summaryText = extras.getCharSequence(Notification.EXTRA_SUMMARY_TEXT)?.toString()?.trim() ?: ""

        val combinedContent = "$title $text $bigText $subText $titleBig $summaryText".trim()
        if (combinedContent.isBlank()) {
            return
        }

        // Security guard: suppress OTP / 2FA verification messages from queueing or external transmission
        val lowerCombined = combinedContent.lowercase()
        if (SENSITIVE_OTP_KEYWORDS.any { lowerCombined.contains(it) }) {
            Log.d(TAG, "Suppressed sensitive OTP/2FA notification from $packageName")
            return
        }

        // Special handling for Google Play Services (com.google.android.gms):
        // Only process if it clearly pertains to financial payments / wallet / tap & pay
        if (packageName == "com.google.android.gms") {
            val lower = combinedContent.lowercase()
            val channelId = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                notification.channelId?.lowercase() ?: ""
            } else ""
            val isTapAndPay = channelId.contains("tap_and_pay") ||
                    channelId.contains("wallet") ||
                    channelId.contains("payment")
            val isPaymentRelated = isTapAndPay ||
                    PAYMENT_KEYWORDS.any { lower.contains(it) } ||
                    lower.contains("google pay") ||
                    lower.contains("wallet") ||
                    lower.contains("ארנק")
            if (!isPaymentRelated) {
                return
            }
        }

        // 2. Exact content deduplication within 3 seconds (avoids system double-trigger)
        val contentHash = "$packageName|$title|$text|$bigText|$subText".hashCode().toString()
        val now = System.currentTimeMillis()

        synchronized(recentEvents) {
            cleanOldDedupEntries(now)
            val lastHashTime = recentEvents["hash_$contentHash"]
            if (lastHashTime != null && (now - lastHashTime) < DEDUP_WINDOW_MS) {
                Log.d(TAG, "Suppressed rapid duplicate notification within 3s")
                return
            }
            recentEvents["hash_$contentHash"] = now
        }

        Log.i(TAG, "Processing incoming financial notification from $packageName (len=${combinedContent.length})")

        // Build structured JSON payload with all extracted text fields
        val jsonPayload = JSONObject().apply {
            put("packageName", packageName)
            put("title", title)
            put("text", text)
            put("bigText", bigText)
            put("subText", subText)
            put("titleBig", titleBig)
            put("summaryText", summaryText)
            put("timestamp", now)
        }

        // 3. Dispatch to React Web Layer or persist to SharedPreferences queue
        val sentDirectly = NotificationBridgePlugin.dispatchNotificationToWeb(jsonPayload)
        if (!sentDirectly) {
            Log.d(TAG, "App is in background or closed; saving to pending queue")
            NotificationBridgePlugin.savePendingTransaction(applicationContext, jsonPayload)
        }

        // 4. Trigger Webhook if configured
        sendWebhookIfConfigured(applicationContext, jsonPayload)
    }

    /**
     * Purges entries older than DEDUP_WINDOW_MS
     */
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
     * Sends HTTP POST to user's configured webhook if URL is defined
     */
    private fun sendWebhookIfConfigured(context: Context, payload: JSONObject) {
        HTTP_EXECUTOR.execute {
            try {
                val prefs: SharedPreferences = context.getSharedPreferences(
                    NotificationBridgePlugin.PREFS_NAME,
                    Context.MODE_PRIVATE
                )
                val webhookUrl = prefs.getString(NotificationBridgePlugin.KEY_WEBHOOK_URL, "") ?: ""
                val webhookToken = prefs.getString(NotificationBridgePlugin.KEY_WEBHOOK_TOKEN, "") ?: ""

                if (webhookUrl.isBlank() || !webhookUrl.startsWith("https://", ignoreCase = true)) {
                    if (webhookUrl.isNotBlank()) {
                        Log.w(TAG, "Rejected insecure non-HTTPS webhook URL")
                    }
                    return@execute
                }

                Log.d(TAG, "Sending notification payload to configured HTTPS webhook")
                val url = URL(webhookUrl)
                val conn = url.openConnection() as HttpURLConnection
                conn.requestMethod = "POST"
                conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                conn.connectTimeout = 10000
                conn.readTimeout = 10000
                conn.doOutput = true

                if (webhookToken.isNotBlank()) {
                    conn.setRequestProperty("Authorization", "Bearer $webhookToken")
                }

                OutputStreamWriter(conn.outputStream, "UTF-8").use { writer ->
                    writer.write(payload.toString())
                    writer.flush()
                }

                val responseCode = conn.responseCode
                Log.d(TAG, "Webhook response status: $responseCode")
                conn.disconnect()
            } catch (e: Exception) {
                Log.e(TAG, "Failed to send notification to webhook", e)
            }
        }
    }
}
