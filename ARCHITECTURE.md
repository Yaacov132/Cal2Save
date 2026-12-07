# Cal2Save – מסמך ארכיטקטורה ושירותים

> מטרת המסמך: כשמשהו נשבר, לדעת מהר **איפה לחפש**.
> נכתב על בסיס קריאת הקוד בתיקייה `Cal2Save` בתאריך 25.11.2026. לא שונה שום קוד.
> סימון **(הסקה)** = דבר שהסקתי מהקוד או ממבנה התיקיות ולא ראיתי במפורש. כל השאר נקרא ישירות מהקבצים.
> מפתחות API וסודות **לא** הועתקו למסמך.

---

## 1. תמונה כללית

Cal2Save היא **אפליקציית ווב אחת** (Next.js + React) שנבנית כאתר סטטי, ומשם:

| פלטפורמה | איך היא רצה |
|---|---|
| **PC / דפדפן** | אתר סטטי ב-Firebase Hosting (`cal2save.web.app`) + PWA (Service Worker `public/sw.js`) |
| **Android** | אותו אתר סטטי עטוף ב-**Capacitor 6** (`android/`), עם קוד Kotlin נייטיב לקליטת התראות בנק/אשראי |
| **iOS** | אותו אתר סטטי עטוף ב-Capacitor (`ios/`), נבנה ב-Codemagic ונשלח ל-TestFlight. קליטת Apple Pay נעשית דרך Apple Shortcut |

אין שרת Next.js בפרודקשן: `next.config.ts` מוגדר `output: 'export'`. כל הלוגיקה בצד לקוח, והשרת הוא Firebase (Auth, Firestore, Cloud Functions) + Cloudflare Worker ל-AI.

```mermaid
flowchart LR
  subgraph Clients["לקוחות (אותו קוד Next.js)"]
    WEB["דפדפן / PWA<br/>cal2save.web.app"]
    AND["Android (Capacitor)<br/>+ NotificationListener Kotlin"]
    IOS["iOS (Capacitor)<br/>+ Apple Shortcut"]
  end

  subgraph Firebase["Firebase project: cal2save"]
    AUTH["Firebase Auth<br/>אימייל/סיסמה, Google, Apple, טלפון"]
    FS[("Firestore<br/>users/{uid}/data/finances ...")]
    CF["Cloud Functions v2<br/>europe-west1"]
    HOST["Firebase Hosting<br/>/out + rewrites /api/*"]
    FAI["Firebase AI Logic<br/>(Gemini דרך SDK)"]
  end

  CFW["Cloudflare Worker<br/>cal2save-ai-proxy"]
  GEM["Google Gemini API"]
  TRZ["Tranzila<br/>(סליקת אשראי)"]
  YAH["Yahoo Finance<br/>(דרך פרוקסי CORS ציבורי)"]
  SCR["scraper-service<br/>(Cloud Run, לא מחובר לאפליקציה)"]

  WEB & AND & IOS --> AUTH
  WEB & AND & IOS <--> FS
  WEB & AND & IOS -->|"httpsCallable"| CF
  WEB & AND & IOS -->|"Bearer idToken"| CFW --> GEM
  WEB & AND & IOS -.->|"גיבוי"| FAI --> GEM
  CF --> GEM
  CF <--> TRZ
  CF --> FS
  AND -->|"POST /api/apple-pay + sync token"| HOST --> CF
  IOS -->|"Shortcut POST /api/apple-pay"| HOST
  WEB --> YAH
```

---

## 2. מבנה התיקיות

```
Cal2Save/
├── cal2save-app/            ← האפליקציה עצמה (זה הפרויקט העיקרי)
│   ├── src/
│   │   ├── app/             ← מסכים (Next.js App Router, כל תיקייה = מסך)
│   │   ├── components/      ← רכיבי UI ומודאלים
│   │   ├── context/         ← state גלובלי (Auth, Transactions, Subscription, Theme, Sidebar)
│   │   ├── hooks/           ← useAutoTransactions (קליטה אוטומטית מאנדרואיד)
│   │   ├── lib/             ← firebase.ts, שירותי AI, מניות, עזרים
│   │   └── services/        ← לוגיקה עסקית: מנויים, יועצים, Google Sheets, פענוח תנועות
│   ├── functions/           ← Firebase Cloud Functions (Node 22)
│   ├── cloudflare-ai-proxy/ ← Cloudflare Worker שמחזיק את מפתח Gemini
│   ├── android/             ← פרויקט Capacitor Android (כולל Kotlin נייטיב)
│   ├── ios/                 ← פרויקט Capacitor iOS
│   ├── public/              ← נכסים סטטיים, sw.js, manifest.json, Cal2Save.shortcut, תבנית Excel
│   ├── scripts/             ← סקריפטים: build-shortcut, generate-icons, Apps Script ל-Sheets
│   ├── out/                 ← תוצר build (לא לערוך ידנית)
│   ├── firestore.rules      ← חוקי אבטחה של Firestore (~36KB, מקור אמת להרשאות)
│   ├── firebase.json        ← Hosting, Functions, Rules, rewrites
│   ├── capacitor.config.ts  ← appId: com.cal2save.app, webDir: out
│   ├── codemagic.yaml       ← CI (עותק; ראה סעיף 9)
│   ├── eng/heb.traineddata  ← מודלי OCR ל-tesseract.js (סריקה מקומית)
│   └── SPEC_PAYMENTS_SUBSCRIPTION.md, CHECKLIST_ACCOUNTS_AND_CREDENTIALS.md
├── scraper-service/         ← שירות Express+Puppeteer למשיכת נתוני בנקים (נפרד)
├── codemagic.yaml           ← CI הראשי (עם working_directory: cal2save-app)
└── *.apk                    ← קבצי APK בנויים (לא חלק מהקוד)
```

**סטאק:** Next.js 16.3.6, React 19.2.8, TypeScript, Tailwind 4, Firebase JS SDK 13, Capacitor 6, tesseract.js 7, xlsx, jszip, lucide-react.

---

## 3. מסכים (src/app)

כל מסך מוגן ע"י `AuthGuard` חוץ מ-`/auth`. משתמש לא מחובר מופנה ל-`/auth`; משתמש מחובר שמגיע ל-`/auth` מופנה ל-`/` (או `/advisor` אם הוא יועץ).

| נתיב | קובץ | מה זה |
|---|---|---|
| `/` | `app/page.tsx` → `components/Dashboard.tsx` | דאשבורד ראשי, ווידג'טים (`WidgetSystem.tsx`, `widgetLayouts.ts`) |
| `/auth` | `app/auth/page.tsx` | כניסה / הרשמה / שחזור סיסמה / Google / Apple / טלפון |
| `/verify-email` | `app/verify-email/page.tsx` | אימות אימייל אחרי הרשמה |
| `/analytics` | `app/analytics/page.tsx` | ניתוח הוצאות (יש גם `page.backup.tsx` ישן – לא בשימוש) |
| `/budget` | `app/budget/page.tsx` | הוספת הכנסות והוצאות |
| `/budget-limits` | `app/budget-limits/page.tsx` | תכנון והגבלות תקציב (`SmartAIBudgetBuilder`) |
| `/savings` | `app/savings/page.tsx` | יעדי חיסכון |
| `/travel` | `app/travel/page.tsx` | תקציב חו"ל, מסמכי נסיעה (`TravelDocumentPouchModal`) |
| `/loans` | `app/loans/page.tsx` | משכנתא והלוואות (כולל סריקת לוח סילוקין ב-AI) |
| `/net-worth` | `app/net-worth/page.tsx` | תיק השקעות ומניות (`lib/stockApi.ts`, `lib/stockData.ts`) |
| `/wishlist` | `app/wishlist/page.tsx` | רשימת השהיה |
| `/ai-advisor` | `app/ai-advisor/page.tsx` | צ'אט עם היועץ הפיננסי ה-AI |
| `/advisor` | `app/advisor/page.tsx` | מרחב יועץ פיננסי אנושי (רק `isAdvisor`) |
| `/advisor-link` | `app/advisor-link/page.tsx` | לקוח מתחבר ליועץ אנושי |
| `/hourly` | `app/hourly/page.tsx` | מעקב עבודה שעתית (Shifts) |
| `/calculators` | `app/calculators/page.tsx` | מחשבונים פיננסיים |
| `/subscription`, `/subscription/checkout` | `app/subscription/...` | המנוי שלי ותשלום |
| `/settings` | `app/settings/page.tsx` | הגדרות (כולל `AutoSyncSettings`, Google Sheets) |
| `/privacy` | `app/privacy/page.tsx` | מדיניות פרטיות |

**מעטפת (layout.tsx), לפי סדר:** `ThemeProvider` → `AuthProvider` → `SubscriptionProvider` → `AppProvider` (TransactionContext) → `SidebarProvider` → `SplashScreen`, `AuthGuard`, `MobileNav`, `GlobalTransactionModal`, `GlobalConfirmDeleteModal`, `GlobalAutoSyncWatcher`, `ExpenseReminderWatcher`.
ניווט: `components/Sidebar.tsx` (דסקטופ), `components/MobileNav.tsx` (מובייל).

---

## 4. State גלובלי (src/context)

| קובץ | אחראי על |
|---|---|
| `AuthContext.tsx` (~55KB) | כל ההתחברות: Firebase Auth, פרופיל משתמש ב-`users/{uid}`, שמות משתמש ב-`usernames`, יועצים, אימות טלפון, מחיקת חשבון |
| `TransactionContext.tsx` (~64KB) | **הלב של הנתונים**: תנועות, משמרות, יעדים, טיולים, תקציבים, קטגוריות, כרטיסי אשראי. קורא/כותב את `users/{uid}/data/finances` בזמן אמת (`onSnapshot`), מנהל tokens לקליטה אוטומטית, מזהה כפילויות |
| `SubscriptionContext.tsx` | מאזין ל-`subscriptions/{uid}` ומחליט אם יש גישה (trial / active / ...) |
| `ThemeContext.tsx` | מצב כהה/בהיר |
| `SidebarContext.tsx` | פתיחה/סגירה של הסיידבר |

---

## 5. שירותים ואינטגרציות חיצוניות

### 5.1 Firebase (`src/lib/firebase.ts`)
- פרויקט: `cal2save`. אזור Functions: **`europe-west1`**.
- **Firestore עם cache מקומי מתמיד** (IndexedDB, multi-tab) – האפליקציה עובדת אופליין וקוראת מהדיסק קודם.
- `authDomain` משתנה דינמית: `cal2save.web.app` אם רצים שם, אחרת `cal2save.firebaseapp.com`.
- Auth persistence: `browserLocalPersistence`.
- גם `getStorage` מאותחל (לא ראיתי שימוש מרכזי בו – **הסקה**).

### 5.2 היועץ הפיננסי ה-AI (`src/lib/aiAdvisorService.ts`)
מודל: **Google Gemini** (לא Claude ולא OpenAI). הצ'אט עובר לפי סדר עדיפויות, וכל שלב נופל לבא אם נכשל:

1. **Cloudflare Worker** (`NEXT_PUBLIC_AI_PROXY_URL`) עם `mode: 'advisor_chat'` ו-`Authorization: Bearer <Firebase idToken>`.
2. **Cloud Function** `chatWithFinancialAdvisor` (httpsCallable).
3. **Firebase AI Logic SDK** (`firebase/ai`, `GoogleAIBackend`) ישירות מהלקוח, עם רשימת `CANDIDATE_MODELS`.
4. **תשובה מקומית** מבוססת persona, בלי AI בכלל.

> הערה: ה-docstring מעל `sendAdvisorChatMessage` מונה את AI Logic כשלב 2 ואת ה-Function כשלב 3, אבל בקוד בפועל ה-Function נקראת קודם ו-AI Logic מסומן "Strategy 3" (שורה ~682). הסדר ברשימה כאן הוא לפי הקוד.

- לפני שליחה נדרשת **הסכמה מפורשת** של המשתמש (`consentAccepted`), אחרת נזרקת שגיאה.
- ההקשר שנשלח למודל נבנה ב-`buildSanitizedFinancialSnapshot()`: סכומי הכנסות/הוצאות/חיסכון, תקציבים, יעדים – מעוגלים ומנוקים, לא רשימת תנועות גולמית מלאה (**הסקה חלקית** – לא קראתי את כל הפונקציה).
- Personas ושמות יועץ: `ADVISOR_PERSONAS`, `SUGGESTED_ADVISOR_NAMES`.
- היסטוריית שיחה: מוגבלת, תפקידים `user`/`model`, הודעה עד 2000 תווים, system prompt עד 15000 תווים (גם ב-Worker וגם ב-Function).

### 5.3 סריקת מסמכים ב-AI (`src/lib/aiDocumentClient.ts`)
`analyzeFinancialDocumentSecure()` שולח תמונה/PDF לפענוח. סוגים: `receipt`, `bank_statement`, `mortgage`, `portfolio`.
סדר: Cloudflare Worker ← גיבוי: Cloud Function `analyzeFinancialDocument`. הפרומפטים (בעברית) זהים ב-`worker.js` וב-`functions/index.js`, **אז שינוי בפרומפט צריך להיעשות בשני המקומות**.
בנוסף יש OCR מקומי עם tesseract.js (`eng/heb.traineddata`) – **הסקה** שהוא משמש ב-`ReceiptScannerModal` / `BankStatementScannerModal`.

### 5.4 Cloudflare Worker (`cloudflare-ai-proxy/worker.js`)
- שם: `cal2save-ai-proxy`. הסוד `GEMINI_API_KEY` שמור כ-Worker Secret.
- מאמת כל קריאה מול Firebase Identity Toolkit (`accounts:lookup`) עם ה-idToken.
- CORS מותר רק ל: `cal2save.web.app`, `cal2save.firebaseapp.com`, `localhost:3000`, `capacitor://localhost`, `http://localhost`.
- מנסה כמה מודלי Gemini ברצף (רשימת `chatModels` / `candidateModels`) עד שאחד מצליח.
- פריסה: `wrangler deploy` מתוך התיקייה (**הסקה**, אין סקריפט).

### 5.5 Cloud Functions (`functions/index.js`, Node 22, europe-west1)

| פונקציה | סוג | תפקיד |
|---|---|---|
| `analyzeFinancialDocument` | onCall | פענוח מסמך/תמונה ב-Gemini (512MiB, 60s) |
| `chatWithFinancialAdvisor` | onCall | צ'אט יועץ AI (256MiB, 45s) |
| `createCheckoutSession` | onCall | פתיחת סשן תשלום Tranzila |
| `exchangeCheckoutCode` | onCall | החלפת קוד חזרה מהסליקה |
| `processWebSubscription` | onCall | עיבוד תשלום מנוי |
| `tranzilaWebhook` | onRequest | Webhook מ-Tranzila |
| `cancelSubscription` | onCall | ביטול חידוש |
| `getSubscriptionStatus` | onCall | סטטוס מנוי |
| `scheduledSubscriptionRenewal` | onSchedule | **כל יום 03:00 שעון ישראל** – חידוש מנויים |
| `logApplePayExpense` | onRequest | קליטת תנועה אוטומטית (Apple Pay / אנדרואיד). נגיש דרך Hosting ב-`/api/apple-pay` ו-`/api/wallet-ingest` |

קבצי עזר: `subscriptionService.js`, `tranzilaGateway.js` (טוקניזציה, חיוב חוזר, אימות חתימה, **מצב Sandbox/Mock כשאין פרטי הגדרה**), `merchantCategorizer.js` (סיווג אוטומטי לפי שם בית עסק).
סודות בצד שרת (משתני סביבה): `GEMINI_API_KEY`, `TRANZILA_SUPPLIER`, `TRANZILA_PASSWORD`, `TRANZILA_WEBHOOK_SECRET`. קיים `functions/.env` – לא נקרא.

### 5.6 קליטה אוטומטית של תנועות
**Android:** קוד Kotlin ב-`android/app/src/main/java/com/cal2save/app/`:
- `FinanceNotificationListener.kt` – מאזין להתראות של אפליקציות בנק/אשראי/Wallet.
- `NativeTransactionParser.kt` – מפענח את ההתראה לסכום/בית עסק/כרטיס.
- `NotificationBridgePlugin.kt` – פלאגין Capacitor שחושף ל-JS: הרשאות, תור תנועות ממתינות, הגדרות webhook, פטור מחיסכון סוללה.
- בצד ה-JS: `src/hooks/useAutoTransactions.ts`. ברירת מחדל ל-endpoint: `https://cal2save.web.app/api/apple-pay`.

**iOS:** Apple Shortcut (`public/Cal2Save.shortcut`, נבנה ע"י `scripts/build-shortcut.js`) שמופעל באוטומציית Wallet ושולח POST ל-`/api/apple-pay`. מדריך משתמש: `components/ApplePayGuideModal.tsx`.

**הזרימה בשרת (`logApplePayExpense`):**
1. מאמת **sync token** מול `api_tokens/{token}` (Header `Authorization: Bearer`, או `X-Sync-Token`, query, או body).
2. אידמפוטנטי לפי `eventId` – אותה תנועה לא נכנסת פעמיים.
3. מוסיף את התנועה בטרנזקציה אטומית ישירות ל-`users/{uid}/data/finances`.
4. הלקוח גם מזהה כפילויות (`findMatchingAutoTransaction` ב-TransactionContext: אותו סכום, הפרש עד 5 דקות, אותו כרטיס/בית עסק).

ה-token נוצר ומוחלף בלקוח (`TransactionContext`, נשמר ב-`api_tokens` וב-`users/{uid}.syncToken`).
יש גם האזנה ל-`apple_pay_inbox` בלקוח – **הסקה**: מנגנון ישן/מקביל לתור נכנס.

### 5.7 מנויים ותשלומים
- ספק סליקה: **Tranzila** (ישראלי). פרטים מלאים ב-`SPEC_PAYMENTS_SUBSCRIPTION.md`.
- לקוח: `src/services/subscriptionService.ts` + `SubscriptionContext.tsx`.
- סטטוסים: `trial | active | past_due | canceled | expired`. מקורות: `trial | tranzila | apple_iap | google_play | promo`.
- שדות המנוי ב-`users/{uid}` (`subscriptionStatus` וכו') **נעולים בחוקי Firestore** – רק השרת יכול לשנות אותם.

### 5.8 Google Sheets
`services/googleSheetsSyncService.ts`, `googleSheetsContract.ts`, `appsScriptCode.ts`, `components/GoogleSheetsSyncModal.tsx`, `scripts/caltosave_google_sheets_sync.gs`. סנכרון דו-כיווני דרך Google Apps Script שהמשתמש מתקין בגיליון שלו (**הסקה** מהשמות; לא קראתי את כל הקוד). `googleSheetsAPI.ts` משתמש ב-`NEXT_PUBLIC_GOOGLE_SHEETS_ID`.

### 5.9 יועץ פיננסי אנושי (Pro)
`services/advisorClientsService.ts`, `advisorExcelService.ts`, מסכים `/advisor`, `/advisor-link`.
יועץ נרשם עם `isAdvisor`, מקבל `advisorCode` (ב-`advisors/{code}`). לקוח מתחבר אליו ונוצר `advisor_links/{advisorUid}_{clientUid}` – רק דרך הקישור הזה יועץ יכול לראות נתוני לקוח.

### 5.10 מחירי מניות (`src/lib/stockApi.ts`)
Yahoo Finance (`query1.finance.yahoo.com/v8/finance/chart`) דרך **פרוקסי CORS ציבוריים** (`proxy.corsfix.com`, `api.allorigins.win`). `stockData.ts` (~240KB) הוא רשימת מניות סטטית.

### 5.11 תזכורות והתראות
- `services/expenseReminderService.ts` + `ExpenseReminderWatcher.tsx`: תזכורת כל יומיים לסווג הוצאות. דרך פלאגין נייטיב באנדרואיד, Service Worker בדפדפן, או fallback בתוך האפליקציה. מצב נשמר ב-localStorage.
- `PaydayReminder.tsx` + `lib/paydayUtils.ts`: תזכורת יום משכורת.
- `public/sw.js`: cache אופליין (`CACHE_NAME = 'cal2save-offline-v12'`), push, notificationclick.

### 5.12 scraper-service (נפרד)
Express + Puppeteer + `israeli-bank-scrapers`, מיועד ל-Cloud Run באזור `me-west1`. Endpoints: `/health`, `/api/sync/providers`, `/api/sync/start`, `/api/sync/submit-otp`.
**לא מצאתי שום הפניה אליו מתוך `cal2save-app/src`**, כלומר כרגע הוא לא מחובר לאפליקציה.

---

## 6. מודל נתונים (Firestore)

ברירת המחדל בחוקים: **הכול חסום** (`match /{document=**}`), וכל אוסף נפתח במפורש.

| נתיב | תוכן | מי כותב |
|---|---|---|
| `users/{uid}` | פרופיל: uid, email, username, displayName, phone, role, isAdvisor, advisorCode, syncToken, createdAt, שדות מנוי (נעולים) | הלקוח (בעלים בלבד) + השרת |
| `users/{uid}/data/finances` | **מסמך אחד** עם מערכים: `transactions`, `shifts`, `goals`, `trips`, `sharedBudgets`, `customCategories`, `paymentCards`, `deletedTransactionIds`, `updatedAt` | הלקוח + `logApplePayExpense` |
| `users/{uid}/data/mortgage` | משכנתא/הלוואות | הלקוח |
| `users/{uid}/data/portfolio` | תיק השקעות | הלקוח |
| `users/{uid}/data/wishlist` | רשימת השהיה | הלקוח |
| `usernames/{username}` | מיפוי שם משתמש → משתמש (לכניסה עם שם משתמש) | הלקוח בהרשמה |
| `api_tokens/{token}` | `{uid, active}` – טוקן לקליטה אוטומטית | הלקוח |
| `apple_pay_inbox/{eventId}` | תור תנועות נכנסות | שרת/לקוח |
| `advisors/{advisorCode}` | פרטי יועץ | הלקוח (יועץ) |
| `advisor_links/{advisorUid}_{clientUid}` | קישור יועץ-לקוח | הלקוח |
| `subscriptions/{uid}` | מצב מנוי | שרת בלבד |
| `subscription_orders`, `checkout_sessions`, `subscription_events` | תשלומים ולוגים | שרת בלבד |

**מבנה Transaction** (`TransactionContext.tsx`): `id, amount, type ('income'|'expense'), isFixed, category, date, paymentMethod, merchant?, note?, cardLast4?, cardLabel?, cardId?, currency?, eventId?, occurredAt?, capturedAt?, source ('wallet'|'manual'|'android'|'bank'|'sms'|'card_app'), autoChannel?, updatedAt?`.

**אחסון מקומי:** Firestore IndexedDB cache, ו-localStorage עבור הגדרות (`c2s_*`, `cal2save_portfolio_*`, `c2s_active_user_session`).

> ⚠️ **סיכון מבני:** כל התנועות של משתמש יושבות במערך בתוך מסמך Firestore יחיד. ל-Firestore יש מגבלה של **1MB למסמך**. משתמש כבד (אלפי תנועות + טיולים) עלול להגיע למגבלה, ואז כל שמירה תיכשל. זה המקום הראשון לבדוק אם "שמירה הפסיקה לעבוד" אצל משתמש ותיק.

---

## 7. זרימת התחברות (Auth)

```mermaid
sequenceDiagram
  participant U as משתמש
  participant A as /auth (AuthContext)
  participant FA as Firebase Auth
  participant FS as Firestore
  U->>A: הרשמה (אימייל/סיסמה או שם משתמש)
  A->>FS: בדיקת usernames/{username}
  A->>FA: createUserWithEmailAndPassword
  A->>FA: sendEmailVerification
  A->>FS: יצירת users/{uid} + usernames/{username}
  A-->>U: /verify-email
  U->>A: כניסה
  A->>FA: signInWithEmailAndPassword / Google / Apple (Popup, ואם נכשל Redirect)
  FA-->>A: onAuthStateChanged
  A->>FS: טעינת users/{uid}
  A-->>U: AuthGuard → "/" או "/advisor"
```

- ספקים: אימייל+סיסמה, **Google**, **Apple** (`OAuthProvider('apple.com')`), חיבור **מספר טלפון** (`linkWithPhoneNumber` + reCAPTCHA, נרמול מספר ישראלי ב-`normalizeIsraeliPhone`).
- שחזור סיסמה: `sendPasswordResetEmail`.
- התנתקות: `signOut` + ניקוי localStorage.
- מחיקת חשבון: `deleteUser` + מחיקת `users/{uid}`, `data/finances`, `usernames/{username}`.

---

## 8. משתני סביבה וסודות (שמות בלבד)

| משתנה | איפה | שימוש |
|---|---|---|
| `NEXT_PUBLIC_AI_PROXY_URL` | `cal2save-app/.env.local` | כתובת ה-Cloudflare Worker |
| `NEXT_PUBLIC_GOOGLE_SHEETS_ID` | `.env.local` | Google Sheets |
| `NEXT_PUBLIC_SCRAPER_API_URL` | (מוזכר ב-README של scraper) | לא בשימוש בקוד |
| `GEMINI_API_KEY` | Cloudflare Worker Secret + `functions/.env` | Gemini |
| `TRANZILA_SUPPLIER`, `TRANZILA_PASSWORD`, `TRANZILA_WEBHOOK_SECRET` | Functions | סליקה |
| `APP_STORE_CONNECT_*` | Codemagic UI | חתימה ופרסום iOS |

הגדרות Firebase של הווב (apiKey ציבורי וכו') קשיחות בקוד ב-`src/lib/firebase.ts` וב-`worker.js`. זה תקין עבור Firebase (המפתח הזה ציבורי מטבעו), אבל אם מחליפים פרויקט צריך לעדכן בשני המקומות.
`.env*` מוחרגים ב-`.gitignore`.

---

## 9. Build ו-Deploy

| יעד | פקודות |
|---|---|
| פיתוח מקומי | `cd cal2save-app && npm run dev` → http://localhost:3000 |
| Build ווב | `npm run build` → תיקיית `out/` |
| Hosting | `firebase deploy --only hosting` (**הסקה**; `firebase.json` מצביע על `out`) |
| Functions | `firebase deploy --only functions` |
| חוקי Firestore | `firebase deploy --only firestore:rules` |
| AI Worker | `cd cloudflare-ai-proxy && npx wrangler deploy` (**הסקה**) |
| Android מקומי | `npm run build && npx cap sync android && cd android && ./gradlew assembleRelease` |
| iOS / Android ב-CI | **Codemagic**, push ל-`main`: `npm install → npm run build → npx cap sync → pod install / gradlew`. iOS עולה ל-TestFlight. |
| scraper | `gcloud run deploy cal2save-scraper --source . --region me-west1 ...` |

- יש **שני** קבצי `codemagic.yaml`: בשורש (עם `working_directory: cal2save-app`) ובתוך `cal2save-app`. **הסקה:** Codemagic קורא את זה שבשורש הריפו. שינוי ב-CI צריך להיעשות שם.
- Hosting מוסיף headers אבטחה וקובע `no-cache` ל-`sw.js` ול-HTML.
- **חשוב:** כל שינוי בקוד הווב מגיע לאנדרואיד/iOS רק אחרי `npm run build` + `npx cap sync` + build חדש של האפליקציה.

---

## 10. מפת תקלות: "כש-X נשבר, איפה לחפש"

| תסמין | איפה לחפש קודם |
|---|---|
| מסך לבן / "טוען..." אינסופי | `AuthGuard.tsx`, `AuthContext.tsx` (`loading`, `onAuthStateChanged`), `SplashScreen.tsx` |
| לא מצליח להתחבר עם Google/Apple | `AuthContext.tsx` → `signInWithSocialProvider` (Popup ואז Redirect). בדוק Authorized domains ב-Firebase Console, ו-`authDomain` ב-`lib/firebase.ts` |
| מייל אימות לא מגיע | `AuthContext.tsx` → `sendEmailVerification` (יש fallback), תבניות מייל ב-Firebase Console |
| אימות טלפון נכשל | `AuthContext.tsx` → `RecaptchaVerifier` / `linkWithPhoneNumber`, `normalizeIsraeliPhone` |
| שמירת תנועה נכשלת / "Missing or insufficient permissions" | `firestore.rules` → `isValidUserDataDoc` (רשימת שדות מותרים `hasOnly`). שדה חדש שהוספת בקוד ולא בחוקים = נדחה. אחר כך: מגבלת 1MB של `data/finances` |
| נתונים לא מסתנכרנים בין מכשירים | `TransactionContext.tsx` → `onSnapshot` ו-merge, `deletedTransactionIds`. cache אופליין ב-`lib/firebase.ts` |
| תנועות כפולות | `findMatchingAutoTransaction` ב-`TransactionContext.tsx`, ובשרת אידמפוטנטיות לפי `eventId` ב-`logApplePayExpense` |
| קליטה אוטומטית באנדרואיד לא עובדת | הרשאת Notification Access, פטור סוללה, `FinanceNotificationListener.kt`, `NativeTransactionParser.kt` (פורמט התראה של בנק השתנה?), `useAutoTransactions.ts`, ה-sync token ב-`api_tokens` |
| Apple Pay (iOS Shortcut) לא נקלט | ה-Shortcut מצביע ל-`/api/apple-pay`, ה-token תקף ו-`active` ב-`api_tokens`, rewrites ב-`firebase.json`, לוגים של `logApplePayExpense` ב-Cloud Logging |
| סיווג קטגוריה שגוי | `functions/merchantCategorizer.js` (שרת) ו-`src/lib/merchantCategorizer.ts` (לקוח). שני קבצים נפרדים – לעדכן את שניהם |
| יועץ AI לא עונה / עונה "כללי" | לפי הסדר: ה-Worker (CORS, `GEMINI_API_KEY`, idToken), `chatWithFinancialAdvisor`, AI Logic. תשובה גנרית = כל השלבים נכשלו ונפל לתשובה המקומית. בדוק גם שהמשתמש אישר `consentAccepted`. בדוק שמודלי Gemini ברשימה עדיין קיימים |
| סריקת קבלה/דף חשבון/משכנתא נכשלת | `aiDocumentClient.ts` → Worker (סוגי MIME מותרים) → `analyzeFinancialDocument`. הפרומפטים ב-`worker.js` ו-`functions/index.js` |
| מחירי מניות לא מתעדכנים | `lib/stockApi.ts` – פרוקסי CORS ציבוריים (corsfix / allorigins) נופלים לעיתים קרובות |
| תשלום מנוי נכשל | `functions/tranzilaGateway.js` (Sandbox מול Live, משתני `TRANZILA_*`), `tranzilaWebhook`, `subscription_events` ב-Firestore |
| משתמש שילם אבל עדיין חסום | `subscriptions/{uid}` ושדות המנוי ב-`users/{uid}`, `SubscriptionContext.tsx`, ריצת `scheduledSubscriptionRenewal` (03:00) |
| יועץ אנושי לא רואה לקוח | `advisor_links/{advisorUid}_{clientUid}` וחוקיו ב-`firestore.rules` (~שורה 572), `advisorClientsService.ts` |
| Google Sheets לא מסתנכרן | `googleSheetsSyncService.ts`, Apps Script בגיליון של המשתמש, `GlobalAutoSyncWatcher.tsx` |
| שינוי לא מופיע באפליקציית מובייל | לא הורץ `npx cap sync` / build חדש, או cache ישן ב-Service Worker (`CACHE_NAME` ב-`sw.js` – להעלות גרסה) |
| שינוי לא מופיע באתר | cache של `sw.js`; headers ב-`firebase.json`; האם `out/` נבנה מחדש לפני deploy |
| build ב-Codemagic נכשל | `codemagic.yaml` בשורש, גרסת Node 20 ב-CI מול Node 22 ב-Functions, חתימת iOS |
| תזכורות לא קופצות | `expenseReminderService.ts`, הרשאות Notification, `sw.js` |

**איפה רואים לוגים:**
- Cloud Functions: Firebase Console → Functions → Logs (או Google Cloud Logging, אזור europe-west1).
- Worker: Cloudflare Dashboard → Workers → `cal2save-ai-proxy` → Logs (`wrangler tail`).
- לקוח: DevTools בדפדפן; באנדרואיד `chrome://inspect` + Logcat; ב-iOS Safari Web Inspector.

---

## 11. הערות ודברים שכדאי לסדר

1. **מסמך finances יחיד** – הסיכון הגדול ביותר לטווח ארוך (מגבלת 1MB). שווה לפצל לתת-אוסף `transactions`.
2. **לוגיקה כפולה** – פרומפטים של AI ב-Worker וב-Function, וסיווג בתי עסק בלקוח ובשרת. קל ששני העותקים יתפצלו.
3. **שני `codemagic.yaml`** – כדאי למחוק את אחד מהם.
4. **קבצים שלא צריכים להיות בתיקייה:** `*.apk` בשורש, `firebase-debug.log` (~186KB), `analytics/page.backup.tsx`, `out/`, `.next/`. רובם כבר ב-`.gitignore`.
5. **scraper-service לא מחובר** – או לחבר או להוציא מהריפו כדי לא לבלבל.
6. **פרוקסי CORS ציבוריים למניות** – לא אמינים ושולחים בקשות דרך צד שלישי.
7. **README** של `cal2save-app` הוא עדיין ברירת המחדל של create-next-app.
8. ה-AI כיום הוא Gemini. חיבור Claude (כפי שתוכנן) ייכנס במקום/לצד שלב 1 ב-Worker וב-`chatWithFinancialAdvisor`.
