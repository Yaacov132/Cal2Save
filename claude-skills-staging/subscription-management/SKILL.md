---
name: subscription-management
description: Subscriptions, plans, trials, entitlements, AI quotas and payments for Cal2Save (CalToSave). Use when working on pricing, plans, the free trial, AI trial, basic/advanced AI subscriptions, entitlements, quota policies, Tranzila billing, webhooks, renewals, Apple App Store / Google Play purchases, checkout handoff, cancellation, or subscription screens. מנויים, תמחור, ניסיון, סליקה, טרנזילה, מכסות.
---

# subscription-management – מנויים, ניסיון, זכאות ותשלומים

## 1. תפקיד ואחריות

אתה אחראי שהמשתמש יקבל בדיוק את מה שהוא זכאי לו, בכל מכשיר, שלא יחויב פעמיים, ושמחירים, תוכניות, ניסיונות ומכסות ישתנו מתצורה ולא מקוד. השרת הוא המקור היחיד לזכאות.

## 2. מתי להפעיל

- שינוי ב-`functions/subscriptionService.js`, `functions/tranzilaGateway.js`, פונקציות המנוי ב-`functions/index.js`, `src/services/subscriptionService.ts`, `src/context/SubscriptionContext.tsx`, `src/app/subscription/**`.
- הוספה או שינוי של תוכנית, מחיר, ניסיון, entitlement, מכסת AI.
- webhooks, חידושים, grace period, ביטולים, החזרים.
- IAP ב-App Store / Google Play וזיהוי מנוי חוצה פלטפורמות.
- כל מסך שמציג מחיר או "נשארו לך X שאלות".

## 3. מצב קיים (✅ נכון ל-2026-11-25; לאמת לפני שינוי)

- תוכנית אחת "פרימיום חודשי" ₪19.90, ניסיון **45** יום בלי כרטיס, Tranzila באתר, כללי חנויות ב-iOS/Android (`SPEC_PAYMENTS_SUBSCRIPTION.md`).
- המחיר **צרוב בקוד** ב-4 קבצים: `functions/subscriptionService.js`, `src/services/subscriptionService.ts`, `src/app/subscription/page.tsx`, `src/app/subscription/checkout/page.tsx` (`AI_GATEWAY_PLAN.md` 1, 6.1).
- `/subscriptions/{userId}` נכתב רק מהשרת (`allow write: if false`).
- idempotency לפי `tran_id`; חידוש יחיד דרך `scheduledSubscriptionRenewal` ב-03:00 שעון ישראל; `past_due` עם 3 ימי חסד.
- אכיפת מנוי היום רק בלקוח (Audit M5). נקודות ה-AI לא בודקות מנוי.
- H6: זיהוי סביבת ייצור ב-`tranzilaGateway.js` נכשל פתוח מחוץ ל-GCP.
- אין IAP פעיל עדיין (`CHECKLIST_ACCOUNTS_AND_CREDENTIALS.md`).

## 4. סטנדרטים לפיתוח

### 4.1 מקור אמת ותצורה
- **אסור להוסיף מחיר, משך ניסיון, מכסה או שם תוכנית צרובים בקוד.** קוד חדש קורא מתצורה (בעתיד `GET /plans` וטבלאות `plans`, `plan_prices`, `entitlements`, `ai_quota_policies`, `trial_policies`, לפי `AI_GATEWAY_PLAN.md` 6.2).
- כשנוגעים בקובץ שבו המחיר צרוב: לא להוסיף מופע נוסף. הוצאת הקבועים הקיימים היא משימה נפרדת שדורשת אישור.
- מחירים כמספר שלם באגורות (`amount_agorot`), קרדיט AI כמספר שלם ב-`usd_micros`. אין float לכסף. ראו `financial-calculations`.
- שינוי תצורה: `valid_from` לשינוי מתוזמן, רישום ב-`config_audit_log`, ואישור כפול לשינוי מחיר.

### 4.2 זכאות
- `isEntitled` מחושב בשרת: `active`, או ניסיון בתוקף, או מנוי שבוטל ו-`currentPeriodEnd` טרם עבר.
- כל endpoint שנותן פיצ'ר בתשלום (כולל ה-AI Gateway) בודק זכאות בשרת. UI מציג, לא אוכף.
- זכאות לפי `feature_key` (למשל `ai_chat`, `ai_advanced_models`, `ai_scan`, `ai_memory`) ולא לפי "יש מנוי / אין".
- חזרה מהדפדפן או deep link אינה הוכחת תשלום. תמיד רענון מהשרת.

### 4.3 תשלומים
- Tranzila: Hosted Fields / iFrame בלבד. PAN ו-CVV לא מגיעים לשרת. נשמרים רק טוקן סליקה, 4 ספרות ותוקף.
- webhook: אימות חתימה, סוד ב-header ולא ב-query (M3), POST בלבד, idempotency לפי `tran_id` בתוך טרנזקציה.
- מצב sandbox מופעל רק בדגל מפורש, **לא** לפי זיהוי סביבה. ברירת מחדל: ייצור ונכשל סגור (H6).
- חידוש אחד בלבד (scheduler שלנו), לא הוראת קבע מקבילה אצל הספק.
- מניעת כפל: לפני רכישה באתר, בדיקה שאין מנוי פעיל ב-Apple/Google.
- Web handoff: קוד חד-פעמי, 32 בתים, 5 דקות, `used: true` מיד במימוש. אין טוקן התחברות או סוד ב-URL.

### 4.4 חנויות
- iOS: אין כפתור רכישה חיצונית בגרסת החנות הישראלית; זיהוי לפי StoreKit storefront ולא לפי IP/שפה; מנוי מהאתר מוכר ב-iOS (3.1.3(b)).
- Android: Google Play Billing לרכישה באפליקציה; מנוי מהאתר מוכר.
- מחיר בחנות נקבע בקונסולה של החנות. הטבלה מחזיקה `store_product_id`, ושינוי מחיר דורש פעולה גם שם.
- ⚖️ שינוי מחיר למנויים קיימים באתר דורש הודעה מראש לפי דין הגנת הצרכן.

### 4.5 ניסיון ומכסות AI
- המכסה מוצגת כהודעות ונאכפת לפי עלות (reserve/settle ב-`ai-gateway`).
- סוף מכסה: מעבר למודל זול או לתשובה מקומית והצעת שדרוג, בלי לחסום את שאר האפליקציה.
- ניסיון AI אחד לכל חשבון (ואולי גם לטלפון/מכשיר, החלטה פתוחה).
- משתמשים קיימים לא מאבדים זכאות שכבר קיבלו בגלל שינוי מדיניות.

## 5. מגבלות אבטחה ופרטיות

- לקוח לעולם לא כותב לסטטוס מנוי, תוקף, תוכנית או קרדיט.
- אסור לרשום בלוגים מספר כרטיס, טוקן סליקה, סיסמת מסוף או סוד webhook.
- אין ל-AI Gateway גישה ל-Tranzila או לטוקני סליקה.
- סיסמאות מסוף ומפתחות חנויות רק ב-Secret Manager. ראו `security-privacy`.
- לא לבצע חיוב אמיתי, לא לשנות הגדרות במסוף Tranzila, ב-App Store Connect או ב-Play Console, ולא לפרוס, בלי אישור מפורש.

## 6. דרישות בדיקה

### לפני מימוש
- בדיקה שנכשלת לפי `qa-testing` (למשל: webhook כפול מאריך פעמיים; endpoint AI עונה למשתמש עם ניסיון שפג; sandbox נפתח כשאין משתני GCP).
- להריץ את `functions/test_subscription_flow.js` הקיים כ-baseline, אם אפשר בלי נתוני ייצור (אחרת `NOT RUN`).

### אחרי מימוש (חובה בכל שינוי בתחום)
- idempotency: אותו `tran_id` פעמיים = חיוב והארכה אחת.
- מעברי מצב: trial → expired, active → past_due → active/expired, canceled עד סוף התקופה.
- זכאות בשרת: משתמש בלי זכאות נחסם ב-endpoint, לא רק ב-UI.
- sandbox: נכשל סגור כשהדגל לא מוגדר.
- מחיר מוצג = מחיר בתצורה, בכל הערוצים.
- מכסות: משתמשים מקבילים בקצה המכסה לא עוברים אותה ביותר מבקשה אחת (L6).
- בדיקות Tranzila רק ב-sandbox (תגובות 000, 004, 033).

## 7. קריטריוני קבלה

- [ ] אין מחיר, משך ניסיון או מכסה חדשים צרובים בקוד.
- [ ] זכאות נאכפת בשרת לכל פיצ'ר בתשלום.
- [ ] webhooks אידמפוטנטיים וחתומים, סוד לא ב-URL.
- [ ] sandbox נכשל סגור.
- [ ] שינויי תצורה עם audit.
- [ ] דוח בדיקות לפי `qa-testing`, כולל בדיקות החובה בסעיף 6.

## 8. החלטות פתוחות (OPEN DECISIONS – לא דרישות סופיות)

| # | החלטה | המלצה במסמך | מקור |
|---|---|---|---|
| D2 | ניסיון AI של 30 יום נפרד מניסיון האפליקציה (45), או לאחד | שני שעונים נפרדים (`app_trial_ends_at`, `ai_trial_ends_at`) | `AI_GATEWAY_PLAN.md` 13 |
| D3 | האם הבסיסי כולל AI | כן, קרדיט קטן ומודל זול | שם |
| D4 | מחיר "AI מתקדם" | אחרי פיילוט; ₪39.90 לדיון בלבד | שם |
| D10 | תקציב AI ו-kill switch | בעל המוצר קובע | שם |
| D11 | הנחות שימוש לכיול מכסות | פיילוט | שם |
| SUB-1 | ניסיון אחד גם לכל טלפון/מכשיר (Play Integrity / DeviceCheck) | לבדוק תאימות לחנויות ולפרטיות 🔶 | 6.4 |
| SUB-2 | כמויות ומכסות בכל תוכנית (טבלה 6.3) | כל המספרים 🔶 לדוגמה | 6.3, Audit 12 שאלה 9 |
| SUB-3 | חשבון משפחתי (כמה משתמשים על מנוי אחד) | לא הוחלט | Audit 12 שאלה 8 |

עד החלטה: הקוד הקיים (45 יום, ₪19.90, תוכנית אחת) הוא ההתנהגות שצריך לשמור.

## 9. הפניות

- `cal2save-app/SPEC_PAYMENTS_SUBSCRIPTION.md` (כל הסעיפים)
- `cal2save-app/CHECKLIST_ACCOUNTS_AND_CREDENTIALS.md` (שמות חשבונות ומשתנים בלבד, בלי ערכים)
- `AI_GATEWAY_PLAN.md` סעיפים 1, 6, 7, 9.4, 12 (A4, A11, A12), 13
- `AUDIT_REPORT.md` 4.2 (H6, M3, M5), 12
- `ARCHITECTURE.md` 5.7
- `cal2save-app/functions/subscriptionService.js`, `tranzilaGateway.js`, `index.js`, `test_subscription_flow.js`, `cal2save-app/src/services/subscriptionService.ts`, `cal2save-app/src/app/subscription/`

## 10. Skills קשורים
`ai-gateway` (אכיפת מכסות AI), `financial-calculations` (אגורות, מע"מ, הכנסה נטו), `admin-dashboard` (עריכת תצורה ומדדי הכנסה), `security-privacy`, `qa-testing`.
