---
name: database-architecture
description: Cal2Save database architecture for the Firestore to Cloud SQL Postgres migration - roles, RLS, journal/outbox/archive, sync, routing, rollback. Use when touching db/migrations, src/archive, src/reconcile, repositories/DAL, sync or cutover.
---

# database-architecture – ארכיטקטורת מסד הנתונים של Cal2Save

מקור האמת: `MIGRATION_PLAN_V2.md` + קוד ב-`migration/db/migrations/0001-0004` + בדיקות ב-`migration/tests`. אם יש סתירה – הקוד והבדיקות קובעים, והסתירה מדווחת.

## 1. עקרונות (לא ניתנים לעקיפה)
1. מקור אמת יחיד לכל household בכל רגע (`app.household_routing`, מצב + epoch). אין כתיבה כפולה "בלי בעלים".
2. כל שינוי כספי עובר **רק** דרך `app.apply_change` (לקוח) / `app.apply_replica_change` (sync). אין INSERT/UPDATE ישיר לטבלאות ישויות; ל-`c2s_app` יש SELECT בלבד.
3. נתון + journal + outbox נכתבים **באותה טרנזקציה**. `rev` רציף בלי חורים לכל household, מחושב בשרת. שעון מכשיר הוא מידע בלבד, לעולם לא סדר.
4. Idempotency: `UNIQUE(household_id,event_id)`. אירוע חוזר = `duplicate`.
5. מחיקה = tombstone קבוע. אין החייאה (`gone`).
6. עדכון ישן (base_rev לא עדכני) = שורה ב-`sync_conflicts` ו**לא** מיושם (שינוי מהמסמך הקודם: לא "last write wins" שקט).
7. סדר אירועי Firestore לפי `updateTime` של Firestore (שעון שרת), לא לפי שעון מכשיר. Shadow מופעל **לפני** Backfill.
8. כסף: `numeric(14,2)` בלבד, אף פעם לא float.

## 2. הרשאות DB (נבדק ב-SEC-DBROLE-001..007)
- תפקידי NOLOGIN: `c2s_owner` (בעל האובייקטים), `c2s_app`, `c2s_sync`, `c2s_archiver`, `c2s_ai_reader`, `c2s_billing`, `c2s_analytics`, `c2s_migrator`. כניסה דרך IAM של חשבונות שירות שמקבלים חברות בתפקיד.
- אסור: superuser, `cloudsqlsuperuser` (כל משתמש שנוצר ב-`gcloud sql users create` מקבל אותו – לכן יוצרים עם `CREATE ROLE` ו-IAM auth), BYPASSRLS, בעלות על טבלאות לתפקידי אפליקציה.
- `FORCE ROW LEVEL SECURITY` על כל טבלת נתונים + policy מפורש ל-`c2s_owner` (כדי שפונקציות SECURITY DEFINER יעבדו). `household_members` ללא RLS ובלי הרשאות לשום תפקיד חיצוני (נקרא רק דרך `is_member/can_write/is_owner`).
- זהות בקשה: `app.begin_request(uid)` כפקודה ראשונה בטרנזקציה, `set_config(...,true)` מקומי לטרנזקציה, מסרב אם כבר הוגדרה זהות (דליפת pool). ללא זהות – אין שורות נראות (fail closed).
- הרשאות עמודה: אין גישה ל-`provider_token_enc`, `token_hash`; `users.role` לא ניתן לעדכון.
- פונקציות: `SECURITY DEFINER` עם `search_path` קבוע; `REVOKE EXECUTE FROM PUBLIC` גלובלי (DEFAULT PRIVILEGES **ללא** `IN SCHEMA` – אחרת ה-PUBLIC נשאר!) + `GRANT` מפורש לפי תפקיד.
- AI: `c2s_ai_reader` קורא רק views/פונקציות (`ai.month_summary`, פרופיל רק עם הסכמה `ai_advisor` פעילה דרך `app.has_consent`).
- אנליטיקה: רק views עם k-anonymity (`analytics.privacy_config`, ברירת מחדל k=20 לרגיש; k≥5 נאכף ב-CHECK). כרגע ממתין לאישור Jacob (בעבר 3).

## 3. Journal / Outbox / Archive (תיקון: Relay אמין)
- ה-Relay לא משתמש ב-Pub/Sub (ack אינו "נשמר"). הוא `archive_claim` (lease, SKIP LOCKED) → כותב NDJSON ישירות ל-bucket הכספת בפעולת create-only → רק אחרי שה-store החזיר **generation** קורא `archive_complete`.
- קריסה בין הכתיבה ל-complete בטוחה: ה-lease פג, אותו טווח נתבע שוב, האובייקט הקיים מושווה ב-sha256 ואז משלימים. אובייקט שונה = סירוב (SYNC-ARCHIVE-014).
- `archived_rev` מתקדם רק על רצף רציף (חור בארכיון לא מדלג); `verified_rev` מתקדם רק אחרי קריאה חוזרת + sha256 (`verifyArchive`). `archive_continuity_report` מציג lag/חורים. **אין טענת RPO=0 כשיש lag.**
- `prune_journal` מוחק רק עד `verified_rev` ורק מעל 30 יום.
- Sweeper: Cloud Scheduler (≥ דקה) + push אחרי commit. פתוח: הצפנה לכל household (crypto-shredding) מול מחיקת משתמש בארכיון.

## 4. Routing ו-Rollback
מצבים: FS_ACTIVE → PREPARING → FREEZE → DRAIN → PG_ACTIVE; חזרה: PG_ACTIVE → ROLLBACK_FREEZE → REPLAY → VERIFY → FS_ACTIVE. כל החלפת backend מעלה epoch; כתיבה עם epoch ישן נדחית (`C2E01`), household קפוא נדחה (`C2F01`).
מעבר ל-Postgres דורש `record_reconcile` נקי (0 הבדלים לא מוסברים) **אחרי** הכניסה ל-DRAIN. חזרה ל-Firestore דורשת בנוסף: Postgres לא השתנה אחרי האימות, והארכיון הגיע ל-head (`C2V02/03`). Replay (`replayJournal`) חייב לשחזר בדיוק את מצב הטבלאות (SYNC-REPLAY-001).

## 5. קודי שגיאה
C2A01 אין זהות | C2E01 epoch ישן | C2F01 קפוא | C2R01 משרת Firestore | C2R02 משרת Postgres | C2T01 מעבר אסור | C2V01-03 שער אימות | C2N01 לא נמצא | C2I01 זהות כבר קיימת.

## 6. כללי עבודה
- הרצת מיגרציות: `psql` כ-admin; כל קובץ עושה `SET ROLE c2s_owner`. מיגרציה = קובץ חדש, לא עריכת קובץ שכבר הורץ בסביבה משותפת.
- כל שינוי סכמה/פונקציה מלווה בבדיקה ב-`tests/` לפני דיווח "בוצע". סטטוסים: IMPLEMENTED / VERIFIED / BLOCKED / NOT RUN.
- אסור: DROP/TRUNCATE על נתונים אמיתיים, שינוי Firestore, חיבור לקוחות ל-Postgres, Cloud SQL production – ללא אישור נפרד.

## 7. התאמה ל-skills אחרים (בדיקת סתירות, 2026-12-07)
- `security-privacy`/`qa-testing`/`ai-gateway`/`market-research` מזכירים Supabase (pgTAP ב-`supabase/tests/`, JWT של Supabase, מחירי Supabase). **סותר** את ההחלטה (Cloud SQL). עד עדכון: מחליפים Supabase ב-Cloud SQL, pgTAP ב-vitest+pg (`migration/tests`), "JWT Supabase" ב-Firebase ID token (נשאר).
- ה-skill `admin-dashboard` מציין סף פרטיות 3; כאן k=20/5 – ממתין לאישור Jacob.
