# MIGRATION_PROGRESS.md  (עודכן: 2026-12-07)

סטטוס כללי: **הקוד והבדיקות המקומיים מתקדמים; שום משאב ענן לא נוצר; שום נתון אמיתי לא נגע.** Firestore, Auth, כללי אבטחה ו-Functions בפרודקשן – ללא שינוי.

| שלב | סטטוס | הערות |
|---|---|---|
| 1. אבטחה (סריקת סודות, .gitignore, pre-commit hook, branch snapshot) | בוצע (VERIFIED מקומית) | `AuthKey_*.p8` לא ב-git; נמצא אסימון sync אישי בקובץ `Cal2Save_downloaded.shortcut` (דורש סבב/החלפה באישור Jacob; לא לדחוף היסטוריה) |
| 2. גיבויים (Firestore PITR/ייצוא, Auth, Storage, תצורה) | **BLOCKED** | אין זהות gcloud; ראו `GCP_PERMISSIONS_NEEDED.md`. אין גיבוי ענן חדש. גיבוי קוד: branch snapshot ב-git |
| 3. Staging | **BLOCKED** | אותה סיבה; תלוי בפרויקט staging + הרשאות |
| 4. בדיקות | חלקי | 58 בדיקות DB/ארכיון/Reconcile/Replay עברו על Postgres 16 מקומי. בדיקות Firebase Emulator: NOT RUN. test_budget_acceptance: דורש הגדרת `--jsx` ו-alias (מגבלת הרצה קיימת) |
| 5. Data Access Layer באפליקציה | לא התחיל | יתחיל אחרי סגירת בסיס ה-DB; סדר: customerProfile ראשון, TransactionContext אחרון |
| 6. סכמת PostgreSQL | נכתבה ונבדקה **מקומית בלבד** | `db/migrations/0001..0004`; לא על Cloud SQL |
| 7. Migration Engine | חלקי | Relay ארכיון + אימות, Reconcile, Replay – VERIFIED על נתוני בדיקה. Backfill/Shadow מול Firestore, Orchestrator: NOT BUILT |
| 8. SQL Connect vs Cloud Run | BLOCKED | דורש staging |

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
