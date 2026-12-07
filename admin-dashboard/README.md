# Cal2Save – דשבורד ניהול (מקומי, קריאה בלבד)

אפליקציה נפרדת מ-Cal2Save. רצה **רק על המחשב שלך**, לא נפרסת לשום שרת, ואין לה כתובת ציבורית.

## הפעלה במצב דמו (נתונים סינתטיים)

```powershell
cd admin-dashboard
npm install
npm start
```

בטרמינל יודפס קישור עם מפתח גישה חד-פעמי (`http://127.0.0.1:4317/login?key=...`). פותחים אותו בדפדפן. המפתח מתחלף בכל הפעלה.

## הפעלה מול Firestore האמיתי (קריאה בלבד)

1. ב-Google Cloud Console של הפרויקט `cal2save` → IAM → Service Accounts: ליצור service account חדש, למשל `admin-dashboard-readonly`, עם שני תפקידים בלבד:
   - `Cloud Datastore Viewer` (`roles/datastore.viewer`)
   - `Firebase Authentication Viewer` (`roles/firebaseauth.viewer`)
   כך החשבון לא יכול לכתוב או למחוק כלום, גם אם יש באג בקוד.
2. ליצור לו מפתח JSON ולשמור אותו **מחוץ לתיקיית הפרויקט**, למשל `C:\Users\<you>\secrets\cal2save-admin-readonly.json`. לא להכניס ל-git.
3. להפעיל:

```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS = "C:\Users\<you>\secrets\cal2save-admin-readonly.json"
$env:DATA_SOURCE = "firestore"
npm start
```

## אבטחה ופרטיות

- השרת מאזין רק ל-`127.0.0.1`. מחשבים אחרים ברשת לא יכולים להתחבר.
- כל בקשה בלי cookie של הסשן נדחית (401). כל Host שאינו localhost נדחה (421), נגד DNS rebinding.
- הדפדפן מקבל רק נתונים מצרפיים ושורות משתמש עם **אימייל** ומזהה פסאודונימי (HMAC של ה-uid עם salt מקומי ב-`.local/`). אין שם, טלפון, בית עסק, הערות או סכומים למשתמש בודד.
- סכומים ממוצעים ופילוח פרופיל מוצגים רק לקבוצה של לפחות k משתמשים (ברירת מחדל 3 כל עוד יש מעט משתמשים; כדאי להעלות ל-20 כשהבסיס יגדל. משנים עם `K_ANONYMITY`).
- פילוח לפי גיל/אזור/תעסוקה רק ממשתמשים שאישרו `consentInsights`.
- אין תוכן שיחות AI בשום מקום.
- CSP קשיח, בלי סקריפטים או משאבים חיצוניים.

## מה מוצג

| אזור | מקור |
|---|---|
| משתמשים רשומים, חדשים, פעילים היום / 7 / 30 ימים | `users/{uid}.createdAt`, `lastLoginAt` + `lastSignInTime` מ-Firebase Auth |
| סה"כ תנועות, ממוצע וחציון למשתמש | `users/{uid}/data/finances.transactions` |
| הוצאה/הכנסה חודשית ממוצעת, שיעור חיסכון חציוני | 90 הימים האחרונים, רק משתמשים עם תנועה בתקופה |
| הוצאות לפי קטגוריה | אחוז מסך ההוצאות + אחוז המשתמשים, 90 יום |
| מקורות תנועות, מצב מנוי | `source` בתנועה, `subscriptionStatus` |
| פילוח פרופיל | `users/{uid}/data/customerProfile` |
| מה יש בתוך "אחר" | שמות בתי עסק של הוצאות בקטגוריה "אחר", מצרפי בלבד, 90 יום. לא נכלל בייצוא ולא מוצג בסינון לפי גיל/אזור |
| טבלת משתמשים | אימייל, תוכנית, הצטרפות, כניסה אחרונה, מספר תנועות, 3 קטגוריות מובילות (שמות בלבד) |

הנתונים נטענים פעם ב-5 דקות לכל היותר (כפתור "רענון נתונים" כופה טעינה).

## סינון, ייצוא ודוחות

- סינון לפי תאריך הצטרפות, תוכנית, גיל ואזור. בסינון לפי גיל או אזור לא מוצגת טבלת משתמשים, וקבוצה קטנה מ-k מוסתרת לגמרי.
- "ייצוא ל-Excel" מוריד CSV עם נתונים מצרפיים בלבד.
- `npm run report` כותב את אותו דוח ל-`.local/reports/`. **שום דבר לא נשלח** במייל או בהודעה.

## שימוש ועלות AI

הפונקציות `chatWithFinancialAdvisor` ו-`analyzeFinancialDocument` (ב-`cal2save-app/functions`) רושמות לכל קריאה למודל מסמך ב-`ai_usage_events`: מזהה משתמש, סוג, מודל, הצלחה ומספר טוקנים. **בלי תוכן.** ללקוחות אין גישה לאוסף. הרישום התחיל ב-30.11.2026.

- מחיקה אוטומטית אחרי 90 יום: להגדיר ב-Firestore TTL policy על השדה `expireAt`.
- מחיקת חשבון באפליקציה עדיין לא מוחקת את הרשומות האלה.
- קריאות במסלולי הגיבוי (Firebase AI Logic מהלקוח) לא נספרות.
- המחירים ב-`lib/aiUsage.js`; לעדכן כשמשתנים. שער: `USD_ILS` (ברירת מחדל 3.7).

## שימוש ועלות AI

ה-Worker (`cal2save-app/cloudflare-ai-proxy`) רושם לכל קריאה למודל: מזהה משתמש, סוג (שיחה/סריקה), מודל, הצלחה, ומספר טוקנים. **בלי תוכן.** הנתונים ב-Cloudflare Workers Analytics Engine (שמירה כ-3 חודשים).

כדי להפעיל: (1) לפרוס את ה-Worker (`npx wrangler deploy`, רק אחרי אישור; ייתכן שצריך להפעיל Analytics Engine בלוח הבקרה). (2) ליצור ב-Cloudflare API token עם ההרשאה `Account Analytics: Read` בלבד. (3) לפני `npm start` להגדיר `CLOUDFLARE_ACCOUNT_ID` ו-`CLOUDFLARE_API_TOKEN` (לא בקוד ולא ב-git).

מגבלות: קריאות שעוברות במסלולי הגיבוי (Cloud Function או Firebase AI Logic) לא נספרות. המחירים ב-`lib/aiUsage.js`; לעדכן כשמשתנים. שער: `USD_ILS` (ברירת מחדל 3.7).

## גרסת אתר (כניסה רק בחשבון Google שלך)

אתר נפרד (`c2s-admin-cedde6`) ופונקציה נפרדת (`adminApi`, codebase `admin`). פריסה מכאן לא נוגעת באפליקציה.
כל בקשה מאומתת בשרת: טוקן תקף, כניסה עם Google, אימייל מאומת ששווה ל-`ADMIN_EMAIL`. בלי `ADMIN_EMAIL` אף אחד לא נכנס.

הכנה (פעם אחת):
1. קובץ `admin-dashboard/.env` (לא ב-git) עם השורה `ADMIN_EMAIL=<חשבון ה-Google שלך>`. להפעיל אימות דו-שלבי בחשבון הזה.
2. ה-service account `admin-dashboard-readonly` עם שני תפקידי ה-Viewer בלבד.
3. `firebase hosting:sites:create c2s-admin-cedde6 --project cal2save`

פריסה (מתוך `admin-dashboard`):

```powershell
firebase deploy --project cal2save --only "functions:admin,hosting"
```

אם הכניסה נכשלת עם `auth/unauthorized-domain`: Firebase Console → Authentication → Settings → Authorized domains, להוסיף `c2s-admin-cedde6.web.app`.

להסרה: `firebase hosting:disable --site c2s-admin-cedde6` ו-`firebase functions:delete adminApi --region europe-west1`.

## דוח שבועי במייל

פונקציה `adminWeeklyReport`: יום ראשון 8:00, נשלח רק ל-`ADMIN_EMAIL` מאותו חשבון, נתונים מצרפיים והתראות בלבד.
לפני פריסה: ליצור [סיסמת אפליקציה](https://myaccount.google.com/apppasswords) ולשמור אותה כסוד (לא בקוד):
`firebase functions:secrets:set ADMIN_SMTP_PASSWORD --project cal2save`
לשליחה מיידית לבדיקה: Cloud Scheduler → `firebase-schedule-adminWeeklyReport-europe-west1` → Force run.
לביטול: `firebase functions:delete adminWeeklyReport --region europe-west1` ולמחוק את סיסמת האפליקציה.

## בדיקות

```powershell
npm test
```
