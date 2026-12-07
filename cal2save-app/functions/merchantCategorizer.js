/**
 * Server-side Intelligent Merchant Categorization Engine for Cal2Save
 * Mirrors the client-side engine with built-in dictionary and stopword-protected historical lookup
 */

const GENERIC_MERCHANT_STOP_WORDS = new Set([
  'באר', 'שבע', 'תל', 'אביב', 'פתח', 'תקווה', 'ראשון', 'לציון', 'רמת', 'גן',
  'בני', 'ברק', 'הוד', 'השרון', 'כפר', 'סבא', 'קרית', 'שמונה', 'מודיעין', 'עילית',
  'נוף', 'הגליל', 'אור', 'יהודה', 'בית', 'שמש', 'נס', 'ציונה', 'טירת', 'כרמל',
  'גבעת', 'שמואל', 'זאב', 'מעלה', 'אדומים', 'חיפה', 'ירושלים', 'אשדוד', 'אשקלון',
  'נתניה', 'הרצליה', 'רעננה', 'חולון', 'בת', 'ים', 'עכו', 'טבריה', 'נהריה', 'אילת',
  'סניף', 'קניון', 'מרכז', 'צומת', 'מתחם', 'מרכול', 'חנות', 'ישראל', 'בעמ', 'בע"מ',
  'עיר', 'תחנה', 'צפון', 'דרום', 'מזרח', 'מערב', 'ראשי', 'express', 'mall', 'israel',
  'center', 'branch', 'station'
]);

function extractMerchantKeywords(rawText) {
  if (!rawText) return [];
  const cleaned = rawText
    .toLowerCase()
    .replace(/["'״׳\-_\,\.\:\;\/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned
    .split(' ')
    .filter(w => w.length >= 3 && !GENERIC_MERCHANT_STOP_WORDS.has(w));
}

const BUILTIN_MERCHANT_MAP = {
  // Fuel & Transportation
  'כרמי': 'דלק / תחבורה',
  'כרמי באר שבע': 'דלק / תחבורה',
  'כרמיאל דלק': 'דלק / תחבורה',
  'שטיפומט': 'דלק / תחבורה',
  'שטיפת רכב': 'דלק / תחבורה',
  'מנטה': 'דלק / תחבורה',
  'manta': 'דלק / תחבורה',
  'ילו': 'דלק / תחבורה',
  'yellow': 'דלק / תחבורה',
  'טן': 'דלק / תחבורה',
  'ten': 'דלק / תחבורה',
  'סדש': 'דלק / תחבורה',
  'פז': 'דלק / תחבורה',
  'paz': 'דלק / תחבורה',
  'סונול': 'דלק / תחבורה',
  'sonol': 'דלק / תחבורה',
  'דלק': 'דלק / תחבורה',
  'delek': 'דלק / תחבורה',
  'דור אלון': 'דלק / תחבורה',
  'dor alon': 'דלק / תחבורה',
  'מיקה': 'דלק / תחבורה',
  'רב קו': 'דלק / תחבורה',
  'מוביט': 'דלק / תחבורה',
  'פנגו': 'חניה וקנסות',
  'pango': 'חניה וקנסות',
  'סלופארק': 'חניה וקנסות',
  'gett': 'דלק / תחבורה',
  'גט': 'דלק / תחבורה',
  'רכבת ישראל': 'דלק / תחבורה',
  'דן': 'דלק / תחבורה',
  'אגד': 'דלק / תחבורה',

  // Supermarket & Groceries
  'שופרסל': 'סופר או מכולת',
  'shufersal': 'סופר או מכולת',
  'רמי לוי': 'סופר או מכולת',
  'אושר עד': 'סופר או מכולת',
  'יוחננוף': 'סופר או מכולת',
  'חצי חינם': 'סופר או מכולת',
  'קרפור': 'סופר או מכולת',
  'carrefour': 'סופר או מכולת',
  'טיב טעם': 'סופר או מכולת',
  'ויקטורי': 'סופר או מכולת',
  'victory': 'סופר או מכולת',
  'מחסני השוק': 'סופר או מכולת',
  'am:pm': 'סופר או מכולת',
  'ampm': 'סופר או מכולת',
  'מכולת': 'סופר או מכולת',
  'ירקות': 'סופר או מכולת',
  'מינימרקט': 'סופר או מכולת',

  // Pharm & Drugs
  'סופר-פארם': 'פארם ותרופות',
  'סופר פארם': 'פארם ותרופות',
  'super pharm': 'פארם ותרופות',
  'be פארם': 'פארם ותרופות',
  'בית מרקחת': 'פארם ותרופות',
  'כללית': 'פארם ותרופות',
  'מכבי': 'פארם ותרופות',

  // Restaurants & Dining
  'משקר': 'מסעדות ובילויים',
  'mashkar': 'מסעדות ובילויים',
  'וולט': 'מסעדות ובילויים',
  'wolt': 'מסעדות ובילויים',
  'תן ביס': 'מסעדות ובילויים',
  '10bis': 'מסעדות ובילויים',
  'מקדונלדס': 'מסעדות ובילויים',
  'mcdonalds': 'מסעדות ובילויים',
  'ארומה': 'מסעדות ובילויים',
  'aroma': 'מסעדות ובילויים',
  'קפה': 'מסעדות ובילויים',
  'מסעדה': 'מסעדות ובילויים',
  'פיצה': 'מסעדות ובילויים',
  'שווארמה': 'מסעדות ובילויים',
  'פלאפל': 'מסעדות ובילויים',
  'גולדה': 'מסעדות ובילויים',
  'golda': 'מסעדות ובילויים',

  // Clothing & Footwear
  'זארה': 'ביגוד והנעלה',
  'zara': 'ביגוד והנעלה',
  'h&m': 'ביגוד והנעלה',
  'קסטרו': 'ביגוד והנעלה',
  'רנואר': 'ביגוד והנעלה',
  'פוקס': 'ביגוד והנעלה',
  'נייקי': 'ביגוד והנעלה',
  'אדידס': 'ביגוד והנעלה',
  'שיין': 'ביגוד והנעלה',
  'shein': 'ביגוד והנעלה',
  'אסוס': 'ביגוד והנעלה',

  // Home & Maintenance
  'איקאה': 'תחזוקת הבית',
  'ikea': 'תחזוקת הבית',
  'הום סנטר': 'תחזוקת הבית',
  'אייס': 'תחזוקת הבית',
  'טמבור': 'תחזוקת הבית',

  // Telecom & Subscriptions
  'סלקום': 'תקשורת ואינטרנט',
  'פרטנר': 'תקשורת ואינטרנט',
  'פלאפון': 'תקשורת ואינטרנט',
  'הוט': 'תקשורת ואינטרנט',
  'בזק': 'תקשורת ואינטרנט',
  'netflix': 'מסעדות ובילויים',
  'נטפליקס': 'מסעדות ובילויים',
  'spotify': 'מסעדות ובילויים',
  'ספוטיפיי': 'מסעדות ובילויים'
};

function detectCategoryForMerchant(merchantName, historicalTransactions = []) {
  if (!merchantName) return 'אחר';
  const cleanMerchant = merchantName.trim().toLowerCase();

  // 1. Direct match in dictionary
  if (BUILTIN_MERCHANT_MAP[cleanMerchant]) {
    return BUILTIN_MERCHANT_MAP[cleanMerchant];
  }

  for (const [key, category] of Object.entries(BUILTIN_MERCHANT_MAP)) {
    if (cleanMerchant === key || cleanMerchant.includes(key) || (key.length >= 4 && key.includes(cleanMerchant))) {
      return category;
    }
  }

  // 2. Historical user match with stopword protection
  const targetKeywords = extractMerchantKeywords(cleanMerchant);
  if (Array.isArray(historicalTransactions) && historicalTransactions.length > 0) {
    const pastMatch = historicalTransactions.find(t => {
      if (!t.category || t.category === 'שונות' || t.category === 'אחר' || t.category === 'ללא קטגוריה' || t.category === 'לא מסווג') return false;
      const pastDesc = `${t.merchant || ''} ${t.note || ''}`.trim().toLowerCase();
      if (!pastDesc) return false;

      if (pastDesc === cleanMerchant) {
        return true;
      }

      if (targetKeywords.length > 0) {
        const pastKeywords = extractMerchantKeywords(pastDesc);
        const overlap = targetKeywords.filter(w => pastKeywords.includes(w));
        if (overlap.length >= 1 && (overlap.length === targetKeywords.length || overlap.length === pastKeywords.length || overlap.length >= 2)) {
          return true;
        }
      }
      return false;
    });

    if (pastMatch) {
      return pastMatch.category;
    }
  }

  return 'אחר';
}

module.exports = {
  detectCategoryForMerchant,
  extractMerchantKeywords,
  BUILTIN_MERCHANT_MAP
};
