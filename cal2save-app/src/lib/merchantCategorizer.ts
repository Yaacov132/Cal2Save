/**
 * Intelligent Merchant Categorization Engine for Apple Pay / Wallet Ingestion & Statement Scanner
 * 
 * Order of priority:
 * 1. Reliable built-in merchant dictionary (Hebrew & English)
 * 2. User historical preference for this merchant (past transactions, protected against city stopword collisions)
 * 3. Fallback to "אחר" (other)
 */

export const GENERIC_MERCHANT_STOP_WORDS = new Set([
  'באר', 'שבע', 'תל', 'אביב', 'פתח', 'תקווה', 'ראשון', 'לציון', 'רמת', 'גן',
  'בני', 'ברק', 'הוד', 'השרון', 'כפר', 'סבא', 'קרית', 'שמונה', 'מודיעין', 'עילית',
  'נוף', 'הגליל', 'אור', 'יהודה', 'בית', 'שמש', 'נס', 'ציונה', 'טירת', 'כרמל',
  'גבעת', 'שמואל', 'זאב', 'מעלה', 'אדומים', 'חיפה', 'ירושלים', 'אשדוד', 'אשקלון',
  'נתניה', 'הרצליה', 'רעננה', 'חולון', 'בת', 'ים', 'עכו', 'טבריה', 'נהריה', 'אילת',
  'סניף', 'קניון', 'מרכז', 'צומת', 'מתחם', 'מרכול', 'חנות', 'ישראל', 'בעמ', 'בע"מ',
  'עיר', 'תחנה', 'צפון', 'דרום', 'מזרח', 'מערב', 'ראשי', 'express', 'mall', 'israel',
  'center', 'branch', 'station'
]);

export function extractMerchantKeywords(rawText: string): string[] {
  if (!rawText) return [];
  const cleaned = rawText
    .toLowerCase()
    .replace(/[\"\'\״\׳\-\_\,\.\:\;\/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned
    .split(' ')
    .filter(w => w.length >= 3 && !GENERIC_MERCHANT_STOP_WORDS.has(w));
}

export const BUILTIN_MERCHANT_MAP: Record<string, string> = {
  // Fuel & Transportation ('דלק / תחבורה')
  'כרמי': 'דלק / תחבורה',
  'כרמי באר שבע': 'דלק / תחבורה',
  'כרמיאל דלק': 'דלק / תחבורה',
  'תחנת כרמי': 'דלק / תחבורה',
  'דלק כרמי': 'דלק / תחבורה',
  'פז כרמי': 'דלק / תחבורה',
  'סונול כרמי': 'דלק / תחבורה',
  'שטיפומט': 'דלק / תחבורה',
  'שטיפת רכב': 'דלק / תחבורה',
  'מנטה': 'דלק / תחבורה',
  'manta': 'דלק / תחבורה',
  'ילו': 'דלק / תחבורה',
  'טן': 'דלק / תחבורה',
  'ten': 'דלק / תחבורה',
  'סדש': 'דלק / תחבורה',
  'sadash': 'דלק / תחבורה',
  'פז': 'דלק / תחבורה',
  'paz': 'דלק / תחבורה',
  'yellow': 'דלק / תחבורה',
  'סונול': 'דלק / תחבורה',
  'sonol': 'דלק / תחבורה',
  'sogood': 'דלק / תחבורה',
  'so good': 'דלק / תחבורה',
  'דלק': 'דלק / תחבורה',
  'delek': 'דלק / תחבורה',
  'דור אלון': 'דלק / תחבורה',
  'dor alon': 'דלק / תחבורה',
  'מיקה': 'דלק / תחבורה',
  'mika': 'דלק / תחבורה',
  'רב קו': 'דלק / תחבורה',
  'רב-קו': 'דלק / תחבורה',
  'rav kav': 'דלק / תחבורה',
  'מוביט': 'דלק / תחבורה',
  'moovit': 'דלק / תחבורה',
  'פנגו': 'חניה וקנסות',
  'pango': 'חניה וקנסות',
  'סלופארק': 'חניה וקנסות',
  'cellopark': 'חניה וקנסות',
  'אחוזות החוף': 'חניה וקנסות',
  'gett': 'דלק / תחבורה',
  'גט': 'דלק / תחבורה',
  'יובאר': 'דלק / תחבורה',
  'uber': 'דלק / תחבורה',
  'רכבת ישראל': 'דלק / תחבורה',
  'israel railways': 'דלק / תחבורה',
  'דן': 'דלק / תחבורה',
  'אגד': 'דלק / תחבורה',
  'מטרופולין': 'דלק / תחבורה',

  // Supermarkets & Groceries ('סופר או מכולת')
  'שופרסל': 'סופר או מכולת',
  'shufersal': 'סופר או מכולת',
  'רמי לוי': 'סופר או מכולת',
  'rami levy': 'סופר או מכולת',
  'אושר עד': 'סופר או מכולת',
  'osher ad': 'סופר או מכולת',
  'יוחננוף': 'סופר או מכולת',
  'yohananof': 'סופר או מכולת',
  'חצי חינם': 'סופר או מכולת',
  'קרפור': 'סופר או מכולת',
  'carrefour': 'סופר או מכולת',
  'טיב טעם': 'סופר או מכולת',
  'tiv taam': 'סופר או מכולת',
  'ויקטורי': 'סופר או מכולת',
  'victory': 'סופר או מכולת',
  'מחסני השוק': 'סופר או מכולת',
  'am:pm': 'סופר או מכולת',
  'ampm': 'סופר או מכולת',
  'טיב טעם בעיר': 'סופר או מכולת',
  'שופרסל שלי': 'סופר או מכולת',
  'שופרסל אקספרס': 'סופר או מכולת',
  'שופרסל דיל': 'סופר או מכולת',
  'יינות ביתן': 'סופר או מכולת',
  'קואופ': 'סופר או מכולת',
  'מכולת': 'סופר או מכולת',
  'ירקות': 'סופר או מכולת',
  'מינימרקט': 'סופר או מכולת',
  'סופר יודה': 'סופר או מכולת',
  'כוורת': 'סופר או מכולת',
  'האגודה למען החייל': 'סופר או מכולת',
  'שקם': 'סופר או מכולת',

  // Pharm & Drugs ('פארם ותרופות')
  'סופר-פארם': 'פארם ותרופות',
  'סופר פארם': 'פארם ותרופות',
  'super pharm': 'פארם ותרופות',
  'super-pharm': 'פארם ותרופות',
  'be פארם': 'פארם ותרופות',
  'be pharm': 'פארם ותרופות',
  'ניו פארם': 'פארם ותרופות',
  'בית מרקחת': 'פארם ותרופות',
  'pharmacy': 'פארם ותרופות',
  'כללית': 'פארם ותרופות',
  'מכבי': 'פארם ותרופות',

  // Restaurants & Dining ('מסעדות ובילויים')
  'וולט': 'מסעדות ובילויים',
  'wolt': 'מסעדות ובילויים',
  'תן ביס': 'מסעדות ובילויים',
  '10bis': 'מסעדות ובילויים',
  'ten bis': 'מסעדות ובילויים',
  'מקדונלדס': 'מסעדות ובילויים',
  'mcdonalds': 'מסעדות ובילויים',
  'ארומה': 'מסעדות ובילויים',
  'aroma': 'מסעדות ובילויים',
  'קפה קפה': 'מסעדות ובילויים',
  'גרג': 'מסעדות ובילויים',
  'קפה גרג': 'מסעדות ובילויים',
  'לנדוור': 'מסעדות ובילויים',
  'landwer': 'מסעדות ובילויים',
  'ארקפה': 'מסעדות ובילויים',
  'גולדה': 'מסעדות ובילויים',
  'golda': 'מסעדות ובילויים',
  'פיצה האט': 'מסעדות ובילויים',
  'pizza hut': 'מסעדות ובילויים',
  'דומינוס': 'מסעדות ובילויים',
  'dominos': 'מסעדות ובילויים',
  'בורגר ראנץ': 'מסעדות ובילויים',
  'kfc': 'מסעדות ובילויים',
  'קפה': 'מסעדות ובילויים',
  'מסעדה': 'מסעדות ובילויים',
  'פיצה': 'מסעדות ובילויים',
  'שווארמה': 'מסעדות ובילויים',
  'פלאפל': 'מסעדות ובילויים',
  'סינמה סיטי': 'מסעדות ובילויים',
  'יס פלאנט': 'מסעדות ובילויים',
  'hot cinema': 'מסעדות ובילויים',

  // Clothing & Footwear ('ביגוד והנעלה')
  'זארה': 'ביגוד והנעלה',
  'zara': 'ביגוד והנעלה',
  'h&m': 'ביגוד והנעלה',
  'hnm': 'ביגוד והנעלה',
  'קסטרו': 'ביגוד והנעלה',
  'castro': 'ביגוד והנעלה',
  'רנואר': 'ביגוד והנעלה',
  'renuar': 'ביגוד והנעלה',
  'פוקס': 'ביגוד והנעלה',
  'fox': 'ביגוד והנעלה',
  'טרמינל איקס': 'ביגוד והנעלה',
  'terminal x': 'ביגוד והנעלה',
  'אסוס': 'ביגוד והנעלה',
  'asos': 'ביגוד והנעלה',
  'שיין': 'ביגוד והנעלה',
  'shein': 'ביגוד והנעלה',
  'נייקי': 'ביגוד והנעלה',
  'nike': 'ביגוד והנעלה',
  'אדידס': 'ביגוד והנעלה',
  'adidas': 'ביגוד והנעלה',
  'מנגו': 'ביגוד והנעלה',
  'mango': 'ביגוד והנעלה',
  'פול אנד בר': 'ביגוד והנעלה',
  'pull and bear': 'ביגוד והנעלה',
  'ברשקה': 'ביגוד והנעלה',
  'bershka': 'ביגוד והנעלה',
  'סטראדיוואריוס': 'ביגוד והנעלה',
  'stradivarius': 'ביגוד והנעלה',
  'פוט לוקר': 'ביגוד והנעלה',
  'foot locker': 'ביגוד והנעלה',

  // Home & Maintenance ('תחזוקת הבית')
  'איקאה': 'תחזוקת הבית',
  'ikea': 'תחזוקת הבית',
  'הום סנטר': 'תחזוקת הבית',
  'home center': 'תחזוקת הבית',
  'אייס': 'תחזוקת הבית',
  'ace': 'תחזוקת הבית',
  'טמבור': 'תחזוקת הבית',

  // Digital & Subscriptions
  'נטפליקס': 'מסעדות ובילויים',
  'netflix': 'מסעדות ובילויים',
  'spotify': 'מסעדות ובילויים',
  'ספוטיפיי': 'מסעדות ובילויים',
  'apple': 'תקשורת ואינטרנט',
  'google': 'תקשורת ואינטרנט'
};

export function detectCategoryForMerchant(
  merchantName: string | undefined,
  historicalTransactions: Array<{ merchant?: string; category?: string; note?: string }> = []
): string {
  if (!merchantName) return 'אחר';
  const cleanMerchant = merchantName.trim().toLowerCase();

  // 1. Direct exact or substring match in built-in dictionary
  if (BUILTIN_MERCHANT_MAP[cleanMerchant]) {
    return BUILTIN_MERCHANT_MAP[cleanMerchant];
  }

  for (const [key, category] of Object.entries(BUILTIN_MERCHANT_MAP)) {
    if (cleanMerchant === key || cleanMerchant.includes(key) || (key.length >= 4 && key.includes(cleanMerchant))) {
      return category;
    }
  }

  // 2. User historical preference with stop-word protection (prevents matching purely on city words like 'באר שבע')
  const targetKeywords = extractMerchantKeywords(cleanMerchant);
  if (historicalTransactions && historicalTransactions.length > 0) {
    const pastMatch = historicalTransactions.find(t => {
      if (!t.category || t.category === 'ללא קטגוריה' || t.category === 'אחר' || t.category === 'לא מסווג') return false;
      const pastDesc = `${t.merchant || ''} ${t.note || ''}`.trim().toLowerCase();
      if (!pastDesc) return false;

      // Exact match
      if (pastDesc === cleanMerchant) return true;

      // Meaningful keyword match (never purely on city/location words)
      if (targetKeywords.length > 0) {
        const pastKeywords = extractMerchantKeywords(pastDesc);
        const overlap = targetKeywords.filter(w => pastKeywords.includes(w));
        if (overlap.length >= 1 && (overlap.length === targetKeywords.length || overlap.length === pastKeywords.length || overlap.length >= 2)) {
          return true;
        }
      }

      return false;
    });

    if (pastMatch && pastMatch.category && pastMatch.category !== 'ללא קטגוריה' && pastMatch.category !== 'אחר') {
      return pastMatch.category;
    }
  }

  // 3. Fallback
  return 'אחר';
}
