/**
 * Transaction Parser for Cal2Save
 * Highly accurate parser for real-time transactions from:
 * - Google Wallet / Google Pay (com.google.android.apps.walletnfcrel, com.google.android.gms)
 * - Israeli Credit Card apps (Cal כאל, Max מקס, Isracard ישראכרט)
 * - Banking apps & SMS payment confirmations
 * 
 * Includes rigorous negative filtering to reject promotional messages, discounts,
 * coupons, balance checks, verification codes, and incoming money transfers (e.g. Bit).
 */

export interface RawNotification {
  packageName: string;
  title?: string;
  text?: string;
  bigText?: string;
  subText?: string;
  titleBig?: string;
  summaryText?: string;
  timestamp?: number;
  // Pre-parsed fields enriched by Android NativeTransactionParser
  eventId?: string;
  amount?: number;
  currency?: string;
  merchant?: string;
  category?: string;
  channel?: 'wallet' | 'sms' | 'card_app';
  paymentMethod?: string;
  cardLast4?: string;
  cardLabel?: string;
  occurredAt?: string;
  capturedAt?: string;
  cloudSynced?: boolean;
}

export interface ParsedTransaction {
  amount: number;
  currency: string;
  merchant: string;
  rawText: string;
  source: 'wallet' | 'sms' | 'card_app';
  timestamp: number;
  occurredAt?: string;
  capturedAt?: string;
  eventId?: string;
  cloudSynced?: boolean;
  cardLast4?: string;
  cardLabel?: string;
  category?: string;
  paymentMethod?: string;
}

// Automatic expenses are accepted ONLY from these digital wallet apps.
// SMS, bank and card-app notifications are rejected (promotional SMS were being saved as expenses).
const ALLOWED_AUTO_EXPENSE_PACKAGES = [
  'com.google.android.apps.walletnfcrel', // Google Wallet
  'com.google.android.gms',               // Google Play Services (legacy tap-to-pay)
  'com.samsung.android.spay',             // Samsung Wallet / Samsung Pay
  'com.samsung.android.spayfw'            // Samsung Pay framework
];

export function isAllowedAutoExpenseSource(packageName: string): boolean {
  return ALLOWED_AUTO_EXPENSE_PACKAGES.includes((packageName || '').trim());
}

// Known wallet and payment packages
const WALLET_PACKAGES = [
  'com.google.android.apps.walletnfcrel',
  'com.google.android.gms',
  'com.google.android.apps.nbu.paisa.user',
  'com.google.commerce.tapandpay',
  'com.samsung.android.spay'
];

const SMS_PACKAGES = [
  'com.google.android.apps.messaging',
  'com.samsung.android.messaging',
  'com.android.mms',
  'com.android.messaging',
  'com.truecaller'
];

const CARD_APP_PACKAGES = [
  'com.ideomobile.cal',        // Cal (כאל)
  'com.max.mobile',            // Max (מקס)
  'com.isracard.isracard',      // Isracard (ישראכרט)
  'com.ideomobile.hapoalim',   // Bank Hapoalim
  'il.co.bankhapoalim.bfirst',
  'com.ideomobile.leumi',      // Bank Leumi
  'il.co.discountbank',        // Discount Bank
  'com.ideomobile.mizrahi',    // Mizrahi Tefahot
  'com.fibi.mobile',           // FIBI
  'com.onezero.bank',          // One Zero
  'com.leumi.pepper',          // Pepper
  'com.bsecure.bit',           // Bit
  'com.paybox.client'          // Paybox
];

// Titles that are generic app names and should not be used as merchant names
const GENERIC_TITLES = new Set([
  'google wallet',
  'google pay',
  'wallet',
  'pay',
  'ארנק google',
  'ארנק גוגל',
  'ארנק',
  'הודעות',
  'הודעת sms',
  'sms',
  'messages',
  'cal',
  'כאל',
  'max',
  'מקס',
  'isracard',
  'ישראכרט',
  'הודעת חיוב',
  'עסקה חדשה',
  'אישור עסקה',
  'עדכון עסקה',
  'פירוט עסקאות',
  'בנק',
  'כרטיס אשראי',
  'כרטיס',
  'bit',
  'ביט',
  'paybox',
  'פייבוקס',
  'apple pay',
  'tap to pay',
  'הוצאה חדשה'
]);

// 1. Promotional, marketing, benefit and discount words that MUST be rejected
const PROMOTIONAL_KEYWORDS = [
  'הנחה',
  'הנחות',
  'הטבה',
  'הטבות',
  'קופון',
  'קופונים',
  'שובר',
  'שוברים',
  'מבצע',
  'מבצעים',
  'מתנה',
  'מתנות',
  'קבל ₪',
  'קבל ש"ח',
  'קבל ש״ח',
  'קבל שח',
  'קבלו ₪',
  'קבלו ש"ח',
  'קבלו ש״ח',
  'קבלו שח',
  'הלוואה',
  'הלוואות',
  'אשראי ברגע',
  'הגדלת מסגרת',
  'מסגרת אשראי',
  'פוליסה',
  'ביטוח',
  'קוד אימות',
  'קוד סודי',
  'קוד חד פעמי',
  'קוד זיהוי',
  'otp',
  'קוד גישה',
  'סיסמה',
  'יתרת החשבון',
  'יתרתך',
  'דוח תנועות',
  'דמי כרטיס',
  'נקודות מועדון',
  'צבירת נקודות'
];

// 2. Incoming money / Income words that MUST NOT be created as an expense
const INCOMING_MONEY_KEYWORDS = [
  'התקבל',
  'התקבלה',
  'קיבלת',
  'הועבר לחשבונך',
  'הועברו לחשבונך',
  'העביר/ה לך',
  'העבירו לך',
  'זיכוי מחברת',
  'החזר כספי',
  'זיכוי בסך',
  'זוכה חשבונך',
  'משכורת'
];

/**
 * Clean and normalize merchant name
 */
export function cleanMerchantName(merchant: string): string {
  if (!merchant) return '';
  let cleaned = merchant.trim();

  // Strip leading prepositions (ב-, ב־, ל-, ל־, ב , ל , at , to )
  cleaned = cleaned.replace(/^(?:ב[-־\s]|ל[-־\s]|at\s+|to\s+)/i, '');
  // Strip trailing payment / card details ("עם כרטיס...", "באמצעות...", "בכרטיס...", "with...", "card...")
  cleaned = cleaned.replace(/(?:\s+(?:עם|באמצעות|בכרטיס|card|with)\s+.*)$/i, '');
  // Strip trailing digits that might be card last 4 e.g. "משקר 1234"
  cleaned = cleaned.replace(/(?:\s+[•\*]*\d{4})$/, '');
  // Strip trailing timestamp like 09:25 or 9:25
  cleaned = cleaned.replace(/\s+\d{1,2}:\d{2}$/, '');
  // Strip punctuation and bullets
  cleaned = cleaned.replace(/[•\*\-–—,.:;!|]+$/, '');
  cleaned = cleaned.replace(/^[•\*\-–—,.:;!|]+/, '');
  
  return cleaned.trim();
}

/**
 * Extract credit card brand and last 4 digits if present in text
 */
function extractCardDetails(fullText: string): { cardLast4?: string; cardLabel?: string } {
  let cardLast4: string | undefined;
  let cardLabel: string | undefined;

  const last4Match = fullText.match(/(?:[•\*·.]{2,4}\s*|כרטיס(?:\s+המסתיים)?(?:\s+ב[-־\s])?|סיומת\s*|ending in\s*)(\d{4})/i)
    || fullText.match(/\b(\d{4})\b(?=.*(?:אושרה|עסקה|חויב|שולם|בסך))/i);

  if (last4Match && last4Match[1]) {
    cardLast4 = last4Match[1];
  }

  // Check explicit "with <Brand>" or standard bank/card brands
  const withBrandMatch = fullText.match(/(?:with|עם|באמצעות)\s+([A-Za-z\u0590-\u05FF]+)(?:\s+[•\*·.]{2,4}\d{4})?/i);
  if (withBrandMatch && withBrandMatch[1]) {
    const candidate = withBrandMatch[1].trim();
    if (!['card', 'כרטיס', 'חשבון', 'ארנק', 'wallet'].includes(candidate.toLowerCase())) {
      cardLabel = candidate;
    }
  }

  if (!cardLabel) {
    const brandMatch = fullText.match(/\b(Pepper|פפר|Visa|Mastercard|MasterCard|Isracard|Amex|American Express|Diners|Max|Cal|ישראכרט|ויזה|מאסטרקארד|כאל|מקס)\b/i);
    if (brandMatch) {
      cardLabel = brandMatch[1];
    }
  }

  return { cardLast4, cardLabel };
}

/**
 * Normalize currency symbol to ISO code
 */
function normalizeCurrency(rawSymbol: string): string {
  const s = (rawSymbol || '').trim();
  if (s.includes('₪') || s.includes('ש"ח') || s.includes('ש״ח') || s.includes('שח') || s.toUpperCase() === 'ILS') {
    return 'ILS';
  }
  if (s.includes('$') || s.toUpperCase() === 'USD') {
    return 'USD';
  }
  if (s.includes('€') || s.toUpperCase() === 'EUR') {
    return 'EUR';
  }
  if (s.includes('£') || s.toUpperCase() === 'GBP') {
    return 'GBP';
  }
  return 'ILS';
}

/**
 * Parses numeric amount from matched string (handles commas e.g. "1,250.50")
 */
function parseAmountNumber(numStr: string): number {
  if (!numStr) return 0;
  const sanitized = numStr.replace(/,/g, '').trim();
  const val = parseFloat(sanitized);
  return isNaN(val) ? 0 : Math.round(val * 100) / 100;
}

/**
 * Determine source category
 */
function determineSource(pkg: string, fullText: string): 'wallet' | 'sms' | 'card_app' {
  const lower = fullText.toLowerCase();
  if (WALLET_PACKAGES.some(p => pkg.startsWith(p)) || lower.includes('wallet') || lower.includes('google pay')) {
    return 'wallet';
  }
  if (SMS_PACKAGES.some(p => pkg.startsWith(p)) || lower.includes('sms') || lower.includes('הודעה')) {
    return 'sms';
  }
  return 'card_app';
}

/**
 * Auto-categorize merchant to standard Cal2Save categories
 */
export function autoCategorizeMerchant(merchant: string): string {
  const m = merchant.toLowerCase();
  
  // Vending & Restaurants & Dining
  if (m.includes('משקר') || m.includes('mashkar') || m.includes('vending') || m.includes('מכונת') ||
      m.includes('ארומה') || m.includes('מקדונלד') || m.includes('וולט') || m.includes('wolt') ||
      m.includes('10bis') || m.includes('תן ביס') || m.includes('קפה') || m.includes('פיצה') ||
      m.includes('בורגר') || m.includes('שווארמה') || m.includes('מאפיית') || m.includes('קנדי')) {
    return 'מסעדות ובילויים';
  }

  // Supermarket & Groceries
  if (m.includes('שופרסל') || m.includes('רמי לוי') || m.includes('אושר עד') || m.includes('יוחננוף') ||
      m.includes('טיב טעם') || m.includes('מחסני השוק') || m.includes('ויקטורי') || m.includes('קרפור') ||
      m.includes('carrefour') || m.includes('סופר') || m.includes('מכולת') || m.includes('יינות ביתן')) {
    return 'סופר או מכולת';
  }

  // Pharm & Health
  if (m.includes('סופר פארם') || m.includes('super-pharm') || m.includes('be פארם') || m.includes('pharm') ||
      m.includes('בית מרקחת') || m.includes('תרופות') || m.includes('כללית') || m.includes('מכבי')) {
    return 'פארם ותרופות';
  }

  // Gas & Transportation
  if (m.includes('פז') || m.includes('סונול') || m.includes('דלק') || m.includes('דור אלון') ||
      m.includes('ten') || m.includes('טן') || m.includes('רכבת') || m.includes('אגד') ||
      m.includes('דן') || m.includes('מטרופולין') || m.includes('רב קו') || m.includes('rav kav') ||
      m.includes('yango') || m.includes('gett') || m.includes('גט') || m.includes('פנגו') || m.includes('סלופארק')) {
    return 'דלק / תחבורה';
  }

  // Clothing & Shoes
  if (m.includes('זארה') || m.includes('zara') || m.includes('h&m') || m.includes('קסטרו') ||
      m.includes('רנואר') || m.includes('fox') || m.includes('פוקס') || m.includes('טרמינל') ||
      m.includes('terminal x') || m.includes('nike') || m.includes('adidas')) {
    return 'ביגוד והנעלה';
  }

  // Telecom & Utilities
  if (m.includes('סלקום') || m.includes('פרטנר') || m.includes('פלאפון') || m.includes('הוט') ||
      m.includes('hot') || m.includes('בזק') || m.includes('yes') || m.includes('חברת חשמל')) {
    return 'תקשורת ואינטרנט';
  }

  return 'אחר';
}

/**
 * Resolve occurred timestamp: prefers explicit postTime/occurredAt, and respects explicit SMS date if it differs from today
 */
function resolveOccurredTimestamp(fullText: string, baseTimestamp: number, explicitIso?: string): { timestamp: number; occurredAt: string } {
  let effectiveMs = baseTimestamp;
  if (explicitIso) {
    const parsedMs = new Date(explicitIso).getTime();
    if (!isNaN(parsedMs) && parsedMs > 0) {
      effectiveMs = parsedMs;
    }
  } else {
    const dateMatch = fullText.match(/(?:בתאריך\s+)?(\d{1,2})[./](\d{1,2})[./](\d{2,4})/);
    if (dateMatch) {
      const day = parseInt(dateMatch[1], 10);
      const month = parseInt(dateMatch[2], 10);
      let year = parseInt(dateMatch[3], 10);
      if (year < 100) year += 2000;
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        const postDate = new Date(baseTimestamp);
        const isSameDay =
          postDate.getFullYear() === year &&
          (postDate.getMonth() + 1) === month &&
          postDate.getDate() === day;
        if (!isSameDay) {
          const explicitDate = new Date(year, month - 1, day, 12, 0, 0, 0);
          const diffDays = Math.abs(baseTimestamp - explicitDate.getTime()) / (24 * 60 * 60 * 1000);
          if (!isNaN(explicitDate.getTime()) && diffDays <= 30) {
            effectiveMs = explicitDate.getTime();
          }
        }
      }
    }
  }

  return {
    timestamp: effectiveMs,
    occurredAt: new Date(effectiveMs).toISOString()
  };
}

/**
 * Main parser entry point
 */
export function parseNotification(notification: RawNotification): ParsedTransaction | null {
  const {
    packageName = '',
    title = '',
    text = '',
    bigText = '',
    subText = '',
    titleBig = '',
    summaryText = '',
    timestamp = Date.now(),
    eventId,
    amount: preParsedAmount,
    currency: preParsedCurrency,
    merchant: preParsedMerchant,
    category: preParsedCategory,
    channel: preParsedChannel,
    paymentMethod: preParsedPaymentMethod,
    cardLast4: preParsedCardLast4,
    cardLabel: preParsedCardLabel,
    occurredAt: preParsedOccurredAt,
    capturedAt,
    cloudSynced
  } = notification;

  // Wallet-only gate. Also drops items queued on the device by older app versions
  // that still captured SMS / bank / card-app notifications.
  if (!isAllowedAutoExpenseSource(packageName)) {
    return null;
  }

  // Rich body text priority
  const bodyText = (bigText && bigText.length > text.length ? bigText : text).trim();
  const rawTitle = (titleBig || title).trim();
  const rawSubText = (subText || summaryText).trim();
  const fullCombined = `${rawTitle} ${bodyText} ${rawSubText}`.trim();

  // Fast path: if Android NativeTransactionParser already parsed and validated this notification
  if (typeof preParsedAmount === 'number' && preParsedAmount > 0 && preParsedMerchant) {
    const resolvedTime = resolveOccurredTimestamp(fullCombined, timestamp, preParsedOccurredAt);
    return {
      amount: Math.round(preParsedAmount * 100) / 100,
      currency: preParsedCurrency || 'ILS',
      merchant: cleanMerchantName(preParsedMerchant) || preParsedMerchant,
      rawText: fullCombined,
      source: preParsedChannel || determineSource(packageName, fullCombined),
      timestamp: resolvedTime.timestamp,
      occurredAt: resolvedTime.occurredAt,
      capturedAt,
      eventId,
      cloudSynced,
      cardLast4: preParsedCardLast4,
      cardLabel: preParsedCardLabel,
      category: preParsedCategory || autoCategorizeMerchant(preParsedMerchant),
      paymentMethod: preParsedPaymentMethod || 'Google Pay'
    };
  }

  if (!fullCombined) {
    return null;
  }

  // -------------------------------------------------------------------------
  // STEP 1: Rigorous Negative Filtering (Rejection of Non-Transactions)
  // -------------------------------------------------------------------------

  // 1A. Reject promotional, discount, marketing or loan SMS
  const hasPromo = PROMOTIONAL_KEYWORDS.some(keyword => fullCombined.includes(keyword));
  if (hasPromo) {
    return null;
  }

  // 1B. Reject incoming money transfers (e.g. Bit money received, bank credit, refunds)
  const isIncomingMoney = INCOMING_MONEY_KEYWORDS.some(keyword => fullCombined.includes(keyword));
  if (isIncomingMoney) {
    return null;
  }

  const source = determineSource(packageName, fullCombined);
  const { cardLast4, cardLabel } = extractCardDetails(fullCombined);

  let amount: number | null = null;
  let currency = 'ILS';
  let merchant = '';

  // Currency extraction helper
  const detectCurrency = (str: string): string => {
    const match = str.match(/(₪|ש["״]ח|שח|ILS|\$|€|USD|EUR|GBP)/i);
    return match ? normalizeCurrency(match[1]) : 'ILS';
  };

  // -------------------------------------------------------------------------
  // STEP 2: Google Wallet / Google Pay Real-time Tap & Pay Notifications
  // -------------------------------------------------------------------------

  // 2A. Special Google Pay Format: Title IS Merchant Name (e.g. "משקר" or "Mashkar")
  // Text is amount with currency and optional card: "5.50 ₪", "₪5.50", "₪5.50 • ישראכרט •••• 1234"
  if (rawTitle && !GENERIC_TITLES.has(rawTitle.toLowerCase())) {
    const titleMerchant = cleanMerchantName(rawTitle);
    
    // Check if body starts or contains amount with currency
    const amountPattern = /(?:₪|ש["״]ח|שח|ILS|\$|€)\s*([\d,]+(?:\.\d{1,2})?)|([\d,]+(?:\.\d{1,2})?)\s*(?:₪|ש["״]ח|שח|ILS|\$|€)/i;
    const bodyMatch = bodyText.match(amountPattern);
    
    if (bodyMatch) {
      amount = parseAmountNumber(bodyMatch[1] || bodyMatch[2]);
      currency = detectCurrency(bodyText);
      merchant = titleMerchant;
    }
  }

  // 2B. Google Pay Separator format (Bullet • or Dash - or Pipe |):
  // e.g. "משקר • ₪5.50" or "₪5.50 • משקר" or "משקר - 5.50 ₪"
  if (!amount) {
    // Merchant before separator, amount after
    const bulletBeforeMatch = bodyText.match(/^([^\d•\-\|]+?)\s*[•\-\|]\s*(?:₪|ש["״]ח|שח|ILS|\$|€)?\s*([\d,]+(?:\.\d{1,2})?)/i);
    if (bulletBeforeMatch) {
      const candidateMerchant = cleanMerchantName(bulletBeforeMatch[1]);
      if (candidateMerchant && !GENERIC_TITLES.has(candidateMerchant.toLowerCase())) {
        merchant = candidateMerchant;
        amount = parseAmountNumber(bulletBeforeMatch[2]);
        currency = detectCurrency(bodyText);
      }
    }
  }

  if (!amount) {
    // Amount before separator, merchant after
    const bulletAfterMatch = bodyText.match(/(?:₪|ש["״]ח|שח|ILS|\$|€)?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:₪|ש["״]ח|שח|ILS|\$|€)?\s*[•\-\|]\s*([^\d•\-\|]+)$/i);
    if (bulletAfterMatch) {
      const candidateMerchant = cleanMerchantName(bulletAfterMatch[2]);
      if (candidateMerchant && !GENERIC_TITLES.has(candidateMerchant.toLowerCase())) {
        amount = parseAmountNumber(bulletAfterMatch[1]);
        merchant = candidateMerchant;
        currency = detectCurrency(bodyText);
      }
    }
  }

  // 2C. Google Pay Hebrew Action Verbs ("שילמת ₪5.50 ל-משקר" or "5.50 ₪ שולמו למשקר")
  if (!amount) {
    const paidToMatch = fullCombined.match(/שילמת\s*(?:(?:על\s*סך|בסך)\s*)?(?:₪|ש["״]ח|ILS|\$|€)?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:₪|ש["״]ח|ILS|\$|€)?(?:\s+(?:עם|באמצעות)\s+[^\s]+)?\s+ל[-־\s](.+?)(?:\s+עם|\s+בכרטיס|\.|$)/i);
    if (paidToMatch) {
      amount = parseAmountNumber(paidToMatch[1]);
      merchant = cleanMerchantName(paidToMatch[2]);
      currency = detectCurrency(paidToMatch[0]);
    }
  }

  if (!amount) {
    const paidToMatch2 = fullCombined.match(/([\d,]+(?:\.\d{1,2})?)\s*(?:₪|ש["״]ח|שח|ILS|\$|€)?\s*שולמו\s+ל[-־\s](.+?)(?:\.|$)/i);
    if (paidToMatch2) {
      amount = parseAmountNumber(paidToMatch2[1]);
      merchant = cleanMerchantName(paidToMatch2[2]);
      currency = detectCurrency(paidToMatch2[0]);
    }
  }

  // 2D. Google Pay Standard Hebrew: "שולם ₪45.90 עם Visa ב-ארומה"
  if (!amount) {
    const gwHebrew1 = fullCombined.match(/שולם\s*(?:(?:על\s*סך|בסך)\s*)?(?:₪|ש["״]ח|ILS|\$|€)?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:₪|ש["״]ח|ILS|\$|€)?(?:\s+(?:עם|באמצעות)\s+[^\s]+)?\s+ב[-־\s](.+?)(?:\s+עם|\s+בכרטיס|\.|$)/i);
    if (gwHebrew1) {
      amount = parseAmountNumber(gwHebrew1[1]);
      merchant = cleanMerchantName(gwHebrew1[2]);
      currency = detectCurrency(gwHebrew1[0]);
    }
  }

  // 2E. Google Pay English: "Paid ILS 5.50 at Mashkar" or "Paid $15.50 to Starbucks"
  if (!amount) {
    const gwEnglish1 = fullCombined.match(/Paid\s*(?:ILS|USD|EUR|GBP|[$€£₪])?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:ILS|USD|EUR|GBP|[$€£₪])?\s+(?:at|to)\s+(.+?)(?:\s+(?:with|using)|\.|$)/i);
    if (gwEnglish1) {
      amount = parseAmountNumber(gwEnglish1[1]);
      merchant = cleanMerchantName(gwEnglish1[2]);
      currency = detectCurrency(gwEnglish1[0]);
    }
  }

  // -------------------------------------------------------------------------
  // STEP 3: Israeli Credit Card Apps (Cal, Max, Isracard) & Card SMS
  // -------------------------------------------------------------------------

  // 3A. "אושרה עסקה ב-משקר בסך 5.50 ₪" or "בוצעה עסקה ב-WOLT בסכום 64.00 ₪"
  if (!amount) {
    const cardPattern1 = fullCombined.match(/(?:אושרה|בוצעה|עסקה|חויבת|חיוב)\s+.*?ב[-־\s](.+?)\s+ב(?:סך|סכום)\s*(?:₪|ש["״]ח|ILS|\$|€)?\s*([\d,]+(?:\.\d{1,2})?)/i);
    if (cardPattern1) {
      merchant = cleanMerchantName(cardPattern1[1]);
      amount = parseAmountNumber(cardPattern1[2]);
      currency = detectCurrency(cardPattern1[0]);
    }
  }

  // 3B. "אושרה עסקה בכרטיס 1234 בסך 89.50 ש"ח ב-סופר פארם"
  if (!amount) {
    const cardPattern2 = fullCombined.match(/(?:אושרה|בוצעה|חויב|חויבת)\s+.*?ב(?:סך|סכום)\s*(?:₪|ש["״]ח|ILS|\$|€)?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:₪|ש["״]ח|ILS|\$|€)?\s+ב[-־\s](.+?)(?:\s+בתאריך|\s+בכרטיס|\.|$)/i);
    if (cardPattern2) {
      amount = parseAmountNumber(cardPattern2[1]);
      merchant = cleanMerchantName(cardPattern2[2]);
      currency = detectCurrency(cardPattern2[0]);
    }
  }

  // 3C. "הודעת חיוב: כרטיסך חויב בסך 89.90 ש"ח ב-סופר פארם"
  if (!amount) {
    const cardPattern3 = fullCombined.match(/חויב\s+ב(?:סך|סכום)\s*(?:₪|ש["״]ח|ILS|\$|€)?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:₪|ש["״]ח|ILS|\$|€)?\s+ב[-־\s](.+?)(?:\s+בתאריך|\.|$)/i);
    if (cardPattern3) {
      amount = parseAmountNumber(cardPattern3[1]);
      merchant = cleanMerchantName(cardPattern3[2]);
      currency = detectCurrency(cardPattern3[0]);
    }
  }

  // 3D. "קנית ב-משקר בסך 5.50 ₪"
  if (!amount) {
    const boughtMatch = fullCombined.match(/קנית\s+ב[-־\s](.+?)\s+ב(?:סך|סכום)\s*(?:₪|ש["״]ח|ILS|\$|€)?\s*([\d,]+(?:\.\d{1,2})?)/i);
    if (boughtMatch) {
      merchant = cleanMerchantName(boughtMatch[1]);
      amount = parseAmountNumber(boughtMatch[2]);
      currency = detectCurrency(boughtMatch[0]);
    }
  }

  // -------------------------------------------------------------------------
  // STEP 4: Bit & Paybox Outgoing Payments (Real Expenses Only)
  // -------------------------------------------------------------------------
  if (!amount) {
    const bitOutgoingMatch = fullCombined.match(/(?:העברת|שילמת)\s*(?:(?:על\s*סך|בסך)\s*)?(?:₪|ש["״]ח|ILS|\$|€)?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:₪|ש["״]ח|ILS|\$|€)?\s+ל[-־\s](.+?)(?:\s+ב[-־\s]bit|\s+ב[-־\s]paybox|\.|$)/i);
    if (bitOutgoingMatch) {
      amount = parseAmountNumber(bitOutgoingMatch[1]);
      merchant = cleanMerchantName(bitOutgoingMatch[2]);
      currency = detectCurrency(bitOutgoingMatch[0]);
    }
  }

  // -------------------------------------------------------------------------
  // Validation: If no valid transaction amount was parsed, reject
  // -------------------------------------------------------------------------
  if (!amount || amount <= 0) {
    return null;
  }

  // Final merchant cleanup
  merchant = cleanMerchantName(merchant);
  if (!merchant || merchant.length < 2 || GENERIC_TITLES.has(merchant.toLowerCase())) {
    if (rawTitle && !GENERIC_TITLES.has(rawTitle.toLowerCase())) {
      merchant = cleanMerchantName(rawTitle);
    } else {
      merchant = 'עסקה כללית';
    }
  }

  // Automatically determine category
  const category = autoCategorizeMerchant(merchant);

  // Payment method label
  let paymentMethod = 'ארנק דיגיטלי';
  if (source === 'wallet' || packageName.includes('wallet') || packageName.includes('gms')) {
    paymentMethod = cardLabel ? `Google Pay (${cardLabel})` : 'Google Pay';
  } else if (source === 'sms') {
    paymentMethod = cardLabel ? `SMS (${cardLabel})` : 'הודעת SMS';
  } else if (source === 'card_app') {
    paymentMethod = cardLabel || 'כרטיס אשראי';
  }

  const resolvedTime = resolveOccurredTimestamp(fullCombined, timestamp, preParsedOccurredAt);

  return {
    amount,
    currency,
    merchant,
    rawText: fullCombined,
    source,
    timestamp: resolvedTime.timestamp,
    occurredAt: resolvedTime.occurredAt,
    capturedAt,
    eventId,
    cloudSynced,
    cardLast4,
    cardLabel,
    category,
    paymentMethod
  };
}
