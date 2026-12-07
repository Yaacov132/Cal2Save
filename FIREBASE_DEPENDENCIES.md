# Cal2Save – מפת תלויות Firebase

> נכתב ב-25.11.2026 על בסיס קריאת הקוד ב-`cal2save-app/` (קריאה בלבד, שום קוד לא שונה).
> לא הועתקו מפתחות או סודות. כל מה שמסומן **[הסקה]** הוא מסקנה שלי ולא משהו שראיתי במפורש בקוד.

---

## 1. בשורה התחתונה

- פרויקט Firebase אחד: `cal2save` (קובץ `.firebaserc`), כל ה-Functions באזור `europe-west1`.
- **שירותים בשימוש:** Auth, Firestore, Cloud Functions (v2, כולל Scheduler), Storage, Hosting, Firebase AI Logic (`firebase/ai`, Gemini).
- **שירותים שלא בשימוש** (חיפשתי ב-`src` וב-`functions`): Analytics, Crashlytics, Cloud Messaging (FCM), Remote Config, App Check, Performance, Realtime Database. ב-Android יש הכנה ל-`google-services` אבל הקובץ `google-services.json` לא קיים, אז הפלאגין לא מופעל.
- **אין Firebase SDK נייטיבי** ב-Android או ב-iOS. כל הגישה ל-Firebase עוברת דרך ה-Web SDK (`firebase` v13) שרץ בתוך ה-WebView של Capacitor. זה טוב להגירה: מחליפים בקוד ה-TypeScript פעם אחת וזה עובד בכל הפלטפורמות.
- **נקודת הריכוז:** כמעט כל הגישה למסד עוברת דרך 9 קבצים בצד הלקוח + `functions/`. אין שכבת Repository/DAO, כלומר הקריאות ל-`doc()/setDoc()` מפוזרות בתוך קומפוננטות ו-Contexts.
- **הסיכון הגדול ביותר:** כל התנועות של משתמש שמורות במסמך אחד `users/{uid}/data/finances` (מערך `transactions` עד 10,000 פריטים), שנכתב כולו מחדש בכל שינוי. זה גם בעיית ה-1MB וגם הדבר שהכי משתלם לתקן במעבר ל-Postgres.

---

## 2. טבלת סיכום לפי שירות

| שירות | איפה בקוד | מה עושה | קושי החלפה |
|---|---|---|---|
| Auth | `src/context/AuthContext.tsx`, `src/lib/firebase.ts`, Cloudflare Worker, כל ה-Functions | אימייל+סיסמה, Google, Apple, אימות טלפון ב-SMS, איפוס סיסמה, אימות מייל, מחיקת חשבון | **קשה** |
| Firestore | 9 קבצי לקוח + `functions/` | כל הנתונים | **קשה** (בגלל המודל המונוליטי וה-realtime) |
| Cloud Functions | `functions/index.js` + 3 מודולים | AI, סליקה (Tranzila), חידוש מנויים יומי, קליטת Apple Pay/SMS | **בינוני** (Node רגיל, קל להעביר ל-Edge Functions / שרת Node) |
| Storage | `src/components/TravelDocumentPouchModal.tsx` | העלאת מסמכי טיסה/נסיעה | **קל** |
| Hosting | `firebase.json` | אתר ה-Web/PC + rewrite של `/api/apple-pay` לפונקציה | **בינוני** (ה-URL צרוב באפליקציית Android ובקיצורי iOS של משתמשים) |
| Firebase AI Logic | `src/lib/aiAdvisorService.ts`, `src/lib/aiDocumentClient.ts` | Fallback ל-Gemini מהלקוח | **קל** (ממילא מתוכנן מעבר ל-Claude API) |

---

## 3. אתחול ותצורה לפי פלטפורמה

### 3.1 Web / PC (Next.js static export)
- `src/lib/firebase.ts` – הנקודה היחידה שמאתחלת את Firebase. מייצא `app, auth, db, functions, storage` ועוד `pauseFirestoreNetwork / resumeFirestoreNetwork`.
  - Firestore עם `persistentLocalCache` + `persistentMultipleTabManager` (מטמון IndexedDB אופליין, ריבוי טאבים).
  - `authDomain` נבחר דינמית: `cal2save.web.app` או `cal2save.firebaseapp.com`.
  - Functions באזור `europe-west1`. Storage bucket: `cal2save.firebasestorage.app`.
  - ה-Web config (כולל apiKey ציבורי) כתוב ישירות בקוד, לא ב-env.
- `package.json`: `firebase ^13.0.0` (תלות Firebase היחידה בלקוח).
- `public/sw.js` – Service Worker שמדלג במפורש על בקשות ל-`firestore.googleapis.com`, `googleapis.com` ו-`/__/` (handlers של Firebase Auth). צריך לעדכן ברשימת הדילוג את הדומיין החדש (למשל `*.supabase.co`).
- `next.config.ts`: `output: 'export'` – אין שרת Next, לכן כל לוגיקת שרת חייבת לשבת ב-Functions או בשירות אחר.

### 3.2 Android (Capacitor 6)
- `android/build.gradle`: `com.google.gms:google-services:4.4.4` ב-classpath.
- `android/app/build.gradle`: מפעיל את הפלאגין רק אם `google-services.json` קיים. **הקובץ לא קיים**, כלומר בפועל לא מופעל (הלוג אומר "Push Notifications won't work").
- אין תלויות `firebase-*` ב-Gradle ואין פלאגין Capacitor של Firebase (`capacitor.plugins.json` מכיל רק app, haptics, keyboard, status-bar).
- **תלות עקיפה חשובה:** `NotificationBridgePlugin.kt` (`DEFAULT_CLOUD_ENDPOINT = "https://cal2save.web.app/api/apple-pay"`) ו-`FinanceNotificationListener.kt` שולחים תנועות שזוהו מהתראות בנק/ארנק ישירות ל-URL הזה עם sync token. זה Hosting rewrite → Function `logApplePayExpense`.

### 3.3 iOS (Capacitor 6)
- `ios/App/Podfile`: רק pods של Capacitor. אין `Firebase` pods, אין `GoogleService-Info.plist`, `AppDelegate.swift` לא מאתחל Firebase.
- **תלות עקיפה:** קיצורי דרך (iOS Shortcuts) של משתמשים שולחים ל-`https://cal2save.web.app/api/apple-pay` או `/api/wallet-ingest` (`Cal2Save_downloaded.shortcut`, `scripts/build-shortcut.js`). ה-URL שמור במכשירים של המשתמשים ולא ניתן לעדכן אותו מרחוק.

### 3.4 Backend / CI
- `firebase.json`: functions (source `functions`), firestore rules (`firestore.rules`), hosting (`public: out`, rewrites, headers אבטחה).
  - **אין** `firestore.indexes.json` ו**אין** `storage.rules` בפרויקט (ראו סעיף 9).
- `functions/package.json`: `firebase-admin ^13.0.0`, `firebase-functions ^6.0.0`, Node 22.
- `functions/.env`: משתנה אחד (`GEMINI_API_KEY`). משתני Tranzila נקראים מ-`process.env` (`TRANZILA_SUPPLIER`, `TRANZILA_PASSWORD`, `TRANZILA_WEBHOOK_SECRET`, `TRANZILA_IS_LIVE`, `TRANZILA_USE_MOCK`, `ALLOW_SANDBOX_PAYMENTS`) **[הסקה: מוגדרים ב-Secrets/סביבת ה-Functions בענן, לא בקובץ]**.
- `codemagic.yaml` (גם בשורש וגם ב-`cal2save-app/`): בונה iOS ו-Android. אין בו צעד של Firebase (לא מוריד `google-services.json` / `GoogleService-Info.plist`).
- `cloudflare-ai-proxy/` (`wrangler.toml`, `worker.js`): Worker נפרד שתלוי ב-Firebase Auth (ראו 5.3).

---

## 4. Firebase Auth – פירוט

כל הלוגיקה ב-`src/context/AuthContext.tsx` (קובץ של ~1,400 שורות).

| פעולה | API של Firebase | שורות בערך |
|---|---|---|
| מעקב אחרי מצב התחברות | `onAuthStateChanged`, `fbUser.reload()` | 339–441 |
| הרשמה באימייל | `createUserWithEmailAndPassword`, `updateProfile`, `sendEmailVerification` | 535–555 |
| התחברות באימייל **או שם משתמש** | `signInWithEmailAndPassword` (שם משתמש מתורגם לאימייל דרך `usernames/{username}`) | 519, 667, 687 |
| איפוס סיסמה | `sendPasswordResetEmail` | 782–804 |
| Google / Apple | `GoogleAuthProvider`, `OAuthProvider('apple.com')`, `signInWithPopup` → fallback ל-`signInWithRedirect` + `getRedirectResult` | 318, 831–907 |
| אימות טלפון | `RecaptchaVerifier` + `linkWithPhoneNumber` (מקשר טלפון לחשבון קיים) | 964–973 |
| אימות מייל מחדש | `sendEmailVerification`, `reload` | 1243–1293 |
| מחיקת חשבון | `EmailAuthProvider` + `reauthenticateWithCredential`, `deleteUser` | 1320–1361 |
| התנתקות | `signOut` | 1117 |
| ID Token לשירותים חיצוניים | `currentUser.getIdToken()` | `aiAdvisorService.ts:631`, `aiDocumentClient.ts:200` |

הערות:
- `authProvider` במסמך המשתמש יכול להיות `'firebase'` או `'cloud_profile'`. יש מנגנון פרופילים שמורים ב-localStorage (`c2s_registered_cloud_profiles`, `c2s_username_map`) **[הסקה: מצב legacy / מצב "פרופיל מקומי" שצריך להחליט אם להעביר]**.
- מי שמאמת טוקנים של Firebase בצד שרת: כל ה-`onCall` (דרך `request.auth`), וה-Cloudflare Worker (קורא ל-`identitytoolkit.googleapis.com/v1/accounts:lookup`).
- **[הסקה]** Popup/Redirect של Google/Apple בתוך WebView של Capacitor בדרך כלל לא עובד טוב; כדאי לבדוק אם בפועל זה עובד היום בנייד, כי במעבר ל-Supabase זה המקום לעבור ל-Sign in with Apple/Google נייטיבי.

**למה קשה:** סיסמאות של משתמשים קיימים. Firebase משתמש ב-scrypt מותאם; ניתן לייצא עם `firebase auth:export` כולל hash ופרמטרים, ו-Supabase (GoTrue) לא תומך ישירות ב-scrypt של Firebase **[הסקה, לבדוק מול תיעוד עדכני]**. האפשרויות: (א) הגירה "עצלה" – בהתחברות הראשונה מאמתים מול Firebase ויוצרים משתמש ב-Supabase; (ב) לבקש איפוס סיסמה מכולם. בנוסף ה-UID ישתנה, וה-UID הוא מפתח בכל המסד (ראו סעיף 9).

---

## 5. Cloud Functions – פירוט

קובץ: `functions/index.js` (1,218 שורות) + `subscriptionService.js`, `tranzilaGateway.js`, `merchantCategorizer.js`. כולן ב-`europe-west1`.

| פונקציה | סוג | מה עושה | Firestore | שירות חיצוני |
|---|---|---|---|---|
| `analyzeFinancialDocument` | `onCall` (auth חובה) | סריקת קבלה/דף בנק בתמונה ל-Gemini Vision, לא שומר את התמונה | – | Gemini (`generativelanguage.googleapis.com`) |
| `chatWithFinancialAdvisor` | `onCall` (auth חובה) | צ'אט היועץ, מקבל `systemPrompt`, `userMessage`, `history` מהלקוח | – | Gemini |
| `createCheckoutSession` | `onCall` (auth חובה) | יוצר קוד סשן תשלום | כותב `checkout_sessions` | – |
| `exchangeCheckoutCode` | `onCall` | ממיר קוד סשן לפרטי iframe של Tranzila (כולל `notifyUrl` שמצביע ל-`cloudfunctions.net/tranzilaWebhook`) | קורא `checkout_sessions` | Tranzila |
| `processWebSubscription` | `onCall` | תשלום **סימולציה** בלבד; חסום בייצור | `checkout_sessions`, `subscriptions`, `subscription_orders`, `users` | – |
| `tranzilaWebhook` | `onRequest` | אימות חתימה/סוד של Tranzila והפעלת מנוי, עם idempotency | `users`, `subscription_events`, transaction | Tranzila |
| `cancelSubscription` | `onCall` | ביטול חידוש אוטומטי | `subscriptions`, `users` | – |
| `getSubscriptionStatus` | `onCall` | סטטוס מנוי | `subscriptions` | – |
| `scheduledSubscriptionRenewal` | `onSchedule` (כל יום 03:00 שעון ישראל) | חיוב טוקן חוזר ב-Tranzila עד 50 מנויים בריצה | שאילתה על `subscriptions` (3 תנאים) | Tranzila (`secure5.tranzila.com`) |
| `logApplePayExpense` | `onRequest` (דרך Hosting `/api/apple-pay`, `/api/wallet-ingest`) | קליטת תנועה מ-Shortcut/Android עם sync token, סיווג בית עסק, מניעת כפילויות | קורא `api_tokens`, **transaction על `users/{uid}/data/finances`** | – |

נקודות להגירה:
- הקוד הוא Node רגיל עם `firebase-admin`. ההחלפה היא בעיקר `db.collection(...)` → SQL ו-`request.auth` → אימות JWT של הספק החדש.
- `onCall` הוא פרוטוקול של Firebase (הלקוח קורא דרך `httpsCallable`). במעבר צריך להחליף גם את הלקוח (`subscriptionService.ts`, `aiAdvisorService.ts`, `aiDocumentClient.ts`) ל-`fetch` רגיל.
- `onSchedule` תלוי ב-Cloud Scheduler. ב-Supabase: `pg_cron` + Edge Function, או cron חיצוני.
- `logApplePayExpense` עושה read-modify-write של **כל** מערך התנועות בתוך transaction – זה המקום שהכי יושפע מה-1MB ומהביצועים (ראו סעיף 8).
- **[הסקה]** השאילתה ב-`scheduledSubscriptionRenewal` (שני `==` ועוד `<=`) דורשת אינדקס מורכב ב-Firestore. אין `firestore.indexes.json` בפרויקט, כך שהאינדקס נוצר ידנית בקונסולה או שהשאילתה נכשלת. כדאי לבדוק בלוגים.

### 5.1 קבצי עזר ב-functions
- `subscriptionService.js` – `FieldValue` מ-`firebase-admin/firestore`, transactions על `subscription_orders` + `subscriptions` + `users`.
- `tranzilaGateway.js` – לא תלוי ב-Firebase (רק `process.env` וזיהוי סביבת ענן לפי `K_SERVICE`/`FUNCTION_TARGET`/`FIREBASE_CONFIG`). **שימו לב:** זיהוי "האם אנחנו בייצור" נשען על משתני סביבה של Google Cloud. בפלטפורמה אחרת צריך להגדיר זאת מחדש, אחרת ייתכן מצב mock בייצור.
- `merchantCategorizer.js` – לוגיקה טהורה, ללא Firebase.
- `test_subscription_flow.js` – סקריפט בדיקה.

---

## 6. Firestore – collections ומבנה מסמכים

מקור: `firestore.rules` (כולל תיעוד מודל נתונים בראש הקובץ) + הקוד.

### 6.1 נתוני משתמש

| נתיב | מי כותב | שדות עיקריים | נקרא/נכתב ב- |
|---|---|---|---|
| `users/{uid}` | לקוח (+ שרת לשדות מנוי) | `uid, email, username, displayName, photoURL, recoveryEmail, emailVerified, phone, phoneVerified, authProvider, role, isAdvisor, advisorFirm, advisorCode, advisorPhone, syncToken, advisorLink{...}, createdAt, lastLoginAt, updatedAt` + שרת בלבד: `subscriptionStatus, subscriptionValidUntil, subscriptionSource, subscriptionAutoRenew` | `AuthContext.tsx`, `TransactionContext.tsx`, `advisorClientsService.ts`, `subscriptionService.js`, `tranzilaWebhook` |
| `users/{uid}/data/finances` | לקוח + `logApplePayExpense` | `transactions[]` (≤10,000), `shifts[]` (≤5,000), `goals[]`, `trips[]`, `sharedBudgets[]`, `customCategories[]`, `paymentCards[]`, `deletedTransactionIds[]`, `userId, updatedAt` | `TransactionContext.tsx` (`onSnapshot` + `setDoc merge`), `functions/index.js` |
| `users/{uid}/data/mortgage` | לקוח | `loanTitle, lender, totalRemainingBalance, monthlyPayment, yearsLeft, paymentsLeft, weightedInterestRate, nextPaymentDate, paymentDay, loanOriginalAmount, tracks[], insights, isDemo` | `src/app/loans/page.tsx` |
| `users/{uid}/data/portfolio` | לקוח | `snapshots[], deposits[], positions[]` | `src/app/net-worth/page.tsx` |
| `users/{uid}/data/wishlist` | לקוח | `items[], hourlyWage` | `src/app/wishlist/page.tsx` |
| `users/{uid}/data/customerProfile` | לקוח | `version, ageRange, familyStatus, childrenCount, region, occupation, occupationField, housing, incomeRange, mainGoal, consentInsights, consentAt, completedAt, dismissedAt, snoozedUntil` (enums קבועים בחוקים) | `src/lib/customerProfile.ts` |

> הערה: בתיעוד שבראש `firestore.rules` כתוב שמותרים 4 מסמכים תחת `data`, אבל החוקים עצמם כבר מתירים גם `customerProfile` (5).

### 6.2 collections משותפים

| נתיב | מטרה | מי כותב | איפה בקוד |
|---|---|---|---|
| `usernames/{username}` | מיפוי שם משתמש → uid/email להתחברות ובדיקת זמינות. **קריאה בלי התחברות** (get בלבד) | לקוח | `AuthContext.tsx` |
| `api_tokens/{token}` | sync token לקליטת Apple Pay/SMS/Android. ה-ID של המסמך הוא הטוקן עצמו | לקוח (יצירה/ביטול), שרת קורא | `TransactionContext.tsx` 785, 1309–1312; `logApplePayExpense` |
| `apple_pay_inbox/{eventId}` | תור staging לקליטה ישירה מ-Shortcut דרך Firestore REST (כתיבה **בלי התחברות**, רק עם טוקן פעיל) | Shortcut (REST), לקוח מוחק | `TransactionContext.tsx` 1146–1245 (`onSnapshot` עם `where('token','==',...)`) |
| `advisors/{advisorCode}` | ספריית יועצים + תבנית Excel (כולל `templateBase64` עד 500KB) | יועץ | `AuthContext.tsx` 197–213, `advisorExcelService.ts` 320, `advisorClientsService.ts` 267 |
| `advisor_links/{advisorUid}_{clientUid}` | קשר לקוח–יועץ, snapshot של מדדים חודשיים, `recentTransactions` (≤50), הערות יועץ | לקוח (רוב השדות), יועץ (`advisorNotes, active, unlinkedAt`) | `advisorClientsService.ts` (כולל `getDocs` עם `where`) |

### 6.3 collections של השרת בלבד (Admin SDK)

| נתיב | לקוח יכול | מטרה |
|---|---|---|
| `subscriptions/{uid}` | get בלבד (+ `onSnapshot` ב-`SubscriptionContext.tsx`) | מצב מנוי, `cardToken` של Tranzila, `currentPeriodEnd`, `autoRenew`, ניסיונות כושלים |
| `subscription_orders/{orderId}` | get לבעלים | היסטוריית הזמנות |
| `checkout_sessions/{sessionId}` | כלום | סשן תשלום חד-פעמי |
| `subscription_events/{eventId}` | כלום | idempotency של webhooks |

### 6.4 שימוש ב-realtime ובאופליין
- `onSnapshot` ב-3 מקומות: `finances` (סנכרון חי בין מכשירים), `subscriptions/{uid}`, `apple_pay_inbox` (שאילתה).
- מטמון IndexedDB אופליין (`persistentLocalCache`) + `disableNetwork/enableNetwork` ב-`useAutoTransactions.ts` 396–409.
- בנוסף יש שכבת localStorage רחבה (`TransactionContext.tsx` ~30 שימושים, `AuthContext.tsx` ~32) שמשמשת כמטמון מקומי ראשי. **[הסקה]** בפועל האפליקציה היא "local-first" עם Firestore כגיבוי וסנכרון, וזה חשוב לתכנון: Supabase לא נותן מטמון אופליין מובנה כמו Firestore.

---

## 7. חוקי אבטחה (`firestore.rules`) – מה צריך לשחזר

החוקים מוקפדים וחייבים להיות מתורגמים ל-Row Level Security (RLS) ב-Postgres + constraints:

1. **Default deny** על כל נתיב לא ממופה.
2. **בעלות:** `request.auth.uid == userId` → ב-Postgres: `auth.uid() = user_id`.
3. **רשימות שדות סגורות (`hasOnly`)** בכל מסמך → בטבלאות זה מתקבל "בחינם" מהסכמה; ה-enums (גיל, אזור, תעסוקה...) → `CHECK` או `enum` types.
4. **שדות שרת שאסור ללקוח לגעת בהם** (`subscriptionStatus` וכו', ורשימת `forbiddenClientEntitlementFields`) → להוציא לטבלה נפרדת שרק service role כותב אליה, או trigger שחוסם.
5. **שדות immutable** (`uid`, `createdAt`, `advisorUid`, `clientUid`) → trigger `BEFORE UPDATE`.
6. **מניעת enumeration:** `allow list: if false` על `usernames`, `api_tokens`, `advisors` → ב-Postgres להחשיף פונקציית RPC לבדיקת זמינות במקום SELECT פתוח.
7. **הפרדת תפקידים ב-`advisor_links`:** לקוח מעדכן מדדים, יועץ רק הערות → policies נפרדות לפי `auth.uid()` + trigger שבודק אילו עמודות השתנו (RLS לבדו לא מגביל עמודות בעדכון).
8. **בדיקה צולבת:** `apple_pay_inbox` create מותר רק אם `api_tokens/{token}.active == true`; `advisor_links` create רק אם `advisors/{code}.advisorUid` תואם או אחד מ-4 קודי preset (`DEFAULT, PAAMONIM, MESILA, COACH`) → פונקציות `SECURITY DEFINER`.
9. **גבולות גודל** (אורכי מחרוזות, גדלי מערכים, טווחי מספרים) → `CHECK` constraints.

**[הסקה]** סעיף 7 ו-8 הם החלק שהכי קל לפספס בהגירה ולפתוח חור אבטחה. מומלץ לכתוב בדיקות אוטומטיות ל-policies לפני העברת משתמשים.

---

## 8. בעיית ה-1MB ומסמך `finances` המונוליטי

- מגבלת Firestore: מסמך עד 1MiB. כל התנועות, המשמרות, היעדים, הנסיעות והכרטיסים של משתמש יושבים במסמך אחד.
- החוקים מתירים 10,000 תנועות + 5,000 משמרות. **[הסקה]** תנועה ממוצעת עם merchant, קטגוריה, תאריכים, אמצעי תשלום, eventId ושדות auto שוקלת כנראה 300–600 בתים, כלומר משתמש פעיל יכול להגיע ל-1MB הרבה לפני 10,000 תנועות. כשזה קורה, **כל** כתיבה נכשלת (גם של הלקוח וגם של `logApplePayExpense`), ולא רק התנועה החדשה.
- הקוד כבר מכיר בבעיה: `sanitizeTripsForCloud` (`TransactionContext.tsx` 428–441) מוחק `dataUrl` של מסמכי נסיעה מעל 20KB לפני השמירה ומסמן `isStoredLocally`, כלומר המסמכים האלה **לא מגובים בענן**.
- כל שמירה כותבת את כל המערך מחדש (`setDoc` עם `merge` על כל ה-payload) → יותר תעבורה, יותר סיכוי להתנגשויות בין מכשירים (last-write-wins על כל המערך), ו-`deletedTransactionIds` (≤500) הוא טלאי לסנכרון מחיקות.
- `logApplePayExpense` עושה transaction שקורא וכותב את כל המסמך בכל תנועה נכנסת; עם מסמך גדול זה איטי ועלול להתנגש עם כתיבה מהלקוח באותו רגע.
- גם `advisors.templateBase64` (עד 500KB) מתקרב למגבלה.

**במעבר ל-Postgres:** לפרק לטבלאות `transactions`, `shifts`, `goals`, `trips`, `trip_documents` (קובץ ב-Storage), `payment_cards`, `custom_categories`, `shared_budgets`, כל שורה עם `user_id`. מחיקה רכה (`deleted_at`) במקום `deletedTransactionIds`. idempotency של קליטה עם `UNIQUE(user_id, event_id)` במקום חיפוש במערך. זה גם מה שיאפשר שאילתות אגרגטיביות ל-RAG ותובנות אנונימיות.

---

## 9. ממצאים נוספים שכדאי לדעת לפני ההגירה

1. **אין `storage.rules` בפרויקט** ו-`firebase.json` לא מגדיר storage. **[הסקה]** החוקים של Storage מוגדרים רק בקונסולה (או שנשארו ברירת מחדל). כדאי לבדוק בקונסולה שהם מגבילים ל-`users/{uid}/...` של הבעלים, כי אלה מסמכי נסיעה (דרכונים וכו').
2. **אין `firestore.indexes.json`** – אינדקסים מורכבים (אם יש) קיימים רק בקונסולה.
3. **מחיקת חשבון לא מלאה** (`AuthContext.tsx` 1330–1361): נמחקים `finances`, `customerProfile`, `users/{uid}`, `usernames/{username}` ומשתמש ה-Auth. **לא** נמחקים `mortgage`, `portfolio`, `wishlist`, `api_tokens`, `advisor_links`, `subscriptions`, ולא הקבצים ב-Storage. רלוונטי לפרטיות ולהגירה (יהיו נתונים יתומים לייבא או לסנן).
4. **URL ציבורי צרוב:** `https://cal2save.web.app/api/apple-pay` נמצא באפליקציית Android ובקיצורי iOS שמותקנים אצל משתמשים. צריך להשאיר את הדומיין הזה עובד (redirect או proxy) לתקופה ארוכה גם אחרי המעבר.
5. **`apple_pay_inbox` נכתב דרך Firestore REST API ישירות** מה-Shortcut (התמיכה ב-`body.fields.*.stringValue` ב-`logApplePayExpense` מרמזת על אותו פורמט). **[הסקה]** קיצורים ישנים שכותבים ישירות ל-Firestore ישברו ברגע שהמסד ייסגר; צריך לוודא שכל הקיצורים עברו ל-endpoint של ה-Function.
6. **Cloudflare Worker תלוי ב-Firebase Auth** – מאמת ID token דרך `identitytoolkit.googleapis.com` עם ה-Web API key. במעבר ל-Supabase צריך לאמת JWT של Supabase (JWKS) במקום.
7. **`users/{uid}.syncToken` נשמר גם במסמך המשתמש** וגם כ-ID של `api_tokens`. במעבר: לשמור hash של הטוקן ולא את הטוקן עצמו.
8. **`subscriptions.cardToken`** (טוקן Tranzila) שמור ב-Firestore. בהעברה – להתייחס כסוד, להצפין בעמודה או להשאיר רק בצד שרת.
9. ה-Google Sheets sync (`googleSheetsSyncService.ts`, Apps Script) ו-`scraper-service/` **לא** תלויים ב-Firebase.

---

## 10. סדר הגירה מוצע

העיקרון: קודם להוסיף שכבת גישה אחת, אחר כך להחליף מאחוריה שירות אחד בכל פעם, בלי "big bang".

| שלב | מה | קושי | למה בסדר הזה |
|---|---|---|---|
| 0 | **שכבת Data Access**: להוציא את כל הקריאות ל-`doc/setDoc/onSnapshot/httpsCallable` מהקומפוננטות לקבצי repository (`financesRepo`, `profileRepo`, `advisorRepo`, `subscriptionRepo`...) בלי לשנות התנהגות | בינוני | אחרי זה ההחלפה נוגעת ב-~6 קבצים במקום ב-15+, ואפשר להריץ שני backends במקביל |
| 1 | **AI**: להסיר את `firebase/ai` ולהעביר את היועץ לשרת עם Claude API (כבר מתוכנן) | קל | עצמאי, לא נוגע בנתונים |
| 2 | **Storage**: מסמכי נסיעה ל-Supabase Storage עם policy לפי `user_id` | קל | קוד בקובץ אחד |
| 3 | **Postgres – סכמה + RLS + דאטה**: לתכנן טבלאות מנורמלות (סעיף 8), לתרגם את החוקים (סעיף 7), סקריפט ייבוא מ-Firestore (Admin SDK → פיצול מערכים לשורות) | **קשה** | הלב של ההגירה |
| 4 | **Functions**: להעביר את 10 הפונקציות ל-Edge Functions / שרת Node, `onSchedule` ל-`pg_cron`, `logApplePayExpense` ל-`INSERT ... ON CONFLICT` | בינוני | אחרי שיש סכמה |
| 5 | **Auth**: מעבר ל-Supabase Auth עם הגירה עצלה, טבלת מיפוי `firebase_uid → new_uid`, Google/Apple/SMS מחדש | **קשה** | אחרון בין הליבה, כי הוא משנה את ה-UID שכל השאר תלוי בו. **[הסקה]** אפשרות ביניים: Supabase תומך ב-Firebase Auth כ-third-party auth provider, כך שאפשר להשאיר את Firebase Auth בהתחלה ולהעביר רק את המסד – לבדוק מול התיעוד העדכני |
| 6 | **Hosting**: להעביר את האתר (Vercel/Cloudflare Pages/Netlify), להשאיר `cal2save.web.app/api/apple-pay` כ-proxy | בינוני | חייב לבוא אחרי ש-endpoint הקליטה החדש עובד |
| 7 | **ניקוי**: להסיר את חבילת `firebase` ו-`google-services` מ-Gradle, לעדכן `sw.js`, לכבות את הפרויקט | קל | אחרי תקופת ריצה מקבילה |

---

## 11. סיכונים עיקריים

1. **אובדן/שכפול תנועות** בזמן המעבר, בגלל סנכרון last-write-wins של מערך שלם + קליטה אוטומטית ברקע. צריך חלון של dual-write או הקפאת כתיבה קצרה, ובדיקת ספירות לפני/אחרי לכל משתמש.
2. **סיסמאות ו-UID** – ראו סעיף 4. משתמשים שלא יתחברו בתקופת ההגירה העצלה יצטרכו איפוס סיסמה.
3. **חורי אבטחה בתרגום החוקים** – במיוחד הפרדת תפקידים ביועץ, קריאה ללא התחברות ל-`usernames`, וכתיבה ללא התחברות ל-`apple_pay_inbox`.
4. **אופליין** – Firestore נותן מטמון אופליין ו-realtime מובנים; ב-Supabase אין מטמון אופליין מובנה. האפליקציה כבר נשענת על localStorage, אבל צריך לוודא שהתור של כתיבות אופליין עובד.
5. **URLs צרובים** במכשירי משתמשים (Shortcuts, Android).
6. **מנויים בתשלום** – חידוש יומי ו-webhook של Tranzila לא יכולים להיפסק. ה-`notifyUrl` של Tranzila מצביע ל-`cloudfunctions.net` ויש לעדכן אותו גם בצד Tranzila. להעביר את המנויים כשהחידוש היומי מושבת בצד אחד ומופעל בצד השני באותו יום.
7. **זיהוי סביבת ייצור ב-`tranzilaGateway.js`** תלוי במשתני Google Cloud; בפלטפורמה חדשה ייתכן שהקוד יחשוב שהוא לא בייצור ויאפשר mock.
8. **נתונים יתומים** ממחיקות חשבון חלקיות (סעיף 9.3) – להחליט אם לייבא או לנקות.
