package com.cal2save.app

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.roundToLong

data class ParsedNativeTransaction(
    val amount: Double,
    val currency: String,
    val merchant: String,
    val channel: String, // "wallet", "sms", "card_app"
    val timestampMillis: Long,
    val occurredAtIso: String,
    val capturedAtIso: String,
    val cardLast4: String?,
    val cardLabel: String?,
    val category: String,
    val paymentMethod: String,
    val eventId: String
)

object NativeTransactionParser {

    private val WALLET_PACKAGES = setOf(
        "com.google.android.apps.walletnfcrel",
        "com.google.android.gms",
        "com.google.android.apps.nbu.paisa.user",
        "com.google.commerce.tapandpay",
        "com.samsung.android.spay",
        "com.samsung.android.raja.service"
    )

    private val SMS_PACKAGES = setOf(
        "com.google.android.apps.messaging",
        "com.samsung.android.messaging",
        "com.android.mms",
        "com.android.messaging",
        "com.truecaller"
    )

    private val GENERIC_TITLES = setOf(
        "google wallet", "google pay", "wallet", "pay",
        "ארנק google", "ארנק גוגל", "ארנק",
        "הודעות", "הודעת sms", "sms", "messages",
        "cal", "כאל", "max", "מקס", "isracard", "ישראכרט",
        "הודעת חיוב", "עסקה חדשה", "אישור עסקה", "עדכון עסקה",
        "פירוט עסקאות", "בנק", "כרטיס אשראי", "כרטיס",
        "bit", "ביט", "paybox", "פייבוקס",
        "apple pay", "tap to pay", "הוצאה חדשה"
    )

    private val SENSITIVE_OTP_KEYWORDS = listOf(
        "קוד אימות", "קוד חד פעמי", "קוד חד-פעמי", "קוד סודי", "קוד אבטחה",
        "סיסמה חד", "סיסמת אימות", "verification code", "one-time password",
        "one time password", "security code", "otp", "passcode", "2fa", "mfa"
    )

    private val PROMOTIONAL_KEYWORDS = listOf(
        "הנחה", "הנחות", "הטבה", "הטבות", "קופון", "קופונים",
        "שובר", "שוברים", "מבצע", "מבצעים", "מתנה", "מתנות",
        "קבל ₪", "קבל ש\"ח", "קבל ש״ח", "קבל שח",
        "קבלו ₪", "קבלו ש\"ח", "קבלו ש״ח", "קבלו שח",
        "הלוואה", "הלוואות", "אשראי ברגע", "הגדלת מסגרת", "מסגרת אשראי",
        "פוליסה", "ביטוח", "קוד זיהוי", "קוד גישה", "סיסמה",
        "יתרת החשבון", "יתרתך", "דוח תנועות", "דמי כרטיס",
        "נקודות מועדון", "צבירת נקודות"
    )

    private val INCOMING_MONEY_KEYWORDS = listOf(
        "התקבל", "התקבלה", "קיבלת", "הועבר לחשבונך", "הועברו לחשבונך",
        "העביר/ה לך", "העבירו לך", "זיכוי מחברת", "החזר כספי",
        "זיכוי בסך", "זוכה חשבונך", "משכורת"
    )

    private val CURRENCY_REGEX = Regex("(₪|ש[\"״]ח|שח|ILS|\\$|€|£|USD|EUR|GBP)", RegexOption.IGNORE_CASE)
    private val AMOUNT_WITH_CURRENCY_REGEX = Regex(
        "(?:₪|ש[\"״]ח|שח|ILS|\\$|€|£)\\s*([\\d,]+(?:\\.\\d{1,2})?)|([\\d,]+(?:\\.\\d{1,2})?)\\s*(?:₪|ש[\"״]ח|שח|ILS|\\$|€|£)",
        RegexOption.IGNORE_CASE
    )
    private val BULLET_BEFORE_REGEX = Regex(
        "^([^\\d•\\-|]+?)\\s*[•\\-|]\\s*(?:₪|ש[\"״]ח|שח|ILS|\\$|€|£)?\\s*([\\d,]+(?:\\.\\d{1,2})?)",
        RegexOption.IGNORE_CASE
    )
    private val BULLET_AFTER_REGEX = Regex(
        "(?:₪|ש[\"״]ח|שח|ILS|\\$|€|£)?\\s*([\\d,]+(?:\\.\\d{1,2})?)\\s*(?:₪|ש[\"״]ח|שח|ILS|\\$|€|£)?\\s*[•\\-|]\\s*([^\\d•\\-|]+)$",
        RegexOption.IGNORE_CASE
    )
    private val PAID_TO_HE_1 = Regex(
        "שילמת\\s*(?:(?:על\\s*סך|בסך)\\s*)?(?:₪|ש[\"״]ח|ILS|\\$|€|£)?\\s*([\\d,]+(?:\\.\\d{1,2})?)\\s*(?:₪|ש[\"״]ח|ILS|\\$|€|£)?(?:\\s+(?:עם|באמצעות)\\s+[^\\s]+)?\\s+ל[-־\\s](.+?)(?:\\s+עם|\\s+בכרטיס|\\.|$)",
        RegexOption.IGNORE_CASE
    )
    private val PAID_TO_HE_2 = Regex(
        "([\\d,]+(?:\\.\\d{1,2})?)\\s*(?:₪|ש[\"״]ח|שח|ILS|\\$|€|£)?\\s*שולמו\\s+ל[-־\\s](.+?)(?:\\.|$)",
        RegexOption.IGNORE_CASE
    )
    private val PAID_AT_HE = Regex(
        "שולם\\s*(?:(?:על\\s*סך|בסך)\\s*)?(?:₪|ש[\"״]ח|ILS|\\$|€|£)?\\s*([\\d,]+(?:\\.\\d{1,2})?)\\s*(?:₪|ש[\"״]ח|ILS|\\$|€|£)?(?:\\s+(?:עם|באמצעות)\\s+[^\\s]+)?\\s+ב[-־\\s](.+?)(?:\\s+עם|\\s+בכרטיס|\\.|$)",
        RegexOption.IGNORE_CASE
    )
    private val PAID_EN = Regex(
        "Paid\\s*(?:ILS|USD|EUR|GBP|[\$€£₪])?\\s*([\\d,]+(?:\\.\\d{1,2})?)\\s*(?:ILS|USD|EUR|GBP|[\$€£₪])?\\s+(?:at|to)\\s+(.+?)(?:\\s+(?:with|using)|\\.|$)",
        RegexOption.IGNORE_CASE
    )
    private val CARD_PATTERN_1 = Regex(
        "(?:אושרה|בוצעה|עסקה|חויבת|חיוב)\\s+.*?ב[-־\\s](.+?)\\s+ב(?:סך|סכום)\\s*(?:₪|ש[\"״]ח|ILS|\\$|€|£)?\\s*([\\d,]+(?:\\.\\d{1,2})?)",
        RegexOption.IGNORE_CASE
    )
    private val CARD_PATTERN_2 = Regex(
        "(?:אושרה|בוצעה|חויב|חויבת)\\s+.*?ב(?:סך|סכום)\\s*(?:₪|ש[\"״]ח|ILS|\\$|€|£)?\\s*([\\d,]+(?:\\.\\d{1,2})?)\\s*(?:₪|ש[\"״]ח|ILS|\\$|€|£)?\\s+ב[-־\\s](.+?)(?:\\s+בתאריך|\\s+בכרטיס|\\.|$)",
        RegexOption.IGNORE_CASE
    )
    private val CARD_PATTERN_3 = Regex(
        "חויב\\s+ב(?:סך|סכום)\\s*(?:₪|ש[\"״]ח|ILS|\\$|€|£)?\\s*([\\d,]+(?:\\.\\d{1,2})?)\\s*(?:₪|ש[\"״]ח|ILS|\\$|€|£)?\\s+ב[-־\\s](.+?)(?:\\s+בתאריך|\\.|$)",
        RegexOption.IGNORE_CASE
    )
    private val BOUGHT_HE = Regex(
        "קנית\\s+ב[-־\\s](.+?)\\s+ב(?:סך|סכום)\\s*(?:₪|ש[\"״]ח|ILS|\\$|€|£)?\\s*([\\d,]+(?:\\.\\d{1,2})?)",
        RegexOption.IGNORE_CASE
    )
    private val BIT_OUTGOING = Regex(
        "(?:העברת|שילמת)\\s*(?:(?:על\\s*סך|בסך)\\s*)?(?:₪|ש[\"״]ח|ILS|\\$|€|£)?\\s*([\\d,]+(?:\\.\\d{1,2})?)\\s*(?:₪|ש[\"״]ח|ILS|\\$|€|£)?\\s+ל[-־\\s](.+?)(?:\\s+ב[-־\\s]bit|\\s+ב[-־\\s]paybox|\\.|$)",
        RegexOption.IGNORE_CASE
    )
    private val EXPLICIT_DATE_REGEX = Regex("(?:בתאריך\\s+)?(\\d{1,2})[./](\\d{1,2})[./](\\d{2,4})")

    private val LAST4_REGEX_1 = Regex(
        "(?:[•\\*·.]{2,4}\\s*|כרטיס(?:\\s+המסתיים)?(?:\\s+ב[-־\\s])?|סיומת\\s*|ending in\\s*)(\\d{4})",
        RegexOption.IGNORE_CASE
    )
    private val LAST4_REGEX_2 = Regex(
        "\\b(\\d{4})\\b(?=.*(?:אושרה|עסקה|חויב|שולם|בסך))",
        RegexOption.IGNORE_CASE
    )
    private val WITH_BRAND_REGEX = Regex(
        "(?:with|עם|באמצעות)\\s+([A-Za-z\\u0590-\\u05FF]+)(?:\\s+[•\\*·.]{2,4}\\d{4})?",
        RegexOption.IGNORE_CASE
    )
    private val KNOWN_BRAND_REGEX = Regex(
        "\\b(Pepper|פפר|Visa|Mastercard|MasterCard|Isracard|Amex|American Express|Diners|Max|Cal|ישראכרט|ויזה|מאסטרקארד|כאל|מקס)\\b",
        RegexOption.IGNORE_CASE
    )

    fun isOtpOrSensitive(combinedContent: String): Boolean {
        val lower = combinedContent.lowercase(Locale.ROOT)
        return SENSITIVE_OTP_KEYWORDS.any { lower.contains(it) }
    }

    fun toIsoUtc(millis: Long): String {
        val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        sdf.timeZone = TimeZone.getTimeZone("UTC")
        return sdf.format(Date(millis))
    }

    fun parse(
        packageName: String,
        title: String,
        text: String,
        bigText: String,
        subText: String,
        titleBig: String,
        summaryText: String,
        postTimeMillis: Long,
        nowMillis: Long = System.currentTimeMillis()
    ): ParsedNativeTransaction? {
        val bodyText = (if (bigText.length > text.length) bigText else text).trim()
        val rawTitle = (titleBig.ifBlank { title }).trim()
        val rawSubText = (subText.ifBlank { summaryText }).trim()
        val fullCombined = "$rawTitle $bodyText $rawSubText".trim()

        if (fullCombined.isBlank()) return null

        val lowerCombined = fullCombined.lowercase(Locale.ROOT)
        if (SENSITIVE_OTP_KEYWORDS.any { lowerCombined.contains(it) }) return null
        if (PROMOTIONAL_KEYWORDS.any { fullCombined.contains(it) }) return null
        if (INCOMING_MONEY_KEYWORDS.any { fullCombined.contains(it) }) return null

        val channel = determineChannel(packageName, lowerCombined)
        val (cardLast4, cardLabel) = extractCardDetails(fullCombined)

        var amount: Double? = null
        var currency = "ILS"
        var merchant = ""

        // 2A. Google Wallet modern format: Title IS Merchant Name, body has amount
        if (rawTitle.isNotBlank() && !GENERIC_TITLES.contains(rawTitle.lowercase(Locale.ROOT))) {
            val titleMerchant = cleanMerchantName(rawTitle)
            val bodyMatch = AMOUNT_WITH_CURRENCY_REGEX.find(bodyText)
            if (bodyMatch != null && titleMerchant.isNotBlank()) {
                val numStr = bodyMatch.groupValues[1].ifBlank { bodyMatch.groupValues[2] }
                val parsedNum = parseAmountNumber(numStr)
                if (parsedNum > 0) {
                    amount = parsedNum
                    currency = detectCurrency(bodyText)
                    merchant = titleMerchant
                }
            }
        }

        // 2B. Separator formats ("משקר • ₪5.50" or "₪5.50 • משקר")
        if (amount == null) {
            val m1 = BULLET_BEFORE_REGEX.find(bodyText)
            if (m1 != null) {
                val cand = cleanMerchantName(m1.groupValues[1])
                if (cand.isNotBlank() && !GENERIC_TITLES.contains(cand.lowercase(Locale.ROOT))) {
                    val parsedNum = parseAmountNumber(m1.groupValues[2])
                    if (parsedNum > 0) {
                        amount = parsedNum
                        merchant = cand
                        currency = detectCurrency(bodyText)
                    }
                }
            }
        }

        if (amount == null) {
            val m2 = BULLET_AFTER_REGEX.find(bodyText)
            if (m2 != null) {
                val cand = cleanMerchantName(m2.groupValues[2])
                if (cand.isNotBlank() && !GENERIC_TITLES.contains(cand.lowercase(Locale.ROOT))) {
                    val parsedNum = parseAmountNumber(m2.groupValues[1])
                    if (parsedNum > 0) {
                        amount = parsedNum
                        merchant = cand
                        currency = detectCurrency(bodyText)
                    }
                }
            }
        }

        // 2C. Hebrew action verbs
        if (amount == null) {
            PAID_TO_HE_1.find(fullCombined)?.let { m ->
                val v = parseAmountNumber(m.groupValues[1])
                if (v > 0) {
                    amount = v
                    merchant = cleanMerchantName(m.groupValues[2])
                    currency = detectCurrency(m.value)
                }
            }
        }
        if (amount == null) {
            PAID_TO_HE_2.find(fullCombined)?.let { m ->
                val v = parseAmountNumber(m.groupValues[1])
                if (v > 0) {
                    amount = v
                    merchant = cleanMerchantName(m.groupValues[2])
                    currency = detectCurrency(m.value)
                }
            }
        }
        if (amount == null) {
            PAID_AT_HE.find(fullCombined)?.let { m ->
                val v = parseAmountNumber(m.groupValues[1])
                if (v > 0) {
                    amount = v
                    merchant = cleanMerchantName(m.groupValues[2])
                    currency = detectCurrency(m.value)
                }
            }
        }

        // 2E. English Google Pay
        if (amount == null) {
            PAID_EN.find(fullCombined)?.let { m ->
                val v = parseAmountNumber(m.groupValues[1])
                if (v > 0) {
                    amount = v
                    merchant = cleanMerchantName(m.groupValues[2])
                    currency = detectCurrency(m.value)
                }
            }
        }

        // 3. Israeli Credit Cards & Banks
        if (amount == null) {
            CARD_PATTERN_1.find(fullCombined)?.let { m ->
                val v = parseAmountNumber(m.groupValues[2])
                if (v > 0) {
                    merchant = cleanMerchantName(m.groupValues[1])
                    amount = v
                    currency = detectCurrency(m.value)
                }
            }
        }
        if (amount == null) {
            CARD_PATTERN_2.find(fullCombined)?.let { m ->
                val v = parseAmountNumber(m.groupValues[1])
                if (v > 0) {
                    amount = v
                    merchant = cleanMerchantName(m.groupValues[2])
                    currency = detectCurrency(m.value)
                }
            }
        }
        if (amount == null) {
            CARD_PATTERN_3.find(fullCombined)?.let { m ->
                val v = parseAmountNumber(m.groupValues[1])
                if (v > 0) {
                    amount = v
                    merchant = cleanMerchantName(m.groupValues[2])
                    currency = detectCurrency(m.value)
                }
            }
        }
        if (amount == null) {
            BOUGHT_HE.find(fullCombined)?.let { m ->
                val v = parseAmountNumber(m.groupValues[2])
                if (v > 0) {
                    merchant = cleanMerchantName(m.groupValues[1])
                    amount = v
                    currency = detectCurrency(m.value)
                }
            }
        }

        // 4. Bit / Paybox outgoing
        if (amount == null) {
            BIT_OUTGOING.find(fullCombined)?.let { m ->
                val v = parseAmountNumber(m.groupValues[1])
                if (v > 0) {
                    amount = v
                    merchant = cleanMerchantName(m.groupValues[2])
                    currency = detectCurrency(m.value)
                }
            }
        }

        val finalAmount = amount ?: return null
        if (finalAmount <= 0.0 || finalAmount > 10_000_000.0) return null

        var finalMerchant = cleanMerchantName(merchant)
        if (finalMerchant.length < 2 || GENERIC_TITLES.contains(finalMerchant.lowercase(Locale.ROOT))) {
            finalMerchant = if (rawTitle.isNotBlank() && !GENERIC_TITLES.contains(rawTitle.lowercase(Locale.ROOT))) {
                cleanMerchantName(rawTitle)
            } else {
                "עסקה כללית"
            }
        }

        val effectivePostTime = if (postTimeMillis > 0L) postTimeMillis else nowMillis
        val occurredMillis = resolveOccurredMillis(fullCombined, effectivePostTime)
        val occurredAtIso = toIsoUtc(occurredMillis)
        val capturedAtIso = toIsoUtc(nowMillis)

        val category = autoCategorizeMerchant(finalMerchant)
        val paymentMethod = when (channel) {
            "wallet" -> when {
                cardLast4 != null && cardLabel != null -> "$cardLabel (*$cardLast4)"
                cardLast4 != null -> "Google Pay (*$cardLast4)"
                cardLabel != null -> "Google Pay ($cardLabel)"
                else -> "Google Pay"
            }
            "sms" -> if (cardLast4 != null) "SMS (*$cardLast4)" else if (cardLabel != null) "SMS ($cardLabel)" else "הודעת SMS"
            else -> if (cardLast4 != null) "${cardLabel ?: "כרטיס אשראי"} (*$cardLast4)" else (cardLabel ?: "כרטיס אשראי")
        }

        val amountCents = (finalAmount * 100.0).roundToLong()
        val minuteSlice = occurredAtIso.substring(0, 16)
        val merchantSlug = finalMerchant.lowercase(Locale.ROOT).replace(Regex("\\s+"), "_").take(40)
        val cardSlug = (cardLast4 ?: cardLabel ?: "card").lowercase(Locale.ROOT).replace(Regex("\\s+"), "_")
        val eventId = "evt_${amountCents}_${merchantSlug}_${minuteSlice}_${cardSlug}"

        return ParsedNativeTransaction(
            amount = finalAmount,
            currency = currency,
            merchant = finalMerchant,
            channel = channel,
            timestampMillis = occurredMillis,
            occurredAtIso = occurredAtIso,
            capturedAtIso = capturedAtIso,
            cardLast4 = cardLast4,
            cardLabel = cardLabel,
            category = category,
            paymentMethod = paymentMethod,
            eventId = eventId
        )
    }

    private fun resolveOccurredMillis(fullText: String, postTimeMillis: Long): Long {
        val dateMatch = EXPLICIT_DATE_REGEX.find(fullText) ?: return postTimeMillis
        return try {
            val day = dateMatch.groupValues[1].toInt()
            val month = dateMatch.groupValues[2].toInt()
            var year = dateMatch.groupValues[3].toInt()
            if (year < 100) year += 2000
            if (month !in 1..12 || day !in 1..31) return postTimeMillis

            val postCal = Calendar.getInstance().apply { timeInMillis = postTimeMillis }
            // If explicit date matches today's calendar day, keep exact postTimeMillis (hour/min/sec)
            if (postCal.get(Calendar.YEAR) == year &&
                (postCal.get(Calendar.MONTH) + 1) == month &&
                postCal.get(Calendar.DAY_OF_MONTH) == day
            ) {
                return postTimeMillis
            }

            // Otherwise use explicit date with noon local time, bounded within +/- 30 days of postTime
            val explicitCal = Calendar.getInstance().apply {
                set(year, month - 1, day, 12, 0, 0)
                set(Calendar.MILLISECOND, 0)
            }
            val diffDays = kotlin.math.abs(postTimeMillis - explicitCal.timeInMillis) / (24L * 60L * 60L * 1000L)
            if (diffDays <= 30) explicitCal.timeInMillis else postTimeMillis
        } catch (_: Exception) {
            postTimeMillis
        }
    }

    private fun determineChannel(pkg: String, lowerCombined: String): String {
        if (WALLET_PACKAGES.any { pkg.startsWith(it) } ||
            lowerCombined.contains("wallet") ||
            lowerCombined.contains("google pay")
        ) {
            return "wallet"
        }
        if (SMS_PACKAGES.any { pkg.startsWith(it) } ||
            lowerCombined.contains("sms") ||
            lowerCombined.contains("הודעה")
        ) {
            return "sms"
        }
        return "card_app"
    }

    private fun cleanMerchantName(merchant: String): String {
        if (merchant.isBlank()) return ""
        var cleaned = merchant.trim()
        cleaned = cleaned.replace(Regex("^(?:ב[-־\\s]|ל[-־\\s]|at\\s+|to\\s+)", RegexOption.IGNORE_CASE), "")
        cleaned = cleaned.replace(Regex("(?:\\s+(?:עם|באמצעות|בכרטיס|card|with)\\s+.*)$", RegexOption.IGNORE_CASE), "")
        cleaned = cleaned.replace(Regex("(?:\\s+[•\\*]*\\d{4})$"), "")
        cleaned = cleaned.replace(Regex("\\s+\\d{1,2}:\\d{2}$"), "")
        cleaned = cleaned.replace(Regex("[•\\*\\-–—,.:;!|]+$"), "")
        cleaned = cleaned.replace(Regex("^[•\\*\\-–—,.:;!|]+"), "")
        return cleaned.trim()
    }

    private fun extractCardDetails(fullText: String): Pair<String?, String?> {
        val last4 = LAST4_REGEX_1.find(fullText)?.groupValues?.getOrNull(1)
            ?: LAST4_REGEX_2.find(fullText)?.groupValues?.getOrNull(1)

        var cardLabel: String? = null
        WITH_BRAND_REGEX.find(fullText)?.groupValues?.getOrNull(1)?.trim()?.let { cand ->
            if (cand.lowercase(Locale.ROOT) !in setOf("card", "כרטיס", "חשבון", "ארנק", "wallet")) {
                cardLabel = cand
            }
        }
        if (cardLabel == null) {
            cardLabel = KNOWN_BRAND_REGEX.find(fullText)?.groupValues?.getOrNull(1)
        }
        return Pair(last4, cardLabel)
    }

    private fun detectCurrency(str: String): String {
        val raw = CURRENCY_REGEX.find(str)?.groupValues?.getOrNull(1)?.trim() ?: return "ILS"
        return when {
            raw.contains("₪") || raw.contains("ש\"ח") || raw.contains("ש״ח") || raw.contains("שח") || raw.equals("ILS", true) -> "ILS"
            raw.contains("$") || raw.equals("USD", true) -> "USD"
            raw.contains("€") || raw.equals("EUR", true) -> "EUR"
            raw.contains("£") || raw.equals("GBP", true) -> "GBP"
            else -> "ILS"
        }
    }

    private fun parseAmountNumber(numStr: String): Double {
        if (numStr.isBlank()) return 0.0
        val parsed = numStr.replace(",", "").trim().toDoubleOrNull() ?: return 0.0
        return kotlin.math.round(parsed * 100.0) / 100.0
    }

    private fun autoCategorizeMerchant(merchant: String): String {
        val m = merchant.lowercase(Locale.ROOT)
        return when {
            listOf("משקר", "mashkar", "vending", "מכונת", "ארומה", "aroma", "מקדונלד", "וולט", "wolt",
                "10bis", "תן ביס", "קפה", "פיצה", "בורגר", "שווארמה", "מאפיית", "גולדה", "golda").any { m.contains(it) } -> "מסעדות ובילויים"
            listOf("שופרסל", "רמי לוי", "אושר עד", "יוחננוף", "טיב טעם", "מחסני השוק", "ויקטורי",
                "קרפור", "carrefour", "סופר", "מכולת", "יינות ביתן", "am:pm").any { m.contains(it) } -> "סופר או מכולת"
            listOf("סופר פארם", "סופר-פארם", "super-pharm", "be פארם", "pharm", "בית מרקחת", "תרופות", "כללית", "מכבי").any { m.contains(it) } -> "פארם ותרופות"
            listOf("פז", "סונול", "דלק", "דור אלון", "טן", "רכבת", "אגד", "דן", "מטרופולין",
                "רב קו", "rav kav", "yango", "gett", "גט", "מנטה", "yellow").any { m.contains(it) } -> "דלק / תחבורה"
            listOf("פנגו", "pango", "סלופארק", "cellopark").any { m.contains(it) } -> "חניה וקנסות"
            listOf("זארה", "zara", "h&m", "קסטרו", "רנואר", "fox", "פוקס", "טרמינל", "terminal x", "nike", "adidas").any { m.contains(it) } -> "ביגוד והנעלה"
            listOf("סלקום", "פרטנר", "פלאפון", "הוט", "hot", "בזק", "yes", "חברת חשמל").any { m.contains(it) } -> "תקשורת ואינטרנט"
            listOf("איקאה", "ikea", "הום סנטר", "אייס", "טמבור").any { m.contains(it) } -> "תחזוקת הבית"
            else -> "אחר"
        }
    }
}
