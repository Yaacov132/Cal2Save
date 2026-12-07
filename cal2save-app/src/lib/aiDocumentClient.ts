import { app, auth, functions } from '@/lib/firebase';
import { getAI, getGenerativeModel, GoogleAIBackend, type Part } from 'firebase/ai';
import { httpsCallable } from 'firebase/functions';

export type FinancialDocumentType = 'receipt' | 'bank_statement' | 'mortgage' | 'portfolio';

export interface AnalyzeFinancialDocumentPayload {
  base64Data?: string;
  mimeType?: string;
  textContent?: string;
  documentType: FinancialDocumentType;
}

export interface AnalyzeFinancialDocumentResult {
  success: boolean;
  data: any;
}

const ALLOWED_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf'
];

const BANK_STATEMENT_PROMPT = `אתה מומחה לפענוח תנועות פיננסיות מצילומי מסך של אפליקציות כרטיסי אשראי ובנקים ישראליים (כגון כאל, ישראכרט, מקס, פועלים וכו').
אנא סרוק את התמונה וחלץ את כל התנועות/עסקאות שמופיעות ברשימה.

לכל תנועה חלץ:
- date: תאריך בפורמט YYYY-MM-DD (אם השנה היא 26 הכוונה ל-2026).
- merchant: שם בית העסק הנקי והמדויק (למשל: "דלק מנטה חצור הגלילית", "בנה\\"פ BIT העברה", "AFS", "WUNDERBAR", "כרמיאל מערב YELLOW", "פז צומת המוביל", "שיאונה YELLOW"). ללא סימני פיסוק מוזרים, ללא לוכסנים כפולים, ללא כפתורי (i) או אייקונים.
- amount: סכום העסקה כמספר חיובי בלבד (לדוגמה 99, 50, 189, 64, 15.9, 10, 100).
- type: 'expense' להוצאה/חיוב רגיל, או 'income' לזיכוי/הכנסה.
- category: קטגוריה מתאימה מתוך: ['דלק / תחבורה', 'סופר או מכולת', 'מסעדות ובילויים', 'פארם ותרופות', 'ביגוד והנעלה', 'תחזוקת הבית', 'מתנות ואירועים', 'אחר'].
דגש חשוב לקטלוג: תחנות דלק, שטיפת רכב וחנויות נוחות בתחנות דלק (כגון: 'כרמי באר שבע', 'כרמי', 'פז', 'סונול', 'דור אלון', 'טן', 'TEN', 'מיקה', 'סדש', 'YELLOW', 'מנטה', 'שטיפומט') יש לקטלג תמיד תחת 'דלק / תחבורה' ולא תחת סופר או מכולת!

החזר אך ורק מערך JSON תקין של אובייקטים ללא שום טקסט מקדים או מסכם, ללא מרקדאון \`\`\`json.`;

const RECEIPT_PROMPT = `אתה מומחה לפענוח חשבוניות וקבלות של מסעדות, בתי קפה ופאבים בישראל.
סרוק את תמונת הקבלה וחלץ בדיוק של 100% את כל הפריטים והמנות שהוזמנו, הכמויות, המחירים, ואת הסכום הסופי לתשלום (סה"כ לתשלום).

החזר אובייקט JSON במבנה הבא בדיוק (ללא שום טקסט מקדים, ללא מרקדאון \`\`\`json):
{
  "items": [
    { "name": "שם המנה בעברית", "price": 45.0, "qty": 1 }
  ],
  "total": 120.0
}`;

const MORTGAGE_PROMPT = `אתה מומחה פיננסי בעל יכולות ניתוח לוחות סילוקין ומשכנתאות בישראל.
לפניך קובץ או תמונה של לוח סילוקין / דוח יתרות לסילוק של משכנתא או הלוואה מבנק בישראל (כגון מזרחי טפחות, לאומי, הפועלים, דיסקונט, הבינלאומי, ירושלים וכו').

נתח את המסמך וחלץ במדויק את המידע הבא:
1. loanTitle: שם ההלוואה או מטרתה (למשל: "משכנתא - דירת מגורים").
2. lender: שם הבנק המלווה (למשל: "מזרחי טפחות", "בנק לאומי", "בנק הפועלים", "דיסקונט").
3. totalRemainingBalance: יתרה כוללת נוכחית לסילוק כמספר שלם בלבד בשקלים (ללא פסיקים או ₪).
4. monthlyPayment: החזר חודשי שוטף נוכחי בשקלים כמספר שלם בלבד.
5. yearsLeft: מספר השנים שנותרו לסיום ההלוואה (אם מופיע בחודשים, חלק ב-12).
6. paymentsLeft: מספר התשלומים / חודשים שנותרו לסיום.
7. weightedInterestRate: ריבית משוקללת (למשל: "4.3%").
8. nextPaymentDate: תאריך התשלום הקרוב (DD/MM/YYYY) או יום החיוב.
9. paymentDay: יום החיוב בחודש (1 עד 31).
10. tracks: מערך של מסלולי המשכנתא (פריים, קל"צ, מל"צ, ק"צ, מ"צ וכו'):
    לכל מסלול כלול:
    - name: שם המסלול (למשל: "פריים (P-0.6%)", "קבועה לא צמודה (קל\\"צ)").
    - balance: יתרה לסילוק במסלול זה (מספר).
    - monthlyPayment: החזר חודשי של המסלול (מספר).
    - interestRate: שיעור הריבית במסלול (למשל: "5.4%").
    - endDate: שנת סיום המסלול (למשל: "2048").
11. insights: תובנה קצרה, מקצועית ומעודדת (משפט או שניים) לגבי תמהיל המשכנתא, חשיפה לריביות משתנות או פריים, והאם שווה לבדוק מחזור.

החזר אך ורק אובייקט JSON תקין (ללא markdown וללא \`\`\`json):
{
  "loanTitle": "string",
  "lender": "string",
  "totalRemainingBalance": number,
  "monthlyPayment": number,
  "yearsLeft": number,
  "paymentsLeft": number,
  "weightedInterestRate": "string",
  "nextPaymentDate": "string",
  "paymentDay": "string",
  "tracks": [
    { "name": "string", "balance": number, "monthlyPayment": number, "interestRate": "string", "endDate": "string" }
  ],
  "insights": "string"
}`;

const PORTFOLIO_PROMPT = `אתה מומחה פיננסי בעל יכולות ראייה ממוחשבת לפענוח צילומי מסך של תיקי השקעות, מניות, קרנות סל וחשבונות מסחר (כגון IBI Smart, מיטב טרייד / Spark, אקסלנס, בנק לאומי, בנק הפועלים, אינטראקטיב ברוקרס IBKR, Robinhood, Charles Schwab, Fidelity, eToro וכו').

סרוק את התמונה וזהה בדיוק מירבי את כל ניירות הערך, המניות, קרנות הסל (ETFs), פוזיציות לונג ושורט, קרנות הנאמנות והכספיות, או יתרות המזומן המופיעות בתיק.

החזר אך ורק אובייקט JSON תקין במבנה הבא (ללא שום טקסט מקדים, ללא מרקדאון \`\`\`json):
{
  "broker": "שם הפלטפורמה או הברוקר אם מופיע (למשל: אינטראקטיב ברוקרס, מיטב, IBI, רובינהוד, בנק הפועלים וכו')",
  "totalPortfolioValue": 12500,
  "currency": "USD",
  "holdings": [
    {
      "ticker": "AAPL",
      "name": "שם החברה או הנייר (למשל: Apple Inc, Vanguard S&P 500, Invesco QQQ)",
      "type": "long",
      "shares": 10.5,
      "currentPrice": 220.5,
      "entryPrice": 195.0,
      "totalValue": 2315.25,
      "currency": "USD",
      "assetType": "stock"
    }
  ]
}

כללים חשובים לפענוח מדויק:
1. זיהוי פוזיציות לונג ושורט (Long vs Short):
   - פוזיציית שורט (short) מסומנת לרוב בכמות מניות שלילית (-50 או (50)), תגית Short/שורט/מכירה בחסר/S, או שווי שלילי. במקרה זה החזר type="short" ו-shares חיובי.
   - פוזיציה רגילה היא type="long".
2. הבחן בין 'שווי שוק' (Market Value) לבין 'מחיר מניה בודדת' (Price).
3. חלץ את 'מחיר קנייה ממוצע' (entryPrice) אם מופיע.
4. הקפד על סימולי מניות (ticker) באותיות גדולות באנגלית (או CASH / CASH_ILS למזומן).
5. חלץ כמויות ומחירים כמספרים נקיים בלבד.
6. אם המחיר מוצג באגורות, המר לשקלים וסמן currency="ILS".`;

function selectPrompt(documentType: FinancialDocumentType): string {
  switch (documentType) {
    case 'receipt':
      return RECEIPT_PROMPT;
    case 'mortgage':
      return MORTGAGE_PROMPT;
    case 'portfolio':
      return PORTFOLIO_PROMPT;
    case 'bank_statement':
    default:
      return BANK_STATEMENT_PROMPT;
  }
}

function parseJsonResponse(rawText: string): any {
  const cleanText = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  try {
    return JSON.parse(cleanText);
  } catch {
    const firstBracket = cleanText.indexOf('[');
    const lastBracket = cleanText.lastIndexOf(']');
    const firstBrace = cleanText.indexOf('{');
    const lastBrace = cleanText.lastIndexOf('}');

    if (firstBracket !== -1 && lastBracket > firstBracket && (firstBrace === -1 || firstBracket < firstBrace)) {
      return JSON.parse(cleanText.slice(firstBracket, lastBracket + 1));
    }
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleanText.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('תגובת ה-AI אינה בפורמט JSON תקין.');
  }
}

/**
 * Analyzes financial documents (receipts, bank statements, mortgages, portfolios)
 * using zero-client-key execution strategies:
 * 1. Free External Proxy (Cloudflare Worker / Vercel) authenticated via Firebase ID Token
 * 2. Official Firebase AI Logic SDK (GoogleAIBackend free tier)
 * 3. Firebase Cloud Function callable fallback (when Blaze is active)
 */
export async function analyzeFinancialDocumentSecure(
  payload: AnalyzeFinancialDocumentPayload
): Promise<AnalyzeFinancialDocumentResult> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('גישה נדחתה: פעולה זו דורשת משתמש מחובר ומאומת במערכת Cal2Save.');
  }

  const hasTextContent = typeof payload.textContent === 'string' && payload.textContent.trim().length > 0;
  const hasBinaryContent = typeof payload.base64Data === 'string' && payload.base64Data.length > 0;

  if (!hasBinaryContent && !hasTextContent) {
    throw new Error('חסר תוכן מסמך לעיבוד (תמונה, PDF או טקסט).');
  }

  if (hasBinaryContent && payload.base64Data!.length > 14 * 1024 * 1024) {
    throw new Error('קובץ התמונה גדול מדי. אנא צמצם את גודל הקובץ עד 10MB.');
  }

  if (hasTextContent && payload.textContent!.length > 60000) {
    throw new Error('תוכן הטקסט גדול מדי לעיבוד.');
  }

  const mimeType = payload.mimeType || 'image/jpeg';
  if (hasBinaryContent && !ALLOWED_MIMES.includes(mimeType)) {
    throw new Error('פורמט הקובץ אינו נתמך לעיבוד AI.');
  }

  const idToken = await currentUser.getIdToken();

  // Strategy 1: External Free-Tier Proxy (Cloudflare Workers / Vercel)
  const proxyUrl = (process.env.NEXT_PUBLIC_AI_PROXY_URL || '').trim();
  if (proxyUrl) {
    try {
      const res = await fetch(proxyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({
          ...payload,
          mimeType: hasBinaryContent ? mimeType : undefined
        })
      });

      if (res.ok) {
        const json = await res.json();
        if (json?.success && json.data !== undefined) {
          return { success: true, data: json.data };
        }
      }
    } catch (proxyErr) {
      console.warn('External AI proxy notice:', proxyErr);
    }
  }

  // Strategy 2: Firebase Cloud Function (Blaze server-side GEMINI_API_KEY)
  try {
    const analyzeDoc = httpsCallable(functions, 'analyzeFinancialDocument');
    const cloudRes: any = await analyzeDoc({
      base64Data: payload.base64Data,
      mimeType: hasBinaryContent ? mimeType : undefined,
      textContent: payload.textContent,
      documentType: payload.documentType
    });

    if (cloudRes?.data?.success && cloudRes.data.data !== undefined) {
      return { success: true, data: cloudRes.data.data };
    }
  } catch (cloudErr) {
    console.warn('Cloud Function AI scan fallback notice:', cloudErr);
  }

  // Strategy 3: Official Firebase AI Logic Fallback (GoogleAIBackend)
  try {
    const ai = getAI(app, { backend: new GoogleAIBackend() });
    const prompt = selectPrompt(payload.documentType);
    const parts: (string | Part)[] = [prompt];

    if (hasBinaryContent && payload.base64Data) {
      parts.push({
        type: 'inlineData',
        inlineData: {
          mimeType,
          data: payload.base64Data
        }
      });
    } else if (hasTextContent && payload.textContent) {
      parts.push(payload.textContent.slice(0, 60000));
    }

    const candidateModels = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'];

    for (const modelName of candidateModels) {
      try {
        const model = getGenerativeModel(ai, {
          model: modelName,
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1,
            topP: 0.95,
            maxOutputTokens: 8192
          }
        });
        const result = await model.generateContent(parts);
        const text = result.response.text();
        if (!text) continue;
        const parsed = parseJsonResponse(text);
        return { success: true, data: parsed };
      } catch (modelErr: any) {
        const msg = String(modelErr?.message || '');
        if (msg.includes('api-not-enabled') || msg.includes('PERMISSION_DENIED')) {
          break;
        }
      }
    }
  } catch (aiLogicErr) {
    console.warn('Firebase AI Logic notice:', aiLogicErr);
  }

  throw new Error('שירות ה-AI אינו זמין כרגע. אנא נסה שוב מאוחר יותר.');
}
