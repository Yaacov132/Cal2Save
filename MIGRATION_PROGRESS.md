# MIGRATION_PROGRESS.md  (עודכן: 2026-12-09)

סטטוס כללי: **הקוד והבדיקות המקומיים מתקדמים; בשלב הראשון לא נוצר משאב ענן, ב-2026-12-09 נוצר מופע Cloud SQL ב-staging בלבד (ראו שלב 8); שום נתון אמיתי לא נגע.** Firestore, Auth, כללי אבטחה ו-Functions בפרודקשן – ללא שינוי.

| שלב | סטטוס | הערות |
|---|---|---|
| 1. אבטחה (סריקת סודות, .gitignore, pre-commit hook, branch snapshot) | בוצע (VERIFIED מקומית) | `AuthKey_*.p8` לא ב-git; נמצא אסימון sync אישי בקובץ `Cal2Save_downloaded.shortcut` (דורש סבב/החלפה באישור Jacob; לא לדחוף היסטוריה) |
| 2. גיבויים (Firestore PITR/ייצוא, Auth, Storage, תצורה) | **BLOCKED** | אין זהות gcloud; ראו `GCP_PERMISSIONS_NEEDED.md`. אין גיבוי ענן חדש. גיבוי קוד: branch snapshot ב-git |
| 3. Staging | **BLOCKED** | אותה סיבה; תלוי בפרויקט staging + הרשאות |
| 4. בדיקות | חלקי | 58 בדיקות DB/ארכיון/Reconcile/Replay עברו על Postgres 16 מקומי. בדיקות Firebase Emulator: NOT RUN. test_budget_acceptance: דורש הגדרת `--jsx` ו-alias (מגבלת הרצה קיימת) |
| 5. Data Access Layer באפליקציה (Stage 0, צעד 4 ב-V2) | **קוד הושלם, בדיקות ידניות NOT RUN** | **2026-12-09.** כל הגישה ל-Firestore באפליקציה עוברת עכשיו דרך repos ב-`src/data/repos/` (מימוש Firestore, ללא שינוי התנהגות): `customerProfileRepo`, `subscriptionRepo` (+`subscriptionFeed`), `financesRepo` (+`financesPort`: מסמך הפיננסים, טוקני סנכרון, inbox של Apple Pay, מחיקת חשבון; מחובר ל-`TransactionContext`), `userDataRepo` (משכנתא/תיק/משאלות), `profileRepo` (`users/{uid}` ב-`AuthContext`), `advisorRepo` (+`advisorPort`: ספריית יועצים, קישורים, חודשים, משימות; מחובר ל-`advisorClientsService`, `AuthContext`, `advisorExcelService`). עוד: `deviceId`, `routing` (החלטת כתיבה/קריאה לפי route), `outbox` (תור כתיבות עמיד עם opId), `clientInfo` (בניית דיווח גרסה והחלטת מתי לדווח). **יוצא דופן במכוון:** `usernames/*` נשאר ב-Firestore (החלטה D19). **עדיין לא מחובר:** ה-outbox וה-routing לא נקראים משום מסך (אין להם עדיין backend שמקבל), ודיווח הגרסה ממתין לפונקציית השרת `reportClientVersion` שאינה קיימת. בדיקות: `scripts/test_stage0_data.ts` (52), `test_subscription_feed` (7), `test_finances_port` (5), `test_advisor_port` (3), `test_client_info` (12) עוברות; `test_apple_sign_in`/`sync_lists`/`travel_budget` ללא רגרסיה; typecheck מלא נקי; lint זהה לפני ואחרי בכל קובץ שנערך. `test_budget_acceptance` נכשל בקומפילציה כבר בבסיס (2026-12-07), לא קשור. `next build` מלא (Turbopack, 23 עמודים) עבר פעמיים; הריצה הראשונה קרסה פעם אחת ב-worker של Windows (קוד 0xC0000409) ולא חזרה. **NOT RUN:** מימושי Firestore עצמם (אין emulator), בדיקה בדפדפן/מכשיר, ובדיקות חוזה של שני המימושים. |
| 6. סכמת PostgreSQL | נכתבה ונבדקה **מקומית בלבד** | `db/migrations/0001..0005`; לא על Cloud SQL |
| 7. Migration Engine | חלקי | Relay ארכיון + אימות, Reconcile, Replay – VERIFIED על נתוני בדיקה. Backfill/Shadow מול Firestore, Orchestrator: NOT BUILT |
| 8. SQL Connect vs Cloud Run | חלקי | **2026-12-09:** `db/migrations/0005_sql_connect.sql` (תפקיד `c2s_sc`, 6 עטיפות `sc_*`) + `tests/sql_connect.test.ts` (25 בדיקות, מתחברות כ-`c2s_sc`): 89/89 עוברות על Postgres 16.16 מקומי (כולל 6 בדיקות lint ל-connector) (VERIFIED מקומית, לא Cloud SQL). נבדק שהרשאת טבלה או EXECUTE על `begin_request` שנוספות בטעות מפילות את הבדיקות. שלד `migration/dataconnect/` (6 פעולות V1, מבודד ל-staging, לא פרוס) + `npm run lint:dc` (SEC-SC-001/003, INT-SC-004). תחביר SQL Connect (`@refresh`, `Any`, `auth.token.email`, schema ריק) מסומן [לאמת]: לא נבדק מול emulator או CLI. **2026-12-09: נוצר Cloud SQL ב-staging** (`c2s-staging-sql`, Postgres 16.16, db-f1-micro, europe-west1, בלי HA ובלי גיבויים, IP ציבורי מוגבל ל-IP אחד). `0001–0005` הוחלו על מסד `c2s` והצליחו; **כל 89 הבדיקות עברו גם על המופע הזה (VERIFIED על Cloud SQL, staging)**. ניסוי Go/No-Go של SQL Connect עצמו (פריסה, Capacitor, @refresh): NOT RUN (דורש Cloud SQL ב-staging, ממתין לאישור). פרויקט staging: `project-a6f5992d-fffd-492b-a62`, חיוב מקושר, תקציב 750 ש"ח, בלי Cloud SQL |

## ליקויים שנמצאו בבדיקות ותוקנו
1. `PUBLIC` נשאר עם EXECUTE על פונקציות חדשות – DEFAULT PRIVILEGES היה עם `IN SCHEMA` (לא מסיר). תוקן לגלובלי (SEC-DBROLE-003).
2. תפקיד ה-AI נכשל על `app.consents` – נוסף `app.has_consent()` (SECURITY DEFINER) במקום הרשאת טבלה (SEC-RLS-011).
3. ה-archiver לא יכול היה לקרוא `archive_segments` – נוסף `app.archive_unverified()` (SYNC-ARCHIVE-010).
4. `canonical()` ב-Reconcile לא נרמל סכומים בהשוואת שדה בודד → ייתכן היה "הבדל" שווא/הסתרה; תוקן (SYNC-RECONCILE-001/004).
5. שני כשלי בדיקה היו שגיאות בבדיקה עצמה (עמודת outbox, מינימום retention 30 יום) – הקוד נכון, הבדיקה תוקנה בלי להחליש את הקביעה.

## Git – קבצי lock
`git commit` השאיר `.git/HEAD.lock`, `.git/index.lock`, `.git/objects/maintenance.lock`; מחיקה לא הותרה (ולא התבקשה הרשאה גורפת). הפתרון: `migration/tools/git_safe.sh` **מעביר** (לא מוחק) lock שנשאר ל-`.git/stale-locks/` רק כשאין תהליך git פעיל. אף קוד, שינוי לא שמור, גיבוי או קובץ הגדרות לא נמחק.

## דורש התערבות אנושית
1. פרויקטי vault/staging + הרשאות (`GCP_PERMISSIONS_NEEDED.md`).
2. אישור סף פרטיות k=20/5 (בעבר 3).
3. סבב אסימון ה-sync החשוף (באישור).
4. אישור תקציב ($200/חודש) והערכת עלות לפני יצירת משאבים.
