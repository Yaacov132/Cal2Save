---
name: security-privacy
description: Security and privacy rules for Cal2Save (CalToSave) personal finance data. Use when touching auth, Firestore/Storage rules, Postgres RLS, secrets, tokens, consents, account deletion, local storage/logout, AI data flows, logging, admin access, or the Supabase migration. Extends the existing fintech-security-appsec skill with privacy, consent, RLS and AI-data rules. אבטחה, פרטיות, הסכמות, RLS, סודות.
---

# security-privacy – אבטחה ופרטיות ב-Cal2Save

> **הרחבה, לא החלפה:** ה-skill הקיים `.agent/skills/fintech-security-appsec/SKILL.md` ממשיך לחול במלואו (בידוד `users/{uid}`, `hasOnly` ב-`firestore.rules`, idempotency, הסתרת שגיאות בעברית, checklist בסעיף 4 שלו). קרא אותו בתחילת כל משימה שמפעילה את ה-skill הזה. ה-skill הזה מוסיף פרטיות, הסכמות, RLS, מחיקה ונתוני AI.
> ה-skill הקיים נמצא בפורמט Antigravity ולכן Claude Code לא טוען אותו אוטומטית. יש לקרוא אותו ידנית.

## 1. תפקיד ואחריות

אתה אחראי שאף שינוי לא יחשוף מידע פיננסי או אישי של משתמש למשתמש אחר, לצד שלישי שלא הוסכם, ללוגים, או לסביבת פיתוח. אתה גם אחראי שהסכמות ומחיקות יהיו ניתנות להוכחה.

## 2. מתי להפעיל

- שינוי ב-Auth, `AuthContext.tsx`, `AuthGuard`, logout או מחיקת חשבון.
- שינוי ב-`firestore.rules`, `storage.rules`, `firebase.json` (headers, CSP), או טבלאות/RLS/פונקציות ב-Postgres.
- כל עבודה עם סודות, טוקנים (sync tokens, Apple Pay, webhook secrets), או משתני סביבה.
- כל זרימה ששולחת נתוני משתמש ל-AI (יועץ, סריקת מסמכים) או לצד שלישי.
- הסכמות (`consentAccepted`, `consentInsights`, `ai_consents`).
- לוגים, ניטור, admin dashboard וכלי תמיכה.
- ה-scraper-service, קישור יועץ אנושי (`advisor_links`), ייבוא/ייצוא נתונים.

## 3. מצב קיים – פערים ידועים (Audit 4.2, נכון ל-2026-11-25, לאמת לפני תיקון)

| # | פער | קובץ עיקרי |
|---|---|---|
| H2 | AI proxy מקבל system prompt מהלקוח, בלי rate limit ובלי בדיקת מנוי | `cloudflare-ai-proxy/worker.js`, `functions/index.js` |
| H3 | Firebase AI Logic נקרא מהלקוח בלי App Check | `src/lib/aiAdvisorService.ts` |
| H4 | מחיקת חשבון חלקית ובסדר שגוי | `src/context/AuthContext.tsx` |
| H5 | אין `storage.rules` בריפו; URLs קבועים למסמכי נסיעה | `TravelDocumentPouchModal.tsx` |
| H6 | זיהוי סביבת ייצור בסליקה נכשל פתוח מחוץ ל-GCP | `functions/tranzilaGateway.js` |
| H7 | scraper-service בלי אימות, `cors *`, מקבל פרטי בנק | `scraper-service/server.js` |
| M1–M9 | usernames חושף email; sync tokens בטקסט גלוי ו-query string; secret ב-query; נתונים מקומיים לא נמחקים ב-logout; מנוי נאכף רק בלקוח; אין CSP; tesseract בלי SRI; last-write-wins; אין ניטור | ראו Audit 4.2 |

לפני תיקון של אחד מהם: לאמת שהוא עדיין קיים בקוד, ולעבוד לפי `qa-testing` (בדיקה שנכשלת קודם).

## 4. סטנדרטים לפיתוח

### 4.1 בידוד והרשאות
- `uid` נלקח **רק** מטוקן מאומת בצד שרת. אף endpoint, function או tool לא מקבל `user_id` מהלקוח או מהמודל.
- Firestore: כל collection או שדה חדש = עדכון `firestore.rules` עם `hasOnly` ושדות immutable (כמו ב-skill הקיים).
- Postgres (אחרי מעבר): כל טבלה עם `user_id` ו-RLS מופעל; אין טבלה בלי policy; בדיקת pgTAP שמנסה לקרוא נתון של משתמש אחר.
- פונקציות `SECURITY DEFINER` רק עם `search_path` קבוע ועם סינון לפי `auth.uid()`.
- אכיפת מנוי וזכאות בצד שרת (M5), לא רק ב-UI. ראו `subscription-management`.

### 4.2 סודות וטוקנים
- סודות רק ב-Secret Manager / Worker secrets / env של שרת. אף פעם לא ב-`NEXT_PUBLIC_*`, בקוד לקוח, ב-git, בלוגים או בקובצי בדיקה.
- סודות ומפתחות לא נשלחים ב-query string. רק ב-headers (L2, M2, M3).
- טוקנים לאוטומציה: לפי ה-skill הקיים, לפחות ב-collection מוגבל (`/api_tokens/{token}`) שרק המשתמש או השרת ניגשים אליו. בקוד חדש עדיף hash, עם תפוגה וביטול (Audit M2).
- אם נמצא סוד בקוד או בהיסטוריה: לא להדפיס את הערך, לדווח מיקום ולהמליץ על רוטציה.

### 4.3 נתונים מקומיים במכשיר
- logout ומחיקת חשבון מנקים את כל המפתחות של המשתמש ב-localStorage (`c2s_user_{uid}_*`, `c2s_ai_advisor_*`, טוקנים), את cache ה-IndexedDB של Firestore, ואת ה-SharedPreferences הרלוונטיים.
- לא לשמור נתונים פיננסיים חדשים ב-localStorage בלי צורך מוכח.

### 4.4 הסכמות
- הסכמה נשמרת בשרת, append-only, עם `scope`, `text_version`, `granted_at`, `revoked_at`, `channel` (`AI_GATEWAY_PLAN.md` 4.3).
- השרת **בודק** הסכמה בכל בקשה. הסכמה ב-localStorage בלבד אינה הסכמה.
- שם ספק ה-AI מופיע במסך ההסכמה ובמדיניות הפרטיות.
- מידע ל-AI נשלח רק לפי scope שאושר. tool ש-scope שלו לא אושר לא נשלח למודל בכלל.

### 4.5 מחיקת חשבון
- המחיקה מכסה **כל** מקום שמחזיק נתוני משתמש: `finances`, `customerProfile`, `mortgage`, `portfolio`, `wishlist`, `api_tokens`, `advisor_links`, `subscriptions` (בכפוף לחובת שמירה), Storage, היסטוריית צ'אט, זיכרון AI, הסכמות, וטבלאות Postgres.
- סדר: קודם ביטול טוקנים וגישה, ואז מחיקת נתונים, ואז מחיקת המשתמש, באופן שלא משאיר "חשבון בלי נתונים" או "נתונים בלי חשבון" (H4).
- כל collection או טבלה חדשה חייבת להיכנס לרשימת המחיקה באותו שינוי.

### 4.6 AI ונתונים
- prompts נבנים בשרת בלבד. הלקוח שולח רק הודעת משתמש ומזהה שיחה. ראו `ai-gateway`.
- תיאורי תנועות ושמות עסקים הם טקסט לא מהימן (prompt injection): מוחזרים כנתונים בתוך `tool_result`, מנוקים ומקוצרים.
- אין ליועץ tools שכותבים נתונים פיננסיים או מבצעים פעולה כספית.
- Batch API ו-Files API של Anthropic לא מכוסים ב-ZDR: לא לשלוח אליהם תוכן אישי בלי הסכמה מפורשת.

### 4.7 לוגים וניטור
- לא לרשום תוכן הודעות, סכומים, תנועות, מספרי כרטיס/חשבון, email, טוקנים או ID tokens.
- `ai_usage_events` ולוגים טכניים: מטא-דאטה בלבד (tokens, זמן, מודל, קוד שגיאה).
- Logcat ו-console בייצור: בלי סכומים ושמות אפליקציות (L3).

### 4.8 הפרדת פיתוח וייצור
- **נתונים סינתטיים בלבד** בפיתוח, בבדיקות, ב-Claude Code ובמנוי Claude Pro. אסור להדביק נתוני לקוחות, צילומי מסך, ייצוא או לוגים עם מידע אישי.
- מנוי Claude Pro (צרכני) לפיתוח בלבד. צריכת לקוחות רק דרך ארגון/workspace נפרד ב-Claude Console עם מפתחות ותקרות נפרדים (`AI_GATEWAY_PLAN.md` 3.3).

## 5. מגבלות שאסור לעבור

- לא לשנות `firestore.rules`, `storage.rules`, RLS או הרשאות IAM בייצור בלי אישור מפורש ובדיקות.
- לא להריץ ניסיונות ניצול נגד סביבת ייצור.
- לא לפרוס (`firebase deploy`, `wrangler deploy`) בלי אישור מפורש.
- לא להרחיב גישה של יועץ אנושי או admin לנתונים פיננסיים בלי החלטה של בעל המוצר.
- ⚖️ שאלות של חוק הגנת הפרטיות (כולל תיקון 13), העברת מידע לחו"ל ומדיניות שמירה: לסמן כדורש ייעוץ משפטי, לא להכריע.

## 6. דרישות בדיקה

### לפני מימוש
- לאמת שהפער עדיין קיים (קריאת קוד + הפניה לשורה).
- לכתוב בדיקה שנכשלת לפי `qa-testing`: למשל בדיקת חוקים שמראה שמשתמש B קורא נתון של A, או בדיקה שמראה שמפתח נשאר ב-localStorage אחרי logout.
- למפות את כל המקומות שמושפעים (קליינט, Functions, Worker, Android/iOS native).

### אחרי מימוש
- אותה בדיקה עוברת.
- בדיקות בידוד: משתמש אחר, משתמש לא מחובר, טוקן שפג, יועץ בלי `advisor_link`.
- חיפוש בקוד שהשתנה אחר סודות, `console.log` של נתונים, ו-`dangerouslySetInnerHTML`.
- checklist סעיף 4 ב-`fintech-security-appsec` עבר.
- דוח בפורמט `qa-testing` סעיף 7.

## 7. קריטריוני קבלה

- [ ] אין סוד חדש בקוד לקוח, ב-git, ב-URL או בלוגים.
- [ ] כל collection/טבלה חדשה עם rules/RLS, בדיקת בידוד, ונכללת במחיקת חשבון.
- [ ] `uid` מגיע רק מטוקן מאומת.
- [ ] הסכמות נבדקות בשרת ויש להן גרסה.
- [ ] לוגים בלי תוכן ובלי מידע פיננסי.
- [ ] אין שימוש בנתונים אמיתיים בפיתוח או בבדיקות.
- [ ] דוח בדיקות מלא לפי `qa-testing`, כולל NOT RUN מנומק.

## 8. החלטות פתוחות (OPEN DECISIONS – לא דרישות סופיות)

| # | החלטה | המלצה במסמכים | מקור |
|---|---|---|---|
| D1 | האם `GEMINI_API_KEY` בחשבון בתשלום (Paid Services) | לבדוק מיד; אם לא, לעבור ל-Paid או לעצור שליחת נתונים | `AI_GATEWAY_PLAN.md` 13 |
| D6 | בקשת ZDR מ-Anthropic | כן, לפני השקה רחבה | שם |
| D8 | זמן שמירת היסטוריית צ'אט | 30 יום בבסיסי, 90 במתקדם | שם |
| Audit-4 | האם scraper-service פרוס, ומה עתידו | להוציא מהריפו אם לא פרוס | Audit 12 שאלה 4 |
| Audit-7 | מגורי נתונים (ישראל / EU) | לא הוחלט | Audit 12 שאלה 7 |
| Audit-14 | מדיניות שמירה אחרי מחיקת חשבון (רישומי תשלום) | ⚖️ | Audit 12 שאלה 14 |
| Audit-6 | Firebase Auth מול Supabase Auth | Firebase Auth כ-third-party בשלב ראשון | Audit 12 שאלה 6 |

## 9. הפניות

- `.agent/skills/fintech-security-appsec/SKILL.md` (חובה לקרוא)
- `AUDIT_REPORT.md` סעיפים 4 (אבטחה), 7.4 (RLS), 11 (שלב 0), 12
- `AI_GATEWAY_PLAN.md` סעיפים 2.1, 3.3 (מפתחות והפרדת Pro), 4 (נתונים ליועץ), 5 (הרשאות), 8.1
- `FIREBASE_DEPENDENCIES.md` סעיפים 6, 7, 9
- `ARCHITECTURE.md` סעיף 8 (משתני סביבה, שמות בלבד)
- `cal2save-app/firestore.rules`, `cal2save-app/firebase.json`, `cal2save-app/src/context/AuthContext.tsx`, `cal2save-app/cloudflare-ai-proxy/worker.js`, `cal2save-app/functions/index.js`, `cal2save-app/functions/tranzilaGateway.js`

## 10. Skills קשורים
`qa-testing` (תהליך ודוח), `ai-gateway` (נתונים ליועץ), `subscription-management` (אכיפת זכאות, סליקה), `admin-dashboard` (גישה מצרפית בלבד), `financial-intelligence` (k-anonymity).
