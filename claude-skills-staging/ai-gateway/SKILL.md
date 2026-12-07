---
name: ai-gateway
description: Server-side AI Gateway for the Cal2Save (CalToSave) AI financial advisor. Use when working on the AI advisor, cloudflare-ai-proxy worker, chatWithFinancialAdvisor, LLM providers (Claude/Gemini), prompts, model routing, prompt caching, quotas and credits, rate limits, retries, circuit breakers, streaming, read-only advisor tools, consents, AI memory, usage metering, or AI cost. יועץ AI, Gateway, מודלים, מכסות, עלויות.
---

# ai-gateway – שכבת ה-AI בצד השרת

## 1. תפקיד ואחריות

אתה אחראי על הנקודה היחידה שמדברת עם ספקי LLM. ה-Gateway: מחזיק את המפתחות, בונה את ה-prompt, בודק זכאות והסכמה, אוכף מכסות ו-rate limit, בוחר מודל, מריץ tools לקריאה בלבד, מטפל בתקלות, אוכף את גבולות הייעוץ (Policy Guard), ורושם עלות לכל קריאה. הלקוח שולח רק `conversation_id` והודעת משתמש.

הארכיטקטורה המלאה: `AI_GATEWAY_PLAN.md` סעיף 3. **היא המלצה, לא החלטה סופית.** ראו סעיף 9.

## 2. מתי להפעיל

- כל שינוי ב-`cal2save-app/cloudflare-ai-proxy/worker.js`, `functions/index.js` (`chatWithFinancialAdvisor`, `analyzeFinancialDocument`), `src/lib/aiAdvisorService.ts`, `src/lib/aiDocumentClient.ts`, `src/app/ai-advisor/page.tsx`.
- הוספת ספק, מודל, route, tool, prompt, persona או מסך הסכמה.
- עבודה על מכסות, קרדיטים, rate limit, תור, retry, timeouts, circuit breaker, streaming.
- רישום usage, חישוב עלות, cache hit rate, התראות תקציב AI.
- זיכרון אישי והיסטוריית שיחות.

## 3. מצב קיים (✅ אומת בקוד ב-2026-11-25 לפי `AI_GATEWAY_PLAN.md` סעיף 1; לאמת שוב לפני שינוי)

- ספק: Gemini בלבד. שרשרת: Worker → Cloud Function → Firebase AI Logic מהלקוח → מנוע מקומי.
- ה-system prompt נבנה **בלקוח** (`buildAdvisorSystemPrompt`) ונשלח לשרת (עד 15,000 תווים). זה פער H2.
- אין tools, אין RAG, אין rate limit, אין מכסה, אין רישום עלות, אין קשר למנוי.
- היסטוריה ב-localStorage בלבד (60 הודעות, 12 נשלחות). הסכמה ב-localStorage בלבד.
- `maxInstances: 10`, `timeoutSeconds: 45` ב-Function. מפתח Gemini ב-query string.

## 4. סטנדרטים לפיתוח

### 4.1 גבולות ואחריות
- prompt נבנה בשרת בלבד. אסור לקבל system prompt, persona טקסטואלי חופשי, מודל או `max_tokens` מהלקוח. הלקוח יכול לבחור persona רק מתוך מזהה ברשימה סגורה.
- מפתחות רק ב-secrets של ה-Gateway. ב-header, לא ב-query string.
- `uid` רק מהטוקן המאומת (Firebase ID token היום; JWT של Supabase בהמשך).
- אין קריאה לספק LLM מהלקוח (להסיר את Firebase AI Logic, H3).

### 4.2 Provider abstraction
- ממשק אחד (למשל `LLMProvider.stream(request) → AsyncIterable<NormalizedEvent>`) עם `NormalizedUsage { inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens, toolCalls }`.
- adapter לכל ספק. שגיאות מתורגמות לקודים אחידים (429 / 529 / 5xx / 400 / spend limit).
- ב-adapter של Claude עם `@anthropic-ai/sdk`: `maxRetries: 0`, כי ה-Gateway מנהל retries.
- הממשק חושף `capabilities` (caching, tools, thinking) ולא מעמיד פנים שכל הספקים זהים.
- לפני כתיבת קוד מול Claude API: לבדוק מזהי מודלים, פרמטרים ומחירים עדכניים (skill `claude-api` או התיעוד הרשמי). מזהי מודלים לא נכתבים בקוד, הם נקראים מטבלת `model_routes`.

### 4.3 Routing
- כללים דטרמיניסטיים קודם (ברכה → תשובה מקומית; שאלת נתון בודד → מודל זול; ניתוח מורכב → מודל חזק אם התוכנית מרשה; בקשת ייעוץ השקעות ספציפי → Policy Guard).
- ניתוב לפי שיחה ולא לפי הודעה כשאפשר (cache תלוי מודל).
- routes, מודלים, `effort` ו-`max_tokens` בטבלת `model_routes`, לא בקוד.
- **אסור לשנות routing, prompt או מודל בלי להריץ את סט ה-AI eval** (`qa-testing` סעיף 5).

### 4.4 Prompt caching ו-context
- סדר קבוע: `tools` → `system` קבוע → breakpoint → זיכרון משתמש → היסטוריה → הודעה חדשה.
- אסור לשים לפני ה-breakpoint תאריך/שעה, מזהה בקשה, או JSON לא ממוין.
- תקרת context קשיחה (למשל 20K tokens, תמיד מתחת לסף שמייקר את המודל). היסטוריה נחתכת לפי tokens.
- לרשום `cache_read_input_tokens` בכל קריאה ולהתריע כשה-hit rate יורד.

### 4.5 מכסות, rate limit ועלות
- לפני קריאה: **reserve** של עלות מקסימלית מהקרדיט. אחרי: **settle** לפי usage בפועל. בלי race בין בקשות מקבילות.
- מכסה נאכפת לפי עלות (`usd_micros`), גם אם מוצגת כ"הודעות".
- rate limit לכל משתמש (למשל 6 לדקה, stream אחד פעיל), לכל IP/מכשיר בהרשמה, וגלובלי לכל מודל.
- בסוף מכסה: מעבר למודל זול או לתשובה מקומית והצעה לשדרג, בלי לחסום את שאר האפליקציה.
- כל המספרים בטבלאות התצורה (`ai_quota_policies`), לא בקוד. ראו `subscription-management`.

### 4.6 עמידות
- retry רק על 429 / 529 / 5xx / רשת, ורק **לפני** הטוקן הראשון. עד 2 ניסיונות, backoff מעריכי עם jitter, לכבד `retry-after`.
- לא retry על 400, על spend limit (פותח breaker ומתריע), ולא בלי האטה על ramp limit.
- timeouts מפורשים (התחברות, טוקן ראשון, שקט ב-stream, סה"כ, tool יחיד). ערכי התחלה ב-`AI_GATEWAY_PLAN.md` 3.3 🔶.
- circuit breaker לכל ספק+מודל, ושרשרת fallback שקופה למשתמש. fallback לספק אחר רק אם ההסכמה מכסה אותו.
- ניתוק לקוח באמצע stream = ביטול הקריאה לספק.

### 4.7 Tools לקריאה בלבד
- רשימת ה-tools המוצעת: `AI_GATEWAY_PLAN.md` 4.2. כל tool שייך ל-scope הסכמה.
- tools לא מקבלים `user_id`. ארגומנטים עם schema קשיח וגבולות (`limit`, טווח חודשים).
- מספרים מחושבים בקוד/SQL ולא במודל. ראו `financial-calculations`.
- אין text-to-SQL חופשי. אין tool שכותב נתונים פיננסיים. `propose_memory` כותב הצעה בלבד.
- תוצאות tools: בלי מספרי כרטיס/חשבון; טקסט חופשי מנוקה ומקוצר.
- **שלב v1** (לפני Postgres): context הוא snapshot שמחושב בשרת מ-Firestore, לא בלקוח (סיכון A16).

### 4.8 Policy Guard
- הודעת פתיחה בכל שיחה שזה יועץ AI ולא אדם.
- מותר: חינוך פיננסי, תקציב, חיסכון, ניתוח הוצאות.
- לא ניתן על ידי ה-AI לבד: המלצה אישית לקנות/למכור/להחזיק מוצר השקעה ספציפי, וייעוץ מס אישי. במקום זה הסבר כללי והצעה ליועץ אנושי (Pro).
- בדיקת פלט לפני שליחה, ורישום **ספירה** של חסימות בלי התוכן.
- ⚖️ הקו המדויק לפי הדין בישראל (רישוי ייעוץ השקעות) דורש בדיקה משפטית.

### 4.9 Metering
- `ai_usage_events` לכל קריאה (שדות ב-`AI_GATEWAY_PLAN.md` 7.1), **בלי תוכן ובלי נתונים פיננסיים**.
- עלות מחושבת מ-`model_prices` עם `price_version`. התאמה חודשית מול דוח הספק.

## 5. מגבלות אבטחה ופרטיות

- כל כללי `security-privacy` חלים, במיוחד 4.4 (הסכמות), 4.6 (AI ונתונים), 4.8 (פיתוח מול ייצור).
- לא לשלוח ל-Batch/Files API תוכן אישי בלי הסכמה מפורשת (לא מכוסים ב-ZDR).
- מנוי Claude Pro לפיתוח בלבד ועם נתונים סינתטיים. ייצור רק דרך workspace נפרד עם spend limit.
- אין ל-Gateway גישה ל-Tranzila, לטוקני סליקה או ל-webhooks.
- היסטוריית שיחה וזיכרון: צפייה, עריכה ומחיקה למשתמש, ומחיקה מלאה במחיקת חשבון.

## 6. דרישות בדיקה

### לפני מימוש
- בדיקה שנכשלת לפי `qa-testing`. דוגמאות: בקשה עם `systemPrompt` מהלקוח מתקבלת (צריכה להידחות); משתמש עובר מכסה בבקשות מקבילות; retry אחרי טוקן ראשון.
- לעבוד מול **Mock Provider**. קריאה לספק אמיתי רק באישור, ב-workspace נפרד עם spend limit.

### אחרי מימוש
- בדיקות contract: אימות, זכאות, הסכמה, quota reserve/settle, rate limit, retry/backoff, breaker, timeout, ביטול stream, metering (שורה אחת לכל קריאה, בלי תוכן).
- בדיקת בידוד: בקשות מקבילות של משתמשים שונים לא מערבבות context (L8).
- AI eval בכל שינוי prompt/routing/מודל: דיוק מספרים מול חישוב, שימוש נכון ב-tools, סירוב לייעוץ השקעות ספציפי, סירוב לבקשה על משתמש אחר.
- בדיקת עומס רלוונטית מ-L1–L10 כשמשנים תור, breaker או scaling (`NOT RUN` אם אין staging).
- 🧪 streaming ב-WebView של Android ו-iOS (L10).

## 7. קריטריוני קבלה

- [ ] הלקוח לא שולח prompt, מודל או מפתח, ואין קריאה לספק מהלקוח.
- [ ] כל קריאה לספק עוברת דרך abstraction, עם timeout, ורשומה ב-`ai_usage_events` בלי תוכן.
- [ ] מכסה לפי עלות נאכפת בשרת, כולל במקביליות.
- [ ] tools לקריאה בלבד, בלי `user_id` מבחוץ, לפי scope הסכמה.
- [ ] Policy Guard פעיל והודעת גילוי AI מוצגת.
- [ ] מספרים, מודלים, מחירים ומכסות מגיעים מתצורה ולא מקבועים בקוד.
- [ ] eval הורץ אם השתנו prompt/routing/מודל, ותוצאותיו בדוח (או `NOT RUN` מנומק).
- [ ] דוח בדיקות לפי `qa-testing`.

## 8. מגבלות ספק שיש להכיר (📄 נבדק 2026-11-25, לאמת לפני החלטה)

- ב-Start/Build tiers של Anthropic יש תקרת הוצאה חודשית ($500 / $1,000) שלא מספיקה לתרחיש 2,000 משתמשים במקביל. Scale tier נדרש לפני השקה רחבה.
- Ramp limits: קפיצה חדה מחזירה 429 גם מתחת למגבלה.
- מחירים וחישובי עלות: `AI_GATEWAY_PLAN.md` 2.2, 9. כל המספרים שם 🔶.

## 9. החלטות פתוחות (OPEN DECISIONS – לא דרישות סופיות)

מתוך `AI_GATEWAY_PLAN.md` סעיף 13. עד שבעל המוצר מחליט, לא לממש את ההמלצה כאילו נקבעה, ולציין בכל תוכנית איזו חלופה נבחרה זמנית.

| # | החלטה | המלצה במסמך |
|---|---|---|
| D1 | האם `GEMINI_API_KEY` בחשבון בתשלום | לבדוק מיד |
| D3 | האם התוכנית הבסיסית כוללת AI | כן, מודל זול עם קרדיט קטן |
| D5 | Claude ראשי + Gemini גיבוי, או Claude בלבד | Claude ראשי; Gemini רק לסריקה עד שיוכח שוויון |
| D6 | בקשת ZDR | כן, לפני השקה רחבה |
| D7 | איפה ה-Gateway רץ | Cloudflare Worker הקיים (+ Durable Objects, Queues) |
| D8 | זמן שמירת היסטוריית צ'אט | 30 / 90 יום |
| D9 | הפניה ליועץ אנושי בשאלות השקעה | כן, דרך Pro |
| D10 | תקציב AI חודשי ו-kill switch | בעל המוצר קובע; מוצע 150% מהתחזית |
| D11 | הנחות שימוש (% משתמשי AI, הודעות) | פיילוט 4 שבועות, 50–100 משתמשים |
| D12 | מקורות מידע חיצוניים ראשונים | ריבית בנק ישראל ומדד בלבד |

גם תמהיל המודלים (85% / 15%), ערכי timeouts, ספי breaker ומספרי rate limit הם 🔶 ערכי התחלה לכיול.

## 10. הפניות

- `AI_GATEWAY_PLAN.md` סעיפים 0–5, 7, 9, 10, 12, 13, 14
- `AUDIT_REPORT.md` סעיפים 4.2 (H2, H3, L2, L4, L6, L7), 5 (היועץ הקיים)
- `ARCHITECTURE.md` סעיפים 5.2–5.5, 5.9
- `cal2save-app/cloudflare-ai-proxy/worker.js`, `wrangler.toml`, `cal2save-app/functions/index.js`, `cal2save-app/src/lib/aiAdvisorService.ts`, `aiDocumentClient.ts`, `customerProfile.ts`, `cal2save-app/src/app/ai-advisor/page.tsx`

## 11. Skills קשורים
`security-privacy`, `subscription-management` (מכסות ותוכניות), `financial-calculations` (מספרים ל-tools), `financial-intelligence` (תובנות שהיועץ מסביר), `admin-dashboard` (מדדי עלות), `qa-testing` (Mock Provider, eval, עומס).
