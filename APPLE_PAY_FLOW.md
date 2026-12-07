# מיפוי תהליך Apple Pay → Cal2Save (קיצורי iOS)

> מסמך חקירה (קריאה בלבד). לא שונה קוד, לא בוצע deploy, לא נכתב דבר ל-Firestore.
> טוקנים מוצגים מוסתרים: `c2s_tok_****`. כל מספרי השורות מתייחסים לעותק העבודה הנוכחי (ענף `fix/ios-ui-audit`, כולל שינויים שלא נעשה להם commit), נכון ל-2026-12-05.
> נתיבי קבצים יחסיים ל-`cal2save-app/`.

---

## תקציר מנהלים: איפה זה נתקע

**לוגי Cloud Run של `logApplePayExpense` (שאילתת קריאה בלבד, 27.11–04.12) מראים שהבקשות מהקיצור כן מגיעות לשרת, אבל השרת דוחה את כולן:**

| תאריך (UTC) | User-Agent | סטטוס | זמן תגובה | פירוש |
|---|---|---|---|---|
| 28.11 22:40, 29.11 ×6, 01.12 ×5 | `BackgroundShortcutRunner` (קיצור iOS) | **400** | 0.1–0.5 שנ׳ (וגם 2.6–4 שנ׳ בהפעלה קרה) | הטוקן **עבר** (היה חיפוש ב-Firestore), אבל **הסכום נדחה**: `Invalid amount` |
| 04.12 13:33, 13:35 | `BackgroundShortcutRunner` | **401** | ‎8ms | **אין טוקן או שהוא לא תקין** (נדחה לפני כל גישה למסד) |
| 04.12 13:26 | Safari באייפון (`Mozilla/5.0 (iPhone…)`) | 200 | 4.3 שנ׳ | כנראה כפתור "בדיקת חיבור" במדריך (`ApplePayGuideModal.tsx:59`): השרת והטוקן תקינים כשהבקשה נבנית נכון |
| 02.12 ×3 | `Dalvik` (אנדרואיד) | 200 | ~3 שנ׳ | מסלול אנדרואיד עובד |

איך הגעתי לפירוש: גוף התגובה ב-400 ארוך ב-20 בתים מגוף התגובה ב-401 (‏235 מול 215 בתים כולל כותרות). זה מתאים בדיוק להודעה `Invalid amount…` (‏94 בתים) מול `Missing or malformed sync token.` (‏74 בתים). בנוסף, 401 של 8ms אפשרי רק בבדיקת הפורמט (`functions/index.js:966-972`), לפני הקריאה ל-`api_tokens`.

**מסקנה:** התנועה לא "נקלטה ונעלמה". היא **מעולם לא נשמרה**. השרת החזיר שגיאה, והקיצור לא מציג את תשובת השרת (ההתראה מוצגת *לפני* ה-POST), ולכן זה נראה כאילו הכל עבר.

שלוש הסיבות הסבירות ביותר מפורטות בסעיף 11.

---

## 1. תרשים זרימה

```mermaid
flowchart TD
    A[תשלום Apple Pay באייפון] --> B[אוטומציית Wallet בקיצורים<br/>Shortcut Input = עסקה]
    B --> C[הצגת התראה עם הסכום<br/>לפני השליחה, לא מוכיחה כלום]
    C --> D[Get Contents of URL<br/>POST https://cal2save.web.app/api/apple-pay<br/>JSON: token, amount, merchant, card, date]
    D --> E[Firebase Hosting<br/>firebase.json rewrite → logApplePayExpense europe-west1]
    E --> F{method}
    F -- OPTIONS --> F1[204]
    F -- לא POST --> F2[405]
    F -- POST --> G{טוקן קיים, 16-128 תווים, בלי '/'}
    G -- לא --> G1[401 Missing or malformed<br/>⬅ 04.12]
    G -- כן --> H[api_tokens/token .get]
    H -- לא קיים / active=false --> H1[401 invalid or inactive]
    H -- אין uid --> H2[401 not mapped]
    H -- uid --> I{פענוח amount<br/>מספר > 0 ו-≤ 1,000,000}
    I -- לא --> I1[400 Invalid amount<br/>⬅ 28.11–01.12]
    I -- כן --> J[פענוח date: לא תקין → עכשיו<br/>eventId דטרמיניסטי]
    J --> K[runTransaction על users/uid/data/finances]
    K --> L{כפילות?<br/>eventId או 5 דקות+סכום+בית עסק/כרטיס}
    L -- כן --> L1[200 isDuplicate=true<br/>לא נוספה תנועה]
    L -- לא --> M[סיווג קטגוריה, התאמת כרטיס<br/>הוספה לראש transactions]
    M --> N[200 success]
    K -- חריגה --> K1[500 + console.error]
    N --> O[Firestore: users/uid/data/finances]
    O --> P[לקוח: onSnapshot ב-TransactionContext<br/>מיזוג לרשימת התנועות]
    P --> Q[localStorage c2s_user_uid_data<br/>ושמירה חוזרת debounced של כל המערך]
    P --> R[UI: סינון לפי חודש נוכחי currentMonth]
```

---

## 2. שלב 1: הבקשה מהקיצור

### 2.1 מה הקיצור של החבר שולח (לפי התיאור)
- `POST https://cal2save.web.app/api/apple-pay`
- בלי כותרות מותאמות. כשבוחרים ב-Shortcuts "Request Body: JSON", האפליקציה מוסיפה `Content-Type: application/json` בעצמה.
- גוף: `token` (`c2s_tok_****`), `amount` (מ-Shortcut Input, למשל `"₪12.50"`), `merchant`, `card`, `date` (Current Date, למשל `"28 בנוב׳ 2026 בשעה 18:25"`).
- הקיצור מציג התראה עם הסכום **לפני** ה-POST ולא מציג את התשובה. לכן כשל לא נראה בשום מקום.

### 2.2 הקיצורים ה"רשמיים" בפרויקט (ואיך הם שונים)
| מקור | מה הוא עושה | מסקנה |
|---|---|---|
| `scripts/build-shortcut.js:20-25, 158-200` → `public/Cal2Save.shortcut` | פעולות `date` → `url` → **`openurl`**: פותח את `https://cal2save.web.app/?action=log_expense&amount=…&merchant=…&card=…&date=…&event_id=…`. **אין טוקן ואין POST.** | זה מסלול אחר לגמרי: האתר נפתח ו-`Dashboard.tsx:348-505` פותח טופס "הוספת תנועה" ממולא מראש, שדורש **לחיצה ידנית על שמירה**. הקובץ הוא plist בפורמט XML לא חתום, ו-iOS 15 ומעלה לא מייבא קיצור לא חתום. |
| `../Cal2Save_downloaded.shortcut` (plist בינארי ישן) | `url` עם `?token=c2s_usr_****&amount=…&date=yyyy-MM-dd…` → `previewdocument` | פורמט טוקן ישן (`c2s_usr_`) ומסלול GET/פתיחת אתר. לא רלוונטי ל-`/api/apple-pay`. |
| `ApplePayGuideModal.tsx:203` (וגם `settings/page.tsx:291`) | קישורי iCloud לקיצור מוכן, עם "הדביקו את המפתח" בהתקנה | את תוכן קיצורי ה-iCloud לא בדקתי (לא נמצאים במאגר). צריך לפתוח אותם באייפון ולוודא שגוף ה-POST תואם לסעיף 2.3. |
| `ApplePayGuideModal.tsx:47-87` כפתור "בדיקת חיבור" | `fetch POST /api/apple-pay` עם `Content-Type: application/json` וגוף `{token, amount: 1 (מספר), currency, merchant, card, date: ISO, eventId}` | **זה הפורמט שעובד** (ה-200 מ-Safari ב-04.12). |
| `src/hooks/useAutoTransactions.ts:52`, `android/.../NotificationBridgePlugin.kt:47` | אנדרואיד שולח לאותו endpoint | עובד (‏200 מ-Dalvik). |

### 2.3 החוזה שהשרת מצפה לו (מתוך הקוד)
```
POST /api/apple-pay
Content-Type: application/json
{
  "token":    "c2s_tok_****",          // חובה. אפשר גם בכותרת Authorization: Bearer / X-Sync-Token / ?token=
  "amount":   12.5,                    // חובה. מספר חיובי, או מחרוזת שאחרי הסרת כל מה שאינו ספרה/נקודה/מינוס נותנת מספר חיובי
  "merchant": "AROMA",                 // רשות
  "card":     "Mastercard",            // רשות (גם cardName / cardLabel)
  "cardLast4":"1234",                  // רשות (גם card_last4)
  "date":     "2026-12-05T18:25:00+02:00", // רשות. מומלץ ISO 8601
  "eventId":  "<UUID>",                // רשות, מומלץ מאוד (גם event_id)
  "currency": "ILS"                    // רשות
}
```
**שמות השדות רגישים לאותיות גדולות/קטנות**: `Amount` או `Token` לא ייקראו.

**נקודות כשל בשלב 1:** אין רשת או מצב טיסה; השדה `amount` לא מקבל מספר (ראו שלב 5); הטוקן לא הודבק או הודבק עם שבירת שורה; Body מסוג File או Text במקום JSON (ראו שלב 3); הקיצור לא מציג תשובה, ולכן כל כשל שקט.

---

## 3. שלב 2: Hosting rewrite
- `firebase.json:19` `"cleanUrls": true`
- `firebase.json:21-27` `/api/apple-pay` → function `logApplePayExpense`, region `europe-west1`
- `firebase.json:28-34` `/api/wallet-ingest` → אותה פונקציה (תוספת שעדיין לא נעשה לה commit; בתוקף רק אם נפרסה)

**קלט:** בקשת HTTPS. **פלט:** העברה לשירות Cloud Run ‏`logapplepayexpense` (בלוג מופיע כ-`https://logapplepayexpense-…-ew.a.run.app/api/apple-pay`).

**נקודות כשל:**
- התאמה מדויקת: `/api/apple-pay/` (עם סלאש בסוף) או `/API/apple-pay` לא יתאימו לחוק, ו-Hosting יחזיר 404 HTML. בקשה כזאת לא תופיע בלוג הפונקציה בכלל.
- אם הקיצור שולח ל-`cal2save.firebaseapp.com`, זה אותו site ואמור לעבוד.
- בלוגים כל הבקשות הגיעו ל-`/api/apple-pay`, כך שהשלב הזה **תקין**.

---

## 4. שלב 3: הפונקציה `logApplePayExpense` (`functions/index.js:929-1222`)

| שורות | מה קורה | תשובה |
|---|---|---|
| 930-935 | `onRequest` עם region `europe-west1`, `cors:false`, `maxInstances:10`, `timeoutSeconds:30` | |
| 937-941 | CORS רק עבור origin של האפליקציה (לא רלוונטי לקיצור, שאין לו Origin) | |
| 944-948 | `OPTIONS` | **204** |
| 950-955 | method שאינו POST | **405** `Method Not Allowed…` |
| 958-965 | **קריאת טוקן**, לפי הסדר: `Authorization: Bearer` (אם הכותרת קיימת, **רק** ממנה) → `X-Sync-Token` → `?token=` → `body.token` → `body.fields.token.stringValue` (פורמט Firestore REST) | |
| 967-973 | טוקן ריק, קצר מ-16, ארוך מ-128 או מכיל `/` | **401** `Unauthorized: Missing or malformed sync token.` ⬅ **04.12** |
| 976-982 | `api_tokens/{token}` לא קיים או `active === false` | **401** `…invalid or inactive.` |
| 984-990 | אין `uid` במסמך | **401** `…not mapped to a valid user account.` |
| 993 | `body = req.body` **רק אם הוא אובייקט**. אם Content-Type הוא `text/plain` או שה-Body נשלח כ-File, `req.body` הוא מחרוזת או Buffer, ואז `body = {}` וגם `req.body?.token` ריק, כלומר **401 malformed** | |
| 994-1018 | קריאת שדות מגוף שטוח, ותמיכה ב-`body.fields.*.stringValue/doubleValue/integerValue` | |
| 1020-1031 | **נרמול סכום** (שלב 5) | **400** `Invalid amount…` ⬅ **28.11–01.12** |
| 1033-1043 | ניקוי merchant/card/cardLast4/channel/currency/date | |
| 1046-1048 | `eventId` דטרמיניסטי אם לא נשלח | |
| 1066-1200 | טרנזקציה ב-Firestore (שלבים 6–7) | |
| 1202-1213 | הצלחה או כפילות | **200** `{success:true, transactionId, isDuplicate, amount, merchant, category, date, message}` |
| 1215-1220 | כל חריגה | **500** `שגיאה פנימית…` + `console.error('[logApplePayExpense] Internal error:', err)` |

**האם הפונקציה מחזירה 200 גם בכשל?** כן, במקרה אחד: כפילות (`isDuplicate:true`), שבו **לא נוספת תנועה חדשה**. ההודעה היא `עסקה זו כבר נקלטה במערכת`. בשום מסלול אחר היא לא מחזירה 200 על כשל. כל העבודה נעשית לפני `res.status(200)`, כך שאין "שגיאה אחרי 200".

**לוגים שהפונקציה כותבת היום:** רק `console.error` ב-1216. אין שום לוג על 401, על 400, על כפילות או על הצלחה. הסטטוס גלוי רק מלוג הבקשות של Cloud Run (`run.googleapis.com/requests`).

> שימו לב: בגרסה שב-commit האחרון (HEAD) אין `db.settings({ ignoreUndefinedProperties: true })` (נוסף בעותק העבודה, `functions/index.js:25`), והתנועה נכתבת עם `merchant: … || undefined`, `cardLast4: … || undefined`. אם **זאת** הגרסה שפרוסה, כל בקשה בלי `cardLast4` שעוברת את שלב הסכום תיפול ב-**500** על "Cannot use undefined as a Firestore value". בלוגים לא נראו 500 ולא `Internal error`, כי שום בקשה מהקיצור לא עברה את שלב הסכום. **סכנה ממתינה** שתופיע מיד אחרי שיתוקן הסכום, אם הפונקציה הפרוסה ישנה. (revision פרוס: `logapplepayexpense-00005-zoz`; לא ניתן לדעת מהלוג איזה קוד בו.)

---

## 5. שלב 4: הטוקן

| נושא | מיקום | פרטים |
|---|---|---|
| יצירה | `src/context/TransactionContext.tsx:50-59` | `c2s_tok_` + ‏48 תווי hex מ-`crypto.getRandomValues` (24 בתים), כלומר 56 תווים בסך הכל |
| טעינה בכניסה | `TransactionContext.tsx:974-1012` | סדר עדיפות: `users/{uid}.syncToken` → `localStorage['c2s_sync_token_<uid>']` → טוקן חדש. אחר כך `setDoc(api_tokens/{token}, {uid, active:true, createdAt}, {merge:true})` ו-`setDoc(users/{uid}, {syncToken}, {merge:true})`. **שגיאות נבלעות** (`.catch(() => {})`) |
| החלפה | `TransactionContext.tsx:1588-1606` (`regenerateSyncToken`) | הישן מקבל `active:false`, החדש `active:true`, ו-`users/{uid}.syncToken` מתעדכן. **קיצור שעדיין מחזיק את הטוקן הישן יקבל 401 `invalid or inactive`** |
| חוקים | `firestore.rules:553-572` | create רק עם `uid == auth.uid`, ורק אם המסמך עוד לא קיים; update רק לבעלים, ו-`uid` לא ניתן לשינוי. לכן טוקן אחד לא יכול "לעבור" למשתמש אחר. ולידציה: `isValidApiToken` ב-`firestore.rules:353-362` |
| חיפוש בשרת | `functions/index.js:976` | `api_tokens/{cleanToken}` (Admin SDK, עוקף חוקים) |

**נקודות כשל:**
- **שני מכשירים, שני טוקנים:** אם `users/{uid}.syncToken` לא נכתב (הכתיבה נכשלת בשקט), כל מכשיר מייצר טוקן משלו. שניהם פעילים וממופים לאותו uid, אז זה בעצמו לא שובר, אבל בלבול אפשרי.
- **החלפת טוקן** (כפתור "חדש מפתח" בהגדרות) הופכת את הקיצור הקיים ל-401.
- **הדבקה חלקית**, רווח באמצע, או טוקן ריק בשאלת הייבוא של iCloud נותנים **401 malformed** (מה שנראה ב-04.12).
- פורמט ישן `c2s_usr_…` (‏17 תווים) עובר את בדיקת האורך, אבל כנראה לא קיים ב-`api_tokens`, ולכן 401 invalid.

---

## 6. שלב 5: פענוח וולידציה של השדות (`functions/index.js:1020-1048`)

### סכום, `amount` (‏1020-1031)
```js
if (typeof rawAmount === 'string') rawAmount = parseFloat(rawAmount.replace(/[^\d.-]/g, ''));
cleanAmount = number && finite ? round2(rawAmount) : 0;
if (cleanAmount <= 0 || cleanAmount > 1000000) → 400
```
בדקתי ב-Node את אותה לוגיקה:
| קלט | תוצאה |
|---|---|
| `"₪12.50"`, `"12.50 ₪"`, `"ILS 12.50"`, `"₪ 12"` | ‏12.5 / ‏12 ✅ |
| `"₪1,234.50"` | ‏1234.5 ✅ |
| `"12,50 ₪"` (פסיק עשרוני) | **‏1250** ❌ נשמר סכום שגוי פי 100 |
| `"-₪12.50"` או עם סימני RTL ומינוס | **‏-12.5 → 400** |
| שדה חסר, `null`, אובייקט, מערך, מחרוזת ריקה, `0` | **‏0 → 400** |
| שם שדה `Amount` (A גדולה) | נחשב חסר → **400** |
| מחרוזת שמכילה גם טקסט עם ספרות או נקודות (למשל כל Shortcut Input כטקסט: `"AROMA 3 ₪12.50"`) | ‏`"3.12.50"` → ‏3.12 (סכום שגוי) או NaN → **400** |

ב-Shortcuts, שדה JSON מסוג **Number** שמקבל ערך שאינו מספר טהור (כמו `₪12.50` או אובייקט עסקה) עלול להישלח כ-`0` או `null`. במקרה כזה `amount` אינו מחרוזת, נשאר ‏0, וחוזרת **400**. זה התרחיש הסביר ביותר ל-12 ה-400 שבלוג.

### תאריך, `date` (‏1040-1043)
`new Date(date)` תקין → `toISOString()` (UTC). לא תקין → **"עכשיו"** של השרת (לא נדחה ולא Invalid Date).
| קלט | תוצאה |
|---|---|
| `"28 בנוב׳ 2026 בשעה 18:25"`, `"Dec 5, 2026 at 6:25 PM"` | לא תקין → **זמן הקליטה** (סביר) |
| `"2026-12-05"`, `"2026-12-05 18:25"` | תקין, אבל **מפורש כ-UTC** (השרת רץ ב-UTC), כלומר סטייה של 2 שעות; ‏00:00 עלול לעבור יום |
| `"05/12/2026"`, `"5.12.2026"` (dd/MM) | **‏12 במאי 2026** ❌ חודש שגוי, והתנועה לא תופיע בחודש הנוכחי |
| `"28/11/2026"` | לא תקין → עכשיו |

### merchant / card / cardLast4
חיתוך ל-120/60 תווים; `cardLast4` = ‏4 הספרות האחרונות. שדה ריק לא מכשיל.

### eventId (‏1046-1048)
אם לא נשלח: `evt_<amount>_<merchant_lowercase>_<YYYY-MM-DDTHH:MM>`. שתי עסקאות זהות באותה דקה ייחשבו כפילות.

---

## 7. שלב 6: סיווג, כרטיס, כפילויות (`functions/index.js:1066-1190`)
- **התאמת כרטיס** (‏1074-1080): מול `paymentCards` של המשתמש לפי `last4`, ‏`walletLabel` (שוויון) או `name` שמכיל את `card`. משפיע רק על `paymentMethod` ו-`cardId`.
- **כפילות לפי eventId** (‏1102-1107): `isDuplicate:true`, בלי כתיבה.
- **כפילות "רכה"** (‏1110-1130): אותו סכום (±0.01), ‏≤5 דקות, וגם (אותם 4 ספרות **או** בתי עסק חופפים **או** ערוץ אחר תוך ‏90 שנ׳). הרשומה הקיימת מועשרת ולא נוספת חדשה. התוצאה 200 עם `isDuplicate:true`.
- **סיווג** (‏1168): `detectCategoryForMerchant` מ-`functions/merchantCategorizer.js`.
- **אין** שדה pending, ‏`needsReview` או `status`. התנועה נכנסת ישירות כ-`type:'expense'`, ‏`source:'wallet'`.
- `deletedTransactionIds` **לא נבדק בשרת**. תנועה חדשה מקבלת `id` חדש (`tx-<ms>-<hex>`), כך שהיא לא תסונן כמחוקה.

---

## 8. שלב 7: הכתיבה ל-Firestore
- **נתיב:** `users/<uid>/data/finances` (מסמך יחיד). השרת **לא** כותב ל-`apple_pay_inbox`.
- **פעולה:** `db.runTransaction`: קריאת המסמך, ואז `transaction.set(ref, {...data, transactions: [newTx, ...existing], userId: uid, updatedAt}, {merge:true})` (‏1192-1199).
- **שדות התנועה** (‏1171-1190): `id, amount, type:'expense', isFixed:false, category, date (ISO UTC), paymentMethod, merchant?, note, cardLast4?, cardLabel?, cardId?, currency, eventId, source:'wallet', autoChannel?, capturedAt, occurredAt`.
- **מגבלות:** חוק `isValidFinancesDoc` (`firestore.rules:239-254`) מגביל `transactions` ל-10,000 פריטים, אבל ה-Admin SDK **עוקף חוקים**. המגבלה האמיתית היא **מסמך של 1MB**: אם המסמך מתקרב לגודל הזה, הכתיבה תיכשל ב-500 (לא נראה בלוג).
- כל המערך נכתב מחדש. זו הסיבה לסיכון ה-overwrite בצד הלקוח (שלב 8).

---

## 9. שלב 8: קריאה והצגה בלקוח (`src/context/TransactionContext.tsx`)
| שורות | מה קורה |
|---|---|
| 702-709 | `onSnapshot(users/<uid>/data/finances, {includeMetadataChanges:true})` |
| 712 | **snapshot עם `hasPendingWrites` אחרי הטעינה הראשונית נזרק לגמרי** |
| 758-777 | בניית `cloudTxs` אחרי סינון `deletedTransactionIds` + `cleanMockData` (‏470-561: מסנן `tx-init-*` ומאחד כפילויות רק בין תנועות **קבועות**, לא רלוונטי ל-wallet) |
| 781-912 | **טעינה ראשונה:** מיזוג לפי `id`/`eventId` בין ענן ל-localStorage. תנועה שקיימת רק בענן **נכנסת** |
| 913-940 | **עדכון חי:** מוסיף תנועות ענן חדשות, **חוץ מ**: כאלה שה-id או ה-eventId שלהן כבר קיים מקומית, או `source:'wallet'` שיש להן התאמה ב-`findMatchingAutoTransaction` (‏118-155: אותו סכום, ‏≤5 דק׳, ואותו כרטיס או בית עסק חופף, **או בלי merchant ובאותה קטגוריה**) |
| 1061-1130 | שמירה אוטומטית: כל שינוי מקומי כותב **את כל המערך** (`setDoc … {merge:true}`) אחרי 350ms. הגנה: `serverAdditions` מוסיף תנועות שנראו בענן ולא קיימות מקומית (‏1076-1081) |
| 1414-1525 | מאזין ל-`apple_pay_inbox where token == syncToken`. רלוונטי רק לקיצורים ישנים שכותבים ישירות ל-Firestore REST. השרת לא כותב לשם |
| 1884-1891 | **`currentMonthTransactions`**: ה-Dashboard מציג רק תנועות שה-`date` שלהן (לפי שעון מקומי) בחודש הנבחר |

**נקודות כשל בלקוח:**
1. **תאריך בחודש אחר** (`05/12` → מאי): התנועה קיימת אבל לא בחודש המוצג.
2. **מרוץ כתיבה:** אם מכשיר פתוח שולח שמירה (350ms debounce) מתוך מצב שלא ראה עדיין את התנועה מהשרת, ה-`setDoc` של המערך המלא **מוחק** אותה. ה-snapshot שבו היא הופיעה עלול להיזרק בשורה 712 בגלל `hasPendingWrites`, ולכן `cloudTransactionsRef` לא יודע עליה. כתיבה שנשמרה בתור במצב offline ונשלחת אחר כך עושה אותו דבר. החלון צר, אבל אובדן כזה **סופי** (אין tombstone ואין שחזור).
3. **סינון התאמה רכה** (‏923): אם קיימת מקומית תנועה ידנית באותו סכום ובטווח 5 דק׳, התנועה מהשרת לא תוצג במכשיר הפתוח (אבל כן תישמר בענן).

---

## 10. שלב 9: חוקי Firestore
- `users/{uid}/data/{docId}` (`firestore.rules:520-530`): קריאה וכתיבה לבעלים בלבד; כתיבת לקוח מאומתת ב-`isValidFinancesDoc` (`hasOnly` של 10 שדות). השדות שהשרת כותב (`transactions`, `userId`, `updatedAt` ושאר השדות הקיימים) כלולים, כך שכתיבת השרת לא תגרום לכתיבות הלקוח להיכשל.
- `api_tokens/{token}` (‏553-572): בעלים בלבד; אין list.
- `apple_pay_inbox/{eventId}` (‏575-586): create ללא אימות, בתנאי שהטוקן קיים ופעיל; קריאה ומחיקה לבעל הטוקן.
- **החוקים לא חוסמים** את מסלול ה-API: השרת משתמש ב-Admin SDK, והלקוח קורא את המסמך של עצמו.

---

## 11. איפה תנועה יכולה "להתקבל" אבל לא להופיע: לפי סבירות

1. **השרת דחה את הבקשה בגלל הסכום (400), והקיצור לא מראה זאת.** ✅ **מאומת בלוג** (12 בקשות, 28.11–01.12).
   ראיה: `functions/index.js:1020-1031`; בלוג `status=400`, ‏`responseSize=235` (= הודעת `Invalid amount`); טוקן תקין (זמן תגובה 0.1–0.5 שנ׳ כולל חיפוש ב-Firestore).
   סיבה סבירה: `amount` נשלח כשדה JSON מסוג Number עם ערך `₪…` (נהפך ל-0/null), כמספר שלילי, בשם שדה אחר (`Amount`), או ריק.
   אימות: להוסיף Show Result (סעיף 12.4) ולראות `Invalid amount`; לבדוק בעורך הקיצור את סוג השדה `amount`.

2. **טוקן חסר או לא תקין (401).** ✅ **מאומת בלוג** (2 בקשות, 04.12, ‏8ms).
   ראיה: `functions/index.js:958-973`; ‏`responseSize=215` (= `Missing or malformed sync token.`).
   סיבה סבירה: הטוקן לא הודבק או הודבק ריק; שם השדה שונה (`Token`); ה-Body נשלח כ-Text או File (אז `req.body` אינו אובייקט, ‏‏`functions/index.js:993`); או שנוספה כותרת `Authorization` שאינה `Bearer <token>` (אז היא דורסת את ה-body, ‏‏962-965).
   אימות: Show Result יחזיר `Missing or malformed`; להשוות את הטוקן בקיצור לטוקן בהגדרות (רק 6 התווים האחרונים).

3. **תיקון 1+2 יחשוף 500 אם הפונקציה הפרוסה היא גרסת ה-HEAD.** ⚠️ לא מאומת.
   ראיה: ב-HEAD אין `ignoreUndefinedProperties`, והתנועה נכתבת עם `cardLast4: … || undefined` (בעותק העבודה זה תוקן ב-`functions/index.js:25, 1177-1183`).
   אימות: אחרי תיקון הקיצור, תשלום בלי `cardLast4` שמחזיר 500, ובלוג `[logApplePayExpense] Internal error: … undefined`.

4. **טוקן ישן אחרי "חידוש מפתח" (401 invalid or inactive).** לא נראה בלוג כרגע.
   ראיה: `TransactionContext.tsx:1588-1606`.
   אימות: `api_tokens/<token>.active == false`.

5. **תאריך בפורמט dd/MM נפרש כחודש אחר.** התנועה נשמרה אבל מוצגת במאי.
   ראיה: `functions/index.js:1040-1043` + `TransactionContext.tsx:1884-1891`.
   אימות: לחפש בחודשים אחרים, או לבדוק `transactions[0].date` במסמך.

6. **כפילות: 200 עם `isDuplicate:true`** (אותו סכום ובית עסק תוך 5 דק׳, או אותו eventId, כולל ניסיון חוזר).
   ראיה: `functions/index.js:1102-1166`.
   אימות: Show Result מציג `כבר נקלטה`.

7. **מרוץ כתיבה בלקוח שדורס את המערך.** נדיר, אבל אובדן סופי.
   ראיה: `TransactionContext.tsx:712, 1076-1124`.
   אימות: Show Result מחזיר 200 עם `transactionId`, אבל ה-id לא קיים ב-`users/<uid>/data/finances`.

8. **סכום עם פסיק עשרוני** (`12,50`) נשמר כ-1250. מופיע, אבל שגוי.

9. **סינון רכה במכשיר הפתוח** (`findMatchingAutoTransaction`, ‏‏`TransactionContext.tsx:923`). קיים בענן, לא מוצג עד רענון.

10. **בקשה שלא נשלחה בכלל** (אין רשת, האוטומציה לא רצה, "שאל לפני הפעלה" פעיל). אין שורה בלוג באותו זמן.

11. **חוקי Firestore או מסמך מעל 1MB.** סבירות נמוכה. החוקים לא משפיעים על Admin SDK; מסמך גדול מדי יופיע כ-500.

---

## 12. צ׳קליסט אבחון לכל תשלום בדיקה

### 12.1 לפני הבדיקה
- [ ] באתר → הגדרות: להעתיק את הטוקן ולרשום **רק את 6 התווים האחרונים** להשוואה.
- [ ] Firestore Console → `api_tokens/<token>`: לוודא `active: true` ו-`uid` = ה-uid של המשתמש.
- [ ] Firestore Console → `users/<uid>`: לוודא ש-`syncToken` זהה.
- [ ] בעורך הקיצור, בפעולת Get Contents of URL: Method=`POST`, Request Body=`JSON`, השדות `token`/`amount`/`merchant`/`card`/`date` באותיות קטנות, `amount` מסוג **Text** (לא Number), אין כותרת `Authorization`.

### 12.2 לשנות את הקיצור כך שיציג את תשובת השרת (חובה לכל בדיקה)
1. להזיז את ההתראה הקיימת אל **אחרי** הפעולה Get Contents of URL.
2. אחרי Get Contents of URL להוסיף: **Get Dictionary from Input** (קלט: Contents of URL).
3. להוסיף **Show Notification** (או **Show Result** לבדיקה ידנית) עם הטקסט:
   `Cal2Save: [Dictionary → success] · [Dictionary → message] [Dictionary → error] · ₪[Dictionary → amount] · id [Dictionary → transactionId]`
   לחלופין, פשוט: Show Result / Quick Look על **Contents of URL** כמו שהוא.
4. לבדיקות בלבד: לכבות "הפעלה מיידית", כדי שאפשר יהיה לראות הודעות שגיאה של Shortcuts עצמו (רשת וכו׳).
5. להמליץ על: `amount` = Shortcut Input → **Amount**, מועבר דרך פעולת **Get Numbers from Input** ‏(או Text, כי השרת מנקה ₪); `date` = Current Date עם Format Date → **ISO 8601** (כולל שעה); `eventId` = פעולת **UUID**.

### 12.3 פרשנות התשובה
| מה מוצג | איפה נתקע | מה לעשות |
|---|---|---|
| אין שום הודעה / שגיאת רשת | שלב 1 | רשת, הרשאות, האם האוטומציה רצה |
| HTML או 404 | שלב 2 | כתובת שגויה (סלאש בסוף, דומיין) |
| `Missing or malformed sync token` | שלב 3/4 | טוקן לא נשלח: שם שדה, Body לא JSON, כותרת Authorization |
| `invalid or inactive` | שלב 4 | טוקן ישן או מוחלף: להעתיק מחדש מההגדרות |
| `not mapped` | שלב 4 | מסמך `api_tokens` פגום |
| `Invalid amount` | שלב 5 | `amount`: סוג Text, שם קטן, ערך חיובי |
| `success:true, isDuplicate:true` | שלב 6 | נחשבה כפילות: לשלוח `eventId` = UUID |
| `success:true` + `transactionId` | נשמר | לבדוק שלב 8 (חודש, מרוץ) |
| `שגיאה פנימית` (500) | שלב 7 | לוג `Internal error` (ראו 12.5) |

### 12.4 בדיקת Firestore אחרי 200
- `users/<uid>/data/finances` → `transactions[0]`: האם ה-`id` שווה ל-`transactionId` מהתשובה? בדיקת `date`, `amount`, `source:'wallet'`.
- אם קיים בענן ולא מוצג: לבדוק את החודש לפי `date`, לרענן את האתר (טעינה ראשונה ממזגת הכל), ולבדוק ש-`id` אינו ב-`deletedTransactionIds`.
- אם **לא** קיים בענן למרות 200 ו-`isDuplicate:false`: חשד למרוץ כתיבה (סעיף 11.7). לבדוק אם היה מכשיר פתוח ששמר שינוי באותו זמן.

### 12.5 שאילתות לוג (קריאה בלבד)
**Firebase CLI** (מותקן ומחובר במחשב הזה; מציג רק טקסט):
```powershell
firebase functions:log --only logApplePayExpense
```
**עם סטטוס HTTP** (JSON; לפעמים נכשל עם `-n`, אז עדיף בלי):
```powershell
firebase functions:log --only logApplePayExpense --json > aplog.json
```
ואז לחפש ב-`httpRequest.status`, ‏`httpRequest.userAgent` (`BackgroundShortcutRunner` = קיצור iOS), ‏`httpRequest.responseSize`.

**gcloud** (לא מותקן במחשב הזה):
```powershell
gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="logapplepayexpense" AND logName="projects/cal2save/logs/run.googleapis.com%2Frequests"' --project=cal2save --freshness=2d --format="table(timestamp,httpRequest.status,httpRequest.userAgent,httpRequest.latency,httpRequest.responseSize)"
```
**Logs Explorer:**
```
resource.type="cloud_run_revision"
resource.labels.service_name="logapplepayexpense"
logName="projects/cal2save/logs/run.googleapis.com%2Frequests"
httpRequest.userAgent:"BackgroundShortcutRunner"
```
לשגיאות קוד: אותו פילטר בלי `logName`, ועם `severity>=ERROR` או `textPayload:"logApplePayExpense"`.

מפתח מהיר: `responseSize` ‏215 = 401 malformed; ‏217 = 401 invalid/inactive; ‏235 = 400 amount (הערכה לפי אורך הגוף + כותרות קבועות).

### 12.6 נקודות לוג שכדאי להוסיף בהמשך (הצעה, לא מומש)
בכל לוג: **בלי** טוקן מלא (רק 4 תווים אחרונים או hash), **בלי** סכום ושם בית עסק מלאים, אם רוצים לשמור על פרטיות.
1. אחרי פתרון הטוקן: `token_source` (header/query/body/fields), אורך הטוקן, ‏`content-type`, ‏`typeof req.body`.
2. בכל 401: איזה מהשלושה, ו-`tokenSuffix`.
3. ב-400: `typeof body.amount`, האם השדה קיים, ומפתחות ה-body (`Object.keys(body)`) בלי ערכים.
4. אחרי פענוח התאריך: האם התאריך נפרש או נפל ל"עכשיו".
5. בכפילות: `reason` (eventId או fuzzy) ו-id התנועה הקיימת.
6. בהצלחה: `uid` מקוצר, `txId`, `eventId`, ומספר התנועות במסמך (ניטור לקראת 1MB).
7. להחזיר בכל תשובה `requestId` ולהציג אותו בקיצור, כדי לחבר בין דיווח של משתמש לשורת לוג.

---

## 13. שאילתת הלוג שהורצה בחקירה הזו
- כלי: `firebase functions:log --only logApplePayExpense --json` (קריאה בלבד, פרויקט `cal2save`). ‏`gcloud` לא מותקן.
- טווח: 35 הרשומות האחרונות, 27.11–04.12.2026.
- ממצאים: מופיעים בטבלה בתקציר. אין אף רשומת `ERROR` או `Internal error`. כל בקשות `BackgroundShortcutRunner` נכשלו (12× ‏400, ‏2× ‏401). בקשות מהדפדפן ומאנדרואיד הצליחו (4× ‏200).
- לא ניתן לשייך בקשה ל-uid מהלוג, כי הפונקציה לא כותבת לוגים משלה.
