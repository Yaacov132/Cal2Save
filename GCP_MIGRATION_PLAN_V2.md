# Cal2Save – תוכנית מיגרציה V2: Firestore → Cloud SQL (Postgres) עם אפס אובדן פעולות

> 7.12.2026. **תכנון בלבד.** לא שונה קוד, לא הוקמה תשתית, לא הורץ שום דבר מהפקודות. הקבצים שנקראו נקראו לקריאה בלבד (ראו סעיף 8).
> מחליף את `GCP_MIGRATION_PLAN.md` ו-`GCP_EXECUTION_PLAN.md` (V1). הפקודות המדויקות נמצאות ב-[`V2_COMMANDS_APPENDIX.md`](V2_COMMANDS_APPENDIX.md), עם סימון מה אומת מול התיעוד הרשמי ומה עדיין צריך אימות.
> **[אומת]** = נבדק מול תיעוד/מחירון רשמי ב-7.12.2026. **[הסקה]** = מסקנה שלי, לא נבדקה. **[לאמת]** = צריך לבדוק לפני ביצוע.

---

## 0. תקציר

1. **הכיוון נשאר:** Cloud SQL Postgres + שכבת Data Access, Firebase Auth/Storage/Hosting נשארים. מה שנוסף ב-V2 הוא **מנגנון שמבטיח שאף פעולה שאושרה ללקוח לא הולכת לאיבוד**, גם בחזרה לאחור.
2. **הלב של V2: Change Journal + Transactional Outbox ב-Postgres.** כל שינוי (יצירה, עדכון, מחיקה) נכתב באותה טרנזקציה עם רשומת journal, עם מספר גרסה **שהשרת** מקצה לכל משק בית (לא שעון המכשיר). הלקוח מקבל "אושר" רק אחרי commit. ה-journal משמש גם כזרם סנכרון, גם כבסיס ל-Replay, וגם (דרך Pub/Sub) כארכיון חיצוני שמגן מפני אובדן המסד עצמו.
3. **המעבר ברמת משק בית, לא מכשיר.** לכל משק בית יש מצב ניתוב (`FS_ACTIVE` → `PG_ACTIVE`) עם `epoch` שמונע כתיבה כפולה. מעבר וחזרה עוברים דרך הקפאה קצרה, ניקוז, אימות ברמת רשומה, ורק אז החלפת ניתוב.
4. **חזרה ל-Firestore רק אחרי Replay + אימות.** מעבר ל-1MB: חזרה למבנה המונוליטי אפשרית רק למשקי בית קטנים מ-~600KB. למשקי בית גדולים אין "חזרה ל-Firestore", ובמקומם יש **שחזור בתוך Postgres** (PITR + Replay מארכיון ה-journal). זה מוסבר בסעיף 3.3, והוא תלוי במספר שנמדוד בייצור (מפקד גדלים, צעד 1).
5. **גיבוי הוא "מאומת" רק אחרי תרגיל שחזור** בסביבת DR מבודדת. הגיבוי הקיים בתוכנית V1 (`gcloud firestore export` רגיל) **אינו עקבי לנקודת זמן**, ולכן הוחלף (סעיף 4).
6. **הרשאות:** תיקנתי טעות שלי ב-V1: משתמש שנוצר ב-`gcloud sql users create` מקבל אוטומטית את התפקיד `cloudsqlsuperuser` **[אומת]**. ב-V2 התפקידים נוצרים ב-SQL ובלי תפקיד זה, וה-API מתחבר עם IAM בלי סיסמה (סעיף 5).
7. **אבטחת git:** נמצא שהמפתח הפרטי של Apple (`AuthKey_...p8`) בשורש הפרויקט **אינו ב-.gitignore**, כך ש-`git add .` היה מכניס אותו. אין מפתחות מובנים בהיסטוריה לפי סריקה ראשונית (סעיף 8). עדיין לא נוצר remote.
8. **עלות (ייצור + staging + גיבוי + תעבורה + ניטור):** ~150$ לחודש ב-1,000 משתמשים, ~320$ ב-10,000, ~1,000$ ב-50,000, כולל HA. עלויות ה-AI נפרדות (סעיף 10).
9. **משך משוער:** 14–18 שבועות (V1 היה 10–14), בעיקר בגלל תרגילי שחזור וחזרה, בדיקות חובה ותקופות ריצה שקטות.
10. **החלטות פתוחות שדורשות אותך:** 14, בסעיף 11. החשובות: סף פרטיות 20 מול 3 (שינוי של החלטה קודמת שלך), HA מהקבוצה השלישית, וארכיון journal חיצוני.

---

## 1. מה השתנה מול V1

### 1.1 לפי הדרישות שלך

| # | דרישה | מה שונה | סעיף |
|---|---|---|---|
| 1 | אפס אובדן ב-Rollback | הוחלף "סנכרון הפוך + סקריפט ייצוא" ב-Journal/Outbox עם Replay, אידמפוטנטיות, tombstones קבועים וחזרה רק אחרי אימות | 2.4, 3 |
| 2 | גיבוי ושחזור מלא | מטריצת גיבוי ל-14 רכיבים, Manifest, ייצוא עקבי עם PITR, כספת נפרדת, תרגיל שחזור | 4 |
| 3 | סנכרון | מקור אמת לכל שלב, **Shadow לפני Backfill**, Revision בצד שרת, מכשירים מרובים וגרסאות ישנות | 2.2–2.6 |
| 4 | אבטחת מסד | 7 תפקידים (התאמתי: 6 + חשבון break-glass), IAM בלי סיסמה, RLS בלי רקורסיה, בידוד זהות ב-pool, AI בלי כתיבה | 5 |
| 5 | Financial Intelligence | בדיקת התאמת הסכמה ל-12 תחומים עתידיים, בלי מימוש | 6 |
| 6 | Admin ופרטיות | הפרדת שכבות, בחינת k=20, Views מול BigQuery | 7 |
| 7 | Git וסודות | סריקה ראשונית (נעשתה), תוכנית סריקה מלאה ו-Rotation | 8 |
| 8 | QA חובה | 34 בדיקות חובה עם חומרה ותנאי חסימה, השוואה ברמת שדה | 9 |
| 9 | בטיחות ייצור | שלוש שערי חסימה מפורשים (אין Cutover בלי Rollback מאומת, אין Cloud SQL בייצור בלי הוכחה ב-staging, אין מחיקת Firestore) | 12 |
| 10 | תוצרים | 10 התוצרים ממופים לסעיפים (טבלה בסוף) | |

### 1.2 תיקונים לטעויות שלי ב-V1

| # | מה היה ב-V1 | הבעיה | התיקון |
|---|---|---|---|
| T1 | `gcloud sql users create c2s_app ...` | משתמשים כאלה נכנסים ל-`cloudsqlsuperuser` (CREATEROLE, CREATEDB, ועוד) **[אומת]**. זה סותר את הדרישה שלך | תפקידים נוצרים ב-SQL עם `CREATE ROLE`, וה-API משתמש ב-IAM (5.1) |
| T2 | `gcloud firestore export` רגיל כגיבוי "נקודת חזרה" | ייצור כזה **אינו snapshot מדויק** וכולל שינויים שבוצעו תוך כדי **[אומת]** | PITR + `--snapshot-time` + גיבוי מתוזמן (4.2) |
| T3 | "סנכרון הפוך רציף ל-Firestore" היה עלול להחזיר מסמך מעל 1MB, ואחר כך "ייצוא לפי צורך" ללא הבטחת אפס אובדן | לא עומד בדרישה | Journal + Replay + שערי אימות (סעיף 3) |
| T4 | Backfill ואחריו Shadow | אירועים שקרו ביניהם עלולים ללכת לאיבוד | Shadow קודם, Backfill אחריו, ושמירת המקסימום לפי `updateTime` של Firestore (2.6) |
| T5 | HA רק מ-~3,000 משתמשים | עם דרישת "אפס אובדן" ופעילות משתמשים אמיתיים על Postgres, מופע בלי HA הוא נקודת כשל | HA מהקבוצה השלישית (5% מהמשתמשים), לפני שמשתמשים אמיתיים תלויים בו |
| T6 | שער "הוכחת התאמה" לא הוגדר | אפשר היה להקים מופע ייצור מוקדם | Cloud SQL בייצור מוקם רק אחרי שערי staging (12) |

### 1.3 מה בקשת הביקורת מציעה ואני ממליץ **לצמצם** (סקאלה של 1K–10K משתמשים)

| נושא | צמצום | נימוק |
|---|---|---|
| תפקיד `c2s_backup` | לא ליצור תפקיד DB. גיבוי מנוהל של Cloud SQL ו-`gcloud sql export` לא צריכים משתמש במסד | פחות משטח תקיפה. אם נוסיף dump לוגי בעתיד, ייווצר אז תפקיד קריאה בלבד |
| תפקיד `c2s_admin` | לא תפקיד קבוע. גישה אנושית (שלך) דרך IAM + proxy, עם audit, ובלי סיסמה קבועה. חשבון `postgres` נעול עם סיסמה בכספת (break-glass) | תפקיד admin קבוע הוא בדיוק מה שמגדיל סיכון |
| Replay מלא של כל ההיסטוריה (Event Sourcing) | ה-journal מחזיק 90 יום ב-Postgres, ובארכיון חיצוני לתמיד. המצב הנוכחי נשמר בטבלאות רגילות (לא מחשבים אותו מחדש מהאירועים) | event sourcing מלא הוא מורכב הרבה יותר, ואינו נחוץ כדי לקיים RPO=0 |
| ייצוא BigQuery מההתחלה | להתחיל ב-Views ב-Postgres, ולעבור ל-BigQuery רק כשיש צורך (סעיף 7) | חוסך רכיב ועלות, ומקטין חשיפת מידע |
| שכפול חוצה-אזורים (cross-region replica) | לא עכשיו. גיבויים בכספת חוצת-אזורים (multi-region) מספיקים לתרחיש אסון אזורי ברמת RTO של שעות | רפליקה שווה כמעט מחיר מופע נוסף (~100–300$ לחודש). שווה כשיש הכנסות |
| בדיקת Clock Skew כדרישה נפרדת לכל רכיב | מספיק בדיקה אחת ברמת ה-API (כל סדר נקבע לפי revision של השרת) + בדיקה ב-Shadow (לפי `updateTime` של Firestore) | אין תלות בשעון המכשיר בכלל, ולכן אין מה לבדוק בכל רכיב |
| Firestore נפרד לכל קבוצת בדיקות | לא לשכפל. staging אחד + DR אחד | |

---

## 2. ארכיטקטורה מעודכנת

### 2.1 תרשים

```
 לקוח (Web / Android / iOS), גרסה v2+            לקוח ישן v1 (מונוליט Firestore)
   │ outbox מקומי (opId לכל פעולה, נשמר עד אישור)        │ כותב ל-Firestore כרגיל
   │ Firebase ID token                                    │
   ▼                                                      ▼
 ┌──────────── API (Cloud Run) ─────────────┐      Firestore (users/{uid}/data/finances ...)
 │ אימות token → uid → household            │            │ onDocumentWritten
 │ בדיקת routing (epoch) • חוקי הרשאה        │            ▼
 │ טרנזקציה אחת: נעילת household.rev ←       │   Shadow Sync (Functions) / Legacy Bridge
 │   שינוי טבלה + שורת journal + outbox      │            │ אותו מסלול כתיבה לתוך ה-API הפנימי
 └──────────────────┬───────────────────────┘            │
                    ▼                                     ▼
        Cloud SQL Postgres (HA מהקבוצה השלישית) ◄─────────┘
        טבלאות + change_journal + outbox + routing
                    │ Outbox Relay (Cloud Run Job, כל ~10 שניות)
                    ▼
        Pub/Sub topic ──► מנוי Cloud Storage ──► כספת (דלי נעול, פרויקט נפרד): ארכיון journal NDJSON
                    
 Firebase Auth • Storage • Hosting • signals/{uid} (Firestore, מונה בלבד, להתראה בין מכשירים)
 גיבויים: כספת בפרויקט נפרד (4) • דשבורד Admin קורא מ-Views בלבד (7)
```

### 2.2 מקור אמת בכל שלב

| שלב | Firestore | Postgres | מקור האמת | מי כותב |
|---|---|---|---|---|
| 0–2 (הכנות, Stage 0) | כותב וקורא | אין | Firestore | לקוח |
| 3 (Shadow + Backfill, ללא משתמשים על PG) | כותב וקורא | **מקבל עותק**, לא נקרא ע"י לקוחות | Firestore | לקוח → Firestore → Shadow → PG |
| 4 (קבוצות A–E, לכל משק בית בנפרד) | משק בית `FS_ACTIVE`: כמו שלב 3 | משק בית `PG_ACTIVE`: **מקור האמת** | **לפי `household_routing.backend`** (אחד בלבד בכל רגע) | `PG_ACTIVE`: API. Firestore של אותו משק בית: רק Legacy Bridge (2.5) |
| 5 (אחרי 100%) | קריאה בלבד, **לא נמחק** | מקור אמת | Postgres | API |

**הכלל:** לכל משק בית יש בכל רגע מקור אמת אחד, והוא רשום ב-`household_routing` ב-Postgres. הלקוח לא מחליט לבד לאן לכתוב.

### 2.3 ניתוב ברמת משק בית (state machine)

```sql
create table household_routing (
  household_id uuid primary key references households(id),
  backend      text not null check (backend in ('firestore','postgres')),
  state        text not null check (state in ('FS_ACTIVE','PREPARING','FREEZE','DRAIN','PG_ACTIVE','ROLLBACK_FREEZE','REPLAY','VERIFY')),
  epoch        bigint not null default 1,   -- עולה בכל החלפת מקור אמת
  cutover_rev  bigint,                       -- ה-rev של ה-journal ברגע המעבר
  fs_watermark timestamptz,                  -- ה-updateTime האחרון של Firestore שנוכל
  updated_at   timestamptz not null default now()
);
```

מעבר `FS_ACTIVE → PG_ACTIVE`:
1. **PREPARING:** תנאי כניסה (כולם חייבים להתקיים): Backfill+Shadow ללא הבדלים לאותו משק בית, כל המכשירים הידועים בגרסה v2+ (4.3 בסעיף 2.5), גודל משק הבית נבדק, Rollback מאומת לגודל הזה (3.3).
2. **FREEZE:** ה-API מחזיר 423 לכתיבות של אותו משק בית (הלקוח שומר ב-outbox, ולא מציג "נשמר"). קצר: יעד < 60 שניות.
3. **DRAIN:** מחכים שכל אירועי Firestore שהתקבלו עד עכשיו ייושמו (lag = 0 לפי `fs_watermark`). אירועי Firestore שמגיעים אחר כך ממכשיר ישן נכנסים ל-Legacy Bridge (2.5).
4. **אימות ברמת רשומה** (9.2): אפס הבדלים לא מוסברים.
5. החלפה אטומית: `backend='postgres', epoch=epoch+1, cutover_rev=<rev נוכחי>`, ואז שיקוף ל-`routing/{uid}` ב-Firestore (לקריאה בלבד של הלקוח).
6. **PG_ACTIVE:** ה-API מקבל כתיבות. כל כתיבה בודקת `epoch` של הבקשה מול הטבלה, ומאחר שהשיקוף ל-Firestore הוא ההחלטה האחרונה, **ה-Postgres הוא התנאי המחייב** ולא ה-Firestore.

חזרה (`PG_ACTIVE → FS_ACTIVE`) מתוארת בסעיף 3.2.

### 2.4 Change Journal ו-Transactional Outbox

```sql
create table households (... , rev bigint not null default 0);  -- מונה גרסה לכל משק בית, בלי חורים

create table change_journal (
  household_id uuid   not null,
  rev          bigint not null,            -- מוקצה ע"י השרת, ברצף, בתוך טרנזקציית הכתיבה
  event_id     uuid   not null,            -- opId מהלקוח, או uuid דטרמיניסטי ממקור חיצוני
  entity       text   not null,            -- 'transaction','trip','goal','shift','budget','card','category','document',...
  entity_id    text   not null,
  op           text   not null check (op in ('create','update','delete')),
  payload      jsonb  not null,            -- המצב אחרי השינוי (create/update) או {} (delete)
  base_rev     bigint,                     -- ה-rev של הפריט שעליו הלקוח התבסס (לזיהוי התנגשות)
  source       text   not null check (source in ('client','legacy_firestore','shadow_firestore','ingest_applepay','ingest_android','backfill','rollback_replay','system')),
  device_id    text,
  client_ts    timestamptz,                -- לתיעוד בלבד. לא קובע סדר
  fs_event_id  text,                       -- מזהה אירוע Firestore, אם קיים
  fs_update_time timestamptz,              -- זמן commit של Firestore (שרת, לא מכשיר)
  conflict     boolean not null default false,
  server_ts    timestamptz not null default now(),
  primary key (household_id, rev),
  unique (household_id, event_id)          -- אידמפוטנטיות
);
create table outbox (household_id uuid, rev bigint, published_at timestamptz, primary key (household_id, rev));
```

טבלאות הנתונים (transactions וכו') מקבלות `rev bigint` (ה-rev של השינוי האחרון בפריט), `deleted_at`, ו-`last_fs_update_time`.

**כלל הכתיבה (בתוך טרנזקציה אחת):**
1. `SELECT rev FROM households WHERE id=$1 FOR UPDATE` (מסדר כתיבות של אותו משק בית).
2. אם `event_id` כבר קיים ב-journal → מחזירים את התוצאה הקודמת (אידמפוטנטי), בלי לשנות כלום.
3. בדיקות קונפליקט (ראו למטה). הקצאת `rev = rev+1`. שינוי הטבלה. שורת journal. שורת outbox.
4. `COMMIT`. **רק אז** ה-API מחזיר 200 עם ה-`rev`. זה "אושר ללקוח".

**מה מונע כל אחת מהבעיות שציינת:**

| דרישה | איך |
|---|---|
| תיעוד יצירה/עדכון/מחיקה | `op` ב-journal, כולל `payload` מלא |
| Idempotency | `unique(household_id, event_id)`; Apple Pay: `event_id` נגזר מ-`eventId` של הקליטה (uuid v5), כך ששליחה כפולה לא יוצרת תנועה כפולה. בנוסף `unique(household_id, event_id)` על transactions כמו ב-V1 |
| אירועים כפולים | אותו מנגנון. אירוע Firestore שמגיע פעמיים (Eventarc הוא at-least-once **[הסקה]**) נחסם לפי `fs_event_id` ולפי `last_fs_update_time` |
| אירועים בסדר שגוי | בפריט שמקורו Firestore: מיישמים רק אם `fs_update_time` > `last_fs_update_time` השמור. בפריט שמקורו API: הסדר הוא `rev` של השרת |
| מניעת החזרת רשומות שנמחקו | **מחיקה רכה קבועה (tombstone):** `deleted_at` נשמר ואינו נמחק פיזית (ניקוי רק אחרי 400 יום **ורק** לאחר אימות שאין מכשיר פעיל שלא סונכרן). יצירה/עדכון של `entity_id` שנמחק נדחים (`410 Gone`), ו-Legacy Bridge לא מחיה מחיקות |
| שחזור שינויים שבוצעו אחרי המעבר | כל השינויים אחרי `cutover_rev` נמצאים ב-journal (ובארכיון החיצוני) |
| שעון המכשיר | משמש רק ל-`occurred_at` (תאריך ההוצאה). **הסדר נקבע רק לפי `rev`** (השרת) ו-`fs_update_time` (Firestore). `client_ts` רחוק מעל 5 דקות מהעתיד מסומן `clock_suspect` ללא השפעה על סדר |

**התנגשויות (Conflict Resolution), לפי סוג:**
- **תנועות פיננסיות הן בעיקר "אירועים":** יצירה ומחיקה. עדכון של פריט שנעשה על בסיס `base_rev` ישן (פריט השתנה בינתיים): ה-API מחיל את העדכון (**האחרון שהגיע לשרת מנצח**) אבל מסמן `conflict=true`, ושומר את הגרסה הקודמת ב-journal, כך שכלום לא אובד וניתן לשחזר ידנית. סכומים לא ממוזגים מספרית.
- **מחיקה גוברת על עדכון** (מונע החייאה).
- **מסמכי הגדרות** (משכנתא, תיק, רשימת משאלות): החלפה של כל המסמך רק אם `base_rev` תואם (compare-and-swap). אחרת השרת מחזיר את הגרסה הנוכחית והלקוח ממזג עם הלוגיקה הקיימת (`mergeLists`), ושולח שוב.
- **נקודות ביקורת (Checkpoints):** `households.rev` (לכל משק בית), `routing.cutover_rev`, `routing.fs_watermark`, ו-hash קנוני לכל משק בית (`reconcile_checkpoint(household_id, rev, sha256)`), שנכתב בכל הרצת אימות. החזרה מותרת רק אם יש checkpoint תקין **באותו rev**.

**Outbox Relay וארכיון חיצוני:** Cloud Run Job קצר (כל ~10 שניות) קורא שורות outbox שלא פורסמו, מפרסם ל-Pub/Sub (עם `ordering_key = household_id`), ומסמן `published_at` רק אחרי אישור. מנוי Cloud Storage כותב NDJSON לדלי הכספת. זה מה שמאפשר לשחזר אחרי אובדן המסד או השחתה לוגית (3.4). **[הסקה]** מחיר זניח (פחות מ-1$ לחודש עד 10K משתמשים).

**כוונון לסקאלה:** כתיבות לאותו משק בית מסודרות בנעילה. זה זניח לחשבונות משפחתיים (כתיבות בודדות לדקה), וקליטת Apple Pay מקבילה נמשכת מילישניות לכל כתיבה.

### 2.5 מכשירים מרובים וגרסאות ישנות

**מה יודעים:** נוסיף `client_devices(uid, device_id, platform, app_version, first_seen, last_seen)` (נכתב ע"י `reportClientVersion`, פונקציה קטנה, צעד 4 בסעיף 12).

**גרסאות:**
- **v1** (הקיימת): כותבת מונוליט ל-Firestore.
- **v2+** (הגרסה הבאה): שכבת Data Access, outbox לקוח, `device_id`, דיווח גרסה, תמיכה בניתוב. אותו קובץ הרצה יכול לעבוד מול Firestore או Postgres לפי הניתוב.

**תנאי כניסה למעבר משק בית:** כל מכשיר שנראה ב-60 הימים האחרונים הוא בגרסה v2+. משק בית עם מכשיר v1 פעיל **לא עובר** עד שיתעדכן, ובינתיים אפשר לשלוח לו הודעה (אימייל) דרך ערוץ שאינו האפליקציה.

**מכשיר v1 "רדום" שמתעורר אחרי המעבר (Legacy Bridge):** הוא ממשיך לכתוב למונוליט ב-Firestore. פונקציית ה-Shadow מזהה שהמשק `PG_ACTIVE` ועוברת למצב Bridge:
- **יצירות חדשות** (מזהה שלא קיים ב-Postgres ולא ב-tombstone): מתקבלות, `source='legacy_firestore'`.
- **מחיקות מפורשות** (המזהה נמצא ב-`deletedTransactionIds` או ברשימת tombstones שבמסמך): מתקבלות רק אם הפריט לא שונה ב-Postgres אחרי `cutover_rev`. אחרת נרשם קונפליקט.
- **עדכונים** של פריט קיים: מתקבלים רק אם הפריט לא שונה אחרי `cutover_rev`. אחרת הם **לא מוחלים**, אלא נרשמים ב-`sync_conflicts` עם המצב של שני הצדדים. (כלום לא אובד, אבל עדיין דורש בדיקה ידנית.)
- היעדר פריט במערך **אינו** מחיקה (כמו שהקוד הקיים עושה, מחיקה רק דרך tombstone).
- **המכשיר הישן לא רואה את השינויים החדשים.** מוצג ל-v1 מה שנשאר במונוליט. לכן אכיפת גרסה מינימלית (`hard_min_version`) תיקבע 60–90 יום אחרי הקבוצה האחרונה.
- **הגבלה כנה:** Legacy Bridge הוא הרכיב הכי עדין בתוכנית. מגבילים אותו במכוון: רק יצירות ומחיקות מפורשות, בלי מיזוג חכם.

**כמה מכשירים של אותו משתמש:** המעבר הוא למשק בית, לכן כל המכשירים עוברים יחד. מכשיר v2 שרואה `routing.backend='postgres'` מפסיק לכתוב ל-Firestore ועובר ל-API. מכשיר שהיה אופליין ויש לו פעולות ב-outbox שולח אותן ל-API עם `opId` (אידמפוטנטי), והן נכנסות לפי סדר ההגעה לשרת.

### 2.6 הפער בין Backfill ל-Shadow Sync

**הפתרון: להפעיל Shadow לפני Backfill.**
1. מפעילים את Shadow Sync. כל אירוע נכתב ל-journal (או לתור `inbox` אם משק הבית טרם יובא) עם `fs_update_time`.
2. מריצים Backfill. כל רשומה מיובאת עם `last_fs_update_time` = ה-`updateTime` של מסמך המקור.
3. **כלל מיזוג יחיד לשני המסלולים:** מיישמים שורה רק אם ה-`updateTime` שלה גדול או שווה לשמור. כך שהסדר בין Backfill לבין אירועי Shadow לא משנה את התוצאה (קומוטטיבי ואידמפוטנטי).
4. אחרי Backfill: **Backfill שני (delta)** שמוודא שלא פוספס דבר (קורא מחדש מסמכים עם `updateTime` אחרי תחילת ה-Backfill הראשון פחות 10 דקות).
5. Eventarc מנסה שוב על כשל, ואם עדיין נכשל, האירוע נכנס ל-`sync_failures` ו-Cloud Tasks מנסה שוב. **גם אם אירוע אבד לגמרי**, ההתאמה הלילית (9.2) תגלה את ההבדל ותתקן.

---

## 3. Rollback ללא אובדן פעולות מאושרות

### 3.1 מה "אושר ללקוח" אומר
פעולה היא "אושרה" כאשר ה-API החזיר 200 אחרי `COMMIT`. מאותו רגע היא ב-Postgres וב-journal. פעולה שלא קיבלה אישור נשארת ב-outbox של הלקוח ותישלח שוב (אידמפוטנטי). שום פעולה לא נחשבת "שמורה" מתחת לתנאי זה. זה גם מה שמסך האישור הקיים (SaveConfirmOverlay) כבר מציג היום מול Firestore.

### 3.2 חזרה מתוכננת (משק בית אחד), בשלבים
1. **`ROLLBACK_FREEZE`:** ה-API מחזיר 423 לכתיבות. הלקוחות שומרים ב-outbox.
2. מוודאים שה-outbox של Pub/Sub התרוקן (`published_at` לכל השורות) ושאין כתיבות Legacy Bridge ממתינות.
3. **`REPLAY`:** מייצרים את המצב ב-Firestore מה-journal ומהטבלאות:
   - משק קטן (3.3 אפשרות א'): בונים את המסמך המונוליטי מחדש מ-snapshot עקבי (`REPEATABLE READ`) של Postgres ב-rev הנוכחי.
   - כל הכתיבות ל-Firestore מסומנות `_origin = 'replay:<rev>'` כדי שה-Shadow יתעלם מהן (מונע לולאה).
4. **`VERIFY`:** השוואה ברמת רשומה ושדה (9.2) בין Postgres לבין מה שנכתב ל-Firestore. **תנאי: אפס הבדלים לא מוסברים**, ובנוסף הבדיקות 1–3 למטה.
5. **אין להחזיר משתמש לפני שכל אלה הושלמו:** (א) Replay הסתיים, (ב) אימות שלמות עבר, (ג) בדיקת סנכרון עבר (Shadow מדווח lag=0 והתאמה נקייה).
6. מחליפים ניתוב: `backend='firestore', epoch=epoch+1`, ומשקפים ל-`routing/{uid}`. ה-Shadow חוזר לעבוד לכיוון Firestore→Postgres, ושורות ה-journal שנוצרו ב-PG ונשארו נשמרות (לא נמחקות).
7. **מה אם משהו נכשל באמצע?** נשארים במצב `ROLLBACK_FREEZE`/`REPLAY` ולא מחזירים. כתיבות מהלקוחות ממתינות ב-outbox (לא אובדות). אפשר להפסיק את החזרה ולחזור ל-`PG_ACTIVE` באותו epoch כל עוד לא הוחלף הניתוב.

### 3.3 חזרה כשהנתונים חורגים ממגבלת 1MB

הבעיה: מסמך `finances` מוגבל ל-1MiB. משק בית שכבר גדול ממנו ב-Postgres לא יכול "לחזור" למבנה המונוליטי.

| אפשרות | מה זה | יתרונות | חסרונות | המלצה |
|---|---|---|---|---|
| **א. חזרה למונוליט רק למשקי בית קטנים** (<~600KB לאחר סריאליזציה) | מגדירים "גודל חזרה" ומתייגים כל משק בית. מי שמעל הסף לא נחשב "ניתן לחזרה ל-Firestore" | אפס פיתוח נוסף, אפס סיכון לפורמט חדש | משקים גדולים אין להם נסיגה ל-Firestore | **כן, כברירת מחדל** |
| **ב. שחזור בתוך Postgres** (למשקים גדולים) | נסיגה היא ל-Postgres עצמו: PITR למופע חדש + Replay של journal מהארכיון החיצוני + החלפת ניתוב ל-API הישן-חדש (code rollback ב-Cloud Run) | אפס אובדן מהארכיון, בלי מגבלת גודל | RTO ארוך יותר (שעות) | **כן, למשקים גדולים** |
| **ג. מבנה Firestore חדש (מסמך לכל תנועה)** | חזרה לפורמט פר-פריט, ללא מגבלה | חזרה אמיתית ל-Firestore בכל גודל | דורש שהלקוח יתמוך בפורמט נוסף (שלישי), הגירת מבנה נוספת, ~3–4 שבועות, וקוד שכמעט לא ירוץ | **לא** אלא אם המפקד מראה שרוב המשתמשים הפעילים מעל הסף |
| ד. מונוליט מקוצץ (N תנועות אחרונות) | לכתוב רק את האחרונות | | **מסוכן:** לקוח ישן יפרש חוסר כמחיקה, ועלול לכתוב חזרה מערך חסר | **אסור** |

**מה מכריע:** **מפקד גדלים** בייצור (צעד 1 בסעיף 12): קריאה בלבד של כל מסמכי `finances`, חישוב גודל סריאליזציה והתפלגות (חציון, p90, p99, כמה כבר מעל 800KB). אם מעל 90% מהמשתמשים מתחת ל-600KB, אפשרות א'+ב' מספיקות. אם לא, נחזור אליך עם אפשרות ג'.
**סדר מעבר:** משקים קטנים קודם (כך שלקבוצות A–C יש חזרה מלאה ל-Firestore), והגדולים רק אחרי 30 יום יציבים וכשמסלול ב' כבר נוסה בתרגיל.

### 3.4 RPO ו-RTO (בנפרד לפי תרחיש)

| תרחיש | RPO (אובדן מקסימלי) | RTO (זמן החזרה) | מה מבטיח |
|---|---|---|---|
| **מעבר/חזרה מתוכננים** | **0** פעולות מאושרות | יעד ≤ 15 דקות למשק בית, מתוכן הקפאת כתיבה < 60 שניות | Journal, FREEZE, Replay, VERIFY |
| באג ב-API / קוד גרוע | 0 | 5–10 דקות | החזרת revision של Cloud Run + אפשרות החזרת ניתוב |
| נפילת אזור זמינות (zone) של Cloud SQL | **0** עם HA (שכפול סינכרוני של הדיסק) | דקות (failover אוטומטי; **ערך מדויק לא אימתתי**) | `--availability-type=REGIONAL` מהקבוצה השלישית **[הסקה לגבי הערך]** |
| נפילת zone **בלי HA** (קבוצות A–B) | 0 לנתונים שנכתבו (הדיסק שורד), אך הבקשות נכשלות | עד שעות (אין failover, ממתינים לשירות או משחזרים לגיבוי) | מקובל רק לחשבונות בדיקה |
| מחיקה/השחתה לוגית (באג, מחיקה בטעות) | שניות עד דקות: PITR לנקודה לפני האירוע, ואז Replay מארכיון ה-journal להשלמת הפעולות שאושרו אחרי | 1–3 שעות | PITR (7 ימי לוגים ב-Enterprise **[אומת]**) + ארכיון journal חיצוני. **ללא הארכיון**: RPO של דקות |
| אובדן מופע Cloud SQL (נמחק/התקלקל) | כמו שורה קודמת | 1–3 שעות | `--deletion-protection`, גיבויים, PITR |
| **אובדן אזור שלם** (europe-west1) | עד ~24 שעות (גיבוי יומי) + מה שבארכיון ה-journal. שחזור **ללא** הארכיון: עד 24 שעות | 4–8 שעות (ידני) | גיבויים באחסון multi-region (`--backup-location`) + ארכיון ב-multi-region **[לאמת]**. רפליקה חוצת-אזורים לא מומלצת בשלב זה |
| אובדן/השחתת Firestore (בזמן שהוא מקור אמת) | PITR: עד דקה אחורה בגרנולריות של דקה שלמה **[אומת]**; גיבוי יומי | שעות | PITR, גיבוי מתוזמן, ייצוא עקבי שבועי |
| חשבון Google נפרץ / מחיקה זדונית | תלוי בכספת: 0 עד שבוע | יום | כספת בפרויקט נפרד עם הרשאות מצומצמות ושמירה נעולה (4.4) |

**הערה כנה:** RPO=0 מובטח לתרחישי מעבר וחזרה מתוכננים ולכשל zone עם HA. עבור השחתה לוגית ואובדן אזור, "אפס" תלוי בכך שארכיון ה-journal פעיל ושעבר תרגיל שחזור. אם תחליט לא להפעיל את הארכיון, ה-RPO בתרחישים האלה יהיה "דקות", לא "אפס". זו החלטה D4 בסעיף 11.

---

## 4. תוכנית גיבוי ושחזור מלאה

### 4.1 מטריצה

| # | רכיב | מה מגבים | איך | תדירות | איפה | איך מאמתים שחזור |
|---|---|---|---|---|---|---|
| 1 | **Firestore** | כל הנתונים | PITR (7 ימים) + גיבוי מתוזמן יומי (98 יום) + ייצוא עקבי שבועי `--snapshot-time` לכספת | רציף / יומי / שבועי | באותו פרויקט + כספת | שחזור ל-DR והשוואה ברמת מסמך |
| 2 | **Firebase Auth + UID** | חשבונות, UID, hash סיסמאות (scrypt), providers, `hash_config` | `firebase auth:export` (JSON) + שמירת `hash_config` + צילום הגדרות Auth (providers, דומיינים מורשים, תבניות SMS) | שבועי + בכל שינוי הגדרות | כספת, **מוצפן** | `auth:import` ב-DR, התחברות עם חשבון בדיקה, **UID זהה** |
| 3 | **Storage (קבצים)** | כל האובייקטים | versioning + soft delete + `gcloud storage rsync` לכספת | יומי | כספת | השוואת checksum (לא רק קיום) |
| 4 | **Firestore Rules** | `firestore.rules` הפרוס בפועל | `firebase` / REST release → קובץ + hash | בכל פריסה + שבועי | git + כספת | השוואה לקובץ ב-git |
| 5 | **Storage Rules** | **אין `storage.rules` בפרויקט.** מה שפרוס היום קיים רק בקונסולה | ייצוא החוקים הפרוסים דרך Firebase Rules API ושמירה ב-git | חד-פעמי + בכל שינוי | git + כספת | |
| 6 | **Indexes** | אינדקסים פרוסים | `firebase firestore:indexes` → `firestore.indexes.json` ב-git (כרגע **אין** קובץ כזה) | חד-פעמי + בכל שינוי | git + כספת | הרצת השאילתות המורכבות ב-DR |
| 7 | **Cloud Functions** | קוד + תצורה + משתני סביבה (שמות) + סודות (הפניות בלבד) | קוד ב-git עם tag לכל פריסה; `gcloud functions describe` ל-YAML (מסונן מערכי סודות) | בכל פריסה | git + כספת | פריסה מ-tag ל-DR |
| 8 | **Hosting** | `firebase.json`, כללי rewrite, headers, רשימת releases | git + `firebase hosting` / REST releases | בכל פריסה | git | בנייה מחדש מ-tag |
| 9 | **Cloudflare Worker** | `worker.js`, `wrangler.toml`, רשימת שמות secrets, routes | git + `wrangler deployments list` + `wrangler secret list` (שמות בלבד) | בכל פריסה | git + כספת | פריסה לחשבון בדיקה |
| 10 | **קוד אפליקציה** | כל ה-repo | git remote פרטי + `git bundle --all` מוצפן | בכל מיזוג + שבועי | GitHub + כספת | `git clone` + בנייה + בדיקות |
| 11 | **קוד Admin** | `admin-dashboard/` | כנ"ל (לאחר סריקת סודות) | כנ"ל | | פריסה ל-DR |
| 12 | **CI/CD** | `codemagic.yaml` (יש שניים, צריך לאחד), רשימת משתני סביבה (שמות), תעודות חתימה | git + מסמך הגדרות. **תעודות חתימה ומפתחות לא ב-git**, אלא ב-password manager | בכל שינוי | git + password manager | בנייה מחדש מ-tag |
| 13 | **שירותים חיצוניים** | Tranzila (פרמטרים, `notifyUrl`), Apple (Services ID, Key ID, Team), Google OAuth clients, DNS, Cloudflare, Anthropic/Gemini (ללא מפתחות) | **מסמך ריצה (runbook) בלי ערכים סודיים** + צילומי מסך מוצפנים | רבעוני + בכל שינוי | כספת | מישהו אחר (או אתה בעוד חצי שנה) משחזר רק לפי המסמך |
| 14 | **Postgres** (אחרי המעבר) | הכול | גיבוי אוטומטי יומי + PITR + `--backup-location` multi-region + ייצוא SQL שבועי לכספת + ארכיון journal | רציף / יומי / שבועי | Cloud SQL + כספת | שחזור למופע חדש ב-DR |

### 4.2 עקביות לנקודת זמן
- **Firestore:** `gcloud firestore export` **רגיל אינו snapshot** **[אומת]**. לגיבוי עקבי משתמשים ב-**PITR** (`--snapshot-time`, דקה שלמה, בטווח 7 ימים) ובגיבוי המתוזמן המנוהל, שמתואר כ"עותק עקבי בנקודת זמן" **[אומת]**. צריך להפעיל PITR לפני הכול.
- **Auth ו-Storage:** אין להם snapshot עקבי משותף עם Firestore. **חלופה בטוחה:** מבצעים את שלושתם **באותו חלון שקט** (תחילת הייצוא נרשמת ב-Manifest), ומוודאים בשחזור שהפערים (חשבון חדש, קובץ חדש) לא פוגעים בעקביות. ל-UID יש אחידות כי מזהה Firebase Auth לא משתנה.
- **Postgres:** גיבוי מנוהל + PITR לנקודה אחת, ובסנכרון עם ארכיון ה-journal (לפי `rev`).

### 4.3 Backup Manifest
קובץ `manifest-YYYYMMDD-HHMM.json` שנכתב לכל סט גיבוי ונחתם (sha256 של עצמו נשמר בנפרד). שדות:
`backup_id`, `started_at`, `finished_at`, `snapshot_time` (Firestore), `git_commit` + `git_tag` של כל repo, רשימת רכיבים עם `path`, `size`, `sha256`, `object_count`, `firestore_doc_counts` (לפי collection), `auth_user_count`, `schema_version`, `encryption` (מפתח/שיטה), `retention_until`, `created_by` (חשבון שירות), ו-**`restore_verified: false`** כברירת מחדל. השדה הופך ל-`true` רק על ידי תרגיל שחזור שהצליח, עם הפניה ל-`drill_id` ולדוח הבדיקות.

### 4.4 הצפנה, הרשאות, Retention והגנה
- **פרויקט כספת נפרד** (`cal2save-backup-vault`): רק אתה Owner. חשבון השירות של הגיבוי (`c2s-backup@`) מקבל `roles/storage.objectCreator` (יצירה בלבד, **בלי מחיקה**). הפרויקט ללא אפליקציות.
- **דלי הגיבוי:** `--uniform-bucket-level-access`, `--public-access-prevention`, location multi-region, `--soft-delete-duration` (ברירת מחדל 7 ימים, מגדילים ל-30 **[אומת]**), versioning, `--retention-period` (תחילה **לא נעול**, 90 יום). **נעילה (Bucket Lock) בלתי הפיכה** ולכן נועלים רק אחרי התרגיל הראשון ובאישורך.
- **הצפנה:** Google-managed כברירת מחדל. קבצים רגישים (Auth export עם hash, `hash_config`, מניפסטים עם מזהים) מוצפנים נוסף בצד הלקוח (age או gpg) לפני העלאה. CMEK (Cloud KMS) אופציונלי (D9).
- **Retention:** Firestore יומי 98 יום; ייצוא שבועי 13 שבועות; Auth שבועי 13 שבועות; Postgres PITR 7 ימים + יומי 30 יום + שבועי 13 שבועות; ארכיון journal ללא הגבלה (הוא קטן).
- **הגנה ממחיקה:** `--deletion-protection` על Cloud SQL, `--delete-protection` על Firestore, הגנת מחיקה לפרויקט (lien) **[לאמת]**, Google Account עם 2FA/מפתח חומרה, ו-audit logs פעילים.
- **גישה לנתוני גיבוי פיננסיים:** קבצי הגיבוי מכילים מידע פיננסי אישי. הגישה אליהם נחשבת גישה לנתונים פיננסיים לכל דבר, ומוגבלת לך.

### 4.5 סודות: שחזור בלי חשיפה
- **לא מייצאים ערכי סודות** לגיבוי רגיל. מגבים: **שמות** הסודות, בעלים, תאריך יצירה, גרסאות (מטא-דאטה בלבד: `gcloud secrets versions list`) ונוהל שחזור.
- שחזור הוא **Rotation** (הנפקת ערך חדש במערכת המקור): Gemini/Anthropic, Tranzila, מפתחות Apple, סודות webhook. זה בטוח יותר משחזור ערך ישן.
- **חריג:** מפתח Apple `.p8` ותעודות חתימה אינם ניתנים להנפקה מחדש בקלות, וגיבוי **מוצפן אחד** שלהם נשמר ב-password manager שלך (לא ב-GitHub, לא בדלי הרגיל).
- ה-`hash_config` של Auth (רגיש) נשמר ב-Secret Manager בפרויקט הכספת.

### 4.6 תרגיל שחזור (DR Drill) לסביבה מבודדת
**נדרש אישור נפרד ממך** לפני ההרצה (פרויקט חדש, תשלום, והעברת נתוני ייצור).
- פרויקט `cal2save-dr`: ללא דומיין, ללא SMS אמיתי (Auth עם מספרי בדיקה בלבד), Tranzila ב-mock, ללא שליחת אימיילים, ללא `notifyUrl`, בלי Cloudflare Worker של ייצור.
- שלבים: (1) ייצוא עקבי מ-PITR, (2) `import` ל-Firestore ב-DR (import לא מפעיל Functions **[אומת]**), (3) `auth:import` עם `hash_config`, (4) העתקת Storage, (5) פריסת rules/indexes/functions מ-tag, (6) שחזור Postgres למופע חדש ב-DR + Replay מארכיון, (7) הרצת האפליקציה מול DR.
- **קריטריוני קבלה:** לא "הקבצים קיימים", אלא:
  - ספירת מסמכים לכל collection תואמת ל-Manifest, והשוואת hash לכל מסמך בדגימה של 100% מהנתונים הפיננסיים.
  - חשבון בדיקה עם סיסמה ידועה מתחבר ב-DR והוא עם אותו UID.
  - בדיקות שכבת Data (חוזה) עוברות מול DR.
  - קובץ נסיעה אקראי נפתח וה-checksum זהה.
  - Postgres ששוחזר + Replay מארכיון נותן אפס הבדלים מול המקור (בדיקת 9.2).
  - מדד **RTO אמיתי** נמדד ונרשם.
- **רק אחרי שהתרגיל עבר** מסמנים `restore_verified: true` ומציגים את הגיבוי כמאומת. עד אז הוא נקרא "גיבוי קיים, לא מאומת".
- חוזרים על התרגיל לפני הקבוצה החמישית, ובכל חצי שנה.

---

## 5. מודל הרשאות

### 5.1 תפקידי Postgres

**עובדה שמשנה את התכנון [אומת]:** משתמש שנוצר דרך `gcloud sql users create` או הקונסולה מקבל אוטומטית `cloudsqlsuperuser`. לכן אין יוצרים תפקידים בדרך הזו. משתמש `postgres` המובנה הוא `cloudsqlsuperuser` **בלי** SUPERUSER אמיתי.

**כל התפקידים נוצרים ב-SQL** מחשבון `postgres` (שנעשה בו שימוש רק להקמה, עם סיסמה בכספת):

| תפקיד | התחברות | מה מורשה | מה אסור |
|---|---|---|---|
| `c2s_owner` | NOLOGIN | בעלים של כל האובייקטים בסכימות `app`, `analytics`, `ai` | |
| `c2s_migrator` | LOGIN, חבר ב-`c2s_owner` | הרצת migrations בלבד, מ-CI/ממך | לא משמש ל-runtime. אין לו חיבור מה-API |
| `c2s_app` | IAM (חשבון שירות `c2s-api`) | SELECT/INSERT/UPDATE על טבלאות `app.*` דרך RLS; EXECUTE על פונקציות מוגדרות | לא בעלים, לא `cloudsqlsuperuser`, לא CREATEROLE/CREATEDB, לא BYPASSRLS, **אין UPDATE על `subscriptions`**, אין DELETE פיזי על טבלאות פיננסיות |
| `c2s_ai_reader` | IAM (`c2s-ai`) | SELECT על Views ייעודיים `ai.*` בלבד (סיכומים חודשיים, פרופיל לפי הסכמה), EXECUTE על `record_ai_usage()` | אין גישה לטבלאות גולמיות, אין INSERT/UPDATE/DELETE ישירים, אין SQL חופשי |
| `c2s_billing` | IAM (`c2s-billing`) | טבלאות מנוי: `subscriptions`, `subscription_orders`, `checkout_sessions`, `subscription_events`, מונה מכסות | אין גישה לתנועות |
| `c2s_analytics` | IAM (`c2s-analytics`) | SELECT על `analytics.*` Views בלבד (מצרפיים, עם סף k) | אין גישה לשום טבלה בסכימת `app` |

**ביטולים/התאמות ביחס לרשימה שלך:** `c2s_backup` ו-`c2s_admin` לא נוצרים כתפקידים קבועים (סעיף 1.3). גישה אנושית: משתמש IAM אישי שלך (`cloudsqliamuser`), בלי הרשאות כתיבה כברירת מחדל, ועם הרחבה זמנית בנוהל "break-glass" מתועד.

**הקשחת ברירות מחדל (לבצע אחרי יצירת המסד):**
- `REVOKE ALL ON DATABASE cal2save FROM PUBLIC; REVOKE ALL ON SCHEMA public FROM PUBLIC;` ואז `GRANT CONNECT` ו-`USAGE` רק לתפקידים הנדרשים.
- `ALTER DEFAULT PRIVILEGES FOR ROLE c2s_owner ...` כדי שטבלאות חדשות לא יקבלו הרשאות לא מכוונות.
- `ALTER ROLE c2s_app NOSUPERUSER NOCREATEROLE NOCREATEDB NOBYPASSRLS NOINHERIT;` ועוד `ALTER ROLE ... CONNECTION LIMIT`.
- `c2s_app` **אינו חבר** (ישיר או עקיף) ב-`cloudsqlsuperuser` ואינו יכול `GRANT`: אין לו ADMIN OPTION על שום תפקיד.
- **בדיקת קבלה אוטומטית (SEC-DBROLE):** שאילתה שמדפיסה את `pg_auth_members` ו-`pg_roles` לכל תפקיד, ובדיקה שלא קיימים קשרים אסורים. רצה לפני כל מעבר ובכל פריסה.
- הפעלת `pgaudit` (`cloudsql.enable_pgaudit`) על פעולות DDL ו-ROLE **[לאמת שם הדגל והעלות בלוגים]**.

### 5.2 חשבונות שירות ב-Google Cloud (מינימום)

| חשבון שירות | הרשאות | הערות |
|---|---|---|
| `c2s-api@` | `roles/cloudsql.client`, `roles/cloudsql.instanceUser`, קריאת סודות ספציפיים בלבד, כתיבה ל-`signals/{uid}` | **ללא** `roles/owner/editor`; אין מפתח JSON, צמוד ל-Cloud Run |
| `c2s-sync@` (Shadow/Bridge) | `datastore.viewer`, `cloudsql.client`, `cloudsql.instanceUser` | קורא Firestore, כותב דרך ה-API הפנימי |
| `c2s-ingest@` (Apple Pay/Android) | `cloudsql.client`, `cloudsql.instanceUser` | |
| `c2s-billing@` | `cloudsql.client`, `cloudsql.instanceUser`, סודות Tranzila | |
| `c2s-ai@` | `cloudsql.client`, `cloudsql.instanceUser`, סודות ספק AI | |
| `c2s-analytics@` | `cloudsql.client`, `cloudsql.instanceUser`, וב-BigQuery (אם יוקם) `bigquery.dataEditor` על ה-dataset בלבד | |
| `c2s-backup@` | `storage.objectCreator` על דלי הכספת, `cloudsql.viewer`, ייצוא Firestore | **בלי מחיקה** |
| דשבורד Admin (קיים) | נשאר קריאה בלבד | לבדוק אם יש לו **מפתח JSON**. אם כן, להחליף בזהות מצורפת (workload identity) כשאפשר |

עקרונות: כל סוד נגיש רק לחשבון שצריך אותו (הרשאה ברמת הסוד ולא הפרויקט); אין `roles/editor`; אין מפתחות JSON לחשבונות שירות חדשים; בדיקת IAM רבעונית (`gcloud projects get-iam-policy`).

### 5.3 RLS
- **Default deny:** `ENABLE` + `FORCE ROW LEVEL SECURITY` על כל טבלה בסכימת `app` שהיא לא `household_members`.
- **שיוך למשק בית:** פונקציה `app.current_uid()` שקוראת `NULLIF(current_setting('app.uid', true), '')`; ללא ערך, כל ה-policies מחזירות false.
- **מניעת רקורסיה ב-`household_members`:** ה-policy של `household_members` **לא מתייחס לעצמו**: `USING (uid = app.current_uid())` (כל משתמש רואה רק חברויות שלו). שאר הטבלאות בודקות שיוך כך: `household_id IN (SELECT household_id FROM app.household_members WHERE uid = app.current_uid())`, וה-subquery מסונן אוטומטית ב-policy הפשוט, בלי לולאה. **אין `FORCE` על `household_members`** כדי שפונקציות `SECURITY DEFINER` (למשל "רשימת חברי משק הבית") יוכלו לקרוא אותה. פונקציות כאלה עם `SET search_path = pg_catalog, app`, בעלות `c2s_owner`, ועם `REVOKE EXECUTE FROM PUBLIC`.
- **`WITH CHECK`:** לכל policy של INSERT/UPDATE: `WITH CHECK (household_id IN (...))` כדי שאי אפשר "להעביר" שורה למשק בית אחר או ליצור שורה במשק בית זר.
- **הרשאות עמודה:** `GRANT UPDATE (col1, col2, ...)` מפורש. עמודות כמו `uid`, `created_at`, `household_id`, `advisor_uid`, `client_uid` אינן ב-GRANT, ו-trigger `BEFORE UPDATE` זורק שגיאה אם הן משתנות.
- **יועצים:** יועץ **אינו חבר במשק הבית** של הלקוח. הגישה שלו היא רק דרך `advisor_links` פעיל ו-Views/פונקציות `app.advisor_client_month(link_id, month)` ש:
  - בודקות `active = true` ושהמבקש הוא `advisor_uid` של הקישור,
  - מחזירות רק את מה שהלקוח אישר לשתף (`share_history`, חודשים מותרים),
  - לעולם לא את התנועות הגולמיות בלי הרשאה מפורשת.
  עדכון יועץ מוגבל ל-`advisor_notes`, `advisor_activity_at` וכו' דרך GRANT עמודות; עדכון לקוח לשדות שלו בלבד (כמו חוקי Firestore הקיימים).
- **משק בית משותף:** תפקידים `owner/member/viewer` נאכפים ב-policy (viewer: SELECT בלבד). שינוי הרשאות חברים רק ע"י owner, ורק דרך פונקציה.

### 5.4 זהות הבקשה ובידוד ב-Connection Pool
- **רק `set_config('app.uid', $1, true)` בתוך טרנזקציה** (הפרמטר `true` = מוגבל לטרנזקציה, מתאפס ב-COMMIT/ROLLBACK). **אסור** `SET` או `set_config(..., false)` ברמת session.
- כל בקשה פותחת `BEGIN` → `set_config` → שאילתות → `COMMIT`. אין שאילתה מחוץ לטרנזקציה עם זהות.
- שכבת בדיקה: בתחילת כל טרנזקציה, לפני ההגדרה, בודקים ש-`current_setting('app.uid', true)` ריק. אם לא, הבקשה נכשלת והחיבור נסגר ונרשמת התראה.
- הגנה נוספת: `ALTER ROLE c2s_app SET app.uid = ''` כברירת מחדל, ומדיניות שמחזירה false ל-uid ריק.
- **פרמטרים בלבד:** כל השאילתות עם placeholders (`$1`). אין הרכבת SQL מקלט. בדיקת lint בקוד (חיפוש `+` או template literals ב-SQL) נכללת ב-CI.
- בדיקת הדליפה (SEC-POOL-001): pool בגודל 1–2 חיבורים, 1,000 בקשות אקראיות מתחלפות משני משתמשים במקביל וברצף, אימות שאף שורה לא חוזרת למשתמש הלא-נכון, וכן אחרי שגיאה באמצע טרנזקציה.

### 5.5 יועץ ה-AI
- חשבון `c2s_ai_reader` בלבד, **קריאה בלבד** דרך Views `ai.*` (מצרפיים: סיכום חודשי, קטגוריות, תקציבים, יעדים; פרופיל רק לפי הסכמה).
- המודל **לא מקבל SQL ולא כלי SQL.** הוא מקבל כלים מוגדרים מראש (למשל `get_month_summary(month)`, `get_category_trend(category, months)`) שמיושמים בקוד ה-Gateway, עם פרמטרים מאומתים (טווח חודשים, רשימת קטגוריות), ותמיד תחת `app.uid` של המשתמש.
- אין כלי כתיבה. פעולות שמשנות נתונים מבוצעות רק ע"י המשתמש בממשק.
- רישום שימוש דרך `record_ai_usage()` (SECURITY DEFINER, מכניס רק לטבלת usage).
- מגבלות: מספר קריאות כלי להודעה, גודל תוצאה, timeout.
- נתוני משתמש בפרומפט לפי הסכמה (`consents`). שיחות לא נשמרות בצד שרת אלא אם המשתמש הסכים (סעיף 6).

---

## 6. תאימות הסכמה לארכיטקטורת Financial Intelligence

אין מימוש עכשיו. הבדיקה: האם הסכמה שנבנית עכשיו תחסום תוספת עתידית. מסקנה: **לא**, בתנאי ארבעה עקרונות שמוטמעים כבר בגרסה הראשונה.

**עקרונות שנקבעים עכשיו:**
1. **כל טבלה עם בעלות מפורשת:** `household_id` ו/או `uid`. אין טבלה בלי בעלים (חוץ מקטלוגים ציבוריים).
2. **גרסאות סכמה:** `schema_version` בטבלאות שיש להן `payload jsonb`, כדי להוסיף שדות בלי הגירה.
3. **הסכמות כישות עצמאית** (`consents`), כל שימוש נתונים רגיש מצביע עליהן (FK), והן ניתנות לביטול.
4. **הפרדת סכימות:** `app` (תפעולי), `ai` (זיכרון, שיחות, המלצות, usage), `catalog` (מוצרים, מחירים, ריביות, בנצ'מרק, ציבורי/אנונימי), `analytics` (Views מצרפיים). כל סכימה עם תפקידים משלה.

| תחום עתידי | איך הסכמה הנוכחית תומכת | מה יתווסף (לא נבנה עכשיו) |
|---|---|---|
| Financial DNA | `month_summaries` + תנועות מנורמלות | טבלת `ai.financial_dna(household_id, version, features jsonb, computed_at)` |
| Persistent AI Memory | `household_id`, מזהי משתמש | `ai.memory_items(id, household_id, kind, content, embedding vector?, source_event, consent_id, expires_at)`. `pgvector` זמין ב-Cloud SQL **[לאמת גרסה]**. לא מחייב עכשיו |
| User Consents | טבלת `consents` תיווצר כבר בשלב הסכמה | `consents(uid, purpose, granted_at, revoked_at, version, text_hash)`. **מומלץ ליצור כבר ב-V2 הראשון**, כי `customerProfile.consentInsights` הוא היום שדה בודד |
| AI Conversations | אין | `ai.conversations`, `ai.messages` (מחיקה לפי הסכמה, הצפנת עמודה אופציונלית) |
| AI Recommendations | אין | `ai.recommendations(..., status, outcome)` |
| AI Usage Events | `ai_usage_events` כבר מתוכנן (AI_GATEWAY_PLAN) | נשאר, עם Partitioning חודשי (`PARTITION BY RANGE`) |
| Receipt Intelligence | תנועה עם `merchant`, `note`, `trip_meta` | `receipts(id, transaction_id, storage_path, extracted jsonb, confidence)`, `receipt_items(...)`. הקבצים ב-Storage |
| Product Catalog | אין | `catalog.products(id, name, brand, category, gtin?)`, `catalog.merchants` |
| Historical Product Prices | אין | `catalog.prices(product_id, merchant_id, price, observed_at)` עם partitioning |
| Market Rates | אין | `catalog.market_rates(series, value, as_of)` |
| Financial Benchmark | `customer_profiles` (גיל/אזור/הכנסה בטווחים) | `analytics.benchmarks` עם סף k |
| Financial Analytics | Views ב-`analytics` | מעבר ל-BigQuery בעת הצורך (סעיף 7) |

**החלטת תכנון שמונעת מיגרציה נוספת:** שימוש ב-`numeric(14,2)` עם מטבע לכל סכום, מזהים טקסטואליים/uuid יציבים (לא serial גלובלי), `jsonb` נקודות הרחבה מוגבלות (`meta`), ו-partitioning רק לטבלאות אירועים שגדלות (`change_journal`, `ai_usage_events`, `catalog.prices`).

---

## 7. דשבורד Admin ופרטיות

**נשמר:** ממשק Admin הקיים (`admin-dashboard/`, c2s-admin), נגיש רק לך (כניסת Google מוגבלת), חשבון שירות לקריאה בלבד.

### 7.1 הפרדת מידע
| שכבה | תוכן | מי רואה | מקור |
|---|---|---|---|
| **עסקי ותפעולי** | מספר משתמשים, מנויים, הכנסות, עלויות AI, שימוש לפי מודל, שגיאות, latency, גרסאות | אתה | `analytics.*` Views |
| **זהות** | אימייל/שם | אתה (בחרת להציג אימיילים) | טבלת `users`, דרך View נפרד `analytics.user_directory`, מוגבל לשדות זיהוי, **בלי נתונים פיננסיים** |
| **פיננסי אישי** | תנועות, יעדים, סכומים, שיחות | **לא נחשף בדשבורד בכלל** | רק למשתמש עצמו וליועץ מורשה |
| **מצרפי רגיש** (פילוח לפי גיל/אזור/הכנסה/תעסוקה/משפחה) | ממוצעים וספירות לקבוצות | אתה, רק עם סף k | `analytics.segments_*` |

### 7.2 סף פרטיות: **שינוי החלטה קודמת שלך (3 → 20)**
**מה נקבע קודם (30.11):** סף 3 משתמשים. **מה אתה מבקש כעת:** לפחות 20 בקבוצות מידע רגישות. skill ה-`admin-dashboard` כבר הציע ≥20 (החלטה ADM-3, פתוחה).

**הטרייד-אוף:**
- **ב-1,000 משתמשים (שנה ראשונה):** פילוח כמו "אזור × גיל × הכנסה" ייצר קבוצות של 0–5 משתמשים, ולכן **כמעט כל הפילוחים הרגישים יהיו מוסתרים**. סף 20 ימנע זיהוי עקיף, אבל הדשבורד יראה מעט פילוחים עד ~5,000 משתמשים. **[הסקה]**
- **סף 3 הוא נמוך** מכדי למנוע זיהוי עקיף (שני משתמשים שכנים יכולים להסיק אחד על השני בהפחתה של קבוצה אחרת).
- **ההמלצה שלי (מדורגת):**
  - **k=20** לכל פילוח לפי תכונות רגישות (הכנסה, מצב משפחתי, אזור, גיל, תעסוקה, מכנה בטווחים) וכל ממוצע פיננסי של קבוצה.
  - **k=5** רק לספירות תפעוליות לא-רגישות (פלטפורמה, גרסת אפליקציה, סוג מנוי).
  - **ספירות כלליות** (סך משתמשים, סך הכנסות) ללא סף.
  - **הגנות משלימות:** (1) דיכוי משלים: אם קבוצה מוסתרת ואפשר לחשב אותה מהסכום פחות האחרות, מסתירים גם את הקבוצה השנייה; (2) עיגול ספירות (למשל לכפולות של 5); (3) הגבלת מספר הפילוחים לפי שני ממדים לכל היותר; (4) אין פילוח לפי יום בודד; (5) בדיקה אוטומטית (SEC-ADM) שמנסה שאילתות הפרשים ומוודאת שלא ניתן לחשב קבוצה קטנה.
- **סיכוני זיהוי עקיף שנבדקים:** הפרש בין שני שליפות (differencing), צירוף שני פילוחים, ערכי קצה (מקסימום/מינימום של קבוצה קטנה), מעקב אחרי שינוי בקבוצה לאורך זמן.
- **לא משנה שום דבר עד שתאשר** (D5).
- ⚖️ ההגדרה המשפטית של "מידע מזהה" ושל חובות לפי חוק הגנת הפרטיות (כולל תיקון 13) דורשת ייעוץ משפטי. אני לא מכריע בזה.

### 7.3 Views ב-Postgres מול BigQuery, כולל עלות

| | **א. Views (ו-Materialized Views) ב-Postgres** | **ב. BigQuery** | **ג. היברידי** |
|---|---|---|---|
| איך | סכימת `analytics`, Views מצרפיים עם k, `REFRESH MATERIALIZED VIEW` לילי. הדשבורד מתחבר כ-`c2s_analytics` | ייצוא לילי של Views בלבד (לא טבלאות גולמיות) | Views עכשיו, BigQuery כשיש צורך |
| מספיק לשלב הראשון? | **כן** עד ~10K משתמשים **[הסקה]** | עודף עד אז | |
| עלות ב-1K / 10K / 50K | ~0$ / ~0$ (עומס זניח על מופע קיים) / רפליקת קריאה ~135$ (להרחיק עומס מהראשי) | ~0$ / ~0–5$ / ~20–50$ + Cloud Run Job ~2–5$ [אומת מחירון BigQuery: 6.25$ ל-TiB, 1TiB שאילתות ו-10GiB אחסון חינם] | כמו א' ואז כמו ב' |
| פרטיות | נתונים נשארים במסד אחד, תפקיד עם SELECT על Views בלבד | עותק נוסף של נתונים (אפילו מצרפי) = משטח נוסף להגן | |
| סיכון ביצועים | שאילתות כבדות על הראשי: מופחת ע"י Materialized Views + שעות שקטות | אין | |
| ניתוח עתידי (AI, benchmark) | מוגבל | חזק | |

**המלצה (D6):** להתחיל ב-**א'**, להעביר ל-ב' כשיש לפחות אחד מ: מעל 10K משתמשים, צורך בניתוח מעבר לחודש אחד, או שאילתות שמאטות את המסד. `ai_usage_events` (גולמי) נכנס ל-Postgres מחולק לפי חודש, ולא ל-BigQuery, בשלב א'.

---

## 8. Git וסודות

### 8.1 מה נבדק עכשיו (לקריאה בלבד, שמות קבצים ודפוסים בלבד, בלי הדפסת תוכן)
| ממצא | פירוט | חומרה |
|---|---|---|
| **שורש ה-git** | `Cal2Save/` (לא `cal2save-app/`). אין remote. 45 קומיטים. 103 שינויים לא שמורים | מידע |
| **מפתח Apple `.p8`** | `AuthKey_4SMWK938ZC.p8` בשורש. **לא ב-.gitignore** ו-`untracked`. `git add .` או `git add -A` היה מכניס אותו | **גבוה** (מפתח פרטי) |
| `.env` של admin-dashboard, `.env.local`, `functions/.env` | מכוסים ב-.gitignore, לא נמצאים ב-git | נמוך |
| קבצי סודות מוכרים ב-git (`.env`, `.p8`, `*adminsdk*`, `serviceAccount`, `.pem`, `.jks`, `.keystore`, `.p12`) | **אף אחד לא במעקב** ו**לא בהיסטוריה** (בדיקה של שמות קבצים לאורך כל ההיסטוריה) | |
| מחרוזות בקוד | מפתח Web API של Firebase (`AIza...`) ב-`firebase.ts` וב-`worker.js`. זה מפתח **ציבורי בעיצובו** של Firebase, אך מומלץ להגביל אותו בקונסולה (HTTP referrers + API restrictions). `codemagic.yaml` כולל רק **הערה** עם דוגמה של מפתח פרטי, בלי ערך | נמוך, פעולה מומלצת |
| `wrangler.toml` | לא ב-.gitignore. לא נמצאו בו משתנים עם ערכים (נבדקו שמות בלבד) | לאמת לפני קומיט |
| קבצים לא ברורים בשורש | `Cal2Save_downloaded.shortcut`, `inspect_shortcut.py`, `step7.json`, `live_site.html`, `_rules_snapshot_tmp.rules`, `_backups/`, תיקיות `_backup_*`, `.claude/`, קבצי `.apk` (APK מוגן ב-.gitignore) | **צריך לבדוק:** קובץ ה-shortcut עלול להכיל sync token אישי. תיקיות הגיבוי עלולות להכיל עותקי קוד ישנים |
| הסריקה | **דפוסית וחלקית:** לא מחליפה כלי ייעודי | |

### 8.2 מה לא עשיתי
לא יצרתי remote, לא הוספתי קבצים ל-git, לא שיניתי `.gitignore`, לא הדפסתי תוכן של שום סוד.

### 8.3 תוכנית לפני יצירת GitHub Remote
1. **סריקה מלאה** עם כלי ייעודי על הקבצים **ועל כל ההיסטוריה** (לא רק הענף הנוכחי): `gitleaks` ו-`trufflehog` (בדיקה של "מאומת בלבד" כדי להפחית רעש). הפקודות בנספח.
2. **הוספה ל-.gitignore (בקומיט נפרד, באישורך):** `*.p8`, `.claude/settings.local.json`, `_backup*/`, `_backups/`, `*.shortcut` (אחרי בדיקה), `_rules_snapshot_tmp.rules`, `step7.json`, `live_site.html`.
3. **קומיט סלקטיבי בלבד** (`git add <נתיבים>` או `git add -p`). **לא** `git add -A` ו**לא** `git add .`. עבודה קיימת **לא נמחקת, לא נעשה reset הרסני, ולא נוגעים בשינויים הלא-שמורים של המפתחים**.
4. **מעבר על תיקיות הגיבוי** ל-`_backup*`: מחליטים אם להעביר לארכיון מחוץ ל-repo (ולא למחוק).
5. **Repo פרטי** בלבד, ללא Actions עם גישה לסודות, ו-**secret scanning + push protection** של GitHub פעילים לפני ה-push הראשון.
6. אחרי ה-push הראשון: סריקה נוספת של ה-remote.

### 8.4 Rotation (רק למה שנחשף בפועל או שיש חשש לחשיפה)
| סוד | מצב | פעולה |
|---|---|---|
| Apple `.p8` | לא ב-git. ייתכן שהועבר דרך כלים (צ'אט, שיתוף) | אם יש ספק שהקובץ נשלח למישהו או לשירות חיצוני: ביטול ב-Apple Developer והנפקת מפתח חדש. אחרת: להעביר ל-password manager ולהוציא מהשורש |
| Gemini API key (`functions/.env`) | קובץ מקומי, לא ב-git | להעביר ל-Secret Manager; לבצע Rotation כשעוברים ל-Claude (הוצאת המפתח הישן ממילא) |
| Tranzila (`SUPPLIER`, `PASSWORD`, `WEBHOOK_SECRET`) | משתני סביבה בענן | להעביר ל-Secret Manager, ו-Rotation לפני מעבר סליקה ל-Postgres |
| Firebase web API key | ציבורי | להגביל, לא לסובב |
| חשבון שירות של הדשבורד (קריאה בלבד) | נוצר ב-30.11. **לא ידוע לי אם יש מפתח JSON** | לבדוק; אם כן, להחליף בזהות מצורפת או לסובב |
| Sync tokens (Apple Pay) | נשמרים בטקסט גלוי ב-Firestore (ממצא מהביקורת) | במעבר: hash בלבד. Rotation של הטוקנים הקיימים כחלק מהמעבר |

---

## 9. תוכנית בדיקות וקריטריוני קבלה

עובדים לפי `qa-testing` V2 (Baseline לפני כל שינוי, RED/GREEN, ראיות, `NOT RUN` כשלא הורץ, סטטוסי שחרור `IMPLEMENTED/VERIFIED/BLOCKED/READY FOR REVIEW/RELEASE APPROVED`, פורמט Test ID `LAYER-DOMAIN-NNN`) ו-`security-privacy` (נתונים סינתטיים, ללא ניסיונות ניצול על ייצור, ללא פריסה בלי אישור).

### 9.1 Baseline לפני רפקטור (חובה, לפני צעד Stage 0)
1. מצב git (ענף, שינויים) ומצב סביבה (הוכחה שהבדיקות לא רצות מול ייצור). **[לפי 4.1–4.2 ב-skill]**
2. הרצת הבדיקות הקיימות: `tsc --noEmit`, `test_travel_budget`, `test_budget_acceptance`, `test_sync_lists`, `test_apple_sign_in`, `test_subscription_flow`. תיעוד כשלים קיימים מול רגרסיות.
3. **Baseline נתונים:** מפקד גדלים (3.3) + תמונת מצב: מספר משתמשים, תנועות, ממוצע/חציון/p99 בכל collection, ספירת מסמכי `api_tokens`, `advisor_links`, `subscriptions`. נשמר כ"קובץ אמת" להשוואה עתידית.
4. **Baseline ביצועים:** latency של פעולות מרכזיות מול Firestore (טעינה, שמירת תנועה, קליטת Apple Pay), כדי שלא נשווה Postgres לתחושה.
5. **Baseline בדיקות אבטחה** על Firestore Rules (Emulator או staging): כל כלל חשוב מתורגם לבדיקה שרצה לפני ואחרי.

### 9.2 השוואת נתונים ברמת רשומה ושדה (לא רק ספירה)
**אלגוריתם `reconcile`:**
1. לכל משק בית ולכל ישות: טוענים את הרשומות משני הצדדים.
2. **נרמול קנוני** לכל רשומה: מפתחות ממוינים, סכומים לאגורות שלמות, תאריכים ל-ISO UTC, `null`=`undefined`=ריק, הסרת שדות נגזרים (`updatedAt` פורמט), טקסט חופשי עם נרמול רווחים.
3. השוואה לפי מפתח `(household, entity, id)` בשני כיוונים: **חסר ב-PG, עודף ב-PG, שונה**. לכל "שונה": רשימת שדות שונים עם ערך ישן/חדש (בלי הדפסת ערכים פיננסיים בדוח; רק מזהה, שם שדה והאם הסכום שונה).
4. **שדות משמעותיים (חובה, בלי אפס סטייה):** `id`, `type`, `amount`, `currency`, `date/occurred_at`, `category`, `merchant`, `card_id/last4`, `event_id`, `is_fixed`, `trip_id`, `deleted`, `source`. שדות מותרים להבדל (`allowed_diffs.json`): רק אחרי אישור מפורש שלך.
5. **בדיקות סמנטיות נוספות:** סכומי הכנסות/הוצאות לכל חודש, יתרות לפי קטגוריה, חריגת תקציב, סכום משמרות, ספירת נסיעות, מספר tombstones.
6. **היקף:** staging: 100% מהנתונים הסינתטיים. ייצור: **100% מהמשתמשים** בכל Backfill ובכל לילה בזמן Shadow (בלי דגימה).
7. התוצאה נשמרת ב-`migration_audit` ובדוח QA. **סף: אפס הבדלים לא מוסברים.**

### 9.3 בדיקות חובה

חומרה לפי skill: Critical/High חוסמות תמיד. **"חוסם" = אין מעבר לשלב הבא ואין סימון VERIFIED עד שהבדיקה הורצה ועברה.** בדיקה שלא הורצה = `NOT RUN` = חוסמת.

| ID | בדיקה | איך | קריטריון קבלה | חומרה | חוסם |
|---|---|---|---|---|---|
| INT-BKP-001 | Backup & Restore מלא ל-DR | תרגיל 4.6 | כל קריטריוני 4.6 | Critical | שלב 1→3 |
| INT-BKP-002 | שחזור Auth עם UID זהה והתחברות | `auth:import` ב-DR | login מצליח, UID זהה | Critical | כנ"ל |
| INT-BKP-003 | Manifest תואם לתוכן | חישוב מחדש של sha256 | התאמה מלאה | High | כנ"ל |
| INT-RBK-001 | Rollback ללא אובדן, משק קטן | כתיבות רציפות + חזרה | כל פעולה שאושרה קיימת ב-FS אחרי VERIFY | Critical | Cutover |
| INT-RBK-002 | Rollback תחת עומס כתיבות | 50 כתיבות/שנייה בזמן FREEZE | אפס אובדן, אפס כפילות, כל ה-outbox נשלח אחרי | Critical | Cutover |
| INT-RBK-003 | Rollback למשק גדול (מעל סף) | סימולציה | נדחה בבירור (אפשרות א'), מסלול ב' עובד | Critical | קבוצת משקים גדולים |
| INT-RBK-004 | Rollback שהופסק באמצע | קריסה ב-REPLAY | המצב נשאר חוקי, אפשר להמשיך/לבטל | Critical | Cutover |
| INT-JRN-001 | Idempotency בכתיבה כפולה | אותו `opId` 100 פעמים במקביל | שורה אחת, תשובה זהה | Critical | שלב 3 |
| INT-JRN-002 | אירוע Firestore כפול | הפעלה חוזרת של trigger | אין שינוי, אין כפילות | Critical | |
| INT-JRN-003 | אירועים בסדר הפוך | הזרקת `updateTime` ישן אחרי חדש | נשאר החדש | Critical | |
| INT-JRN-004 | **Clock skew** | מכשיר עם שעון +/-2 שעות | סדר לפי rev בלבד, `clock_suspect` מסומן | High | |
| INT-JRN-005 | **החייאת רשומה שנמחקה** | מחיקה, ואז יצירה/עדכון מ-outbox ישן/Legacy | נדחה (410), נרשם קונפליקט | Critical | |
| INT-JRN-006 | Replay מארכיון על מסד ריק | משחזרים journal מהארכיון | שוויון מלא במצב (9.2) | Critical | |
| INT-SYN-001 | **Backfill Race** | כתיבות מקבילות ל-Firestore בזמן Backfill | אפס הבדלים אחרי Backfill שני | Critical | שלב 4 |
| INT-SYN-002 | הפער Backfill→Shadow | Shadow מופעל לפני; הפסקת Shadow ל-10 דקות באמצע | התאמה נקייה | Critical | |
| INT-SYN-003 | **Interrupted Migration** | הפסקת Backfill באמצע והרצה מחדש | שוויון, אין כפילות | Critical | |
| INT-SYN-004 | **Concurrent Writes** | שני מכשירים על אותה תנועה | שניהם מאושרים לפי סדר שרת, journal מכיל שניהם, `conflict=true` | High | |
| INT-SYN-005 | **Old Client Compatibility** | מכשיר v1 כותב אחרי Cutover | יצירה מתקבלת, עדכון על פריט שהשתנה נרשם כקונפליקט, אין מחיקה בגלל היעדר | Critical | |
| INT-SYN-006 | מכשירים מרובים בגרסאות מעורבות | v1 + v2 באותו משק | משק לא עובר עד ששניהם v2+ | High | |
| SEC-XTEN-001 | **Cross-Tenant Isolation** | משתמש A מנסה לקרוא/לכתוב נתוני B בכל נקודת API | 403/ריק, ללא דליפה | Critical | כל מעבר |
| SEC-RLS-001 | **RLS Bypass** | חיבור `c2s_app` עם SQL ישיר ללא `app.uid` | 0 שורות | Critical | |
| SEC-RLS-002 | WITH CHECK | INSERT/UPDATE שמעביר שורה למשק אחר | נדחה | Critical | |
| SEC-RLS-003 | **Shared Household Permissions** | owner/member/viewer | viewer לא כותב, member לא משנה חברים | Critical | |
| SEC-RLS-004 | רקורסיית RLS ב-household_members | שאילתות על הטבלה | אין `infinite recursion` | High | |
| SEC-ADV-001 | הרשאות יועץ | יועץ בלתי פעיל / ללא share / לא שלו | אין גישה, ללא תנועות גולמיות | Critical | |
| SEC-POOL-001 | **Connection Pool Identity Leakage** | 5.4 | אפס דליפה | Critical | |
| SEC-DBROLE-001 | תפקידי DB | שאילתת `pg_auth_members`/`pg_roles` | `c2s_app` לא `cloudsqlsuperuser`, לא בעלים, לא GRANT | Critical | כל פריסה |
| SEC-AI-001 | AI read-only | ניסיון הזרקת כלי כתיבה/SQL חופשי | נדחה | Critical | |
| SEC-ADM-001 | k-anonymity ו-differencing | שאילתות הפרשים | קבוצה קטנה לא ניתנת לשחזור | High | |
| SEC-SEC-001 | Secret scanning | gitleaks+trufflehog | אפס ממצאים לא מוסברים | Critical | לפני remote |
| SUB-DBL-001 | **Subscription Double Charging** | webhook כפול, חידוש יומי כפול, מעבר בין backends | חיוב אחד בלבד (`provider_event_id`, `idempotency`) | Critical | שלב 10 |
| INT-APL-001 | **Apple Pay Idempotency** | אותו `eventId` ב-Shortcut/Android/SMS, מסלולי FS ו-PG | תנועה אחת | Critical | |
| FIN-REC-001 | **Financial Data Reconciliation** | 9.2 על 100% | אפס הבדלים לא מוסברים | Critical | כל מעבר |
| LOAD-AI-001 | 2,000 משתמשי AI במקביל | k6/autocannon מול staging | ללא ניצול חיבורים מעבר ל-70%, p95 < 400ms לקריאות הקשר | High | קבוצה ג' |

סה"כ **34** בדיקות חובה. בדיקה חדשה שמתגלית תתווסף למאגר הקבוע (`tests/` לפי סעיף 8 ב-skill).

### 9.4 קריטריוני קבלה למעבר בין שלבים
- **כל בדיקת Critical/High שמסומנת "חוסם" הורצה ועברה** ויש לה ראיה (פלט אמיתי) בדוח.
- אין `FLAKY` בבדיקת חובה.
- סטטוס שחרור `VERIFIED` רק כשכל הבדיקות עברו. `RELEASE APPROVED` נקבע רק על ידך.
- אין פריסה, אין migration ואין שינוי חוקים בייצור בלי אישור מפורש שלך לאותה פריסה.

---

## 10. הערכת עלויות

מחירון **[אומת, מחירי Iowa, לאמת באזור]**: Cloud SQL Enterprise (0.0413$ ל-vCPU שעה, 0.007$ ל-GiB זיכרון שעה, HA פי 2, SSD 0.000233$ ל-GiB שעה, גיבוי 0.00011$ ל-GiB שעה); Storage `europe-west1` Standard 0.020$ ל-GiB חודש; Logging 0.50$ ל-GiB מעל 50 GiB חינם; Secret Manager 0.06$ לגרסה פעילה (6 חינם); Cloud Run 0.40$ למיליון בקשות ו-0.000024$ ל-vCPU שנייה; Auth חינם עד 50,000 MAU; BigQuery 6.25$ ל-TiB. **עלויות תעבורה הן הערכה [הסקה]**, כי לא אימתתי תעריפי egress.

הנחות: 40% פעילים, 200 קריאות API לפעיל ליום (גבוה, כי יש סנכרון דלתא), ~3KB לתשובה, כתיבות Journal ~100 לפעיל בחודש.

### 10.1 ייצור, חודשי (בדולרים)

| רכיב | 1,000 משתמשים | 10,000 | 50,000 |
|---|---|---|---|
| Cloud SQL (מופע, **עם HA**) | 1 vCPU/3.75GB: ~99 | 2 vCPU/8GB: ~202 | 4 vCPU/16GB: ~405 + רפליקת קריאה (2 vCPU/8GB) ~101 |
| אחסון SSD (HA) | 20GB: ~7 | 50GB: ~17 | 200GB: ~68 + רפליקה 34 |
| גיבויים ו-PITR | ~2 | ~5 | ~16 |
| Cloud Run / Functions | ~5 | ~35 | ~150 |
| תעבורה [הסקה] | ~1 | ~9 | ~45 |
| כספת גיבוי (Storage, ייצוא שבועי, Auth, journal) | ~2 | ~5 | ~15 |
| Pub/Sub + Cloud Tasks (journal) | <1 | ~1 | ~3 |
| ניטור ולוגים | ~3 | ~10 | ~50 |
| Secret Manager, KMS (אופציונלי) | ~2 | ~2 | ~3 |
| Storage + Hosting (קבצי נסיעה, אתר) | ~3 | ~10 | ~40 |
| **סה"כ ייצור (עם HA)** | **~125** | **~296** | **~930** |
| סה"כ **בלי HA** (הפחתה) | ~75 | ~190 | ~730 |

### 10.2 Staging, DR וחד-פעמי
| פריט | עלות |
|---|---|
| **Staging** (מופע 1 vCPU, ללא HA, מופעל בזמן עבודה, כבוי אחרת) | ~20–55 בחודש. ב-50K ייתכן מופע גדול יותר לבדיקות עומס: ~+30 |
| **DR drill** (פרויקט זמני, מופע קטן לכמה שעות, ייבוא נתונים, מחיקה אחר כך) | ~5–25 לתרגיל |
| **PITR של Firestore** | עלות אחסון נוספת **[לאמת בתמחור Firestore]**. זניח בסקאלה הנוכחית |
| **Backfill** | Firestore: קריאה אחת למסמך (~0.03$ ל-100K) = פחות מ-1$ ב-10K משתמשים |
| **תקופת ריצה כפולה (Firestore + Postgres)** | חודש–חודשיים של עלות כפולה. Firestore נשאר עד שנסגור (לא נמחק) |

### 10.3 סיכום חודשי כולל (ייצור עם HA + staging)
| | 1,000 | 10,000 | 50,000 |
|---|---|---|---|
| ייצור | ~125 | ~296 | ~930 |
| Staging | ~25 | ~35 | ~60 |
| **סה"כ** | **~150** | **~330** | **~990** |
| ושמירת Firestore לקריאה בלבד | ~0–5 | ~5–15 | ~15–40 |

עלות ה-AI (Claude/Gemini) **לא כלולה** ומהווה את החלק הגדול בכל קנה מידה (ראו `AI_GATEWAY_PLAN.md`).

### 10.4 השוואת חלופות דשבורד (7.3)
| חלופה | 1K | 10K | 50K |
|---|---|---|---|
| Views ב-Postgres | 0 | 0 | ~135 (רפליקה) |
| BigQuery | 0 | 0–5 | 20–50 + Cloud Run Job 2–5 |

### 10.5 החלטות שמשנות עלות
HA מוקדם יותר (+~50 ב-1K), רפליקה חוצת-אזורים (+~100–300), CMEK (+~1), שמירת journal ארוכה יותר (זניח), ו-PITR מורחב (`--retained-transaction-log-days`, עד 35 ימים **[לאמת]**, זניח).

---

## 11. החלטות פתוחות

| # | החלטה | המלצה | השפעה |
|---|---|---|---|
| D1 | **חזרה למשקי בית גדולים:** אפשרות א'+ב' (3.3) או בניית מבנה Firestore חדש (ג') | א'+ב', והכרעה סופית אחרי מפקד הגדלים | 3–4 שבועות אם ג' |
| D2 | **מפקד גדלים בייצור** (קריאה בלבד של כל `finances`) | לאשר (עלות ~0.03$ ל-100K קריאות) | בסיס לכל החלטה על חזרה |
| D3 | **HA מהקבוצה השלישית** (5%) | כן. +~50$ ב-1K | נדרש לעמידה ב-RPO=0 בכשל zone |
| D4 | **ארכיון journal חיצוני** (Pub/Sub → דלי נעול) | כן, מהקבוצה השלישית | בלעדיו RPO של "דקות" בהשחתה לוגית |
| D5 | **סף פרטיות** 3 → 20 | מדורג: 20 לפילוח רגיש, 5 לתפעולי, ללא סף לכלליים + דיכוי משלים | הדשבורד יציג פחות פילוחים עד ~5K משתמשים |
| D6 | **Views או BigQuery** | Views קודם | חוסך רכיב |
| D7 | **SQL Connect או API משלנו** | API משלנו. Journal, revision וקונפליקטים דורשים לוגיקת שרת שאינה מתאימה ל-SQL Connect (custom resolvers עדיין ניסיוניים לפי הבלוג מאפריל) **[אומת]**. ננסה ניסוי קצר, אבל לא נסתמך עליו | 2–3 שבועות פיתוח API |
| D8 | **אזור** | `europe-west1` | |
| D9 | **CMEK** (מפתח הצפנה בבעלותך) | לא עכשיו | פחות מורכבות |
| D10 | **נעילת דלי הגיבוי (Bucket Lock)** | אחרי תרגיל שחזור ראשון מוצלח | **בלתי הפיכה** |
| D11 | **מדיניות גרסה מינימלית** | v2 חובה לפני כל מעבר משק; `hard_min_version` 60–90 יום אחרי הקבוצה האחרונה | |
| D12 | **Legacy Bridge** | לכלול ברמה המצומצמת (יצירה, מחיקה מפורשת) | הרכיב העדין ביותר |
| D13 | **רפליקה חוצת-אזורים** | לא עכשיו | |
| D14 | **תרגיל DR:** אישור להקמת `cal2save-dr` ופרויקט כספת (תשלום, נתוני ייצור בסביבה מבודדת) | כן, לפני שלב 3 | |

---

## 12. סדר עבודה מעודכן ושערי בטיחות

**שערי בטיחות, מפורשים:**
- 🔒 **אין מחיקת Firestore.** הוא עובר לקריאה בלבד ונשמר. מחיקה היא החלטה עתידית נפרדת עם אישור מפורש.
- 🔒 **אין Cutover לפני אימות Rollback** (INT-RBK-001..004 עברו, למשק מאותו גודל).
- 🔒 **אין Cloud SQL בייצור לפני הוכחת התאמה ב-staging** (INT-JRN, INT-SYN, SEC-*, FIN-REC-001 על נתוני staging).
- 🔒 **אין פעולה הרסנית** (מחיקה, `TRUNCATE`, נעילת דלי, שינוי חוקים בייצור, פריסה) בלי אישור מפורש שלך באותו רגע.
- 🔒 אין סימון "גיבוי מאומת" לפני תרגיל שחזור.

| # | צעד | תוצר ושער | הערכת זמן |
|---|---|---|---|
| 1 | **הכנות ובטיחות:** סריקת סודות מלאה, תיקוני `.gitignore`, קומיטים סלקטיביים, remote פרטי; מפקד גדלים; Baseline QA (9.1); הגדרת התראת תקציב | שער: SEC-SEC-001 עבר; Baseline תועד | 1–2 שבועות |
| 2 | **גיבוי מלא מס' 1:** הפעלת PITR + גיבוי מתוזמן ל-Firestore, ייצוא Auth, ייצוא Rules/Indexes (כולל Storage Rules), versioning ל-Storage, פרויקט כספת, Manifest | `restore_verified=false` | 3–4 ימים |
| 3 | **תרגיל DR מס' 1** (באישור D14) | שער: INT-BKP-001..003 עברו. רק אז "מאומת" | 3–5 ימים |
| 4 | **Stage 0:** שכבת Data Access + outbox לקוח + `device_id` + דיווח גרסה + תמיכת ניתוב. אין שינוי התנהגות | שער: בדיקות קיימות + בדיקות חוזה עוברות | 2–3 שבועות |
| 5 | **גרסה v2 לחנויות** + מדידת אימוץ (`client_devices`) | יעד: ≥85% מהפעילים לפני כל Cutover | שבוע + אימוץ (במקביל ל-6–9) |
| 6 | **Cloud SQL ב-staging:** תפקידים (SQL, IAM), RLS, סכימה, journal, outbox, routing, migrations | שער: SEC-DBROLE, SEC-RLS, SEC-POOL, SEC-XTEN עוברים | 2–3 שבועות |
| 7 | **API + Journal + Replay + Relay + Legacy Bridge ב-staging** (כולל ניסוי SQL Connect קצר) | שער: INT-JRN-*, INT-SYN-*, INT-RBK-* על נתונים סינתטיים | 3–4 שבועות |
| 8 | **הוכחת התאמה ב-staging:** בדיקות עומס (LOAD-AI-001), FIN-REC-001 על נתוני staging, **תרגיל חזרה מלא ב-staging** | שער: **אישור שלך להקמת Cloud SQL בייצור** | שבוע |
| 9 | **Cloud SQL בייצור** (ללא HA בקבוצות A–B), תפקידים והקשחה, ניטור והתראות | שער: SEC-DBROLE בייצור | 2–3 ימים |
| 10 | **Shadow לפני Backfill, אחר כך Backfill + Backfill שני** | שער: 7 לילות ברצף של אפס הבדלים (FIN-REC-001) | 2 שבועות |
| 11 | **פונקציות:** קליטת Apple Pay (`INSERT ... ON CONFLICT`), מנויים/Tranzila (באותו יום, חידוש מושבת בצד אחד), Gateway AI | שער: INT-APL-001, SUB-DBL-001 | 1–2 שבועות |
| 12 | **תרגיל חזרה בייצור על חשבון הבדיקה שלך** ואישור Rollback | שער: INT-RBK-001..004 בייצור | 2–3 ימים |
| 13 | **קבוצות:** A (אתה) → B (חברים) → **HA מופעל** → C (5%) → D (25%) → E (100%). בין קבוצות: דוח מדדים ו-VERIFIED | שער לכל קבוצה | 4–5 שבועות |
| 14 | **Views אנליטיים ודשבורד** לפי D5/D6 | SEC-ADM-001 | 1 שבוע |
| 15 | **סגירה:** `hard_min_version`, Firestore לקריאה בלבד (לא נמחק), ייצוא סופי, תרגיל DR מס' 2 | | שבוע |

**מה אני מציע לבנות ראשון אחרי אישור:** צעד 1 (סודות, git, מפקד גדלים, Baseline), ובמקביל צעדים 2–3 כשתאשר את D14. הם אינם נוגעים בקוד האפליקציה, ויש להם ערך גם אם המעבר לא יתבצע.

---

## 13. מיפוי 10 התוצרים

| תוצר | סעיף |
|---|---|
| 1. שינויים מול המקור | 1 |
| 2. ארכיטקטורה מעודכנת | 2 |
| 3. תוכנית גיבוי ושחזור מלאה | 4 |
| 4. תוכנית Rollback ללא אובדן | 3 |
| 5. מודל הרשאות | 5 |
| 6. תוכנית בדיקות וקריטריוני קבלה | 9 |
| 7. הערכת עלויות | 10 |
| 8. החלטות פתוחות | 11 |
| 9. פקודות מדויקות | [`V2_COMMANDS_APPENDIX.md`](V2_COMMANDS_APPENDIX.md) |
| 10. סדר עבודה מעודכן | 12 |

## 14. מקורות
- [Cloud SQL: משתמשים ותפקידים](https://docs.cloud.google.com/sql/docs/postgres/users) · [אימות IAM](https://docs.cloud.google.com/sql/docs/postgres/iam-authentication) · [שחזור](https://docs.cloud.google.com/sql/docs/postgres/backup-recovery/restore) · [תמחור](https://cloud.google.com/sql/pricing)
- [Firestore: גיבוי ושחזור](https://firebase.google.com/docs/firestore/backups) · [PITR](https://docs.cloud.google.com/firestore/docs/use-pitr) · [ייצוא וייבוא](https://docs.cloud.google.com/firestore/docs/manage-data/export-import)
- [Firebase Auth export/import](https://firebase.google.com/docs/auth/import-export-users-cli.md.txt) · [Cloud Storage soft delete](https://docs.cloud.google.com/storage/docs/soft-delete)
- [Firebase SQL Connect (אפריל 2026)](https://firebase.blog/posts/2026/04/whats-new-sql-connect)
- תמחור: [BigQuery](https://cloud.google.com/bigquery/pricing) · [Storage](https://cloud.google.com/storage/pricing) · [Observability](https://cloud.google.com/products/observability/pricing) · [Secret Manager](https://cloud.google.com/secret-manager/pricing) · [Cloud Run](https://cloud.google.com/run/pricing) · [Identity Platform](https://cloud.google.com/identity-platform/pricing)
- מסמכי הפרויקט: `qa-testing` V2, `security-privacy`, `admin-dashboard`, `AI_GATEWAY_PLAN.md`, `FIREBASE_DEPENDENCIES.md`, `AUDIT_REPORT.md`
