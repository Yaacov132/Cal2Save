# CalToSave – דוח Audit לפני שדרוג ארכיטקטוני

> **תאריך:** 25.11.2026 · **היקף:** קריאת קוד בלבד בתיקייה `Cal2Save` (כולל `cal2save-app/`, `scraper-service/`).
> **לא בוצע:** שום שינוי בקוד, במסד הנתונים, בהגדרות או בתלויות. לא נגעתי בנתוני לקוחות ולא הרצתי שום דבר מול Firebase.
> **פרטיות:** לא הועתקו לדוח מפתחות, סודות, טוקנים או נתוני לקוחות. כל דוגמת נתונים בדוח היא סינתטית.
> מסמכי בסיס שנבדקו מחדש מול הקוד: `ARCHITECTURE.md`, `FIREBASE_DEPENDENCIES.md`. הדוח הזה לא חוזר על כל הפירוט שלהם, אלא מאמת, משלים ומסכם.

### מקרא
| סימון | משמעות |
|---|---|
| ✅ **מאומת** | ראיתי את זה בקוד, עם הפניה לקובץ (ושורה כשרלוונטי) |
| 🔶 **השערה** | מסקנה סבירה מהקוד, אבל לא ראיתי אותה ישירות, או שהיא תלויה בהגדרות קונסולה שאין לי גישה אליהן |
| 💲 **הנחת עלות** | מספר שתלוי במחירון ספק. יש לאמת מול המחירון העדכני לפני החלטה |

שורות הקוד מתייחסות למצב התיקייה ב-25.11.2026 (כולל 42 קבצים ששונו ועוד לא נשמרו ב-git).

---

## 0. תקציר מנהלים

**השורה התחתונה:** המעבר ל-PostgreSQL מוצדק, בעיקר בגלל מודל הנתונים (כל התנועות של משתמש במסמך Firestore אחד) והצורך בשאילתות, תובנות ו-RAG ליועץ. אבל **לפני המעבר יש לסגור כמה פערי אבטחה והמשכיות עסקית**, שחלקם יחמירו אם יעבירו את הקוד כמו שהוא.

**5 הממצאים החשובים ביותר:**
1. **אין גיבוי לקוד.** ריפו git מקומי בלבד, בלי remote, ו-42 קבצים ששונו ולא נשמרו. אם המחשב הזה נופל, הקוד אבד. (✅ `git remote -v` ריק, `git status`)
2. **ה-AI פתוח לשימוש לרעה ולעלויות לא מבוקרות.** ה-Worker וה-Function מקבלים `systemPrompt` מהלקוח, אין הגבלת קצב, אין בדיקת מנוי, וכל משתמש רשום (הרשמה חינמית) יכול להשתמש בהם כ-Gemini כללי על חשבון החברה. (✅ `worker.js:229-309`, `functions/index.js:282-390`)
3. **מחיקת חשבון חלקית.** נשארים משכנתא, תיק השקעות, wishlist, sync tokens פעילים, קישורי יועץ (היועץ ממשיך לראות snapshot ו-50 תנועות אחרונות), מנוי, וקבצי מסמכי נסיעה ב-Storage. (✅ `AuthContext.tsx:1305-1365`)
4. **מנגנון "האם אנחנו בייצור" של הסליקה נכשל פתוח מחוץ ל-Google Cloud.** אם מעבירים את `tranzilaGateway.js` כמו שהוא ל-Supabase Edge / שרת אחר, ה-Webhook עלול לקבל תשלומים בלי אימות חתימה ומצב "תשלום סימולציה" עלול להיפתח. (✅ `tranzilaGateway.js:19-31, 139-142`)
5. **מגבלת 1MB ו-last-write-wins.** כל התנועות, המשמרות, הטיולים והכרטיסים במערכים בתוך `users/{uid}/data/finances`, שנכתב כולו בכל שינוי. (✅ `TransactionContext.tsx`, `functions/index.js` `logApplePayExpense`)

**המלצה:** Supabase (Postgres מנוהל) **עם השארת Firebase Auth בשלב הראשון** (Supabase תומך ב-Firebase Auth כספק זהות צד שלישי 🔶 לאמת בתיעוד העדכני), מעבר הדרגתי עם dual-write ו-feature flag לפי קבוצות משתמשים, וחלופה רצינית לשקול: **Firebase Data Connect (Postgres ב-Cloud SQL)** אם רוצים להישאר באקו-סיסטם של Google. פירוט בסעיפים 7–9.

---

## 1. מצב קיים – מיפוי ארכיטקטורה

### 1.1 מבנה וטכנולוגיות (✅)
| שכבה | טכנולוגיה | קובץ מקור |
|---|---|---|
| Frontend | Next.js 16.3.6 (static export, `output: 'export'`), React 19.2.8, TypeScript, Tailwind 4 | `cal2save-app/package.json`, `next.config.ts` |
| מובייל | Capacitor 6 (Android + iOS) עוטף את אותו build סטטי | `capacitor.config.ts`, `android/`, `ios/` |
| קוד נייטיב | Kotlin לקליטת התראות בנק/ארנק באנדרואיד | `android/app/src/main/java/com/cal2save/app/*.kt` (3 קבצים, 1,450 שורות) |
| Backend | Firebase: Auth, Firestore, Cloud Functions v2 (Node 22, `europe-west1`), Storage, Hosting, AI Logic | `src/lib/firebase.ts`, `firebase.json`, `functions/` |
| AI | Google Gemini דרך Cloudflare Worker, Cloud Function, ו-Firebase AI Logic מהלקוח | `cloudflare-ai-proxy/worker.js`, `src/lib/aiAdvisorService.ts`, `src/lib/aiDocumentClient.ts` |
| סליקה | Tranzila (ישראלי), חידוש יומי ב-Scheduler | `functions/tranzilaGateway.js`, `functions/subscriptionService.js` |
| CI | Codemagic (iOS → TestFlight, Android APK/AAB) | `codemagic.yaml` (שני עותקים) |
| שירות נפרד | `scraper-service` (Express + Puppeteer + israeli-bank-scrapers) | `scraper-service/server.js` – **לא מחובר לאפליקציה** |

אין שרת Next בייצור. כל הלוגיקה העסקית רצה בלקוח, והשרת הוא Firebase + Worker.

### 1.2 שירותי Firebase בשימוש (✅)
| שירות | בשימוש | איפה |
|---|---|---|
| Auth (אימייל/סיסמה, Google, Apple, קישור טלפון ב-SMS) | כן | `AuthContext.tsx` |
| Firestore (עם cache אופליין ב-IndexedDB) | כן | 9 קבצי לקוח + `functions/` |
| Cloud Functions v2 (10 פונקציות, כולל `onSchedule`) | כן | `functions/index.js` |
| Storage | כן, רק למסמכי נסיעה | `TravelDocumentPouchModal.tsx:182-184` |
| Hosting (+ rewrite של `/api/apple-pay`, `/api/wallet-ingest`) | כן | `firebase.json` |
| Firebase AI Logic (`firebase/ai`) | כן, כגיבוי שלישי | `aiAdvisorService.ts:683-717` |
| Analytics, Crashlytics, FCM, Remote Config, **App Check**, Performance | **לא** | חיפוש ב-`src` ו-`functions` |

### 1.3 API, Backend ואינטגרציות חיצוניות (✅)
| Endpoint | סוג | אימות | תפקיד |
|---|---|---|---|
| `analyzeFinancialDocument` | Function onCall | Firebase Auth | פענוח מסמך ב-Gemini |
| `chatWithFinancialAdvisor` | Function onCall | Firebase Auth | צ'אט יועץ |
| `createCheckoutSession`, `exchangeCheckoutCode`, `processWebSubscription`, `cancelSubscription`, `getSubscriptionStatus` | onCall | Firebase Auth (חלקית) | מנויים |
| `tranzilaWebhook` | onRequest (GET/POST) | סוד משותף או HMAC | אישור תשלום |
| `scheduledSubscriptionRenewal` | onSchedule 03:00 IL | – | חיוב חוזר |
| `logApplePayExpense` (`/api/apple-pay`, `/api/wallet-ingest`) | onRequest | sync token | קליטת תנועה אוטומטית |
| Cloudflare Worker `cal2save-ai-proxy` | HTTP | Firebase ID token (דרך `accounts:lookup`) | צ'אט + סריקה |

**אינטגרציות חיצוניות:** Gemini (`generativelanguage.googleapis.com`), Tranzila (`secure5.tranzila.com`), Yahoo Finance דרך פרוקסי CORS ציבוריים (`stockApi.ts`), Google Sheets דרך Apps Script של המשתמש, tesseract.js שנטען בזמן ריצה מ-`cdn.jsdelivr.net` (✅ `ReceiptScannerModal.tsx:374`, `BankStatementScannerModal.tsx:649, 2223`).

### 1.4 התחברות, חשבונות משותפים והרשאות יועצים
- **התחברות (✅):** אימייל+סיסמה, התחברות עם **שם משתמש** (מתורגם לאימייל דרך `usernames/{username}`), Google, Apple (Popup → Redirect), קישור טלפון עם reCAPTCHA. `AuthContext.tsx`.
- **חשבונות משותפים (✅ / 🔶):** **אין מודל של משק בית או חשבון משותף** במובן של כמה משתמשים על אותם נתונים. השדה `sharedBudgets` במסמך `finances` הוא בפועל רשימת תקרות תקציב של המשתמש עצמו (`aiAdvisorService.ts:184`, `isValidUserDataDoc`), לא שיתוף בין משתמשים. 🔶 אם "חשבון משפחתי" הוא דרישה עסקית, זה פיצ'ר חדש שצריך לתכנן בסכמה (ראו שאלות פתוחות).
- **יועצים אנושיים (✅):** משתמש עם `isAdvisor` יוצר `advisors/{code}`. לקוח יוצר `advisor_links/{advisorUid}_{clientUid}` ו**דוחף** אליו snapshot: הכנסות/הוצאות/חיסכון, פירוט קטגוריות ועד 50 תנועות אחרונות (`advisorClientsService.ts`, `firestore.rules:604-671`). היועץ יכול לעדכן רק `advisorNotes`, `active`, `unlinkedAt`. ההפרדה בחוקים טובה. קיימים 4 קודי preset (`DEFAULT, PAAMONIM, MESILA, COACH`).

### 1.5 Apple Pay, סליקה והתראות
| רכיב | תלות | ✅/🔶 |
|---|---|---|
| **Apple Pay (iOS)** | Apple Shortcut שהמשתמש מתקין (`public/Cal2Save.shortcut`, `scripts/build-shortcut.js`) שולח POST ל-`https://cal2save.web.app/api/apple-pay` עם sync token. **ה-URL צרוב במכשירי משתמשים** | ✅ |
| **Android auto-capture** | `FinanceNotificationListener.kt` קורא התראות בנק/ארנק, מסנן OTP (`isOtpOrSensitive`), מפענח (`NativeTransactionParser.kt`), שומר בתור ב-SharedPreferences ושולח לאותו endpoint. ברירת המחדל צרובה ב-`NotificationBridgePlugin.kt` (`DEFAULT_CLOUD_ENDPOINT`) | ✅ |
| **Webhook מותאם אישית (אנדרואיד)** | אם המשתמש הגדיר, ה-payload הגולמי של ההתראה נשלח גם ל-URL חיצוני שלו (`FinanceNotificationListener.kt:~280`) | ✅ |
| **`apple_pay_inbox`** | מסלול ישן: כתיבה ישירה ל-Firestore REST בלי התחברות, רק עם טוקן פעיל (`firestore.rules:570-581`) | ✅ קיים בחוקים; 🔶 לא ידוע כמה Shortcuts עדיין משתמשים בו |
| **סליקה** | Tranzila: iframe, webhook, חיוב טוקן חוזר. `cardToken` נשמר ב-`subscriptions/{uid}` | ✅ |
| **Notifications** | אין FCM/APNs. תזכורות מקומיות: Service Worker (`public/sw.js` – `push`, `notificationclick`), התראה נייטיב באנדרואיד, ו-fallback בתוך האפליקציה (`expenseReminderService.ts`) | ✅ |

---

## 2. תרשים ארכיטקטורה (מצב קיים)

```mermaid
flowchart LR
  subgraph Clients["לקוחות – אותו build של Next.js"]
    WEB["Web / PWA<br/>cal2save.web.app"]
    AND["Android (Capacitor)<br/>+ NotificationListener (Kotlin)"]
    IOS["iOS (Capacitor)<br/>+ Apple Shortcut"]
  end

  subgraph GCP["Firebase project: cal2save"]
    AUTH["Firebase Auth"]
    FS[("Firestore<br/>users/{uid}/data/finances<br/>= מסמך אחד לכל המשתמש")]
    ST[("Storage<br/>מסמכי נסיעה<br/>אין storage.rules בריפו")]
    CF["Cloud Functions v2<br/>europe-west1"]
    HOST["Hosting<br/>/api/apple-pay → Function"]
    FAI["Firebase AI Logic<br/>נקרא ישירות מהלקוח"]
    SCH["Cloud Scheduler<br/>03:00 חידוש מנויים"]
  end

  CFW["Cloudflare Worker<br/>cal2save-ai-proxy"]
  GEM["Google Gemini"]
  TRZ["Tranzila"]
  YAH["Yahoo Finance<br/>דרך פרוקסי CORS ציבורי"]
  CDN["jsDelivr<br/>tesseract.js בזמן ריצה"]
  SCR["scraper-service<br/>לא מחובר, ללא אימות"]

  WEB & AND & IOS --> AUTH
  WEB & AND & IOS <-->|"onSnapshot / setDoc"| FS
  WEB --> ST
  WEB & AND & IOS -->|"1. Bearer idToken + systemPrompt"| CFW --> GEM
  WEB & AND & IOS -->|"2. httpsCallable"| CF
  WEB & AND & IOS -.->|"3. גיבוי"| FAI --> GEM
  CF --> GEM
  CF <--> TRZ
  CF --> FS
  SCH --> CF
  AND -->|"sync token"| HOST
  IOS -->|"Shortcut + sync token"| HOST
  HOST --> CF
  WEB --> YAH
  WEB --> CDN
```

---

## 3. מיפוי מבנה הנתונים (Firestore, ✅ מ-`firestore.rules` ומהקוד)

```mermaid
erDiagram
  USERS ||--o| FINANCES : "data/finances (מסמך אחד)"
  USERS ||--o| MORTGAGE : "data/mortgage"
  USERS ||--o| PORTFOLIO : "data/portfolio"
  USERS ||--o| WISHLIST : "data/wishlist"
  USERS ||--o| CUSTOMER_PROFILE : "data/customerProfile"
  USERS ||--o| USERNAMES : "username → uid, email"
  USERS ||--o{ API_TOKENS : "doc id = הטוקן עצמו"
  API_TOKENS ||--o{ APPLE_PAY_INBOX : "token"
  USERS ||--o| SUBSCRIPTIONS : "שרת בלבד"
  USERS ||--o{ SUBSCRIPTION_ORDERS : "שרת בלבד"
  USERS ||--o| ADVISORS : "isAdvisor → advisorCode"
  ADVISORS ||--o{ ADVISOR_LINKS : "advisorUid_clientUid"
  USERS ||--o{ ADVISOR_LINKS : "clientUid"

  FINANCES {
    array transactions "עד 10,000"
    array shifts "עד 5,000"
    array goals
    array trips "documents עם dataUrl / downloadURL"
    array sharedBudgets "תקרות תקציב"
    array customCategories
    array paymentCards
    array deletedTransactionIds "עד 500, טלאי לסנכרון מחיקות"
  }
```

| נתיב | תוכן עיקרי | כותב |
|---|---|---|
| `users/{uid}` | פרופיל, `syncToken`, שדות מנוי (נעולים ללקוח) | לקוח + שרת |
| `users/{uid}/data/finances` | מערכי תנועות, משמרות, יעדים, טיולים, תקציבים, קטגוריות, כרטיסים | לקוח + `logApplePayExpense` |
| `users/{uid}/data/{mortgage,portfolio,wishlist}` | משכנתא ומסלולים, פוזיציות ו-snapshots, רשימת השהיה | לקוח |
| `users/{uid}/data/customerProfile` | גיל, מצב משפחתי, אזור, תעסוקה, הכנסה, יעד, `consentInsights` (enums בחוקים) | לקוח (`customerProfile.ts`) |
| `usernames/{username}` | `uid, email, recoveryEmail` | לקוח |
| `api_tokens/{token}` | `uid, active` | לקוח |
| `apple_pay_inbox/{eventId}` | תנועה נכנסת + הטוקן עצמו | Shortcut (בלי התחברות) |
| `advisors/{code}`, `advisor_links/{a}_{c}` | ספריית יועצים, snapshot לקוח, הערות יועץ | יועץ / לקוח |
| `subscriptions`, `subscription_orders`, `checkout_sessions`, `subscription_events` | מנוי, הזמנות, idempotency | שרת בלבד |

**מבנה Transaction (✅ `TransactionContext.tsx`):** `id, amount, type, isFixed, category, date, paymentMethod, merchant?, note?, cardLast4?, cardLabel?, cardId?, currency?, eventId?, occurredAt?, capturedAt?, source, autoChannel?, updatedAt?`.

**אינדקסים:** אין `firestore.indexes.json` בריפו (✅). 🔶 השאילתה ב-`scheduledSubscriptionRenewal` (`index.js:835`) דורשת אינדקס מורכב שקיים רק בקונסולה, אם בכלל.

---

## 4. אבטחת מידע

### 4.1 מה עובד טוב (✅)
- **Default deny** וחוקים מפורטים עם `hasOnly`, שדות immutable, ושדות מנוי שרק השרת כותב (`firestore.rules:493-691`).
- **הפרדה בין משתמשים** בכל `users/{uid}/**` ע"י `isOwner`. קישור יועץ דו-צדדי ומופרד תפקידים.
- סודות שרת (Gemini, Tranzila) לא בקוד הלקוח ולא ב-git. בדקתי את כל הקבצים במעקב git ואת ההיסטוריה: לא נמצאו מפתחות פרטיים או `.env` (המפתח של Firebase Web שמופיע ב-`firebase.ts` וב-`worker.js` ציבורי מטבעו).
- sync tokens נוצרים עם `crypto.getRandomValues` (192 ביט) (`TransactionContext.tsx:11-20`).
- idempotency לפי `eventId` בקליטה, ולפי `tran_id` ב-webhook (`subscription_events`).
- Android: `allowBackup="false"`, סינון התראות OTP/2FA, תור ב-`MODE_PRIVATE`.
- Headers: HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy` (`firebase.json`).
- היועץ: הסכמה מפורשת לפני שליחה, ו-snapshot מסוכם בלי מזהים (`aiAdvisorService.ts:166-282, 580`).

### 4.2 חולשות לפי רמת חומרה

> לא הורצו ניסיונות ניצול. הכל מבוסס קריאת קוד. אין בטבלה מפתחות או נתונים.

#### 🔴 גבוהה
| # | ממצא | הפניה | ✅/🔶 | השפעה |
|---|---|---|---|---|
| H1 | **אין גיבוי לקוד המקור.** אין git remote, 42 קבצים ששונו ולא נשמרו, הקומיט האחרון 15.11.2026. ה-CI מוגדר על `main` והענף המקומי הוא `master` | `git remote -v`, `git status`, `codemagic.yaml` | ✅ | אובדן כל הקוד אם המחשב נפגע. 🔶 ייתכן שקיים ריפו מרוחק אחר ש-Codemagic מחובר אליו |
| H2 | **AI proxy פתוח:** `systemPrompt` נשלח מהלקוח ומועבר כמו שהוא ל-Gemini (עד 15,000 תווים); אין rate limit, אין בדיקת מנוי, אין מכסה למשתמש. כל מי שנרשם יכול לעקוף את חוקי היועץ ולהשתמש בו כ-LLM כללי | `worker.js:229-309`, `functions/index.js:282-390` | ✅ | עלויות בלתי מוגבלות, עקיפת guardrails, שימוש לרעה בשם המותג |
| H3 | **Firebase AI Logic נקרא ישירות מהלקוח בלי App Check** | `aiAdvisorService.ts:683-717`; אין App Check ב-`src` | ✅ קוד; 🔶 תלוי אם ה-API מופעל בקונסולה | צריכת Gemini על חשבון הפרויקט על ידי כל מי שמחזיק את קונפיג הווב הציבורי |
| H4 | **מחיקת חשבון חלקית ובסדר שגוי.** נמחקים רק `finances`, `customerProfile`, `users/{uid}`, `usernames`. נשארים: `mortgage`, `portfolio`, `wishlist`, `api_tokens` (**פעילים**, כך ש-`logApplePayExpense` עלול להמשיך לכתוב ולהחיות נתונים), `advisor_links` (היועץ ממשיך לראות snapshot ו-50 תנועות), `subscriptions`, קבצי Storage (דרכונים). בנוסף, הנתונים נמחקים **לפני** `deleteUser`, כך שאם נדרשת התחברות מחדש החשבון נשאר והנתונים אבדו | `AuthContext.tsx:1305-1365` | ✅ | חשיפה לחוק הגנת הפרטיות (תיקון 13) ולתלונות; נתונים יתומים במיגרציה |
| H5 | **Storage ללא חוקים בריפו, וקישורי `getDownloadURL`.** מסמכי נסיעה (דרכון, ויזה) נשמרים ב-`users/{uid}/trips/...`, וה-URL שנשמר הוא URL עם טוקן גישה קבוע שלא פג | `TravelDocumentPouchModal.tsx:182-184`; אין `storage.rules` ב-`firebase.json` | ✅ קוד; 🔶 החוקים בקונסולה לא ידועים | כל מי שמשיג את ה-URL ניגש לקובץ, עד שמבטלים את הטוקן ידנית |
| H6 | **זיהוי סביבת ייצור בסליקה נכשל פתוח.** `isCloudRuntime` מבוסס על `K_SERVICE`/`FUNCTION_TARGET`/`FIREBASE_CONFIG`/`NODE_ENV`. מחוץ ל-GCP: `allowSandbox=true`, ואם אין `TRANZILA_WEBHOOK_SECRET` החתימה נחשבת תקינה; `processWebSubscription` (תשלום סימולציה שמעניק מנוי) נפתח | `tranzilaGateway.js:19-31, 139-142`; `index.js:547-560` | ✅ | היום תקין ב-GCP. **במיגרציה נאיבית הופך לקריטי:** מנויים בחינם וזיוף webhooks |
| H7 | **scraper-service ללא אימות** עם `cors({origin: '*'})`, מקבל שם משתמש וסיסמה של בנקים ב-`/api/sync/start` | `scraper-service/server.js:20-23, 61-90` | ✅ קוד; 🔶 לא ידוע אם פרוס ב-Cloud Run | אם פרוס: שירות פתוח שמחזיק פרטי בנק. אם לא פרוס: להוציא מהריפו |

#### 🟠 בינונית
| # | ממצא | הפניה | ✅/🔶 |
|---|---|---|---|
| M1 | `usernames/{username}` קריא **בלי התחברות** ומחזיר `email` ו-`recoveryEmail`. ניחוש שמות משתמש = איסוף כתובות מייל | `firestore.rules:529-531, 342-349` | ✅ |
| M2 | **sync tokens בטקסט גלוי** כ-ID של `api_tokens`, ב-`users/{uid}.syncToken`, בתוך מסמכי `apple_pay_inbox`, ב-localStorage, וב-SharedPreferences לא מוצפן. אין תפוגה. הטוקן מתקבל גם מ-query string (נרשם בלוגים) | `index.js` (`req.query.token`), `NotificationBridgePlugin.kt:388`, `TransactionContext.tsx` | ✅ |
| M3 | סוד ה-webhook של Tranzila מתקבל גם כ-`?secret=` ב-query, וה-webhook מקבל GET. סודות ב-URL נרשמים בלוגים | `index.js:657-668` | ✅ |
| M4 | **נתונים פיננסיים מקומיים לא נמחקים ב-logout:** `c2s_user_{uid}_data` (עותק מלא של התנועות), `c2s_ai_advisor_chat_{uid}` (60 הודעות צ'אט), cache ה-IndexedDB של Firestore (אין `clearIndexedDbPersistence`). logout מוחק רק חלק מהמפתחות | `AuthContext.tsx:1114-1133`; `ai-advisor/page.tsx:196-252` | ✅ |
| M5 | **אכיפת מנוי בצד לקוח בלבד.** חוקי Firestore ונקודות ה-AI לא בודקים מנוי | `firestore.rules`, `worker.js`, `index.js:282+` | ✅ |
| M6 | **אין Content-Security-Policy.** בשילוב עם WebView, XSS יכול לשנות דרך ה-plugin את `KEY_CLOUD_ENDPOINT`/webhook באנדרואיד ולהפנות תנועות החוצה | `firebase.json`, `NotificationBridgePlugin.kt` (`syncSettings`) | ✅ קוד; 🔶 לא נמצא וקטור XSS קונקרטי |
| M7 | **סקריפט צד שלישי בזמן ריצה בלי SRI:** `tesseract.js@5` מ-jsDelivr (והחבילה המותקנת היא v7) | `ReceiptScannerModal.tsx:374`, `BankStatementScannerModal.tsx:649, 2223` | ✅ |
| M8 | **last-write-wins על כל מסמך finances:** עריכה בשני מכשירים או עריכה + קליטה אוטומטית עלולה לדרוס תנועות | `TransactionContext.tsx` (`setDoc merge` של כל המערך) | ✅ מנגנון; 🔶 שכיחות |
| M9 | **אין ניטור ואין התראות:** אין Crashlytics/Sentry, הלוגים הם `console.*` בלבד. אין עדות בריפו לגיבוי Firestore (PITR / export מתוזמן) | חיפוש ב-`src`, `functions` | ✅ אין בקוד; 🔶 ייתכן שמוגדר בקונסולה |

#### 🟡 נמוכה
| # | ממצא | הפניה |
|---|---|---|
| L1 | Worker מקבל בקשות בלי `Origin` ומתיר `localhost` בייצור (CORS אינו מנגנון אימות, אבל מיותר) | `worker.js:11-17, 184` |
| L2 | מפתח Gemini ב-query string (סטנדרטי ל-Google, אבל עדיף header `x-goog-api-key`) | `worker.js:271`, `index.js:224, 349` |
| L3 | Logcat באנדרואיד רושם חבילת אפליקציה וסכום | `FinanceNotificationListener.kt:169` |
| L4 | סריקת מסמכים נשלחת ל-AI כברירת מחדל, בלי מסך הסכמה כמו ביועץ (יש מצב "מקומי בלבד" שצריך להפעיל) | `BankStatementScannerModal.tsx:2172-2203`, `aiDocumentClient.ts` |
| L5 | מחירי מניות דרך פרוקסי CORS ציבוריים (צד שלישי רואה את הבקשות) | `stockApi.ts` |
| L6 | לוגיקה כפולה שעלולה להתפצל: פרומפטים ב-Worker וב-Function, מסווג בתי עסק בלקוח ובשרת | `worker.js`, `functions/index.js`, `merchantCategorizer.*` |
| L7 | שמות יעדים וקטגוריות (טקסט חופשי של המשתמש) נכנסים ל-system prompt, ועלולים להכיל מידע אישי | `aiAdvisorService.ts:337-361` |

### 4.3 איפה נשמר מידע מקומית במכשיר (✅)
| מיקום | מה נשמר | מוצפן? |
|---|---|---|
| localStorage (Web/WebView) | `c2s_user_{uid}_data` (כל הנתונים הפיננסיים), `c2s_ai_advisor_chat_{uid}`, `c2s_ai_advisor_profile_{uid}` (כולל הסכמה), `c2s_sync_token_{uid}`, `cal2save_sync_token`, `c2s_android_webhook_token`, `c2s_customer_profile_{uid}`, `c2s_username_map`, `c2s_registered_cloud_profiles`, ועוד ~60 מפתחות | לא |
| IndexedDB | cache מלא של Firestore (`persistentLocalCache`) | לא |
| Cache Storage | קבצים סטטיים (`sw.js`, `cal2save-offline-v12`) | לא רלוונטי |
| Android SharedPreferences | sync token, webhook URL וטוקן, תור תנועות ממתינות | לא (`MODE_PRIVATE` בלבד) |
| iOS | Shortcut של המשתמש מכיל את ה-URL והטוקן | 🔶 |

### 4.4 גיבויים, ניטור ולוגים
- **קוד:** אין גיבוי מרוחק (H1).
- **מסד:** אין בריפו הגדרת גיבוי. 🔶 צריך לבדוק בקונסולה אם PITR או ייצוא מתוזמן מופעלים.
- **לוגים:** Cloud Logging (Functions), Cloudflare Logs (Worker). אין מבנה לוג אחיד, אין correlation id, אין התראות על שגיאות או על קפיצה בעלויות AI.
- **ניטור לקוח:** אין.

---

## 5. מנגנון היועץ הפיננסי AI

### 5.1 ספק ומודל (✅)
- **ספק:** Google Gemini בלבד (לא Claude, לא OpenAI).
- **מודלים לצ'אט:** `gemini-3.8-flash` → `gemini-3.6-flash` → `gemini-3.5-flash-lite` → `gemini-flash-lite-latest` (`worker.js:262-267`). בלקוח (AI Logic): 3 הראשונים (`aiAdvisorService.ts:147-151`).
- **מודלים לסריקה:** `gemini-3.5-flash` → `3.5-flash-lite` → `3.8-flash` → `flash-lite-latest` (`worker.js:367-372`).
- **פרמטרים:** `temperature 0.65`, `topP 0.95`, `maxOutputTokens 4096`.
- **שרשרת גיבוי** (סדר בקוד בפועל, `aiAdvisorService.ts:627-726`): Worker → Cloud Function → Firebase AI Logic → מנוע מקומי מבוסס מילות מפתח (`generateSmartLocalAdvisorReply`, ללא AI).

### 5.2 System Prompt וכלים (✅)
- ה-prompt **נבנה בלקוח** (`buildAdvisorSystemPrompt`, `aiAdvisorService.ts:332-386`) ונשלח לשרת. השרת לא בונה ולא מאמת אותו (ראו H2).
- מבנה: זהות ("סוכן AI ויועץ פיננסי בתוך Cal2Save") + שם שהמשתמש בחר + אחת מ-4 פרסונות (`warm`, `direct`, `humor`, `tough`, שורות 70-123) + snapshot חודשי + 5 חוקי התנהגות (עברית, לא להמציא נתונים, ₪, תשובות שלמות, הסתייגות בהמלצות השקעה).
- **כלים (function calling): אין.** אין RAG, אין שליפת נתונים לפי צורך, אין גישה לאינטרנט.

### 5.3 אילו נתונים זמינים ליועץ (✅)
| זמין (חודש נוכחי בלבד) | **לא** זמין |
|---|---|
| סה"כ הכנסות, הוצאות, חיסכון נטו, שיעור חיסכון | רשימת התנועות עצמה, בתי עסק |
| קבועות מול משתנות | חודשים קודמים ומגמות |
| קטגוריות מובילות (סכום ואחוז) | משכנתא והלוואות |
| מצב תקרות תקציב | תיק השקעות ושווי נקי |
| יעדי חיסכון (שם, יעד, נוכחי) | טיולים, משמרות, wishlist, כרטיסי אשראי |
| מספר תנועות בחודש | **פרופיל הלקוח** (גיל, מצב משפחתי, אזור, תעסוקה): הפונקציה `buildCustomerProfileSummaryForAI` קיימת (`customerProfile.ts:315`) ומכבדת `consentInsights`, **אבל לא מחוברת ליועץ** |
| | תובנות מצרפיות של משתמשים אחרים |

### 5.4 היסטוריה, זיכרון והסכמות (✅)
- **היסטוריית שיחה:** רק ב-localStorage (`c2s_ai_advisor_chat_{uid}`), 60 הודעות אחרונות; 12 אחרונות נשלחות למודל. **לא נשמרת בענן**, לא עוברת בין מכשירים, נמחקת עם ניקוי הדפדפן, ולא נמחקת ב-logout או במחיקת חשבון.
- **זיכרון ארוך טווח:** אין.
- **הסכמה ליועץ:** נשמרת ב-localStorage בלבד (`consentAccepted`, `consentAcceptedAt`). אין רישום בצד שרת ואין גרסת נוסח, כך שאי אפשר להוכיח הסכמה. השרת לא בודק אותה.
- **הסכמה לתובנות (`consentInsights`):** נשמרת ב-Firestore ב-`customerProfile` עם `consentAt`. זה הבסיס הנכון להמשך.

### 5.5 איך מחושבות התובנות וההמלצות הקיימות (✅)
- **"בניית תקציב חכם בעזרת AI"** (`SmartAIBudgetBuilder.tsx`) ו-`budgetAnalysisService.ts` (`analyzeBudgetHistory`, `calculateTrend`): **חישוב דטרמיניסטי** על היסטוריית התנועות (ממוצעים, מגמות, "המלצת AI" = היוריסטיקה). אין קריאה למודל.
- `insightsEngine.ts` (`detectDuplicateBills`): **קוד מת**, לא מיובא בשום מקום.
- המנוע המקומי של היועץ: חוקים לפי מילות מפתח (קיצוץ 15% מהקטגוריה המובילה, חיסכון 15% מההכנסה וכו').
- 🔶 כדאי לשקול אם התווית "AI" על חישוב היוריסטי מתאימה מבחינת שקיפות למשתמש.

### 5.6 סריקת מסמכים וחשבוניות (✅)
- `aiDocumentClient.ts` → Worker → גיבוי `analyzeFinancialDocument`. סוגים: `receipt`, `bank_statement`, `mortgage`, `portfolio`. MIME מותרים: JPEG/PNG/WebP/HEIC/HEIF/PDF, עד ~10MB, או טקסט עד 60,000 תווים.
- הפרומפטים בעברית, זהים ב-`worker.js:30-125` וב-`functions/index.js`. מחזירים JSON.
- הקובץ **לא נשמר** בשרת (נשלח inline ל-Gemini).
- OCR מקומי עם tesseract.js כ-fallback וכ"מצב פרטיות מקומי", ו"מגן פרטיות" ב-Canvas שמסתיר את כותרת המסך לפני שליחה (`BankStatementScannerModal.tsx:201-212, 369`).

### 5.7 עלויות ומגבלות קצב (✅)
- **אין rate limiting** ב-Worker או ב-Functions. `maxInstances: 10` מגביל רק מקביליות.
- **אין רישום שימוש:** לא נשמרים tokens, עלות, משתמש או מודל לכל בקשה. אי אפשר כיום לדעת כמה עולה היועץ או מי צורך אותו.
- **אין קשר למנוי:** משתמש ב-trial שפג תוקפו עדיין יכול לקרוא ל-Worker.
- הערכת עלויות לפי תרחישים בסעיף 7.5.

---

## 6. תשתית פיתוח ובדיקות

### 6.1 בדיקות (✅)
| מה | מצב |
|---|---|
| framework בדיקות (Jest/Vitest/Playwright) | **אין** |
| `npm test` | **אין** (יש רק `lint`) |
| `functions/test_subscription_flow.js` | סקריפט assert ידני לזרימת מנויים, לא מחובר לשום runner |
| `scripts/test_budget_acceptance.ts` | 10 בדיקות assert ל-`budgetAnalysisService` |
| בדיקות לחוקי Firestore (Emulator) | **אין** (`firebase.json` בלי `emulators`) |
| בדיקות ב-CI | **אין.** Codemagic מריץ `npm install` → `build` → `cap sync` → build ושליחה ל-TestFlight |
| **כיסוי** | בפועל ~0%. 2 סקריפטים ידניים על 2 מודולים מתוך ~10,000+ שורות לוגיקה |

### 6.2 הפרדת סביבות (✅)
**אין הפרדה בין Development, Staging ו-Production:**
- פרויקט Firebase אחד (`.firebaserc` → `cal2save`), אין aliases.
- `.env.local` אחד. ה-Worker מתיר `localhost` כ-origin בייצור, כלומר פיתוח מקומי עובד מול נתוני ייצור.
- מצבי mock/sandbox של הסליקה נשלטים במשתני סביבה באותו פרויקט.
- CI: push ל-`main` = build ו-TestFlight מיידי, בלי שער בדיקות.
- Functions ו-Hosting נפרסים ידנית מהמחשב (🔶 אין סקריפט deploy).

### 6.3 CLAUDE.md, Skills, Agents, Rules (✅)
| קובץ | תוכן | הערכה |
|---|---|---|
| `cal2save-app/CLAUDE.md` | שורה אחת: `@AGENTS.md` | קיים אבל ריק מתוכן פרויקט |
| `cal2save-app/AGENTS.md` | בלוק שנוצר אוטומטית ע"י `next dev` ("זה לא ה-Next.js שאתה מכיר") | לא מתאר את הפרויקט |
| `cal2save-app/GEMINI.md` | סטנדרטים של עיצוב, RTL, AppSec ו-checklist QA | התוכן הכי טוב שיש; כתוב לכלי Gemini/Antigravity |
| `.agent/skills/` (בשורש וב-`cal2save-app/`, כפול) | `fintech-security-appsec`, `modern-fintech-ui-ux` | בפורמט Antigravity, **לא** `.claude/skills`, ולכן Claude Code לא טוען אותם אוטומטית |
| `.claude/` (agents, commands, hooks, settings) | **אין** | – |
| `ARCHITECTURE.md`, `FIREBASE_DEPENDENCIES.md` | נכתבו היום | בסיס טוב ל-CLAUDE.md |

**המלצה:** לבנות `CLAUDE.md` אמיתי (ארכיטקטורה מקוצרת, פקודות build/test, חוקים: "כל שדה חדש = עדכון `firestore.rules`/RLS", "פרומפטים רק בשרת", "אין נתוני לקוחות אמיתיים בפיתוח"), להעביר את שני ה-skills ל-`.claude/skills/`, ולהוסיף hook שמריץ lint+tests לפני commit.

---

## 7. בחינת מעבר ל-Supabase ו-PostgreSQL

### 7.1 השוואה
| נושא | Firebase היום | Supabase / Postgres |
|---|---|---|
| מודל נתונים | מסמכים; בפועל מסמך ענק אחד למשתמש | טבלאות מנורמלות, JOIN, constraints, טרנזקציות |
| שאילתות ואגרגציות (תובנות, RAG, דוחות) | קשה, דורש קריאת כל המסמך בלקוח | SQL, views, materialized views, `pgvector` |
| הרשאות | Security Rules (טובות מאוד אצלכם) | RLS + policies + triggers; דורש תרגום קפדני ובדיקות |
| Realtime | `onSnapshot` מובנה | Supabase Realtime (Postgres changes) |
| **אופליין** | cache מובנה ב-IndexedDB + תור כתיבות | **אין מובנה.** צריך שכבה משלכם או PowerSync/ElectricSQL |
| Auth | Firebase Auth (כולל טלפון, Apple, Google) | Supabase Auth, או השארת Firebase Auth כ-third-party 🔶 |
| Functions | Cloud Functions Node 22 | Edge Functions (Deno) או שרת Node (Cloud Run/Fly) |
| Cron | Cloud Scheduler | `pg_cron` + Edge Function |
| Storage | Firebase Storage | Supabase Storage עם policies, signed URLs עם תפוגה |
| Vendor lock-in | גבוה | נמוך (Postgres סטנדרטי, ניתן לייצוא) |
| עלות בצמיחה | לפי קריאות/כתיבות; כתיבת מסמך מלא בכל שינוי מנפחת | לפי compute + דיסק; צפויה יותר |
| מגורי נתונים | Functions ב-`europe-west1` (🔶 אזור Firestore לא ידוע) | אזורי AWS; 🔶 אין אזור ישראל, הקרוב: אירופה |

### 7.2 התאמה לעומסים – הנחות שימוש (🔶 סינתטיות, לאמת מול נתוני אמת)
| הנחה | ערך |
|---|---|
| משתמשים פעילים חודשיים (MAU) מתוך רשומים | 60% |
| משתמשים פעילים ביום (DAU) מתוך MAU | 30% |
| תנועות למשתמש פעיל לחודש | 150 (ידני + קליטה אוטומטית) |
| גודל שורת תנועה ב-Postgres כולל אינדקסים | ~400 בתים |
| פתיחות אפליקציה ל-DAU ליום | 4 |
| שימוש ביועץ AI | 20% מה-MAU, 30 הודעות לחודש |
| סריקות מסמך | 10% מה-MAU, 5 סריקות לחודש |
| שעת שיא | פי 3 מהממוצע (ערב, יום משכורת) |

| מדד | 1,000 משתמשים | 10,000 | 100,000 |
|---|---|---|---|
| MAU / DAU | 600 / 180 | 6,000 / 1,800 | 60,000 / 18,000 |
| תנועות חדשות בשנה | ~1.1M | ~11M | ~110M |
| נפח טבלת תנועות אחרי שנה | ~0.5GB | ~4.5GB | ~45GB |
| בקשות API בשיא (משוער) | < 5 לשנייה | ~20–40 לשנייה | ~200–400 לשנייה |
| חיבורי Realtime בו-זמנית בשיא | ~50 | ~500 | ~5,000 |
| הודעות AI בחודש | 3,600 | 36,000 | 360,000 |
| **התאמה ל-Supabase** | Micro/Small, ללא בעיה | Small/Medium, ללא בעיה | Large/XL + Supavisor pooling + read replica; לשקול partitioning של `transactions` לפי זמן כשעוברים ~100M שורות |
| **התאמה ל-Firestore הנוכחי** | עובד | עובד, עלות כתיבות מנופחת | בעייתי: מגבלת 1MB אצל משתמשים כבדים, התנגשויות, תעבורה |

### 7.3 מבנה טבלאות מוצע (ליבה)

עקרונות: כל טבלה עם `user_id uuid` ו-RLS; מחיקה רכה (`deleted_at`) במקום `deletedTransactionIds`; כסף ב-`numeric(12,2)` ולא float; זמנים ב-`timestamptz`; enums כ-`CHECK` או `enum`; עמודת `legacy_id` לשמירת ה-ID המקורי מ-Firestore לצורך אימות ו-rollback.

```sql
-- זהות ופרופיל
create table profiles (
  id uuid primary key,                 -- = auth uid (Supabase) או מיפוי
  firebase_uid text unique,            -- למיגרציה ול-rollback
  email citext, username citext unique,
  display_name text, phone text, role text default 'user',
  is_advisor boolean default false,
  created_at timestamptz default now(), updated_at timestamptz, deleted_at timestamptz
);
create table customer_profiles (
  user_id uuid primary key references profiles(id) on delete cascade,
  age_range text check (age_range in (...)), family_status text, children_count smallint,
  region text, occupation text, occupation_field text, housing text, income_range text, main_goal text,
  completed_at timestamptz, dismissed_at timestamptz, updated_at timestamptz
);

-- כסף
create table payment_cards (id uuid pk, user_id uuid not null references profiles on delete cascade,
  label text, last4 char(4), issuer text, legacy_id text, deleted_at timestamptz);
create table categories (id uuid pk, user_id uuid null references profiles on delete cascade, -- null = מערכת
  name text not null, kind text check (kind in ('income','expense')), unique (user_id, name));
create table transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  amount numeric(12,2) not null check (amount >= 0),
  currency char(3) not null default 'ILS',
  type text not null check (type in ('income','expense')),
  is_fixed boolean not null default false,
  category_id uuid references categories(id),
  occurred_on date not null, occurred_at timestamptz, captured_at timestamptz,
  merchant text, note text, payment_method text,
  card_id uuid references payment_cards(id),
  source text not null check (source in ('manual','wallet','android','bank','sms','card_app','scan','import')),
  auto_channel text, event_id text,
  legacy_id text, created_at timestamptz default now(), updated_at timestamptz default now(),
  deleted_at timestamptz
);
create unique index tx_user_event_uq on transactions(user_id, event_id) where event_id is not null;
create index tx_user_date_idx on transactions(user_id, occurred_on desc) where deleted_at is null;
create index tx_user_cat_date_idx on transactions(user_id, category_id, occurred_on) where deleted_at is null;

create table budgets (id uuid pk, user_id uuid not null, category_id uuid, monthly_limit numeric(12,2), ...);
create table goals (id uuid pk, user_id uuid not null, title text, target numeric(12,2), current numeric(12,2), due_on date, ...);
create table shifts (id uuid pk, user_id uuid not null, started_at timestamptz, ended_at timestamptz, hourly_rate numeric(8,2), ...);
create table trips (id uuid pk, user_id uuid not null, name text, starts_on date, ends_on date, budget numeric(12,2), ...);
create table trip_documents (id uuid pk, trip_id uuid references trips on delete cascade, user_id uuid not null,
  storage_path text not null, mime text, size_bytes int);   -- קובץ ב-Storage פרטי, גישה רק דרך signed URL קצר
create table loans (id uuid pk, user_id uuid not null, title text, lender text, remaining numeric(14,2), monthly_payment numeric(12,2), ...);
create table loan_tracks (id uuid pk, loan_id uuid references loans on delete cascade, name text, balance numeric(14,2), rate numeric(6,3), end_year smallint);
create table portfolio_positions (...); create table portfolio_deposits (...); create table portfolio_snapshots (...);
create table wishlist_items (...);

-- קליטה אוטומטית
create table sync_tokens (
  id uuid pk, user_id uuid not null references profiles on delete cascade,
  token_hash bytea not null unique,    -- SHA-256 של הטוקן, לא הטוקן עצמו
  label text, created_at timestamptz default now(), last_used_at timestamptz, revoked_at timestamptz
);

-- יועצים
create table advisors (code text primary key, advisor_id uuid not null references profiles, name text, firm text, template_path text);
create table advisor_links (
  advisor_id uuid references profiles, client_id uuid references profiles,
  active boolean default true, share_history boolean default false,
  linked_at timestamptz, unlinked_at timestamptz,
  primary key (advisor_id, client_id)
);
create table advisor_notes (advisor_id uuid, client_id uuid, body text, updated_at timestamptz,
  primary key (advisor_id, client_id));      -- טבלה נפרדת = הפרדת הרשאות פשוטה בלי trigger על עמודות

-- מנויים (כתיבה ע"י service role בלבד)
create table subscriptions (user_id uuid primary key, status text, source text, valid_until timestamptz,
  auto_renew boolean, card_token_ref text,   -- הפניה ל-Supabase Vault / KMS, לא הטוקן בטקסט גלוי
  failed_attempts int default 0, updated_at timestamptz);
create table subscription_orders (...); create table payment_events (provider_event_id text primary key, ...);

-- AI, הסכמות ושימוש
create table consents (id bigserial pk, user_id uuid not null, purpose text not null, -- 'ai_advisor','ai_scan','aggregate_insights'
  text_version text not null, granted boolean not null, created_at timestamptz default now());  -- append-only = audit
create table ai_conversations (id uuid pk, user_id uuid not null, persona text, agent_name text, created_at timestamptz);
create table ai_messages (id bigserial pk, conversation_id uuid references ai_conversations on delete cascade,
  user_id uuid not null, role text, content text, model text, input_tokens int, output_tokens int, cost_usd numeric(10,6), created_at timestamptz);
create table ai_usage_daily (user_id uuid, day date, requests int, input_tokens bigint, output_tokens bigint, primary key (user_id, day));
create table audit_log (id bigserial pk, actor_id uuid, action text, target text, at timestamptz default now(), meta jsonb);
```

**תובנות מצרפיות ו-RAG:**
- `monthly_category_totals` (materialized view): `user_id, month, category, total, tx_count`. מקור ל-snapshot של היועץ ולמגמות.
- `cohort_benchmarks` (materialized view, **ללא user_id**): ממוצעים וחציונים לפי `age_range × family_status × region × income_range`, **רק** ממשתמשים עם `consents.aggregate_insights = true`, ורק תאים עם לפחות 20–50 משתמשים (k-anonymity). זה מה שמאפשר "משפחות דומות לכם מוציאות בממוצע..." בלי לחשוף אף לקוח.
- RAG על תוכן מקצועי (מאמרים, כללי מס, זכויות) עם `pgvector`. RAG על נתוני המשתמש עדיף כ-**כלים** (function calling) שמריצים שאילתות SQL מוגבלות ל-`auth.uid()`, ולא כ-embeddings של תנועות.

### 7.4 הרשאות (RLS) – דוגמאות
```sql
alter table transactions enable row level security;
create policy tx_owner_all on transactions
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- יועץ רואה snapshot מצרפי, לא את הטבלה הגולמית
create view advisor_client_summary with (security_invoker = false) as ...;  -- או פונקציית SECURITY DEFINER
create policy notes_advisor on advisor_notes for all
  using (advisor_id = auth.uid()) with check (advisor_id = auth.uid());
create policy notes_client_read on advisor_notes for select using (client_id = auth.uid());

-- טבלאות שרת: אין policy ללקוח בכלל (= חסום), כתיבה רק ב-service role
alter table subscriptions enable row level security;
create policy sub_owner_read on subscriptions for select using (user_id = auth.uid());

-- usernames: אין SELECT פתוח; RPC שמחזירה רק true/false לזמינות
create function is_username_available(u text) returns boolean security definer ...;
```
עקרונות: (1) כל טבלה חדשה נוצרת עם `enable row level security` ובדיקת pgTAP; (2) טבלאות שרת בלי policies ללקוח; (3) עמודות שהלקוח לא משנה → טבלה נפרדת (כמו `advisor_notes`) או trigger; (4) `security definer` רק בפונקציות קטנות ונבדקות, עם `set search_path`.

### 7.5 הערכת עלויות (💲 הנחות לאימות מול מחירונים עדכניים)

**תשתית (לחודש, דולר):**
| רכיב | 1,000 | 10,000 | 100,000 |
|---|---|---|---|
| Firebase היום (Firestore + Functions + Hosting + Storage) | ~$0–25 | ~$50–150 | ~$500–1,500 + בעיות 1MB |
| Supabase Pro (בסיס, כולל credit ל-compute) | $25 | $25 | $25 |
| Compute | Micro (כלול) | Small–Medium ~$15–60 | Large–XL ~$110–210 (+ read replica אופציונלי) |
| דיסק מעבר ל-8GB הכלולים | – | ~$0–2 | ~$5–10 |
| Egress, Storage, Realtime, Edge Functions | זניח | ~$5–20 | ~$50–150 |
| **סה"כ Supabase (בלי AI)** | **~$25–35** | **~$50–110** | **~$200–400** (או Team ~$599 אם צריך SSO/SOC2/SLA) |

**AI (לחודש) – הנחות:** הודעת יועץ = ~5,000 tokens קלט (system prompt + snapshot + היסטוריה) ו-~500 פלט. סריקה = ~2,000 קלט ו-~800 פלט.

| מודל (מחיר לדוגמה למיליון tokens קלט/פלט) | עלות להודעה | 1,000 | 10,000 | 100,000 |
|---|---|---|---|---|
| Flash-class (~$0.30 / $2.50) | ~$0.003 | ~$10 | ~$100 | ~$1,000 |
| Claude Haiku-class (~$1 / $5) | ~$0.0075 | ~$27 | ~$270 | ~$2,700 |
| Claude Sonnet-class (~$3 / $15) | ~$0.0225 | ~$81 | ~$810 | ~$8,100 |

הערות: (1) prompt caching של ה-system prompt הקבוע ושל ה-snapshot יכול להוריד את עלות הקלט משמעותית; (2) **בתרחיש 100K, ה-AI עולה יותר מכל התשתית**, ולכן מכסות לפי מנוי ורישום שימוש הם תנאי מקדים; (3) שילוב מקובל: מודל זול לרוב ההודעות ומודל חזק לשאלות מורכבות.

### 7.6 תוכנית מיגרציה הדרגתית
עיקרון: **בלי big bang.** Firestore נשאר מקור האמת עד שכל קבוצת משתמשים עברה ואומתה.

| שלב | מה | אימות שלמות | Rollback |
|---|---|---|---|
| **M0 – הכנה** | סכמה, RLS, pgTAP, פרויקט Staging, סקריפט ייצוא מ-Firestore (Admin SDK) → נורמליזציה → טעינה, על **נתונים סינתטיים** קודם | בדיקות RLS אוטומטיות; טעינת dataset סינתטי של 10K משתמשים | אין השפעה על ייצור |
| **M1 – Backfill** | ייצוא כל המשתמשים לטבלאות, עם `legacy_id` ו-`firebase_uid` | לכל משתמש: ספירת תנועות, סכום `amount` לפי חודש וסוג, max(`updatedAt`), hash של רשימת ה-IDs. השוואה Firestore מול Postgres, דוח הפרשים | `truncate` וטעינה מחדש |
| **M2 – Dual-write** | שכבת repository כותבת לשניהם (Firestore ראשי), גם `logApplePayExpense` | job לילי של reconciliation; התראה על הפרש | כיבוי הכתיבה ל-Postgres ב-flag |
| **M3 – Shadow read** | קוראים משניהם ומשווים בשקט ב-1–5% מהמשתמשים | לוג הפרשים לפי משתמש | flag |
| **M4 – Cutover לפי קבוצות** | 1% → 10% → 50% → 100%. Postgres הופך לראשי לקבוצה, ו-Firestore מקבל כתיבה הפוכה לתקופת rollback (2–4 שבועות) | אותן בדיקות + ניטור שגיאות ותלונות | החזרת הקבוצה ל-Firestore ב-flag; הנתונים שם עדכניים בזכות הכתיבה ההפוכה |
| **M5 – שרת** | קליטה אוטומטית (`/api/apple-pay` נשאר ב-`cal2save.web.app` ומפנה ל-endpoint חדש עם `INSERT ... ON CONFLICT (user_id, event_id)`), סליקה, חידוש מנויים (`pg_cron`). **חידוש מנויים רץ במקום אחד בלבד בכל יום** | השוואת חיובים יומית מול Tranzila | הפעלת ה-Function הישנה |
| **M6 – Auth (אופציונלי)** | השארת Firebase Auth, או מעבר ל-Supabase Auth בהגירה עצלה (אימות מול Firebase בכניסה הראשונה) | ספירת משתמשים שהועברו | Firebase Auth עדיין פעיל |
| **M7 – ניקוי** | כיבוי כתיבות ל-Firestore, ייצוא ארכיון, הסרת `firebase` מהלקוח | ארכיון חתום ב-hash | ייבוא מהארכיון |

---

## 8. פערים וסיכונים מרכזיים

| # | סיכון | סבירות | השפעה | מקור |
|---|---|---|---|---|
| R1 | אובדן קוד (אין remote) | בינונית | קריטית | H1 |
| R2 | עלויות AI בלתי מוגבלות ושימוש לרעה | גבוהה | גבוהה | H2, H3, 5.7 |
| R3 | הפרת פרטיות במחיקת חשבון / מסמכי נסיעה | בינונית | גבוהה | H4, H5 |
| R4 | פתיחת סליקה במיגרציה | בינונית (אם לא מטפלים) | קריטית | H6 |
| R5 | אובדן/שכפול תנועות במעבר | בינונית | גבוהה | M8, 7.6 |
| R6 | חורים בתרגום Rules → RLS | בינונית | גבוהה | 7.4 |
| R7 | שבירת Shortcuts ואנדרואיד (URL צרוב) | גבוהה אם משנים דומיין | גבוהה | 1.5 |
| R8 | אובדן חוויית אופליין | גבוהה | בינונית | 7.1 |
| R9 | שינויים בלי בדיקות ובלי Staging | גבוהה | גבוהה | 6.1, 6.2 |
| R10 | הפסקת חידוש מנויים או חיוב כפול בזמן המעבר | נמוכה–בינונית | גבוהה | M5 |

---

## 9. המלצות מנומקות

1. **מיד, לפני כל דבר אחר: גיבוי קוד.** ריפו פרטי ב-GitHub, commit של השינויים הפתוחים, הגנה על הענף הראשי. *נימוק:* זו נקודת כשל יחידה שמאיימת על כל השאר.
2. **סגירת ה-AI:** הפרומפט נבנה **בשרת** מתוך נתונים שהשרת שולף (לא מהלקוח); rate limit ומכסה חודשית לפי מנוי; רישום tokens ועלות; הסרת Firebase AI Logic מהלקוח (או App Check חובה). *נימוק:* זה הפער היחיד שיכול לייצר נזק כספי מהיר, וזה גם הבסיס ל-Claude API.
3. **מחיקת חשבון מלאה בצד שרת:** Function אחת (ובהמשך פונקציית DB) שמוחקת את כל הנתונים, הטוקנים, קישורי היועץ וקבצי Storage, בסדר: ביטול טוקנים → מחיקת Auth → מחיקת נתונים, עם רישום ב-audit. *נימוק:* חובה חוקית ופחות נתונים יתומים במיגרציה.
4. **`storage.rules` בריפו** + מעבר ל-signed URLs עם תפוגה במקום `getDownloadURL`.
5. **דגל סביבה מפורש לסליקה** (`PAYMENTS_MODE=live|sandbox`, ברירת מחדל `live` ו-fail-closed), הסרת `?secret=` ו-GET מה-webhook. *נימוק:* מונע את הסיכון החמור ביותר במיגרציה.
6. **Staging ובדיקות לפני מיגרציה:** פרויקט Firebase נפרד ל-staging, Emulator + בדיקות לחוקים, Vitest ליחידות, הרצה ב-CI לפני build. *נימוק:* בלי זה אי אפשר לאמת שהמעבר לא שבר הרשאות.
7. **שכבת Repository** לפני החלפת backend (כפי שהומלץ ב-`FIREBASE_DEPENDENCIES.md`). *נימוק:* מאפשרת dual-write, flags ו-rollback, ומצמצמת את המעבר לכ-10 קבצים.
8. **Supabase עם Firebase Auth כ-third-party בשלב הראשון.** *נימוק:* מפריד את הסיכון של מעבר מסד מהסיכון של מעבר זהויות (סיסמאות, UID, Apple/Google/SMS).
9. **אופליין:** להחליט מוקדם בין שכבת cache/תור משלכם לבין PowerSync. *נימוק:* זה הפער הפונקציונלי הגדול ביותר מול Firestore.
10. **היועץ:** מעבר ל-Claude API בצד שרת עם כלים (שאילתות מוגבלות למשתמש), היסטוריה וזיכרון בטבלאות, הסכמות ב-`consents` עם גרסת נוסח, ו-benchmarks מצרפיים עם k-anonymity.
11. **CLAUDE.md ו-skills** בפורמט של Claude Code (סעיף 6.3).

---

## 10. חלופות טכנולוגיות

| חלופה | יתרונות | חסרונות | מתי לבחור |
|---|---|---|---|
| **A. להישאר ב-Firebase ולפצל את `finances`** לתת-אוספים (`transactions/{id}`) | הכי מהיר; שומר אופליין ו-realtime; בלי מיגרציית Auth | שאילתות ואגרגציות עדיין חלשות; lock-in; עלות לפי קריאה | אם המטרה העיקרית היא רק לפתור את ה-1MB |
| **B. Supabase (מומלץ)** | Postgres מלא, RLS, Auth/Storage/Realtime/Edge מנוהלים, pgvector, עלות צפויה | אין אופליין מובנה; Edge ב-Deno; אין אזור ישראל 🔶 | צמיחה, תובנות, RAG, דוחות |
| **C. Firebase Data Connect (Cloud SQL Postgres)** | Postgres בלי לעזוב את Google; שומר Firebase Auth ו-Functions; SDK עם cache 🔶 | מוצר צעיר יחסית; מודל GraphQL; עלות Cloud SQL | אם רוצים Postgres עם מינימום שינוי תשתית |
| **D. Postgres מנוהל (Neon / Cloud SQL / RDS) + API משלכם (Node ב-Cloud Run)** | שליטה מלאה, אין תלות בפלטפורמה | הכי הרבה עבודה: auth, API, הרשאות בקוד | צוות backend ייעודי |
| **E. תוספת אופליין: PowerSync / ElectricSQL מעל Postgres** | local-first אמיתי עם סנכרון | עוד רכיב ועוד עלות | אם אופליין הוא דרישה קשיחה |

**AI:** Claude API (Haiku לרוב ההודעות, Sonnet לשאלות מורכבות) מאחורי endpoint שרת אחד; לשמור את Gemini כ-fallback זמני לסריקה עד שהשוואת דיוק על מסמכים סינתטיים מוכיחה שוויון.

---

## 11. תוכנית עבודה מדורגת ורשימת קבצים שיושפעו

| שלב | תוכן | משך משוער 🔶 | קבצים עיקריים שיושפעו |
|---|---|---|---|
| **0. ייצוב ואבטחה (ב-Firebase)** | גיבוי git; סגירת AI (H2/H3); מחיקת חשבון מלאה (H4); `storage.rules` (H5); דגל סליקה (H6); usernames בלי email (M1); ניקוי מקומי ב-logout (M4); CSP (M6); SRI/bundle ל-tesseract (M7); החלטה על scraper (H7) | 1–2 שבועות | `cloudflare-ai-proxy/worker.js`, `functions/index.js`, `functions/tranzilaGateway.js`, `src/lib/aiAdvisorService.ts`, `src/context/AuthContext.tsx`, `src/context/TransactionContext.tsx`, `firestore.rules`, `storage.rules` (חדש), `firebase.json`, `src/components/TravelDocumentPouchModal.tsx`, `ReceiptScannerModal.tsx`, `BankStatementScannerModal.tsx`, `scraper-service/` |
| **1. תשתית פיתוח** | Staging, Emulator, Vitest, בדיקות חוקים, CI עם שער בדיקות, איחוד `codemagic.yaml`, CLAUDE.md ו-skills | 1–2 שבועות | `.firebaserc`, `firebase.json`, `package.json`, `functions/package.json`, `codemagic.yaml` (שניהם), `CLAUDE.md`, `.claude/skills/*` (חדש), `tests/**` (חדש) |
| **2. שכבת Repository** | הוצאת כל הגישה ל-Firestore/Functions לקבצי repo, בלי שינוי התנהגות | 2–3 שבועות | `TransactionContext.tsx`, `AuthContext.tsx`, `SubscriptionContext.tsx`, `services/advisorClientsService.ts`, `services/subscriptionService.ts`, `lib/customerProfile.ts`, `app/loans/page.tsx`, `app/net-worth/page.tsx`, `app/wishlist/page.tsx`, `TravelDocumentPouchModal.tsx`, `hooks/useAutoTransactions.ts`, `lib/aiAdvisorService.ts`, `lib/aiDocumentClient.ts`, `src/data/*` (חדש) |
| **3. Supabase: סכמה, RLS, Backfill** | פרויקטים staging+prod, migrations, pgTAP, סקריפט ייצוא/טעינה, דוח reconciliation | 3–4 שבועות | `supabase/migrations/*`, `supabase/tests/*`, `scripts/migrate/*` (חדשים); `src/lib/supabase.ts` (חדש) |
| **4. Dual-write, shadow read, cutover** | flags לפי קבוצות, reconciliation לילי, ניטור | 3–6 שבועות | `src/data/*`, `functions/index.js` (`logApplePayExpense`), feature flags |
| **5. שרת: קליטה, סליקה, AI** | endpoint קליטה חדש מאחורי אותו URL; Tranzila ו-`pg_cron`; יועץ Claude עם כלים, היסטוריה, הסכמות ומכסות | 3–5 שבועות | `functions/*` → `supabase/functions/*` או שירות Node; `firebase.json` (rewrite); `NotificationBridgePlugin.kt` (רק אם משנים endpoint ברירת מחדל); `public/Cal2Save.shortcut`, `scripts/build-shortcut.js`; `app/ai-advisor/page.tsx`; `services/subscriptionService.ts` |
| **6. Auth (אופציונלי)** | Supabase Auth עם הגירה עצלה, Apple/Google נייטיב | 2–4 שבועות | `AuthContext.tsx`, `app/auth/page.tsx`, `AuthGuard.tsx`, `lib/firebase.ts`, `ios/`, `android/` |
| **7. ניקוי** | הסרת Firebase מהלקוח, עדכון `sw.js`, ארכיון | 1 שבוע | `package.json`, `src/lib/firebase.ts`, `public/sw.js`, `android/build.gradle`, `android/app/build.gradle` |

---

## 12. שאלות פתוחות שמחייבות החלטה של בעלי המוצר

1. **קוד:** האם קיים ריפו מרוחק שלא מוגדר בתיקייה הזו (למשל זה ש-Codemagic בונה ממנו)? מי הבעלים?
2. **גיבוי מסד:** האם מופעל PITR או ייצוא מתוזמן ב-Firestore? מה ה-RPO/RTO הנדרשים?
3. **Storage:** מה חוקי ה-Storage שמוגדרים היום בקונסולה?
4. **scraper-service:** האם הוא פרוס? האם יש תוכנית לחבר בנקים ישירות (זה משנה דרישות רגולציה ואבטחה)?
5. **אופליין:** עד כמה עבודה בלי חיבור היא דרישה קשיחה (במיוחד בחו"ל)?
6. **Auth:** להשאיר Firebase Auth בשלב הראשון, או לעבור ל-Supabase Auth כבר עכשיו (ולבקש איפוס סיסמה ממי שלא התחבר בתקופת המעבר)?
7. **מגורי נתונים:** האם יש דרישה שהנתונים יישבו בישראל או באיחוד האירופי? באיזה אזור Firestore היום?
8. **חשבון משפחתי:** האם "ניהול פיננסי משפחתי" אומר כמה משתמשים על אותם נתונים? אם כן, זה משפיע על הסכמה (טבלת `households`).
9. **מודל עסקי ל-AI:** כמה הודעות/סריקות כלולות בכל מסלול מנוי? מה קורה כשהמכסה נגמרת?
10. **ספק AI:** Claude בלבד, או Claude לצ'אט ו-Gemini לסריקה עד שיוכח שוויון?
11. **שימוש בנתונים מצרפיים:** האם ה-benchmarks ("משפחות דומות לך") יוצגו למשתמשים בלבד, או גם ישמשו לצרכים עסקיים אחרים? מה סף ה-k-anonymity?
12. **שמירת היסטוריית צ'אט בענן:** כמה זמן, ומה המשתמש יכול למחוק?
13. **יועצים אנושיים:** האם היועץ צריך גישה לתנועות מפורטות (היום עד 50), או רק לסיכומים?
14. **מחיקה:** מה מדיניות השמירה אחרי מחיקת חשבון (חשבוניות, רישומי תשלום שחייבים לשמור לפי חוק)?
15. **תקציב תשתית:** מה תקרת העלות החודשית לכל תרחיש, ומאיזה שלב נדרש SLA (Supabase Team)?
16. **Shortcuts קיימים:** כמה משתמשים משתמשים ב-Apple Pay Shortcut, ובאיזה פורמט (endpoint או `apple_pay_inbox`)? זה קובע כמה זמן לשמור תאימות לאחור.

---

## נספח א' – מה נבדק ואיך
- קריאת קבצים: `firestore.rules`, `firebase.json`, `.firebaserc`, `functions/index.js`, `functions/tranzilaGateway.js`, `functions/subscriptionService.js`, `cloudflare-ai-proxy/worker.js` + `wrangler.toml`, `src/lib/aiAdvisorService.ts`, `aiDocumentClient.ts`, `customerProfile.ts`, `insightsEngine.ts`, `firebase.ts`, `src/context/AuthContext.tsx`, `TransactionContext.tsx`, `src/app/ai-advisor/page.tsx`, `src/services/budgetAnalysisService.ts`, `advisorClientsService.ts`, `src/components/SmartAIBudgetBuilder.tsx`, `TravelDocumentPouchModal.tsx`, קבצי Kotlin, `AndroidManifest.xml`, `Info.plist`, `public/sw.js`, `codemagic.yaml` ×2, `scraper-service/server.js`, `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.agent/skills/*`.
- חיפושים: שימושי Firebase, localStorage, App Check/ניטור, rate limit, טוקנים וסודות בקבצים שבמעקב git ובהיסטוריה (בדיקת התאמה בלבד, בלי להציג ערכים).
- לא נבדקו: Firebase Console (חוקי Storage, אינדקסים, גיבויים, אזור Firestore, תקציבי חיוב), Cloudflare Dashboard, חשבון Tranzila, נתוני ייצור.
