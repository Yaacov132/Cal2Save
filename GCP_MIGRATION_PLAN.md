# Cal2Save – תוכנית מעבר מ-Firestore ל-Cloud SQL (Postgres) + BigQuery

> נכתב ב-7.12.2026. תכנון בלבד: שום קוד לא שונה ושום דבר לא נפרס.
> מבוסס על `FIREBASE_DEPENDENCIES.md`, `AUDIT_REPORT.md`, `AI_GATEWAY_PLAN.md`, `ARCHITECTURE.md` ועל קריאה של הקוד הנוכחי ב-`cal2save-app/` (כולל `firestore.rules`, `TransactionContext.tsx`, `functions/`).
> מחירים נבדקו מול דפי המחירים הרשמיים של Google ו-Supabase בדצמבר 2026. מחירי Cloud SQL שם הם של אזור Iowa; באירופה ובתל אביב הם בדרך כלל גבוהים בכמה אחוזים, ולכן יש לאמת במחשבון של Google לפני התחייבות.
> כל מה שמסומן **[הסקה]** הוא מסקנה שלי ולא עובדה שבדקתי.

---

## 1. בשורה התחתונה

1. **ההמלצה:** להישאר ב-Google Cloud. Postgres מנוהל ב-**Cloud SQL** למידע התפעולי, **BigQuery** לניתוחים ולדשבורד הניהול, ולהשאיר את **Firebase Auth**, **Cloud Storage** ו-**Hosting** כמו שהם. Cloud Functions נשארות לזרימות שרת (סליקה, קליטת Apple Pay, AI).
2. **השינוי הכי חשוב הוא לא הספק אלא המבנה:** היום כל התנועות של משתמש יושבות במסמך אחד (`users/{uid}/data/finances`, עד 10,000 תנועות, מגבלת 1MB). המעבר מפרק אותו לטבלאות, וזה פותר את בעיית ה-1MB, את ההתנגשויות בין מכשירים ואת הקושי לבנות סיכומים ל-AI.
3. **אין צורך להחליף את Auth.** ה-UID של Firebase נשאר המזהה של המשתמש, אין איפוס סיסמאות ואין מיפוי UID. זה מוריד את הסיכון הגדול ביותר שהיה בתוכנית Supabase.
4. **חדש מאז התוכנית הקודמת:** ל-Firebase יש עכשיו מוצר בשם **Firebase SQL Connect** (לשעבר Data Connect). הוא יושב על Cloud SQL Postgres, מתחבר ל-Firebase Auth, נותן הרשאות לפי משתמש (`@auth`), עדכונים בזמן אמת (`@refresh`) ומטמון בצד הלקוח. זה הכי קרוב למה שהאפליקציה עושה היום עם Firestore, ולכן אני ממליץ לבדוק אותו בניסוי קצר לפני שבונים API משלנו (החלטה ה-2 בסעיף 11).
5. **סדר גודל עלות תשתית (בלי AI):** כ-70–130$ לחודש ב-1,000 משתמשים, כ-250–300$ ב-10,000, כ-800–950$ ב-50,000. עלות ה-AI (מתוך `AI_GATEWAY_PLAN.md`) גבוהה מזה פי 1–3 ונשארת הגורם הדומיננטי.
6. **משך משוער:** 8–12 שבועות עבודה, בשלבים, עם כתיבה כפולה (dual-write) ואפשרות חזרה לאחור בכל שלב. **[הסקה]**

---

## 2. למה GCP ולא Supabase (השוואה קצרה)

שתי האפשרויות הן Postgres, כך שהסכמה בסעיף 4 מתאימה לשתיהן. ההבדל הוא בכל מה שמסביב.

| נושא | GCP (Cloud SQL + BigQuery) | Supabase |
|---|---|---|
| התחברות | Firebase Auth נשאר, ה-UID לא משתנה | או הגירת Auth (סיסמאות scrypt של Firebase, UID חדש) או Firebase כ-third-party auth, כלומר שני ספקים |
| מיקום הנתונים | אותו פרויקט GCP, אפשר אזור תל אביב (`me-west1`) או בלגיה (`europe-west1`, איפה שה-Functions היום) | אזורים של AWS; צריך לבדוק אם יש אזור בישראל |
| ניתוחים | BigQuery מחובר ישירות (Datastream / שאילתות federated), אותו IAM | צריך לייצא החוצה |
| Functions, Scheduler, Secrets, Storage | נשארים, אותו חשבון ואותה חשבונית | Edge Functions ו-pg_cron, או להשאיר חצי ב-Google |
| גישה מהלקוח | דרך API או SQL Connect, לא ישירות למסד | ישירות מהלקוח עם RLS (נוח, אבל כל טעות ב-policy היא חור) |
| זמינות גבוהה, שכפולים, גיבוי לנקודת זמן | מובנה, מתומחר לפי שעה | PITR ב-100$ לחודש, HA בתוכניות גבוהות |
| עלות בקטן | יקר יותר (מינימום מעשי ~50$ למסד אמיתי) | זול יותר (Pro 25$ + compute) |
| עלות בגדול | דומה, עם הנחת התחייבות (CUD) של 25%–52% | דומה |
| נעילה לספק | Postgres סטנדרטי, אפשר לצאת עם pg_dump | Postgres סטנדרטי, אפשר לצאת |

**למה GCP מתאים כאן:** האפליקציה כבר כולה ב-Google (Auth, Functions ב-`europe-west1`, Hosting, Storage, Gemini), דשבורד הניהול כבר רץ על חשבון שירות של Google, והדרישה העסקית כוללת דשבורד עלויות ורווח שמתאים ל-BigQuery. המעבר ל-GCP הוא שינוי של **מסד הנתונים בלבד**, בעוד ש-Supabase הוא שינוי של מסד, Auth, Functions ו-Hosting. זה תואם את ההמלצה של טל כנופף.

**מה מפסידים:** ה-RLS הנוח של Supabase מהלקוח, ומחיר נמוך יותר בשלב 1,000 המשתמשים. ההפרש הוא כמה עשרות דולרים בחודש.

**אלטרנטיבה שלא מומלצת עכשיו:** AlloyDB (Postgres מהיר יותר של Google). יקר משמעותית ומיועד לעומסים גדולים בהרבה מ-50K משתמשים.

---

## 3. ארכיטקטורת יעד

```
 Web / Android / iOS (Capacitor, אותו קוד TypeScript)
        │  Firebase ID token
        ▼
 ┌─────────────────────────────────────────────┐
 │ שכבת גישה לנתונים (אחת מהשתיים, החלטה ה-2): │
 │  א. Firebase SQL Connect  (GraphQL + @auth)  │
 │  ב. API משלנו על Cloud Run (Node/TS)         │
 └─────────────────────────────────────────────┘
        │ IP פרטי, משתמש מסד לפי IAM
        ▼
 Cloud SQL for PostgreSQL  ──(Datastream / ייצוא לילי, בלי שמות ומיילים)──►  BigQuery
        ▲                                                                       │
        │                                                                       ▼
 Cloud Functions / Cloud Run:                                       דשבורד ניהול (admin-dashboard)
  - logApplePayExpense (קליטה)                                       מדדי עלות/רווח, AI usage
  - Tranzila webhook + חידוש יומי (Cloud Scheduler)
  - AI Gateway (קורא סיכומים מוכנים מהמסד)
 Firebase Auth • Cloud Storage (מסמכי נסיעה, תבניות יועץ) • Hosting (כולל /api/apple-pay)
```

עקרונות:
- **הלקוח לא מדבר ישירות עם Postgres.** כל גישה עוברת שכבה שמאמתת את ה-ID token של Firebase.
- **Firestore לא נעלם מיד.** בזמן המעבר הוא מקור האמת, אחר כך גיבוי מסונכרן, ובסוף ארכיון לקריאה בלבד.
- **local-first נשמר.** האפליקציה כבר שומרת הכול ב-localStorage. במקום המטמון האופליין של Firestore מוסיפים תור כתיבות (outbox) עם מזהים שהלקוח יוצר, כך שכל שליחה חוזרת היא upsert בטוח.

---

## 4. סכמה מוצעת

הערות כלליות:
- מפתח המשתמש הוא `uid text` = ה-UID של Firebase. אין טבלת מיפוי.
- סכומים ב-`numeric(14,2)` ולא float. מטבע `char(3)`, ברירת מחדל `ILS`.
- כל טבלה עם `created_at`, `updated_at` (מתעדכן ב-trigger) ו-`deleted_at` למחיקה רכה. מחיקה רכה מחליפה את `deletedTransactionIds` ומאפשרת סנכרון דלתא (`WHERE updated_at > :cursor`).
- מזהים: נשמרים המזהים הקיימים מהלקוח (`id` טקסט בתנועות, מספר ב-trips) כדי שהייבוא יהיה idempotent ושלא יהיו כפילויות בזמן כתיבה כפולה.

### 4.1 משתמשים, משק בית ופרופיל

> **משק בית (household) לא קיים היום בקוד.** `sharedBudgets` הם בעצם מגבלות תקציב לפי קטגוריה של משתמש אחד. אני ממליץ להוסיף `household_id` כבר עכשיו, כשבהגירה כל משתמש מקבל משק בית אישי עם חבר אחד. כך "חשבון משפחתי" בעתיד הוא תוספת חברים ולא הגירה נוספת (החלטה ה-3).

```sql
create table users (
  uid            text primary key,            -- Firebase UID
  email          citext,
  username       citext unique,
  display_name   text,
  photo_url      text,
  phone          text,
  phone_verified boolean not null default false,
  email_verified boolean not null default false,
  auth_provider  text,
  role           text not null default 'user' check (role in ('user','advisor','admin')),
  recovery_email citext,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_login_at  timestamptz,
  deleted_at     timestamptz
);

create table households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default 'משק הבית שלי',
  created_by  text not null references users(uid),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table household_members (
  household_id uuid references households(id) on delete cascade,
  uid          text references users(uid) on delete cascade,
  role         text not null check (role in ('owner','member','viewer')),
  joined_at    timestamptz not null default now(),
  primary key (household_id, uid)
);

create table customer_profiles (           -- מ-users/{uid}/data/customerProfile
  uid text primary key references users(uid) on delete cascade,
  version int, age_range text, family_status text, children_count int,
  region text, occupation text, occupation_field text, housing text,
  income_range text, main_goal text,
  consent_insights boolean, consent_at timestamptz,
  completed_at timestamptz, dismissed_at timestamptz, snoozed_until timestamptz,
  updated_at timestamptz not null default now()
  -- ה-enums מ-firestore.rules הופכים ל-CHECK constraints
);
```

### 4.2 תנועות, קטגוריות, כרטיסים, תקציבים, יעדים, משמרות

```sql
create table payment_cards (
  id text, household_id uuid references households(id),
  name text, last4 char(4), wallet_label text,
  created_at timestamptz default now(), updated_at timestamptz default now(), deleted_at timestamptz,
  primary key (household_id, id)
);

create table categories (                  -- customCategories
  id text, household_id uuid references households(id),
  name text not null, kind text check (kind in ('income','expense')), icon text, color text,
  updated_at timestamptz default now(), deleted_at timestamptz,
  primary key (household_id, id)
);

create table transactions (
  id            text not null,             -- המזהה הקיים מהלקוח
  household_id  uuid not null references households(id),
  created_by    text not null references users(uid),
  type          text not null check (type in ('income','expense')),
  amount        numeric(14,2) not null check (amount >= 0),
  currency      char(3) not null default 'ILS',
  category      text not null,
  is_fixed      boolean not null default false,
  tx_date       date not null,
  occurred_at   timestamptz,
  captured_at   timestamptz,
  payment_method text,
  merchant      text,
  note          text,
  card_id       text,
  card_last4    char(4),
  source        text check (source in ('manual','wallet','android','bank','sms','card_app')),
  auto_channel  text check (auto_channel in ('wallet','sms','card_app')),
  event_id      text,                       -- מזהה קליטה חיצוני
  trip_id       bigint,                     -- תנועת חו"ל (המודל מ-1.12.2026)
  travel_category_id text,
  trip_meta     jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (household_id, id)
);
create unique index tx_event_uq   on transactions (household_id, event_id) where event_id is not null;
create index tx_by_date           on transactions (household_id, tx_date desc) where deleted_at is null;
create index tx_delta_sync        on transactions (household_id, updated_at);
create index tx_by_trip           on transactions (household_id, trip_id) where trip_id is not null;

create table budgets (                     -- sharedBudgets = מגבלה חודשית לפי קטגוריה
  id text, household_id uuid references households(id),
  category text not null, monthly_limit numeric(14,2) not null check (monthly_limit >= 0),
  updated_at timestamptz default now(), deleted_at timestamptz,
  primary key (household_id, id)
);

create table goals  (id text, household_id uuid references households(id), title text, target_amount numeric(14,2),
                     saved_amount numeric(14,2), target_date date, data jsonb,
                     updated_at timestamptz default now(), deleted_at timestamptz, primary key (household_id, id));

create table shifts (id text, household_id uuid references households(id), uid text references users(uid),
                     shift_date date, hours numeric(5,2), rate numeric(10,2), total numeric(14,2),
                     description text, start_time time, end_time time, break_minutes int,
                     transaction_id text, updated_at timestamptz default now(), deleted_at timestamptz,
                     primary key (household_id, id));
```

### 4.3 נסיעות

```sql
create table trips (
  id bigint, household_id uuid references households(id),
  name text, destination text, start_date date, end_date date,
  budget numeric(14,2), currency char(3), meta jsonb,
  updated_at timestamptz default now(), deleted_at timestamptz,
  primary key (household_id, id)
);
create table trip_documents (               -- הקובץ עצמו ב-Cloud Storage, לא במסד
  id text primary key, household_id uuid, trip_id bigint,
  storage_path text not null, mime_type text, size_bytes int, title text,
  created_at timestamptz default now(), deleted_at timestamptz
);
```
זה גם פותר בעיה קיימת: היום מסמכי נסיעה מעל 20KB לא מגובים בענן (`sanitizeTripsForCloud`).

### 4.4 משכנתא, תיק השקעות, רשימת משאלות

בשלב הראשון: טבלה אחת `user_documents(uid, kind, data jsonb, updated_at)` עם `kind in ('mortgage','portfolio','wishlist')`, כמו היום. אלה מסכים עם מעט כתיבות ואין צורך לפרק אותם עכשיו. מפרקים לטבלאות רק כשצריך לשאול עליהם שאילתות (למשל AI על משכנתא).

### 4.5 יועצים וקישור לקוח–יועץ

```sql
create table advisors (
  code text primary key, uid text references users(uid),
  firm text, phone text, template_storage_path text,     -- במקום templateBase64 של 500KB
  created_at timestamptz default now(), updated_at timestamptz default now()
);

create table advisor_links (
  id uuid primary key default gen_random_uuid(),
  advisor_uid text not null references users(uid),
  client_uid  text not null references users(uid),
  advisor_code text not null,
  active boolean not null default true,
  share_history boolean not null default false,
  advisor_notes text default '' check (length(advisor_notes) <= 5000),
  linked_at timestamptz default now(), unlinked_at timestamptz,
  client_seen_advisor_at timestamptz, advisor_activity_at timestamptz,
  created_at timestamptz default now(), updated_at timestamptz default now(),
  unique (advisor_uid, client_uid)
);

create table advisor_tasks (
  id uuid primary key default gen_random_uuid(),
  link_id uuid references advisor_links(id) on delete cascade,
  title text not null check (length(title) between 1 and 120),
  details text, target_amount numeric(14,2), category text, due_date date,
  status text not null check (status in ('open','in_progress','done')),
  progress_note text, created_at timestamptz default now(), updated_at timestamptz default now()
);
```

**שיפור משמעותי:** היום יש פונקציית ענן (`syncAdvisorSnapshotOnFinancesWrite`) שמעתיקה סיכומים חודשיים ותנועות אחרונות ל-`advisor_links/*/months`, ובגלל ההעתקה הזו היועץ ראה נתונים ישנים ב-6.12. ב-Postgres היועץ יכול לקרוא **ישירות** מסיכום חי (view או טבלת סיכום, ראו 4.7), מסונן לפי `share_history` ו-`active`. אין העתקה ואין נתונים ישנים.

### 4.6 קליטה אוטומטית, מנויים ו-AI

```sql
create table api_tokens (                   -- sync token ל-Apple Pay / Android
  token_hash bytea primary key,              -- SHA-256, לא הטוקן עצמו (ממצא מהביקורת)
  uid text references users(uid), active boolean default true,
  created_at timestamptz default now(), last_used_at timestamptz, revoked_at timestamptz
);

create table subscriptions (
  uid text primary key references users(uid),
  plan_id text, status text, valid_until timestamptz, source text,
  auto_renew boolean, current_period_end timestamptz, failed_attempts int default 0,
  provider_token_enc bytea,                  -- cardToken של Tranzila, מוצפן (Cloud KMS)
  updated_at timestamptz default now()
);
create table subscription_orders  (id text primary key, uid text, amount numeric(10,2), currency char(3), status text, created_at timestamptz);
create table checkout_sessions    (id text primary key, uid text, expires_at timestamptz, used_at timestamptz, payload jsonb);
create table subscription_events  (provider_event_id text primary key, received_at timestamptz default now(), payload jsonb); -- idempotency
```

טבלאות התוכניות, המחירים והמכסות של ה-AI (`plans`, `plan_prices`, `entitlements`, `ai_quota_policies`, `trial_policies`, `model_routes`, `model_prices`) נשארות כפי שהוגדרו ב-`AI_GATEWAY_PLAN.md`. שינוי אחד: `ai_usage_events` הגולמי עובר ל-**BigQuery**, וב-Postgres נשאר רק מונה מצטבר למכסה (`ai_quota_usage(uid, period, credits_used)`), כי זה מה שצריך לבדוק בזמן אמת.

### 4.7 טבלת סיכום חודשי (בשביל AI, יועץ ודשבורד)

```sql
create table month_summaries (
  household_id uuid, month char(7),          -- 'YYYY-MM'
  total_income numeric(14,2), total_expenses numeric(14,2), fixed_expenses numeric(14,2),
  tx_count int, by_category jsonb, budget_total numeric(14,2), over_budget numeric(14,2),
  updated_at timestamptz default now(),
  primary key (household_id, month)
);
```
מתעדכנת ב-trigger או בעבודה קצרה אחרי כל כתיבת תנועה. זה מה שמאפשר ליועץ ה-AI לבנות הקשר בשאילתה אחת מהירה במקום לשלוח את כל מערך התנועות מהלקוח, וזה גם עוזר לבעיית האיטיות שנבדקה ב-6.12.

---

## 5. החלפת חוקי האבטחה (`firestore.rules`)

היום האבטחה נאכפת ב-830 שורות של `firestore.rules`. ב-Postgres האכיפה עוברת לשלוש שכבות:

| שכבה | מה היא עושה | מחליפה את |
|---|---|---|
| **1. אימות זהות** | כל בקשה מגיעה עם Firebase ID token; השרת (או SQL Connect) מאמת אותו ושולף `uid`. הלקוח אף פעם לא שולח `uid` בעצמו | `request.auth.uid` |
| **2. הרשאות בשכבת הגישה** | בדיקת סכמה לכל קלט (zod, או טיפוסי GraphQL ב-SQL Connect), רשימת שדות סגורה לכל פעולה, ושאילתות שתמיד מסוננות לפי משק הבית של המשתמש | `hasOnly`, בדיקות אורך וטווח, `isClientAdvisorLinkUpdate` |
| **3. Row Level Security ב-Postgres (הגנה נוספת)** | בתחילת כל טרנזקציה: `SET LOCAL app.uid = '<uid>'`. policies על כל טבלה: שורה נגישה רק אם `household_id` שייך למשק בית ש-`app.uid` חבר בו. גם אם יש באג בשכבה 2, המסד לא יחזיר נתונים של משתמש אחר | default deny |

תרגום של הכללים הספציפיים:
- **שדות מנוי שאסור ללקוח לגעת בהם** → טבלת `subscriptions` נפרדת; לתפקיד המסד של האפליקציה אין הרשאת `UPDATE` עליה בכלל. רק חשבון השירות של הסליקה כותב אליה.
- **שדות שאסור לשנות** (`uid`, `created_at`, `advisor_uid`, `client_uid`) → trigger `BEFORE UPDATE` שזורק שגיאה.
- **הפרדת תפקידים ב-`advisor_links`** (לקוח מעדכן קישור, יועץ רק הערות) → שתי פעולות נפרדות בשכבת הגישה, ו-trigger שבודק אילו עמודות השתנו לפי מי שמחובר. RLS לבד לא מגביל עמודות.
- **מניעת סריקה של `usernames`** (היום קריא בלי התחברות, כולל מייל) → פונקציה `is_username_available(text) returns boolean` בלבד, בלי SELECT על הטבלה ובלי להחזיר מייל. התחברות עם שם משתמש עוברת דרך פונקציית שרת שמחזירה רק הצלחה או כישלון.
- **בדיקות צולבות** (טוקן פעיל לקליטה, קוד יועץ תקין) → פונקציות `SECURITY DEFINER` בשרת.
- **גבולות גודל** → `CHECK` constraints.
- **בדיקות:** לכל כלל מ-`firestore.rules` כותבים בדיקה אוטומטית ("משתמש א' לא רואה תנועה של ב'", "יועץ לא משנה סכום", "לקוח לא משנה advisor_notes") ומריצים אותן לפני כל פריסה. בלי זה, התרגום הוא המקום הכי קל לפתוח בו חור.

ביטול גישה של יועץ, מחיקת חשבון ומחיקת נתונים: `on delete cascade` מכסה את כל הטבלאות, כולל אלה שהיום נשארות יתומות (`mortgage`, `portfolio`, `wishlist`, `api_tokens`, `advisor_links`).

---

## 6. מעבר בשלבים, עם כתיבה כפולה ואפשרות חזרה

### מה מסבך במיוחד
- **אפליקציות ישנות בטלפונים.** אפליקציית Android ו-iOS מכילות את קוד ה-Web בתוכן ולא נטענות מהאתר. גרסה ישנה תמשיך לכתוב ל-Firestore עוד חודשים. לכן הסנכרון Firestore → Postgres חייב להמשיך לעבוד עד שכל המשתמשים בגרסה חדשה, וצריך מנגנון "גרסה מינימלית" שמבקש לעדכן.
- **קליטה אוטומטית ברקע** (Apple Pay, SMS, Android) כותבת בכל רגע, גם בזמן המעבר.
- **סליקה (Tranzila)** חייבת להמשיך בלי הפסקה.

### שלבים

| # | שלב | מה קורה | מקור האמת | איך חוזרים אחורה | זמן משוער |
|---|---|---|---|---|---|
| 0 | **הכנה** | פרויקט staging נפרד; git עם remote; תיקוני האבטחה הדחופים מהביקורת; **שכבת repository בלקוח** (`financesRepo`, `profileRepo`, `advisorRepo`...) כך שכל הגישה לנתונים עוברת דרך ~6 קבצים; גרסה מינימלית ובקשת עדכון באפליקציה | Firestore | אין שינוי בנתונים | 2–3 שבועות |
| 1 | **תשתית** | Cloud SQL ב-staging ואז בייצור; IP פרטי; Secret Manager; כלי migrations; RLS; ניסוי SQL Connect (החלטה ה-2); בדיקות אבטחה | Firestore | מוחקים את המסד, אין משתמשים עליו | 1–2 שבועות |
| 2 | **ייבוא ראשוני (backfill)** | סקריפט שקורא את כל Firestore עם Admin SDK, מפרק את `finances` לשורות, ומכניס ב-upsert לפי המזהים הקיימים. דוח השוואה לכל משתמש: מספר תנועות וסכום לכל חודש | Firestore | מריצים שוב, הוא idempotent | כמה ימים |
| 3 | **כתיבה כפולה ברקע (shadow)** | פונקציית ענן `onDocumentWritten` על `finances` ושאר המסמכים מחשבת הבדלים ומעדכנת את Postgres (אותה שיטה כמו `advisorSnapshotSync` הקיימת, כך שאין שינוי בלקוח). בדיקת התאמה לילית שמתריעה על הבדלים | Firestore | מכבים את הפונקציה | 1–2 שבועות, ואז שבוע ריצה |
| 4 | **מעבר קריאה וכתיבה לפי קבוצות** | דגל לפי משתמש: יעקב קודם, אחר כך 5%, 25%, 100%. משתמש בקבוצה קורא וכותב דרך שכבת הגישה החדשה ל-Postgres, ו**שינויים מסונכרנים בחזרה ל-Firestore** (סנכרון הפוך) כדי שחזרה תהיה אפשרית | Postgres למשתמשים בקבוצה | מכבים את הדגל; Firestore עדכני בזכות הסנכרון ההפוך | 2–3 שבועות |
| 5 | **פונקציות שרת** | `logApplePayExpense` כותב ל-Postgres עם `INSERT ... ON CONFLICT (household_id, event_id)`; Tranzila webhook וחידוש יומי עוברים ל-Postgres **באותו יום**, כשהחידוש מושבת בצד הישן; AI Gateway קורא מ-`month_summaries` | Postgres | חזרה לגרסת הפונקציה הקודמת; נתוני מנויים נבדקים מול Tranzila | 1–2 שבועות |
| 6 | **BigQuery ודשבורד** | ייצוא לילי (או Datastream) של נתונים בלי שמות ומיילים; הדשבורד עובר לקרוא מ-BigQuery; `ai_usage_events` נכתב ל-BigQuery | — | הדשבורד יכול לחזור לקרוא מ-Firestore | שבוע |
| 7 | **סגירה** | אחרי 30–60 יום יציבים וכשגרסה מינימלית נאכפת: Firestore עובר לקריאה בלבד, ייצוא מלא ל-Cloud Storage, שמירה 90 יום, הסרת הקוד הישן מהלקוח | Postgres | שחזור מהייצוא | שבוע |

**מה נשאר ב-Firestore גם אחרי המעבר (אופציונלי):** מסמך קטן `signals/{uid}` עם מונה גרסה שהשרת מעלה אחרי כל כתיבה. הלקוח מאזין לו ב-`onSnapshot` ומושך רק את מה שהשתנה. זה נותן סנכרון חי בין מכשירים בעלות זניחה, אם SQL Connect לא ייתן את זה בעצמו (`@refresh`).

---

## 7. 2,000 משתמשי AI בו זמנית – מה זה אומר למסד

**[הסקה, חישוב גס]** 2,000 שיחות פעילות, הודעה כל ~20 שניות למשתמש = ~100 הודעות בשנייה. עם `month_summaries` כל הודעה צריכה 2–4 שאילתות מהירות לפי אינדקס, כלומר 200–400 שאילתות בשנייה. זה עומס קל ל-Postgres עם 2–4 vCPU.

הצוואר האמיתי הוא **חיבורים** ולא חישוב:
- תשובת AI בזרימה (streaming) מחזיקה חיבור HTTP פתוח 10–30 שניות. **אסור שהיא תחזיק חיבור למסד באותו זמן.** הכלל: שולפים הקשר, משחררים את החיבור, ורק אז קוראים למודל.
- Cloud Run יכול לעלות להרבה מופעים. צריך להגביל: מספר מופעים מקסימלי × גודל pool לכל מופע < `max_connections` של המסד, או להשתמש ב-connection pooling (PgBouncer, או ה-pooling המנוהל של Cloud SQL אם בוחרים במהדורה שתומכת בו; לאמת).
- רישום שימוש AI הולך ל-BigQuery בכתיבה אסינכרונית, לא למסד התפעולי.
- ה-AI Gateway תוכנן ב-`AI_GATEWAY_PLAN.md` על Cloudflare Worker. Worker לא יכול להגיע ל-IP פרטי של Cloud SQL, ולכן יצטרך לקרוא ל-API. אפשרות פשוטה יותר: להעביר את ה-Gateway ל-Cloud Run באותו אזור (החלטה ה-7).

---

## 8. הערכת עלויות חודשיות (תשתית בלבד, בלי AI)

הנחות **[הסקה]**: 40% מהמשתמשים פעילים ביום; ~100 תנועות למשתמש בחודש; ~1KB לתנועה כולל אינדקסים (≈1.2MB למשתמש בשנה); ~200 קריאות API למשתמש פעיל ביום. מחירי מחירון של Google (Iowa), בדולרים. באירופה ובתל אביב בדרך כלל קצת יותר.

| רכיב | 1,000 משתמשים | 10,000 משתמשים | 50,000 משתמשים |
|---|---|---|---|
| **Cloud SQL** | 1 vCPU / 3.75GB, בלי HA, 20GB SSD: **~55$** (עם HA: ~105$) | 2 vCPU / 8GB **עם HA**, 50GB: **~225$** (עם התחייבות לשנה: ~175$) | 4 vCPU / 16GB עם HA + שכפול לקריאה 2 vCPU, 200GB: **~610$** (עם התחייבות לשנה: ~470$) |
| גיבויים ו-PITR | ~2$ | ~5$ | ~20$ |
| Cloud Run / Functions (API, קליטה, סליקה) | ~10–20$ | ~40–60$ | ~200–250$ |
| BigQuery | 0$ (בתוך החינמי: 1TiB שאילתות ו-10GiB אחסון לחודש) | ~0–5$ | ~20–50$ |
| העברה לאנליטיקה (Datastream או ייצוא לילי) | 0$ (ייצוא לילי) | ~0–10$ | ~10–40$ |
| Firebase Auth | 0$ | 0$ | 0$ עד 50,000 משתמשים פעילים בחודש; מעל זה ~0.0055$ למשתמש. SMS לישראל 0.19$ להודעה |
| Storage + Hosting | ~1–5$ | ~5–15$ | ~20–50$ |
| **סה"כ תשתית** | **~70–130$** | **~250–300$** | **~800–950$** |
| להשוואה: Supabase (Pro + compute + PITR) | ~40–50$ | ~225–250$ | ~350–600$ + HA |
| להשוואה: AI (מ-`AI_GATEWAY_PLAN.md`, הנחה בסיסית) | ~53$ | ~533$ | ~2,650$ |

מסקנות:
- ב-1,000 משתמשים GCP יקר בכמה עשרות דולרים. ב-10,000 ההבדל כמעט נעלם, וב-50,000 Supabase זול יותר על הנייר אבל בלי HA ובלי BigQuery.
- ה-AI הוא ההוצאה הגדולה בכל קנה מידה. ההחלטה בין GCP ל-Supabase לא משנה את הכלכלה של המוצר.
- **שווה לבדוק:** אם Firebase SQL Connect נבחר, Google נותנים 90 יום ניסיון חינם למופע Postgres קטן, וחיוב לפי פעולות (מ-0.90$ למיליון פעולות). זה עשוי להוריד את עלות ה-API.
- הערה: אני לא יודע מה החשבון הנוכחי של Firestore. כדאי להוציא אותו מהקונסולה לפני ההחלטה כדי להשוות.

---

## 9. סיכונים

| # | סיכון | השפעה | צמצום |
|---|---|---|---|
| 1 | אובדן או שכפול תנועות בזמן המעבר | חמור, זה כסף של משתמשים | מזהים קבועים מהלקוח + upsert; `UNIQUE(event_id)`; דוח התאמה לילי לכל משתמש; מעבר לפי קבוצות |
| 2 | אפליקציות ישנות בטלפון ממשיכות לכתוב ל-Firestore | נתונים לא מגיעים ל-Postgres | סנכרון Firestore → Postgres נשאר עד אכיפת גרסה מינימלית |
| 3 | חור אבטחה בתרגום החוקים (בעיקר יועץ–לקוח, usernames, קליטה בלי התחברות) | דליפת מידע פיננסי | שלוש שכבות (סעיף 5), בדיקות אוטומטיות לכל כלל, בדיקת אבטחה לפני כל שלב |
| 4 | אובדן מטמון אופליין וזמן אמת של Firestore | חוויה איטית, התנגשויות | outbox בלקוח; `signals/{uid}` או `@refresh` של SQL Connect |
| 5 | הפסקה בסליקה או חיוב כפול | הכנסות ואמון | מעבר ביום אחד, חידוש מושבת בצד אחד; idempotency לפי `provider_event_id` |
| 6 | `tranzilaGateway.js` מזהה ייצור לפי משתני סביבה של GCP | מצב mock בייצור אם הקוד זז ל-Cloud Run | משתנה `TRANZILA_ENV` מפורש, ונכשל סגור אם חסר |
| 7 | עומס חיבורים בשיא AI | שגיאות 5xx | שחרור חיבור לפני קריאה למודל, pooling, הגבלת מופעים |
| 8 | אין staging ואין בדיקות היום | שינויים נכנסים ישר לייצור | שלב 0 הוא תנאי לכל השאר |
| 9 | עלות קבועה גבוהה יותר בהתחלה | ~50–100$ לחודש יותר | בלי HA בשלב 1,000 משתמשים, HA מ-~3,000 משתמשים או מתשלום ראשון |
| 10 | URL צרוב `cal2save.web.app/api/apple-pay` | קליטה נשברת | נשאר כ-rewrite של Hosting לפונקציה החדשה, לא משנים את הכתובת |

---

## 10. מה לא משתנה

- Firebase Auth (אימייל, Google, Apple, טלפון), ה-UID של המשתמשים, מסך ההתחברות.
- Cloud Storage למסמכי נסיעה (רק עוברים לשמור את כל הקבצים שם, לא חלק).
- Hosting והכתובות הציבוריות.
- זרימת ה-Shortcut של iOS ושל Android.
- דשבורד הניהול נשאר אפליקציה נפרדת שרק יעקב רואה, ומקבל מקור נתונים טוב יותר.

---

## 11. החלטות פתוחות ליעקב

| # | החלטה | ההמלצה שלי | למה |
|---|---|---|---|
| 1 | **אזור** | `europe-west1` (בלגיה), כמו ה-Functions היום | אין צורך להעביר Functions; ההשהיה לישראל סבירה. תל אביב (`me-west1`) עדיף רק אם יש דרישה חוקית או עסקית שהמידע יישב בישראל |
| 2 | **שכבת גישה** | ניסוי של 3–5 ימים עם **Firebase SQL Connect** על תנועות. אם `@auth`, `@refresh` והמטמון עובדים טוב בתוך Capacitor, משתמשים בו לגישת הלקוח. אחרת API משלנו על Cloud Run | SQL Connect הכי קרוב למודל של Firestore ויכול לחסוך שבועות; אבל הוא חדש ומבוסס GraphQL |
| 3 | **משק בית עכשיו?** | כן, עמודת `household_id` מהיום הראשון, עם משק בית של אדם אחד לכל משתמש | הוספה אחר כך היא הגירה נוספת על כל הטבלאות |
| 4 | **HA (זמינות גבוהה) מההתחלה?** | לא בשלב 1,000 משתמשים; כן מ-~3,000 או מהלקוח המשלם הראשון | חוסך ~50$ לחודש בהתחלה |
| 5 | **מתי להתחיל** | אחרי ייצוב Firebase הנוכחי (התיקונים הפתוחים שלא נשמרו ב-git) ושלב 0 | בלי staging ו-git מסודר, אי אפשר לבצע מעבר בטוח |
| 6 | **אנליטיקה** | להתחיל בייצוא לילי ל-BigQuery, לעבור ל-Datastream רק אם צריך נתונים בזמן אמת | פשוט וכמעט חינם |
| 7 | **מיקום AI Gateway** | להעביר מ-Cloudflare Worker ל-Cloud Run באותו אזור כמו המסד | גישה ישירה למסד ול-BigQuery, ספק אחד |
| 8 | **מדיניות גרסה מינימלית** | לחסום גרסאות ישנות 30 יום אחרי שגרסה חדשה בחנויות | אחרת חייבים לתחזק את הסנכרון מ-Firestore לנצח |
| 9 | **התחייבות לשנה (CUD)** | רק אחרי 3 חודשים של שימוש יציב | 25% הנחה, אבל קשה לשנות גודל |
| 10 | **Supabase** | לסגור את האפשרות רשמית | הסכמה זהה, אז אם יתברר שצריך, המעבר אפשרי בעתיד |
| 11 | **עלות Firestore היום** | להוציא מהקונסולה את החשבון החודשי | להשוואה אמיתית מול הטבלה בסעיף 8 |

---

## 12. מקורות

- [Cloud SQL pricing](https://cloud.google.com/sql/pricing?hl=en)
- [BigQuery pricing](https://cloud.google.com/bigquery/pricing)
- [Identity Platform / Firebase Auth pricing](https://cloud.google.com/identity-platform/pricing)
- [Firebase SQL Connect (לשעבר Data Connect), אפריל 2026](https://firebase.blog/posts/2026/04/whats-new-sql-connect)
- [Supabase pricing](https://supabase.com/pricing)
- מסמכי הפרויקט: `FIREBASE_DEPENDENCIES.md`, `AUDIT_REPORT.md`, `AI_GATEWAY_PLAN.md`, `ARCHITECTURE.md`
