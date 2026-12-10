# Go/No-Go – תוצאות ביניים (staging, 2026-12-10)

מסמך חי. מתעדכן אחרי כל ניסוי. הקריטריונים מתוך `FIREBASE_SQL_CONNECT_PLAN.md` §7.
**ברירת מחדל בספק: Cloud Run (V2).** הפונקציות `sc_*` משמשות את שני הנתיבים.

## מצב כללי

| # | קריטריון | מצב | עדות |
|---|---|---|---|
| 1 | Web SDK ב-WebView של Capacitor (iOS + Android), כולל subscribe וחידוש token | **לא נבדק** | דורש קוד באפליקציה |
| 2 | Native SQL → `SECURITY DEFINER` עם `auth.uid`, בלי דליפה בין בקשות | **עבר חלקית** | משתמש אחד: `BootstrapV1` יצר שורת `app.users` עם `uid` (28 תווים) של המשתמש. עדיין חסרה בדיקה עם שני משתמשים במקביל |
| 3 | הגבלת התפקיד ל-EXECUTE בלבד; הפריסה עובדת; הסכמה שלנו לא משתנה | **עבר, עם סייג** | ראו "ממצאי אבטחה" |
| 4 | `jsonb` מגיע ללקוח כמו שהוא | **עבר** | `data.result.r.ok`, `subscription{...}` ב-200 |
| 5 | `@refresh` לפי `householdId` מרענן חבר אחר | **לא נבדק** | דורש שני משתמשים וחיבור subscribe |
| 6 | p95 < 400ms מישראל | **לא נבדק** | נמדד רק מ-Cloud Shell: 80–120ms לקריאה (8 קריאות) |
| 7 | עלות לפעיל בחודש (±50% מההערכה) | **לא נבדק** | דורש ימי שימוש |

## מה נמצא בדרך (חשוב לייצור)

1. **סיבת ה-`Deadline exceeded` בפריסה:** המיגרציה `0001_roles.sql` מסירה CONNECT מ-PUBLIC (נעילה מכוונת). חשבון השירות של Data Connect ו-`firebasesuperuser` נשארו בלי CONNECT, וה-CLI חזר על ניסיונות בשקט עד שנגמר הזמן. אבחון: `gcloud logging read 'resource.type="cloudsql_database" AND textPayload:"FATAL"'`.
2. **ההרשאות שהוספנו ב-staging בלבד:**
   - `GRANT c2s_sc TO "service-<project-number>@gcp-sa-firebasedataconnect.iam"`
   - `GRANT CONNECT, CREATE ON DATABASE c2s TO firebasesuperuser`
   - `ALTER SCHEMA public OWNER TO firebasesuperuser` (דרש חברות זמנית של `postgres` בתפקיד בעל ה-DB וב-`firebasesuperuser`; בוטלה אחר כך)
3. **Header נכון לקריאה ישירה ב-REST:** `X-Firebase-Auth-Token: <idToken>` ו-`X-Goog-Api-Key: <key>`. `Authorization: Bearer <Firebase token>` נדחה.

## ממצאי אבטחה (להחלטה לפני production)

- **Runtime:** חשבון השירות של Data Connect אינו מסוגל לקרוא אף טבלה, ויכול להריץ רק פונקציות `sc_*` (0 פונקציות אחרות). זה מה שרצינו.
- **תפקידי ניהול:** `firebasesuperuser` ו-`firebaseowner_c2s_public` חברים ב-`cloudsqlsuperuser`. נראה שה-CLI משתמש בהם רק בזמן פריסה, אך **לא אומת** שה-runtime לא משתמש בהם. לפני production יש להחליט:
  - האם לפרוס רק ממקום מבודד (CI ייעודי), ולא מלפטופ,
  - האם אפשר לשלול מהם `cloudsqlsuperuser` אחרי הפריסה, ולוודא שפריסה הבאה עדיין עוברת,
  - אילו מההרשאות הנ"ל נחשבות קבועות ואילו זמניות.
- **אין להעתיק את ההרשאות האלה ל-production אוטומטית.**

## ניקיון בסוף הניסוי (staging)

- מחיקת מפתח ה-API `c2s-gonogo-test`.
- מחיקת משתמש הבדיקה `gonogo-test@cal2save-staging.invalid`.
- עצירת המופע `c2s-staging-sql` (כרגע STOPPED / NEVER).

## הצעד הבא

1. קריטריון 1 + 5: קוד בדיקה קטן באפליקציה (Capacitor) מול staging, עם שני משתמשים באותו household.
2. קריטריון 6: מדידה ממכשיר/רשת בישראל.
3. בדיקת בידוד: משתמש ב' מנסה לגשת לנתוני משתמש א' (צפי: FORBIDDEN/NOT_FOUND).
