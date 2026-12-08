/**
 * Cal2Save Secure Cloud Functions
 * 
 * 1. Ephemeral AI Vision & Bank Statement Processing (Zero Retention)
 * 2. Unified Subscription & Payment Management:
 *    - Single-use short-lived handoff tokens (Web Handoff)
 *    - Tranzila Hosted Fields & Tokenization
 *    - 45-day trial entitlement without credit card
 *    - Webhook processing with strict idempotency
 *    - Server-managed single recurring billing engine
 *    - Auto-renewal cancellation preserving period access
 */

const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const admin = require('firebase-admin');
const crypto = require('crypto');

// Initialize admin SDK if not already initialized
if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();
db.settings({ ignoreUndefinedProperties: true });
const tranzilaGateway = require('./tranzilaGateway');
const subscriptionService = require('./subscriptionService');
const { logAiUsage } = require('./aiUsageLog');
const { resolveAdvisorInstructions } = require('./advisorPrompt');
const { enforceAiRateLimit } = require('./aiRateLimit');
const { callVertexGemini, readSse } = require('./vertexGemini');
const { buildWealthSection, memorySection } = require('./advisorContext');
const { extractAction, visibleText, ACTION_RULES } = require('./advisorActions');
const { buildTransactionsSection } = require('./advisorTransactions');

// =========================================================================
// SECTION 1: AI Vision & Bank Statement Processing (Original Implementation)
// =========================================================================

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

const ALLOWED_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'];
const ALLOWED_DOCUMENT_TYPES = ['receipt', 'bank_statement', 'mortgage', 'portfolio'];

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

exports.analyzeFinancialDocument = onCall(
  {
    region: 'europe-west1',
    cors: true,
    memory: '512MiB',
    timeoutSeconds: 60,
    maxInstances: 10
  },
  async (request) => {
    // 1. Mandatory Authentication Check
    if (!request.auth || !request.auth.uid) {
      throw new HttpsError(
        'unauthenticated',
        'גישה נדחתה: פעולה זו דורשת משתמש מחובר ומאומת במערכת Cal2Save.'
      );
    }

    const { base64Data, mimeType, documentType, textContent } = request.data || {};

    // 2. Strict Input Validation & Safety Constraints
    if (!ALLOWED_DOCUMENT_TYPES.includes(documentType)) {
      throw new HttpsError('invalid-argument', 'סוג המסמך שצוין אינו נתמך.');
    }

    const hasTextContent = typeof textContent === 'string' && textContent.trim().length > 0;
    const hasBinaryContent = typeof base64Data === 'string' && base64Data.length > 0;

    if (!hasBinaryContent && !hasTextContent) {
      throw new HttpsError('invalid-argument', 'חסר תוכן מסמך לעיבוד (תמונה, PDF או טקסט).');
    }

    if (hasBinaryContent && base64Data.length > 14 * 1024 * 1024) {
      throw new HttpsError('invalid-argument', 'קובץ התמונה גדול מדי. אנא צמצם את גודל הקובץ עד 10MB.');
    }

    if (hasTextContent && textContent.length > 60000) {
      throw new HttpsError('invalid-argument', 'תוכן הטקסט גדול מדי לעיבוד.');
    }

    if (hasBinaryContent && !ALLOWED_MIMES.includes(mimeType)) {
      throw new HttpsError('invalid-argument', 'פורמט הקובץ אינו נתמך לעיבוד AI.');
    }

    await enforceAiRateLimit(db, request.auth.uid, 'document');

    // 4. Select Prompt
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

    // 5. Try Candidate Models with automatic fallback
    const candidateModels = [
      'gemini-3.8-flash',
      'gemini-3.5-flash',
      'gemini-3.5-flash-lite'
    ];

    for (const model of candidateModels) {
      try {
        const payload = {
          contents: [
            {
              parts: requestParts
            }
          ],
          generationConfig: {
            response_mime_type: 'application/json',
            temperature: 0.1,
            topP: 0.95,
            maxOutputTokens: 8192
          }
        };

        const res = await callVertexGemini(model, payload);

        if (!res.ok) {
          console.warn(`Model ${model} returned status ${res.status}`);
          continue;
        }

        const data = await res.json();
        await logAiUsage(db, request.auth.uid, 'document', model, 'ok', data.usageMetadata);
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;

        if (!text) {
          continue;
        }

        // Clean any codeblock markdown artifacts
        let cleanText = text.trim();
        cleanText = cleanText.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```$/i, '').trim();

        const parsed = JSON.parse(cleanText);

        // Security check: Zero retention
        // We do not save or log the image anywhere. It exists only in memory for this function execution.
        return {
          success: true,
          data: parsed
        };
      } catch (err) {
        console.warn(`Extraction failed with model ${model}:`, err.message);
      }
    }

    await logAiUsage(db, request.auth.uid, 'document', 'none', 'failed');
    throw new HttpsError(
      'internal',
      'שגיאה בעיבוד המסמך באמצעות שירות ה-AI. אנא נסה שוב מאוחר יותר.'
    );
  }
);

// Advisor chat speed settings (2026-12-06). See functions/advisorPrompt.js for the instructions.
// Measured on Vertex 2026-12-08: 3.5-flash answers in ~2s; 3.8-flash rejects thinkingLevel
// MINIMAL, thinks for 10s+ and hit 429; 3.6-flash does not exist there.
const ADVISOR_CHAT_MODELS = [
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash'
];
// Flash models think at "medium" by default, which is most of the wait. A budgeting chat
// needs very little reasoning. Raise to 'LOW' if answers feel shallow.
const ADVISOR_THINKING_LEVEL = 'MINIMAL';
const ADVISOR_MAX_OUTPUT_TOKENS = 1500;
const ADVISOR_MODEL_TIMEOUT_MS = 15000; // give up on one model and try the next
const ADVISOR_TOTAL_BUDGET_MS = 38000; // stay under timeoutSeconds below

/**
 * One model attempt. With onText the reply is streamed (onText gets the text so far).
 * The timeout covers the whole attempt, including reading the body.
 */
async function callGeminiOnce(model, payload, timeoutMs, onText) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await callVertexGemini(model, payload, { signal: controller.signal, stream: Boolean(onText) });
    if (!res.ok) return { ok: false, status: res.status };
    if (onText) return { ok: true, status: res.status, ...(await readSse(res.body, onText)) };
    const data = await res.json();
    const text = (data.candidates?.[0]?.content?.parts || [])
      .filter((p) => p && typeof p.text === 'string' && !p.thought)
      .map((p) => p.text)
      .join('');
    return { ok: true, status: res.status, text, usage: data.usageMetadata };
  } finally {
    clearTimeout(timer);
  }
}

exports.chatWithFinancialAdvisor = onCall(
  {
    region: 'europe-west1',
    cors: true,
    memory: '256MiB',
    timeoutSeconds: 45,
    maxInstances: 10,
    // One warm instance removes the cold start after idle periods (small monthly cost).
    minInstances: 1
  },
  async (request, response) => {
    const startedAt = Date.now();
    if (!request.auth || !request.auth.uid) {
      throw new HttpsError(
        'unauthenticated',
        'גישה נדחתה: פעולה זו דורשת משתמש מחובר ומאומת במערכת Cal2Save.'
      );
    }

    const { userMessage, history } = request.data || {};

    if (typeof userMessage !== 'string' || userMessage.trim().length === 0 || userMessage.length > 2000) {
      throw new HttpsError('invalid-argument', 'תוכן ההודעה חסר או חורג מהמגבלה (עד 2,000 תווים).');
    }

    // Instructions are always built on the server; a client systemPrompt is ignored.
    const usedSnapshot = Boolean(request.data && request.data.snapshot);

    await enforceAiRateLimit(db, request.auth.uid, 'chat');

    // The user's own data, only for app versions whose consent screen mentions it.
    const extra = [];
    const wantsActions = request.data?.supportsActions === true;
    let transactionsSection = '';
    if (request.data?.includeTransactions === true) {
      try {
        const base = `users/${request.auth.uid}/data`;
        const [finances, mortgage, portfolio] = await db.getAll(
          db.doc(`${base}/finances`), db.doc(`${base}/mortgage`), db.doc(`${base}/portfolio`)
        );
        transactionsSection = buildTransactionsSection(finances.data());
        extra.push(buildWealthSection(mortgage.data(), portfolio.data()));
      } catch (err) {
        console.warn('advisor data read failed:', err.code || err.message);
      }
      extra.push(memorySection(request.data.memory));
    }
    if (wantsActions) extra.push(ACTION_RULES);
    const instructions = [resolveAdvisorInstructions(request.data, transactionsSection), ...extra]
      .filter(Boolean)
      .join('\n\n');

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

    for (const model of ADVISOR_CHAT_MODELS) {
      const remaining = ADVISOR_TOTAL_BUDGET_MS - (Date.now() - startedAt);
      if (remaining < 3000) break;

      const payload = {
        contents,
        generationConfig: {
          response_mime_type: 'text/plain',
          maxOutputTokens: ADVISOR_MAX_OUTPUT_TOKENS,
          thinkingConfig: { thinkingLevel: ADVISOR_THINKING_LEVEL }
        }
      };
      payload.systemInstruction = { parts: [{ text: instructions.slice(0, 40000) }] };

      // Chunks carry the whole text so far, so a retry with another model simply replaces it.
      let sent = '';
      const onText = request.acceptsStreaming
        ? (full) => {
            const visible = visibleText(full);
            if (visible !== sent) {
              sent = visible;
              response.sendChunk({ text: visible });
            }
          }
        : undefined;

      try {
        let res = await callGeminiOnce(model, payload, Math.min(ADVISOR_MODEL_TIMEOUT_MS, remaining), onText);

        // A model that does not support thinkingLevel answers 400: retry it once without it.
        if (res.status === 400) {
          delete payload.generationConfig.thinkingConfig;
          const left = ADVISOR_TOTAL_BUDGET_MS - (Date.now() - startedAt);
          if (left < 3000) break;
          res = await callGeminiOnce(model, payload, Math.min(ADVISOR_MODEL_TIMEOUT_MS, left), onText);
        }

        if (!res.ok) {
          console.warn(`Advisor model ${model} returned status ${res.status}`);
          continue;
        }

        await logAiUsage(db, request.auth.uid, 'chat', model, 'ok', res.usage);
        const { reply, action } = extractAction(res.text || '');
        if (!reply) {
          continue;
        }

        console.log(`advisor chat ok model=${model} ms=${Date.now() - startedAt} snapshot=${usedSnapshot} stream=${Boolean(onText)}`);
        return {
          success: true,
          reply,
          action: wantsActions ? action : null
        };
      } catch (err) {
        const reason = err && err.name === 'AbortError' ? 'timeout' : err.message;
        console.warn(`Advisor chat failed with model ${model}: ${reason}`);
      }
    }

    await logAiUsage(db, request.auth.uid, 'chat', 'none', 'failed');
    throw new HttpsError(
      'internal',
      'שגיאה בקבלת מענה מהסוכן החכם. אנא נסה שוב מאוחר יותר.'
    );
  }
);


// =========================================================================
// SECTION 2: Unified Subscriptions, Handoff & Payments
// =========================================================================

/**
 * Strict allowlist validation for post-checkout redirect URLs (prevents Open Redirect / XSS schemes)
 */
function sanitizeReturnUrl(rawUrl) {
  const defaultUrl = 'cal2save://subscription-return';
  if (!rawUrl || typeof rawUrl !== 'string') return defaultUrl;
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('cal2save://')) return trimmed.slice(0, 256);
  try {
    const parsed = new URL(trimmed);
    const allowedHosts = ['cal2save.web.app', 'cal2save.firebaseapp.com'];
    if (process.env.NODE_ENV !== 'production') {
      allowedHosts.push('localhost', '127.0.0.1');
    }
    if ((parsed.protocol === 'https:' || (parsed.protocol === 'http:' && allowedHosts.includes(parsed.hostname))) && allowedHosts.includes(parsed.hostname)) {
      return parsed.toString().slice(0, 512);
    }
  } catch {
    return defaultUrl;
  }
  return defaultUrl;
}

/**
 * Endpoint 1: Create a secure, short-lived, single-use handoff code
 * Used when transferring user from app to web checkout without exposing credentials in URL.
 */
exports.createCheckoutSession = onCall(
  {
    region: 'europe-west1',
    cors: true,
    timeoutSeconds: 15
  },
  async (request) => {
    if (!request.auth || !request.auth.uid) {
      throw new HttpsError('unauthenticated', 'נדרש משתמש מחובר להפקת קוד רכישה');
    }

    const uid = request.auth.uid;
    const email = request.auth.token.email || '';
    const returnUrl = sanitizeReturnUrl(request.data?.returnUrl);

    // Verify existing subscription to prevent double purchase
    const currentSub = await subscriptionService.getOrCreateSubscription(db, uid, email);
    if (currentSub.status === 'active' && currentSub.source !== 'tranzila') {
      throw new HttpsError(
        'already-exists',
        `קיים ברשותך כבר מנוי פעיל שנרכש דרך ${currentSub.source === 'apple_iap' ? 'Apple App Store' : 'Google Play'}. אין צורך לרכוש מנוי נוסף.`
      );
    }

    // Generate high-entropy single-use code (valid for 5 minutes)
    const sessionCode = crypto.randomBytes(32).toString('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 5 * 60 * 1000); // 5 minutes

    const sessionDoc = {
      code: sessionCode,
      uid,
      email,
      returnUrl,
      createdAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
      used: false
    };

    await db.collection('checkout_sessions').doc(sessionCode).set(sessionDoc);

    return {
      success: true,
      code: sessionCode,
      expiresAt: expiresAt.toISOString(),
      checkoutPath: `/subscription/checkout?code=${sessionCode}`
    };
  }
);

/**
 * Endpoint 2: Exchange single-use handoff code on web checkout page
 * Consumes the code and returns plan details and Tranzila payment parameters.
 */
exports.exchangeCheckoutCode = onCall(
  {
    region: 'europe-west1',
    cors: true,
    timeoutSeconds: 15
  },
  async (request) => {
    const { code } = request.data || {};

    if (!code || typeof code !== 'string' || !/^[a-f0-9]{64}$/i.test(code)) {
      throw new HttpsError('invalid-argument', 'קוד הזיהוי חסר או לא תקין');
    }

    const sessionRef = db.collection('checkout_sessions').doc(code);
    const snap = await sessionRef.get();

    if (!snap.exists) {
      throw new HttpsError('not-found', 'קוד הרכישה אינו קיים או שפג תוקפו');
    }

    const sessionData = snap.data();
    const now = new Date();

    if (sessionData.used) {
      throw new HttpsError('failed-precondition', 'קוד רכישה זה כבר נוצל בעבר. אנא הפק קוד חדש מהאפליקציה.');
    }

    if (new Date(sessionData.expiresAt) < now) {
      throw new HttpsError('deadline-exceeded', 'תוקף קוד הרכישה פג (תקף ל-5 דקות). אנא נסה שוב מהאפליקציה.');
    }

    // Mark as used immediately to enforce single-use
    await sessionRef.update({
      used: true,
      usedAt: now.toISOString()
    });

    const userSub = await subscriptionService.getOrCreateSubscription(db, sessionData.uid, sessionData.email);

    // Build Tranzila parameters
    const paymentParams = tranzilaGateway.buildCheckoutParams({
      uid: sessionData.uid,
      email: sessionData.email,
      returnUrl: sessionData.returnUrl,
      notifyUrl: `https://europe-west1-${process.env.GCLOUD_PROJECT || 'cal2save'}.cloudfunctions.net/tranzilaWebhook`,
      sessionCode: code
    });

    return {
      success: true,
      uid: sessionData.uid,
      email: sessionData.email,
      returnUrl: sessionData.returnUrl,
      currentSubscription: userSub,
      paymentParams
    };
  }
);

/**
 * Endpoint 3: Process web subscription payment (Sandbox / Direct form submission)
 */
exports.processWebSubscription = onCall(
  {
    region: 'europe-west1',
    cors: true,
    timeoutSeconds: 30
  },
  async (request) => {
    const config = tranzilaGateway.getTranzilaConfig();
    if (!config.isMock || !config.allowSandbox) {
      throw new HttpsError(
        'failed-precondition',
        'תשלום סימולציה חסום בסביבת ייצור. יש להשלים רכישה מאומתת דרך מסוף הסליקה.'
      );
    }

    const { sessionCode, cardLast4, scenario = 'success', termsAccepted } = request.data || {};

    if (!termsAccepted) {
      throw new HttpsError('invalid-argument', 'יש לאשר את תנאי המנוי והחידוש האוטומטי');
    }

    let uid = request.auth?.uid;
    let email = request.auth?.token?.email || '';
    let sessionRef = null;

    // If sessionCode provided, validate format, expiration and one-time payment completion
    if (sessionCode) {
      if (typeof sessionCode !== 'string' || !/^[a-f0-9]{64}$/i.test(sessionCode)) {
        throw new HttpsError('invalid-argument', 'קוד סשן התשלום אינו תקין');
      }
      sessionRef = db.collection('checkout_sessions').doc(sessionCode);
      const sSnap = await sessionRef.get();
      if (!sSnap.exists) {
        throw new HttpsError('not-found', 'סשן התשלום אינו קיים או פג תוקפו');
      }
      const sData = sSnap.data();
      if (sData.paymentCompleted) {
        throw new HttpsError('failed-precondition', 'סשן תשלום זה כבר הושלם בעבר');
      }
      if (new Date(sData.expiresAt).getTime() + 15 * 60 * 1000 < Date.now()) {
        throw new HttpsError('deadline-exceeded', 'פג תוקף סשן התשלום. אנא נסה שוב.');
      }
      if (uid && sData.uid !== uid) {
        throw new HttpsError('permission-denied', 'אין הרשאה לבצע תשלום עבור סשן של משתמש אחר');
      }
      uid = sData.uid;
      email = sData.email || email;
    }

    if (!uid) {
      throw new HttpsError('unauthenticated', 'לא נמצא מזהה משתמש מאומת לתשלום');
    }

    // Run payment through sandbox simulator (only reached when explicitly enabled in sandbox mode)
    const simPayment = tranzilaGateway.simulateSandboxPayment({
      sessionCode,
      uid,
      cardLast4: String(cardLast4 || '4092').replace(/\D/g, '').slice(-4) || '4092',
      scenario
    });

    const verified = tranzilaGateway.verifyTranzilaResponse(simPayment);

    if (!verified.isApproved) {
      throw new HttpsError('cancelled', verified.failureReason || 'התשלום נדחה על ידי חברת האשראי');
    }

    if (sessionRef) {
      await sessionRef.update({
        paymentCompleted: true,
        paymentCompletedAt: new Date().toISOString()
      });
    }

    // Apply successful order idempotently
    const orderResult = await subscriptionService.applySuccessfulOrder(db, {
      uid,
      orderId: verified.transactionId,
      tranId: verified.transactionId,
      source: 'tranzila',
      amount: verified.chargedAmount,
      currency: 'ILS',
      token: verified.token,
      cardMask: verified.cardMask,
      cardExpiry: verified.cardExpiry,
      cardBrand: verified.cardBrand,
      rawPayload: verified.rawPayload
    });

    return {
      success: true,
      isDuplicate: orderResult.isDuplicate,
      orderId: verified.transactionId,
      subscription: orderResult.subscription
    };
  }
);

/**
 * Endpoint 4: Tranzila Webhook (Asynchronous Server-to-Server Notifications)
 * Handles incoming postbacks from Tranzila with strict idempotency.
 */
exports.tranzilaWebhook = onRequest(
  {
    region: 'europe-west1',
    cors: false,
    timeoutSeconds: 30
  },
  async (req, res) => {
    try {
      if (req.method !== 'POST' && req.method !== 'GET') {
        return res.status(405).send('Method Not Allowed');
      }

      const payload = req.method === 'POST' ? req.body : req.query;
      const providedSecret = String(
        req.headers['x-webhook-secret'] ||
        req.headers['x-tranzila-secret'] ||
        req.query?.secret ||
        ''
      );
      const signature = String(
        req.headers['x-tranzila-signature'] ||
        payload?.signature ||
        ''
      );

      const verified = tranzilaGateway.verifyTranzilaResponse(payload, {
        isWebhook: true,
        providedSecret,
        signature,
        expectedAmount: 19.90
      });

      console.log('[tranzilaWebhook] Verification status:', {
        approved: verified.isApproved,
        sigValid: verified.isSignatureValid,
        responseCode: verified.responseCode,
        hasTransactionId: Boolean(verified.transactionId)
      });

      if (!verified.isSignatureValid || !verified.isValidSupplier) {
        console.warn('[tranzilaWebhook] Unauthorized or invalid signature attempt');
        return res.status(403).send('Forbidden');
      }

      if (!verified.isApproved) {
        console.warn(`[tranzilaWebhook] Transaction not approved: ${verified.responseCode}`);
        return res.status(200).send('NOT_APPROVED');
      }

      const uid = verified.uid && typeof verified.uid === 'string' ? verified.uid.trim() : '';
      const tranId = verified.transactionId && typeof verified.transactionId === 'string' ? verified.transactionId.trim() : '';
      if (!uid || uid.length > 128 || uid.includes('/') || !tranId || tranId.length > 128 || tranId.includes('/')) {
        console.warn('[tranzilaWebhook] Missing or invalid uid/tran_id in payload');
        return res.status(400).send('ERROR: Invalid transaction parameters');
      }

      // Verify user actually exists in Firebase Auth / Firestore before recording subscription
      const userSnap = await db.collection('users').doc(uid).get();
      if (!userSnap.exists) {
        console.warn('[tranzilaWebhook] Unknown uid rejected:', uid);
        return res.status(400).send('ERROR: Unknown user');
      }

      // Atomic idempotency claim on subscription_events/{tranId}
      const eventRef = db.collection('subscription_events').doc(tranId);
      let isDuplicate = false;
      await db.runTransaction(async (tx) => {
        const evtSnap = await tx.get(eventRef);
        if (evtSnap.exists) {
          isDuplicate = true;
          return;
        }
        tx.set(eventRef, {
          transactionId: tranId,
          uid,
          responseCode: verified.responseCode,
          chargedAmount: verified.chargedAmount,
          cardMask: verified.cardMask,
          receivedAt: new Date().toISOString()
        });
      });

      if (isDuplicate) {
        console.log(`[tranzilaWebhook] Duplicate event ${tranId} ignored`);
        return res.status(200).send('OK (duplicate)');
      }

      // Apply subscription order
      await subscriptionService.applySuccessfulOrder(db, {
        uid,
        orderId: tranId,
        tranId,
        source: 'tranzila',
        amount: verified.chargedAmount,
        currency: 'ILS',
        token: verified.token,
        cardMask: verified.cardMask,
        cardExpiry: verified.cardExpiry,
        cardBrand: verified.cardBrand,
        rawPayload: {
          Response: verified.responseCode,
          tran_id: tranId,
          sum: verified.chargedAmount
        }
      });

      return res.status(200).send('OK');
    } catch (err) {
      console.error('[tranzilaWebhook] Unhandled error:', err);
      return res.status(500).send('Internal Server Error');
    }
  }
);

/**
 * Endpoint 5: Cancel Subscription Auto-Renewal
 * Ensures user retains access until current period ends. Does NOT execute a refund.
 */
exports.cancelSubscription = onCall(
  {
    region: 'europe-west1',
    cors: true,
    timeoutSeconds: 15
  },
  async (request) => {
    if (!request.auth || !request.auth.uid) {
      throw new HttpsError('unauthenticated', 'נדרש משתמש מחובר לביטול מנוי');
    }

    const rawReason = request.data?.reason;
    const reason = typeof rawReason === 'string' ? rawReason.trim().slice(0, 500) : 'user_canceled';
    const uid = request.auth.uid;

    try {
      const result = await subscriptionService.cancelAutoRenewal(db, uid, reason);
      return result;
    } catch (err) {
      console.error('[cancelSubscription] Error:', err);
      throw new HttpsError('internal', 'שגיאה בביטול החידוש האוטומטי. אנא נסה שוב.');
    }
  }
);

/**
 * Endpoint 6: Get or Refresh Subscription Status
 * Returns verified single-source-of-truth subscription state directly from server.
 */
exports.getSubscriptionStatus = onCall(
  {
    region: 'europe-west1',
    cors: true,
    timeoutSeconds: 15
  },
  async (request) => {
    if (!request.auth || !request.auth.uid) {
      throw new HttpsError('unauthenticated', 'נדרש משתמש מחובר לבדיקת מנוי');
    }

    const uid = request.auth.uid;
    const email = request.auth.token.email || '';

    const sub = await subscriptionService.getOrCreateSubscription(db, uid, email);
    return {
      success: true,
      subscription: sub
    };
  }
);

/**
 * Endpoint 7: Scheduled Subscription Renewal Engine
 * Runs daily at 03:00 AM (Israel Time) to charge due tokens via Tranzila.
 * Single scheduler mechanism to avoid race conditions.
 */
exports.scheduledSubscriptionRenewal = onSchedule(
  {
    schedule: '0 3 * * *',
    timeZone: 'Asia/Jerusalem',
    region: 'europe-west1',
    retryCount: 1
  },
  async (event) => {
    console.log('[scheduledSubscriptionRenewal] Starting daily renewal run...');
    const now = new Date();

    // Query active subscriptions that are due for renewal and have autoRenew enabled
    const snapshot = await db.collection('subscriptions')
      .where('autoRenew', '==', true)
      .where('source', '==', 'tranzila')
      .where('currentPeriodEnd', '<=', now.toISOString())
      .limit(50)
      .get();

    console.log(`[scheduledSubscriptionRenewal] Found ${snapshot.size} subscriptions due for renewal`);

    for (const doc of snapshot.docs) {
      const sub = doc.data();
      const uid = sub.uid;

      if (!sub.cardToken) {
        console.warn(`[scheduledSubscriptionRenewal] User ${uid} missing card token for renewal`);
        await doc.ref.update({
          status: 'past_due',
          pastDueGraceEnd: new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString(),
          updatedAt: now.toISOString()
        });
        continue;
      }

      try {
        const chargeResult = await tranzilaGateway.chargeRecurringToken({
          token: sub.cardToken,
          cardExpiry: sub.cardExpiry,
          uid,
          amount: sub.price || 19.90
        });

        if (chargeResult.success) {
          console.log(`[scheduledSubscriptionRenewal] Successfully renewed subscription for ${uid}`);
          await subscriptionService.applySuccessfulOrder(db, {
            uid,
            orderId: chargeResult.transactionId,
            tranId: chargeResult.transactionId,
            source: 'tranzila',
            amount: chargeResult.chargedAmount,
            currency: 'ILS',
            token: sub.cardToken,
            cardMask: sub.paymentMethodMask,
            cardExpiry: sub.cardExpiry,
            cardBrand: sub.cardBrand,
            rawPayload: chargeResult.rawResponse || {}
          });
        } else {
          console.warn(`[scheduledSubscriptionRenewal] Charge failed for ${uid}: ${chargeResult.error}`);
          const attempts = (sub.failedAttemptsCount || 0) + 1;
          const graceEnd = sub.pastDueGraceEnd || new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString();

          await doc.ref.update({
            status: 'past_due',
            failedAttemptsCount: attempts,
            pastDueGraceEnd: graceEnd,
            lastRenewalError: chargeResult.error,
            updatedAt: now.toISOString()
          });
        }
      } catch (err) {
        console.error(`[scheduledSubscriptionRenewal] Error processing renewal for ${uid}:`, err);
      }
    }

    console.log('[scheduledSubscriptionRenewal] Renewal run completed.');
  }
);

// =========================================================================
// SECTION 3: Apple Pay / iOS Shortcuts Server-Side Ingestion Endpoint
// =========================================================================

const { detectCategoryForMerchant, extractMerchantKeywords } = require('./merchantCategorizer');

/**
 * HTTP POST Endpoint for Apple Pay iOS Shortcuts & Wallet Automation
 * 
 * Capabilities:
 * 1. Authenticates sync token via /api_tokens/{token} (server-side, zero client involvement).
 * 2. Idempotent: same eventId returns existing transaction without duplicate insertion.
 * 3. Atomic transaction write to /users/{uid}/data/finances preserving all user data.
 * 4. Automatic Hebrew merchant categorization.
 * 5. Supports both flat JSON and Firestore REST JSON schemas.
 */
const ALLOWED_APP_ORIGINS = new Set([
  'https://cal2save.web.app',
  'https://cal2save.firebaseapp.com'
]);

exports.logApplePayExpense = onRequest(
  {
    region: 'europe-west1',
    cors: false,
    maxInstances: 10,
    timeoutSeconds: 30
  },
  async (req, res) => {
    const reqOrigin = req.headers['origin'];
    if (reqOrigin && ALLOWED_APP_ORIGINS.has(reqOrigin)) {
      res.set('Access-Control-Allow-Origin', reqOrigin);
      res.set('Vary', 'Origin');
    }

    // Handle CORS preflight strictly for trusted app origins
    if (req.method === 'OPTIONS') {
      res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Sync-Token');
      return res.status(204).send('');
    }

    if (req.method !== 'POST') {
      return res.status(405).json({
        success: false,
        error: 'Method Not Allowed. Please send an HTTP POST request.'
      });
    }

    try {
      // 1. Resolve Sync Token from Header, Query or Body
      const authHeader = req.headers['authorization'] || '';
      let token = '';
      if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
        token = authHeader.substring(7).trim();
      } else {
        token = req.headers['x-sync-token'] || req.query.token || req.body?.token || req.body?.fields?.token?.stringValue || '';
      }

      const cleanToken = typeof token === 'string' ? token.trim() : '';
      if (!cleanToken || cleanToken.length < 16 || cleanToken.length > 128 || cleanToken.includes('/')) {
        return res.status(401).json({
          success: false,
          error: 'Unauthorized: Missing or malformed sync token.'
        });
      }

      // 2. Authenticate token in Firestore
      const tokenDoc = await db.collection('api_tokens').doc(cleanToken).get();
      if (!tokenDoc.exists || tokenDoc.data().active === false) {
        return res.status(401).json({
          success: false,
          error: 'Unauthorized: Sync token is invalid or inactive.'
        });
      }

      const uid = tokenDoc.data().uid;
      if (!uid || typeof uid !== 'string') {
        return res.status(401).json({
          success: false,
          error: 'Unauthorized: Sync token is not mapped to a valid user account.'
        });
      }

      // 3. Parse and sanitize transaction parameters (supports both flat JSON and Firestore REST payload)
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      let rawAmount = body.amount;
      let merchant = body.merchant;
      let card = body.card || body.cardName || body.cardLabel;
      let cardLast4 = body.cardLast4 || body.card_last4;
      let date = body.date || body.occurredAt;
      let eventId = body.eventId || body.event_id;
      let currency = body.currency || 'ILS';
      let channel = body.channel || '';
      let incomingPaymentMethod = body.paymentMethod || '';

      if (body.fields && typeof body.fields === 'object') {
        const f = body.fields;
        if (f.amount?.doubleValue !== undefined) rawAmount = f.amount.doubleValue;
        else if (f.amount?.integerValue !== undefined) rawAmount = Number(f.amount.integerValue);
        else if (f.amount?.stringValue) rawAmount = f.amount.stringValue;

        if (f.merchant?.stringValue) merchant = f.merchant.stringValue;
        if (f.card?.stringValue) card = f.card.stringValue;
        if (f.cardLast4?.stringValue) cardLast4 = f.cardLast4.stringValue;
        if (f.date?.stringValue) date = f.date.stringValue;
        if (f.eventId?.stringValue) eventId = f.eventId.stringValue;
        if (f.currency?.stringValue) currency = f.currency.stringValue;
        if (f.channel?.stringValue) channel = f.channel.stringValue;
        if (f.paymentMethod?.stringValue) incomingPaymentMethod = f.paymentMethod.stringValue;
      }

      // Normalize amount
      if (typeof rawAmount === 'string') {
        rawAmount = parseFloat(rawAmount.replace(/[^\d.-]/g, ''));
      }
      const cleanAmount = typeof rawAmount === 'number' && Number.isFinite(rawAmount) ? Math.round(rawAmount * 100) / 100 : 0;
      if (cleanAmount <= 0 || cleanAmount > 1000000) {
        return res.status(400).json({
          success: false,
          error: 'Invalid amount: must be a positive number between 0 and 1,000,000.'
        });
      }

      const cleanMerchant = typeof merchant === 'string' ? merchant.trim().slice(0, 120) : '';
      const cleanCard = typeof card === 'string' ? card.trim().slice(0, 60) : '';
      const cleanCardLast4 = typeof cardLast4 === 'string' ? cardLast4.replace(/\D/g, '').slice(-4) : '';
      const cleanChannel = ['wallet', 'sms', 'card_app'].includes(String(channel).trim()) ? String(channel).trim() : '';
      const cleanPaymentMethod = typeof incomingPaymentMethod === 'string' ? incomingPaymentMethod.trim().slice(0, 80) : '';
      const cleanCurrency = typeof currency === 'string' && /^[A-Z]{3}$/i.test(currency.trim())
        ? currency.trim().toUpperCase()
        : 'ILS';
      const cleanDate = date && !isNaN(new Date(date).getTime())
        ? new Date(date).toISOString()
        : new Date().toISOString();

      // Deterministic eventId if missing
      const timeMinute = cleanDate.substring(0, 16);
      const rawEventId = typeof eventId === 'string' ? eventId.trim().slice(0, 128) : '';
      const effectiveEventId = rawEventId ||
        `evt_${cleanAmount}_${cleanMerchant.toLowerCase().replace(/\s+/g, '_')}_${timeMinute}`;

      // 4. Atomic Firestore Transaction on /users/{uid}/data/finances
      const financeDocRef = db.collection('users').doc(uid).collection('data').doc('finances');

      let savedTransaction = null;
      let wasDuplicate = false;

      const merchantsOverlap = (m1Raw, m2Raw) => {
        const m1 = (m1Raw || '').trim().toLowerCase();
        const m2 = (m2Raw || '').trim().toLowerCase();
        if (!m1 || !m2) return false;
        if (m1 === m2 || m1.includes(m2) || m2.includes(m1)) return true;
        const kw1 = extractMerchantKeywords(m1);
        const kw2 = extractMerchantKeywords(m2);
        return kw1.length > 0 && kw2.some(w => kw1.includes(w));
      };

      await db.runTransaction(async (transaction) => {
        const docSnap = await transaction.get(financeDocRef);
        const data = docSnap.exists ? docSnap.data() : {};
        const existingTxs = Array.isArray(data.transactions) ? [...data.transactions] : [];
        const paymentCards = Array.isArray(data.paymentCards) ? data.paymentCards : [];

        // Resolve card mapping against user's configured paymentCards
        let matchedCard = null;
        if (cleanCardLast4 || cleanCard) {
          matchedCard = paymentCards.find(c =>
            (cleanCardLast4 && c.last4 === cleanCardLast4) ||
            (cleanCard && c.walletLabel && c.walletLabel.toLowerCase() === cleanCard.toLowerCase()) ||
            (cleanCard && c.name && c.name.toLowerCase().includes(cleanCard.toLowerCase()))
          ) || null;
        }

        let resolvedPaymentMethod = cleanPaymentMethod || 'Apple Pay';
        if (matchedCard) {
          resolvedPaymentMethod = `${matchedCard.name} *${matchedCard.last4}`;
        } else if (!cleanPaymentMethod) {
          if (cleanChannel === 'wallet') {
            resolvedPaymentMethod = cleanCardLast4
              ? `Google Pay (*${cleanCardLast4})`
              : (cleanCard ? `Google Pay (${cleanCard})` : 'Google Pay');
          } else if (cleanChannel === 'sms') {
            resolvedPaymentMethod = cleanCardLast4 ? `SMS (*${cleanCardLast4})` : (cleanCard ? `SMS (${cleanCard})` : 'הודעת SMS');
          } else if (cleanChannel === 'card_app') {
            resolvedPaymentMethod = cleanCardLast4 ? `${cleanCard || 'כרטיס אשראי'} (*${cleanCardLast4})` : (cleanCard || 'כרטיס אשראי');
          } else if (cleanCardLast4) {
            resolvedPaymentMethod = `Apple Pay (*${cleanCardLast4})`;
          } else if (cleanCard) {
            resolvedPaymentMethod = `Apple Pay (${cleanCard})`;
          }
        }

        // Check idempotency by exact eventId
        const existingByEventId = existingTxs.find(t => t.eventId === effectiveEventId);
        if (existingByEventId) {
          savedTransaction = existingByEventId;
          wasDuplicate = true;
          return;
        }

        // Cross-source fuzzy deduplication (e.g., Google Wallet + Credit Card SMS/Push)
        const t2 = new Date(cleanDate).getTime();
        const dupIdx = existingTxs.findIndex(t => {
          if (!t || typeof t.amount !== 'number' || Math.abs(t.amount - cleanAmount) >= 0.01) {
            return false;
          }
          const t1 = new Date(t.occurredAt || t.date).getTime();
          if (isNaN(t1) || isNaN(t2)) return false;
          const diffMs = Math.abs(t1 - t2);
          if (diffMs > 5 * 60 * 1000) return false;

          if (cleanCardLast4 && t.cardLast4 && cleanCardLast4 === t.cardLast4) return true;
          if (merchantsOverlap(t.merchant, cleanMerchant)) return true;

          // Cross-channel companion notification within 90s (e.g. Wallet "AROMA" vs SMS "ארומה")
          const existingChannel = t.autoChannel || (t.source === 'wallet' ? 'wallet' : '');
          if (cleanChannel && existingChannel && cleanChannel !== existingChannel && diffMs <= 90 * 1000) {
            return true;
          }
          return false;
        });

        if (dupIdx !== -1) {
          const existing = { ...existingTxs[dupIdx] };
          let enriched = false;
          if (!existing.cardLast4 && cleanCardLast4) {
            existing.cardLast4 = cleanCardLast4;
            enriched = true;
          }
          if (!existing.cardLabel && cleanCard) {
            existing.cardLabel = cleanCard;
            enriched = true;
          }
          if (!existing.cardId && matchedCard) {
            existing.cardId = matchedCard.id;
            existing.paymentMethod = resolvedPaymentMethod;
            enriched = true;
          }
          if ((!existing.merchant || existing.merchant === 'עסקה כללית') && cleanMerchant && cleanMerchant !== 'עסקה כללית') {
            existing.merchant = cleanMerchant;
            existing.note = cleanMerchant;
            enriched = true;
          }
          if (enriched) {
            existing.updatedAt = new Date().toISOString();
            existingTxs[dupIdx] = existing;
            transaction.set(financeDocRef, {
              ...data,
              transactions: existingTxs,
              userId: uid,
              updatedAt: new Date().toISOString()
            }, { merge: true });
          }
          savedTransaction = existing;
          wasDuplicate = true;
          return;
        }

        // Categorize merchant
        const category = detectCategoryForMerchant(cleanMerchant, existingTxs);

        const txId = `tx-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
        savedTransaction = {
          id: txId,
          amount: cleanAmount,
          type: 'expense',
          isFixed: false,
          category: category,
          date: cleanDate,
          paymentMethod: resolvedPaymentMethod,
          ...(cleanMerchant ? { merchant: cleanMerchant } : {}),
          note: cleanMerchant || (cleanChannel ? 'Google Pay' : 'Apple Pay'),
          ...(cleanCardLast4 ? { cardLast4: cleanCardLast4 } : {}),
          ...(cleanCard ? { cardLabel: cleanCard } : {}),
          ...(matchedCard ? { cardId: matchedCard.id } : {}),
          currency: cleanCurrency,
          eventId: effectiveEventId,
          source: 'wallet',
          ...(cleanChannel ? { autoChannel: cleanChannel } : {}),
          capturedAt: new Date().toISOString(),
          occurredAt: cleanDate
        };

        const updatedTxs = [savedTransaction, ...existingTxs];

        transaction.set(financeDocRef, {
          ...data,
          transactions: updatedTxs,
          userId: uid,
          updatedAt: new Date().toISOString()
        }, { merge: true });
      });

      return res.status(200).json({
        success: true,
        transactionId: savedTransaction.id,
        isDuplicate: wasDuplicate,
        amount: savedTransaction.amount,
        merchant: savedTransaction.merchant || '',
        category: savedTransaction.category,
        date: savedTransaction.date,
        message: wasDuplicate 
          ? 'עסקה זו כבר נקלטה במערכת (מניעת כפילות).' 
          : 'ההוצאה נשמרה בהצלחה ב-Cal2Save.'
      });

    } catch (err) {
      console.error('[logApplePayExpense] Internal error:', err);
      return res.status(500).json({
        success: false,
        error: 'שגיאה פנימית בשרת בעת שמירת ההוצאה.'
      });
    }
  }
);

// =========================================================================
// Advisor space: keep the advisor's copy of a client's numbers in step with
// the client's stored finances, whichever path wrote them (app, Apple Pay, wallet).
// =========================================================================
exports.syncAdvisorSnapshotOnFinancesWrite = require('./advisorSnapshotSync').syncAdvisorSnapshotOnFinancesWrite;
exports.refreshAdvisorSnapshotOnLinkUpdate = require('./advisorSnapshotSync').refreshAdvisorSnapshotOnLinkUpdate;

// Full server-side account deletion (all user data, sync tokens, advisor links, storage, subscription).
exports.deleteMyAccount = require('./deleteUserData').deleteMyAccount;
