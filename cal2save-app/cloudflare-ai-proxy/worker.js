/**
 * Cal2Save Free-Tier External AI Proxy (Cloudflare Worker)
 *
 * Isolates GEMINI_API_KEY strictly on the server (Cloudflare Worker Secret)
 * so no AI API key is ever shipped inside the Next.js / Capacitor client bundle.
 * Verifies every caller using their Firebase Auth ID Token.
 */

const FIREBASE_WEB_API_KEY = 'AIzaSyCawJYZn6tG-rZ_cZg5w-MuP79OnoGqxIw';

const ALLOWED_ORIGINS = new Set([
  'https://cal2save.web.app',
  'https://cal2save.firebaseapp.com',
  'http://localhost:3000',
  'capacitor://localhost',
  'http://localhost'
]);

const ALLOWED_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf'
];

const ALLOWED_DOCUMENT_TYPES = ['receipt', 'bank_statement', 'mortgage', 'portfolio'];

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

function getCorsHeaders(origin) {
  const allowedOrigin = origin && ALLOWED_ORIGINS.has(origin) ? origin : 'https://cal2save.web.app';
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}

function jsonResponse(body, status, corsHeaders) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders
    }
  });
}

async function verifyFirebaseIdToken(idToken) {
  if (!idToken || typeof idToken !== 'string' || idToken.length > 4096) {
    return null;
  }
  const verifyRes = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_WEB_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken })
    }
  );
  if (!verifyRes.ok) {
    return null;
  }
  const verifyData = await verifyRes.json();
  const uid = verifyData?.users?.[0]?.localId;
  return typeof uid === 'string' && uid.length > 0 ? uid : null;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const corsHeaders = getCorsHeaders(origin);

    if (request.method === 'OPTIONS') {
      if (origin && !ALLOWED_ORIGINS.has(origin)) {
        return new Response('Forbidden Origin', { status: 403 });
      }
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method !== 'POST') {
      return jsonResponse({ success: false, error: 'Method Not Allowed' }, 405, corsHeaders);
    }

    if (origin && !ALLOWED_ORIGINS.has(origin)) {
      return jsonResponse({ success: false, error: 'Forbidden Origin' }, 403, corsHeaders);
    }

    // 1. Verify Firebase Auth ID Token
    const authHeader = request.headers.get('Authorization') || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const uid = await verifyFirebaseIdToken(idToken);
    if (!uid) {
      return jsonResponse(
        { success: false, error: 'גישה נדחתה: פעולה זו דורשת משתמש מחובר ומאומת במערכת Cal2Save.' },
        401,
        corsHeaders
      );
    }

    // 2. Check Server API Key Secret
    const apiKey = env?.GEMINI_API_KEY || '';
    if (!apiKey) {
      return jsonResponse(
        { success: false, error: 'שרת ה-AI אינו מוגדר כהלכה (חסר מפתח סודי בשרת).' },
        503,
        corsHeaders
      );
    }

    // 3. Parse & Validate Payload
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ success: false, error: 'גוף הבקשה אינו תקין.' }, 400, corsHeaders);
    }

    const {
      base64Data,
      mimeType,
      documentType,
      textContent,
      mode,
      systemPrompt,
      userMessage,
      history
    } = body || {};

    // 3A. Handle AI Financial Advisor Chat Mode
    if (mode === 'advisor_chat') {
      if (typeof userMessage !== 'string' || userMessage.trim().length === 0 || userMessage.length > 2000) {
        return jsonResponse({ success: false, error: 'תוכן ההודעה חסר או חורג מהמגבלה (עד 2,000 תווים).' }, 400, corsHeaders);
      }
      if (systemPrompt !== undefined && (typeof systemPrompt !== 'string' || systemPrompt.length > 15000)) {
        return jsonResponse({ success: false, error: 'הגדרות המערכת חורגות מהמגבלה המותרת.' }, 400, corsHeaders);
      }

      const safeHistory = Array.isArray(history)
        ? history
            .slice(-12)
            .filter(
              (item) =>
                item &&
                (item.role === 'user' || item.role === 'model') &&
                typeof item.text === 'string' &&
                item.text.trim().length > 0
            )
            .map((item) => ({
              role: item.role,
              parts: [{ text: item.text.slice(0, 2000) }]
            }))
        : [];

      const contents = [
        ...safeHistory,
        {
          role: 'user',
          parts: [{ text: userMessage.trim() }]
        }
      ];

      const chatModels = [
        'gemini-3.8-flash',
        'gemini-3.6-flash',
        'gemini-3.5-flash-lite',
        'gemini-flash-lite-latest'
      ];

      for (const model of chatModels) {
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
          const chatPayload = {
            contents,
            generationConfig: {
              response_mime_type: 'text/plain',
              temperature: 0.65,
              topP: 0.95,
              maxOutputTokens: 4096
            }
          };
          if (typeof systemPrompt === 'string' && systemPrompt.trim()) {
            chatPayload.systemInstruction = {
              parts: [{ text: systemPrompt.trim().slice(0, 15000) }]
            };
          }

          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(chatPayload)
          });
          if (!res.ok) continue;

          const data = await res.json();
          const replyText = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (!replyText || !replyText.trim()) continue;

          return jsonResponse({ success: true, reply: replyText.trim() }, 200, corsHeaders);
        } catch {
          // Try next candidate model
        }
      }

      return jsonResponse(
        { success: false, error: 'שירות השיחה עם היועץ אינו זמין כרגע. אנא נסה שוב מאוחר יותר.' },
        502,
        corsHeaders
      );
    }

    if (!ALLOWED_DOCUMENT_TYPES.includes(documentType)) {
      return jsonResponse({ success: false, error: 'סוג המסמך שצוין אינו נתמך.' }, 400, corsHeaders);
    }

    const hasTextContent = typeof textContent === 'string' && textContent.trim().length > 0;
    const hasBinaryContent = typeof base64Data === 'string' && base64Data.length > 0;

    if (!hasBinaryContent && !hasTextContent) {
      return jsonResponse(
        { success: false, error: 'חסר תוכן מסמך לעיבוד (תמונה, PDF או טקסט).' },
        400,
        corsHeaders
      );
    }

    if (hasBinaryContent && base64Data.length > 14 * 1024 * 1024) {
      return jsonResponse(
        { success: false, error: 'קובץ התמונה גדול מדי. אנא צמצם את גודל הקובץ עד 10MB.' },
        413,
        corsHeaders
      );
    }

    if (hasTextContent && textContent.length > 60000) {
      return jsonResponse({ success: false, error: 'תוכן הטקסט גדול מדי לעיבוד.' }, 413, corsHeaders);
    }

    if (hasBinaryContent && !ALLOWED_MIMES.includes(mimeType)) {
      return jsonResponse({ success: false, error: 'פורמט הקובץ אינו נתמך לעיבוד AI.' }, 400, corsHeaders);
    }

    // 4. Select Prompt & Parts
    let prompt = BANK_STATEMENT_PROMPT;
    if (documentType === 'receipt') {
      prompt = RECEIPT_PROMPT;
    } else if (documentType === 'mortgage') {
      prompt = MORTGAGE_PROMPT;
    } else if (documentType === 'portfolio') {
      prompt = PORTFOLIO_PROMPT;
    }

    const requestParts = [{ text: prompt }];
    if (hasBinaryContent) {
      requestParts.push({
        inline_data: {
          mime_type: mimeType,
          data: base64Data
        }
      });
    } else if (hasTextContent) {
      requestParts.push({
        text: textContent.slice(0, 60000)
      });
    }

    // 5. Call Gemini API with Automatic Model Fallback (Zero Retention)
    const candidateModels = [
      'gemini-3.5-flash',
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash',
      'gemini-flash-lite-latest'
    ];

    for (const model of candidateModels) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

        const payload = {
          contents: [{ parts: requestParts }],
          generationConfig: {
            response_mime_type: 'application/json',
            temperature: 0.1,
            topP: 0.95
          }
        };

        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        if (!res.ok) {
          continue;
        }

        const data = await res.json();
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) {
          continue;
        }

        const cleanText = text
          .trim()
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/```$/i, '')
          .trim();

        const parsed = JSON.parse(cleanText);
        return jsonResponse({ success: true, data: parsed }, 200, corsHeaders);
      } catch {
        // Try next candidate model
      }
    }

    return jsonResponse(
      { success: false, error: 'שגיאה בעיבוד המסמך באמצעות שירות ה-AI. אנא נסה שוב מאוחר יותר.' },
      502,
      corsHeaders
    );
  }
};
