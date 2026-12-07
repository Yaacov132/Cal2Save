# Cal2Save – תוכנית ביצוע: מעבר מ-Firestore ל-Cloud SQL (Postgres)

> 7.12.2026. תוכנית בלבד. **שום קוד לא ישונה ושום דבר לא ייפרס עד שיעקב יאשר להתחיל.**
> זו ההמשך המעשי של `GCP_MIGRATION_PLAN.md` (הסכמה, העלויות, הסיכונים והשוואת Supabase נמצאים שם ולא חוזרים כאן).
> מפתח: **[Claude]** = אני כותב או מריץ בקוד. **[יעקב]** = דורש ממך פעולה ידנית (קונסולה, פריסה, חנויות).
> **[הסקה]** = מסקנה שלי ולא משהו שראיתי במפורש.

---

## 0. איך קוראים את התוכנית

- 13 צעדים. כל צעד כולל: מטרה, משימות, פקודות (כשיש), **נקודת בדיקה** (מתי מותר להמשיך) ו**חזרה לאחור**.
- צעדים 1–2 לא נוגעים בענן ולא משנים התנהגות של האפליקציה. אפשר לעצור אחריהם בלי נזק, והם שווים גם אם לא נעבור ל-Postgres לעולם.
- ההחלטה הגדולה היחידה באמצע (צעד 5): SQL Connect או API משלנו. התוכנית מתפצלת שם, אבל צעדים 1–4 זהים בשני המקרים.
- הפקודות מניחות **Cloud Shell** (shell.cloud.google.com) או Git Bash. ב-PowerShell של Windows יש הבדלי תחביר (מעבר שורה, מרכאות) ולכן לא מומלץ.
- אזור: `europe-west1` (ההמלצה בהחלטה 1 בתוכנית הראשית). אם תבחר אחרת, מחליפים בכל מקום.
- ערכים בסוגריים משולשים כמו `<BILLING_ACCOUNT>` צריך להחליף. מזהה חשבון החיוב נמצא ב-https://console.cloud.google.com/billing.

### מה נשאר בלי שינוי לאורך כל הדרך
Firebase Auth (ה-UID הוא המפתח במסד החדש), Storage, Hosting, כתובת `cal2save.web.app/api/apple-pay`, דשבורד הניהול.

---

## 1. סדר הצעדים במבט אחד

| # | צעד | מי | משך משוער | נוגע בייצור? |
|---|---|---|---|---|
| 1 | הכנות: git, סודות, גיבוי, סביבת staging | יעקב + Claude | 2–3 ימים | לא |
| 2 | **שכבת גישה לנתונים (Stage 0)** | Claude | 2–3 שבועות | רק בפריסת גרסה |
| 3 | גרסה חדשה לחנויות + מדידת גרסאות | שניהם | שבוע + זמן אימוץ | כן (גרסה חדשה) |
| 4 | תשתית Cloud SQL ב-staging ואז בייצור | יעקב (פקודות) | 1–2 ימים | לא |
| 5 | סכמה, migrations, RLS ובדיקות אבטחה | Claude | 1–2 שבועות | לא |
| 6 | ניסוי SQL Connect (go / no-go) | Claude | 3–5 ימים | לא |
| 7 | בניית שכבת ה-API או חיבור SQL Connect | Claude | 2–3 שבועות | לא |
| 8 | ייבוא ראשוני (backfill) והתאמה | Claude + יעקב | 3–5 ימים | קריאה בלבד |
| 9 | כתיבה כפולה ברקע (shadow) | Claude + יעקב | 1–2 שבועות | כתיבה למסד חדש בלבד |
| 10 | הפונקציות: קליטה, סליקה, מנויים, AI | Claude + יעקב | 1–2 שבועות | כן |
| 11 | מעבר משתמשים בקבוצות | יעקב מחליט | 2–3 שבועות | כן |
| 12 | BigQuery ודשבורד | Claude | שבוע | לא |
| 13 | סגירת Firestore | יעקב מאשר | שבוע | כן |

סה"כ בערך 10–14 שבועות בעבודה רציפה. **[הסקה]** הזמן הארוך ביותר הוא המתנה לאימוץ גרסה בחנויות (צעד 3) ושבוע-שבועיים של ריצה ללא הבדלים (צעד 9).

---

## צעד 1 – הכנות (לפני שנוגעים בקוד)

**מטרה:** שיהיה לאן לחזור, ושלא נאבד עבודה.

| # | משימה | מי |
|---|---|---|
| 1.1 | **לשמור את כל העבודה ב-git.** כרגע ב-`cal2save-app` יש ~95 קבצים לא שמורים על ענף `fix/ios-ui-audit`. לפצל לקומיטים לפי נושא (Apple Sign-In, יועץ, תקציב חו"ל, תקציב כולל, onboarding, סנכרון יועץ) ולפתוח repo פרטי ב-GitHub כ-remote. | Claude מכין, יעקב מאשר קומיט |
| 1.2 | **לוודא שהמפתח `AuthKey_4SMWK938ZC.p8` (מפתח פרטי של Apple) לא נכנס ל-git ולא ל-GitHub.** הוא יושב בשורש התיקייה. מוסיפים `*.p8` ל-`.gitignore`. אם הוא כבר נשלח לאנשהו, צריך לבטל אותו בחשבון Apple ולהנפיק חדש. | Claude בודק, יעקב |
| 1.3 | **התראת תקציב** (כדי שלא תהיה הפתעה בחשבונית) | יעקב |
| 1.4 | **גיבוי מלא של Firestore** (נקודת החזרה של כל המעבר) | יעקב |
| 1.5 | **פרויקט staging נפרד**, כולל Firebase | יעקב |

### פקודות
```bash
gcloud auth login
gcloud config set project cal2save

# 1.3 התראת תקציב: 50% ו-90% מ-200 דולר לחודש (לשנות את הסכום לפי רצונך)
gcloud services enable billingbudgets.googleapis.com
gcloud billing budgets create --billing-account=<BILLING_ACCOUNT> \
  --display-name=c2s-monthly --budget-amount=200USD \
  --threshold-rule=percent=0.5 --threshold-rule=percent=0.9

# 1.4 גיבוי. קודם לבדוק איפה Firestore יושב (הדלי חייב להיות באזור תואם)
gcloud firestore databases describe --database="(default)" --format="value(locationId)"
gcloud storage buckets create gs://cal2save-backups --location=<LOCATION_FROM_ABOVE>
gcloud firestore export gs://cal2save-backups/pre-migration-2026-12
# שחזור לנקודת זמן (PITR) ל-7 ימים אחורה, עולה מעט:
gcloud firestore databases update --database="(default)" --enable-pitr

# 1.5 פרויקט staging
gcloud projects create cal2save-staging
gcloud billing projects link cal2save-staging --billing-account=<BILLING_ACCOUNT>
firebase projects:addfirebase cal2save-staging
```
ב-staging צריך גם: להפעיל Auth (אימייל + Google), ליצור מסד Firestore באותו אזור, ולפרוס אליו את `firestore.rules` הנוכחי (פריסה ידנית שלך, כי auto mode חוסם `firebase deploy`).

**נקודת בדיקה:** `git status` נקי בכל ענף, קיים remote, קיים גיבוי Firestore בדלי (לבדוק ש-`gcloud storage ls gs://cal2save-backups/pre-migration-2026-12` מחזיר קבצים), ויש פרויקט staging שאפשר להתחבר אליו.
**חזרה לאחור:** אין מה לחזור, שום דבר לא השתנה.

---

## צעד 2 – שכבת גישה לנתונים (Stage 0) – **זה מה שבונים ראשון**

**מטרה:** כל קריאה וכתיבה למסד עוברת דרך ממשק אחד. בצעד הזה **ההתנהגות של האפליקציה לא משתנה בכלל**, רק מי שמדבר עם Firestore. אחרי זה, החלפת מסד היא החלפת מימוש ולא שכתוב של קומפוננטות.

### מה יש היום (נמדד בקוד, ספירת קריאות Firestore/Functions/Storage לפי קובץ)

| קובץ | קריאות | שורות | מה בו |
|---|---|---|---|
| `src/context/AuthContext.tsx` | 32 | 1,618 | מסמך משתמש, usernames, מחיקת חשבון |
| `src/services/advisorClientsService.ts` | 30 | 1,243 | קישור יועץ–לקוח, advisors, months, tasks |
| `src/context/TransactionContext.tsx` | 20 | 2,019 | `finances` (תנועות, משמרות, יעדים, נסיעות...), `api_tokens`, `apple_pay_inbox` |
| `src/components/TravelDocumentPouchModal.tsx` | 13 | 809 | Storage של מסמכי נסיעה |
| `src/services/subscriptionService.ts` | 7 | 246 | callables של מנויים |
| `src/app/loans/page.tsx`, `net-worth/page.tsx`, `wishlist/page.tsx` | 5, 5, 4 | | `mortgage`, `portfolio`, `wishlist` |
| `src/lib/customerProfile.ts` | 5 | 338 | `customerProfile` |
| `src/lib/aiAdvisorService.ts`, `aiDocumentClient.ts`, `advisorExcelService.ts`, `SubscriptionContext.tsx` | 2 כל אחד | | AI callables, תבנית אקסל, מנוי חי |

### מבנה הקבצים
```
src/data/
  types.ts                 טיפוסים משותפים (Transaction, Trip, Goal... מועברים מ-TransactionContext)
  index.ts                 בוחר מימוש: getDataLayer(uid) -> { finances, profile, ... }
  repos/
    financesRepo.ts        ממשק: load, subscribe, upsertMany, remove (תנועות, משמרות, יעדים, נסיעות, כרטיסים, קטגוריות, תקציבים)
    profileRepo.ts         users/{uid}, customerProfile, usernames (זמינות ושם משתמש)
    documentsRepo.ts       mortgage / portfolio / wishlist
    advisorRepo.ts         advisors, advisor_links, months, tasks
    subscriptionRepo.ts    סטטוס מנוי, checkout (callables)
    ingestRepo.ts          api_tokens, apple_pay_inbox
    filesRepo.ts           מסמכי נסיעה ב-Storage
    aiRepo.ts              callables של AI (analyzeFinancialDocument, chatWithFinancialAdvisor)
  firestore/               המימוש הנוכחי, מועתק כמעט אחד לאחד מהקוד הקיים
  postgres/                (יתווסף בצעד 7)
```
- **עיקרון חשוב:** הממשק מבוסס על מה שה-Postgres יצטרך (פעולות על פריט בודד ועל דלתא לפי `updatedAt`), לא על מה ש-Firestore נוח לו. הקוד כבר מכיר מיזוג ברמת פריט (`src/lib/mergeLists`, `scripts/test_sync_lists.ts`), וזה בדיוק מודל הסנכרון שנעבוד איתו.
- הקבצים הישנים נשארים עם אותו API כלפי הקומפוננטות (למשל `useApp()`), רק בפנים הם קוראים ל-repo.

### סדר העבודה (מהסיכון הנמוך לגבוה), כל שלב הוא קומיט נפרד ואפשר לבדוק אותו לבד

| # | שלב | למה בסדר הזה |
|---|---|---|
| 2.1 | `types.ts` + `customerProfile` → `profileRepo` | קטן, מבודד, יש לו כבר בדיקות enums |
| 2.2 | `wishlist`, `loans` (mortgage), `net-worth` (portfolio) → `documentsRepo` | מסמך אחד לכל מסך, כתיבות מעטות |
| 2.3 | Storage של נסיעות → `filesRepo` | קובץ אחד |
| 2.4 | `subscriptionService`, `SubscriptionContext`, callables של AI → `subscriptionRepo`, `aiRepo` | רק מחליף `httpsCallable` ב-wrapper, קל לבדיקה |
| 2.5 | `advisorClientsService` + קריאות advisor מ-AuthContext → `advisorRepo` | גדול אבל מבודד לתחום אחד |
| 2.6 | `AuthContext`: מסמך משתמש, usernames, מחיקת חשבון → `profileRepo` (ה-Auth עצמו נשאר ב-Firebase) | **מחיקת חשבון משלימה** את מה שחסר היום (mortgage, portfolio, wishlist, api_tokens, advisor_links, subscriptions, Storage) |
| 2.7 | `TransactionContext` → `financesRepo` + `ingestRepo` | **הכי רגיש**, אחרון. כאן חיים `onSnapshot`, `setDoc merge`, `waitForCloudConfirmation`, tombstones ומיזוג הרשימות |

### בדיקות (חלק מהצעד, לא תוספת)
1. **בדיקות חוזה (contract tests)** לכל repo: סט אחד של בדיקות שרץ מול כל מימוש. עכשיו מול Firestore (בעזרת Firebase Emulator Suite אם מתקין אותו ב-Windows, או מול פרויקט staging), בצעד 7 מול Postgres. אותן בדיקות = הוכחה שההתנהגות זהה.
2. לשמור על הבדיקות הקיימות ירוקות: `scripts/test_travel_budget.ts`, `test_budget_acceptance.ts`, `test_sync_lists.ts`, `test_apple_sign_in.ts` (מתקמפלים עם tsc ורצים ב-node, כמו שנעשה ב-QA baseline).
3. בדיקה ידנית בכל שלב לפי רשימה קצרה (התחברות, הוספת תנועה, מחיקה, נסיעה, יועץ, התנתקות והתחברות מחדש). הבאג שמצאנו ב-1.12 (תנועות נסיעה שנעלמו אחרי התחברות מחדש) הוא בדיוק מסוג הדברים שהרפקטור הזה עלול להחזיר, ולכן הבדיקה "התחברות מחדש מציגה את אותם נתונים" חובה בשלב 2.7.
4. **חוק ברזל:** אין שינוי התנהגות באותו קומיט עם העברת קוד. אם נמצא באג תוך כדי, מתעדים ומתקנים בנפרד.

**נקודת בדיקה (כל תת-שלב):** `npx tsc --noEmit` נקי, הבדיקות הקיימות עוברות, ורשימת הבדיקה הידנית עוברת באתר ב-staging.
**נקודת בדיקה (סוף הצעד):** `grep -rE "firebase/firestore|httpsCallable|firebase/storage" src` מחזיר **רק** את `src/data/firestore/` ואת `src/lib/firebase.ts`.
**חזרה לאחור:** `git revert` של הקומיט הבעייתי. כל תת-שלב הוא קומיט עצמאי.

---

## צעד 3 – גרסה חדשה לחנויות ומדידת אימוץ

**למה:** אפליקציות Android ו-iOS מכילות את קוד ה-Web בתוכן (Capacitor `webDir: out`). פריסה ל-Hosting **לא** מגיעה לטלפונים. צריך build חדש, ויישארו משתמשים בגרסאות ישנות שימשיכו לכתוב ל-Firestore.

| # | משימה | מי |
|---|---|---|
| 3.1 | פונקציית HTTP קטנה `reportClientVersion` שהאפליקציה קוראת בעליית המסך (גרסה, פלטפורמה, uid מ-ID token). נשמרת ב-collection לשרת בלבד `client_versions/{uid}`. | Claude |
| 3.2 | מסך "יש גרסה חדשה" לפי מספר גרסה מינימלי שמוגדר בצד שרת (מסמך `config/app`, קריאה בלבד לכולם, כתיבה לשרת). עדיין בלי חסימה. | Claude |
| 3.3 | `npx cap sync` ובניית גרסה דרך Codemagic ל-iOS ול-Android, העלאה לחנויות | יעקב |
| 3.4 | פריסת הפונקציה והחוקים החדשים ל-Firebase (`firebase deploy --only functions:reportClientVersion,firestore:rules`) | יעקב |

**נקודת בדיקה:** אחרי כשבועיים, לפחות 85% מהמשתמשים הפעילים (לפי `client_versions`) בגרסה החדשה לפני שמתחילים צעד 11. את זה רואים בדשבורד הניהול (נוסיף שורה).
**חזרה לאחור:** גרסת חנות קודמת, או `firebase functions:delete reportClientVersion`.

> צעד 3 יכול לרוץ **במקביל** לצעדים 4–7, וזה מה שמקצר את הזמן הכולל.

---

## צעד 4 – תשתית Cloud SQL

קודם ב-staging, ורק אחרי שצעד 5 עבר שם מקימים בייצור. הפקודות זהות, מחליפים את `--project`.

```bash
P=cal2save-staging           # בייצור: cal2save
gcloud config set project $P
gcloud services enable sqladmin.googleapis.com run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com secretmanager.googleapis.com bigquery.googleapis.com \
  cloudscheduler.googleapis.com cloudtasks.googleapis.com

# המופע. ZONAL = בלי HA (מספיק עד ~3,000 משתמשים). מגדילים אחר כך בלי הגירה.
gcloud sql instances create c2s-pg --database-version=POSTGRES_16 --edition=ENTERPRISE \
  --region=europe-west1 --tier=db-custom-1-3840 \
  --storage-type=SSD --storage-size=10 --storage-auto-increase \
  --availability-type=ZONAL --backup-start-time=01:00 --enable-point-in-time-recovery \
  --deletion-protection

gcloud sql databases create cal2save --instance=c2s-pg
```
**אבטחת רשת:** ברירת המחדל נותנת למופע כתובת ציבורית, אבל **בלי רשימת כתובות מורשות**, כלומר אי אפשר להתחבר אליו אלא דרך Cloud SQL Auth Proxy / connector (מאומת בזהות Google). זה מספיק ופשוט יותר מ-IP פרטי עם VPC. **[הסקה]** אפשר לעבור ל-IP פרטי מאוחר יותר אם נדרש.

**שני תפקידי מסד** (חשוב ל-RLS: בעלים של טבלה עוקף RLS כברירת מחדל, ולכן האפליקציה לא יכולה להיות הבעלים):
```bash
# סיסמאות אקראיות, נשמרות רק ב-Secret Manager
for U in c2s_migrator c2s_app; do
  PW=$(openssl rand -base64 24)
  gcloud sql users create $U --instance=c2s-pg --password="$PW"
  printf '%s' "$PW" | gcloud secrets create ${U//_/-}-password --data-file=-
done
```
- `c2s_migrator`: בעל הסכימה, מריץ migrations בלבד.
- `c2s_app`: מה שה-API משתמש בו. `NOBYPASSRLS`, הרשאות SELECT/INSERT/UPDATE/DELETE בלבד, **ללא** UPDATE על `subscriptions`.

**חשבון שירות ל-API:**
```bash
gcloud iam service-accounts create c2s-api
for R in roles/cloudsql.client roles/secretmanager.secretAccessor roles/datastore.user; do
  gcloud projects add-iam-policy-binding $P --member=serviceAccount:c2s-api@$P.iam.gserviceaccount.com --role=$R
done
```
**התחברות מהמחשב שלך (לייבוא ולבדיקות):** מורידים את `cloud-sql-proxy.exe` מ-https://cloud.google.com/sql/docs/postgres/sql-proxy ומריצים:
```
cloud-sql-proxy.exe cal2save-staging:europe-west1:c2s-pg --port 5433
```

**נקודת בדיקה:** `psql "host=127.0.0.1 port=5433 dbname=cal2save user=c2s_migrator"` מתחבר; גיבוי אוטומטי מופיע ב-`gcloud sql backups list --instance=c2s-pg` אחרי הלילה הראשון.
**חזרה לאחור:** `gcloud sql instances patch c2s-pg --no-deletion-protection` ואז `delete`. אין עדיין נתונים.
**עלות בשלב הזה:** ~55$ לחודש לכל מופע (הערכה מהתוכנית הראשית). את ה-staging אפשר לעצור כשלא עובדים: `gcloud sql instances patch c2s-pg --activation-policy=NEVER`.

---

## צעד 5 – סכמה, migrations ו-RLS

| # | משימה |
|---|---|
| 5.1 | תיקייה `db/migrations/` עם קבצי SQL ממוספרים (`0001_users.sql`, `0002_households.sql`...) והרצה עם `node-pg-migrate` (עובד ב-Windows בלי Docker). **[הסקה]** |
| 5.2 | הסכימה מסעיף 4 בתוכנית הראשית: users, households, household_members, customer_profiles, transactions, budgets, goals, shifts, trips, trip_documents, payment_cards, categories, user_documents, advisors, advisor_links, advisor_tasks, api_tokens (hash), subscriptions + orders + events, month_summaries, `migration_audit`. |
| 5.3 | trigger אחד גנרי ל-`updated_at`, triggers ל-immutability (`uid`, `advisor_uid`, `client_uid`, `created_at`) ו-trigger שמעדכן `month_summaries`. |
| 5.4 | **RLS** לכל טבלה עם `household_id`: `USING (household_id IN (SELECT household_id FROM household_members WHERE uid = current_setting('app.uid', true)))`, בנוסף `FORCE ROW LEVEL SECURITY`. ה-API מריץ `SET LOCAL app.uid = ...` בתחילת כל טרנזקציה. |
| 5.5 | **בדיקות אבטחה**: קובץ בדיקות שמתרגם כל כלל מ-`firestore.rules` (סעיף 5 בתוכנית הראשית) לבדיקה אוטומטית שמתחברת כ-`c2s_app`. דוגמאות: "משתמש ב' לא רואה תנועה של א'", "לקוח לא משנה `advisor_notes`", "יועץ לא משנה `total_income`", "אין UPDATE על `subscriptions`", "`usernames` לא ניתן לסריקה". |

**נקודת בדיקה:** כל ה-migrations רצים נקי על מסד ריק ב-staging, וכל בדיקות האבטחה עוברות. **בייצור לא מקימים מסד לפני שהבדיקות האלה ירוקות.**
**חזרה לאחור:** כל migration נכתב עם `down`. ב-staging פשוט מוחקים ויוצרים מחדש את המסד.

---

## צעד 6 – ניסוי SQL Connect (go / no-go)

**מטרה:** לקבוע ב-3–5 ימים אם אפשר לחסוך את בניית ה-API. מוסיפים רק את `transactions` ו-`profile` על מופע staging.

**קריטריונים. כולם צריכים להתקיים כדי לבחור ב-SQL Connect:**
1. עובד בתוך WebView של Capacitor ב-Android וב-iOS (לא רק בדפדפן).
2. ההרשאה לפי משק בית (`household_members`) אפשרית עם `@auth` או עם ביטויי CEL, בלי לעקוף.
3. שמירת `updatedAt` בצד לקוח לפי מיזוג ברמת פריט, ו-upsert לפי מזהה קיים.
4. מטמון בצד לקוח שמאפשר פתיחה בלי רשת, או שאפשר להשלים אותו עם outbox שלנו.
5. `@refresh` או חלופה נותנים עדכון בין מכשירים תוך ~5 שניות.
6. עלות לפי פעולות סבירה מול ההערכה (0.90$ למיליון פעולות, לפי הבלוג של Firebase מאפריל 2026).
7. אפשר להריץ SQL ישיר ל-`month_summaries` ול-triggers ללא מגבלה.

**תוצאה:** מסמך החלטה קצר + קוד הניסוי. ברירת המחדל אם יש ספק: **API משלנו** (הכי צפוי ובשליטה מלאה).
**חזרה לאחור:** מוחקים את הניסוי, אין תלות.

---

## צעד 7 – בניית שכבת הגישה החדשה

### נתיב א' – API משלנו על Cloud Run (ברירת מחדל)
שירות Node/TypeScript אחד בתיקייה `api/`.

**עיצוב (תואם לאופן שבו הקוד עובד היום):**
- אימות: `Authorization: Bearer <Firebase ID token>`, בדיקה עם `firebase-admin` `verifyIdToken`. שום קלט לא מכיל `uid`.
- **סנכרון דלתא:** `GET /v1/changes?since=<cursor>` מחזיר את כל השורות של משק הבית שהשתנו (כולל מחיקות רכות). `POST /v1/changes` מקבל אצווה של פריטים עם המזהים והזמנים של הלקוח ומבצע upsert. כלל הכרעה: `updated_at` מאוחר יותר מנצח, והשרת חוסם זמנים מהעתיד.
- נקודות נוספות: פרופיל, advisor_links (הפרדת תפקידים), tasks, usernames (זמינות בלבד), api_tokens, subscriptions (קריאה בלבד).
- **ללא חיבור פתוח בזמן קריאה ל-AI:** שולפים הקשר, משחררים את החיבור, ורק אז קוראים למודל (סעיף 7 בתוכנית הראשית).
- **עדכון חי:** אחרי כל כתיבה השרת מעלה מונה ב-Firestore `signals/{uid}.rev` (קריאה לבעלים, כתיבה לשרת). הלקוח מאזין לו ב-`onSnapshot` ומושך `changes` רק כשהמונה זז. עלות Firestore בגלל זה זניחה.
- שגיאות: קודי HTTP עקביים; כל כתיבה אידמפוטנטית לפי המזהה.

**פריסה:**
```bash
gcloud run deploy c2s-api --source ./api --region europe-west1 \
  --service-account c2s-api@$P.iam.gserviceaccount.com \
  --add-cloudsql-instances $P:europe-west1:c2s-pg \
  --set-secrets DB_PASSWORD=c2s-app-password:latest \
  --set-env-vars DB_NAME=cal2save,DB_USER=c2s_app,INSTANCE=$P:europe-west1:c2s-pg \
  --min-instances 0 --max-instances 10 --concurrency 80 --allow-unauthenticated
```
(`--allow-unauthenticated` ברמת Cloud Run, כי האימות הוא ב-token של Firebase בתוך השירות.)

**כתובת ללקוח:** כלל Hosting חדש `{"source":"/api/v1/**","run":{"serviceId":"c2s-api","region":"europe-west1"}}` ב-`firebase.json`. אפליקציות Capacitor רצות מ-`capacitor://localhost` / `https://localhost`, לכן הלקוח יפנה לכתובת מלאה `https://cal2save.web.app/api/v1` ובשרת מגדירים CORS לשני המקורות האלה.

### נתיב ב' – SQL Connect
קבצי סכמה ופעולות ב-`dataconnect/` (או התיקייה שהכלי יוצר), פריסה עם `firebase deploy --only dataconnect` (שוב, פריסה ידנית שלך). `src/data/postgres/` מתעטף סביב ה-SDK שנוצר.

### בשני הנתיבים
- כותבים `src/data/postgres/*` שמממש את אותם ממשקים של צעד 2.
- **אותן בדיקות חוזה** מצעד 2 רצות מול המימוש החדש ב-staging. זה הקריטריון המרכזי.
- דגל בחירה בקוד: `getDataLayer(uid)` בוחר מימוש לפי `config` שמגיע מהשרת (ראו צעד 11). ברירת מחדל: Firestore.

**נקודת בדיקה:** בדיקות החוזה עוברות על שני המימושים, p95 של `changes` מתחת ל-400ms ב-staging עם נתוני בדיקה של 100K תנועות, ובדיקת עומס של 300 בקשות לשנייה לא מפילה את המסד. (מימוש המדידה: k6 או autocannon.)
**חזרה לאחור:** הדגל נשאר על Firestore. הקוד החדש לא רץ.

---

## צעד 8 – ייבוא ראשוני (backfill) והתאמה

**סקריפט** `scripts/migrate/backfill.ts` שרץ מהמחשב דרך ה-proxy, עם `firebase-admin` (חשבון שירות לקריאה בלבד מ-Firestore, כמו זה של הדשבורד).

**עיקרון:** idempotent. אפשר להריץ שוב ושוב בלי כפילויות.
1. עובר על `users` בעמודים של 200.
2. לכל משתמש, בטרנזקציה אחת ב-Postgres: יוצר `users` + `household` אישי + `household_members`, מפרק את `finances` לשורות, מייבא `customerProfile`, `mortgage/portfolio/wishlist` ל-`user_documents`, `api_tokens` (כ-hash), `subscriptions` וקישורי יועץ.
3. `INSERT ... ON CONFLICT (household_id, id) DO UPDATE ... WHERE excluded.updated_at >= transactions.updated_at`.
4. מסמכי נסיעה שסומנו `isStoredLocally` נשארים כפי שהם ומסומנים בדוח (לא ניתן לשחזר אותם מהענן).
5. מוחקים-ברכות רק את מה שב-`deletedTransactionIds`.
6. כותב ל-`migration_audit` לכל משתמש: מספר תנועות ב-Firestore מול Postgres, סכום הכנסות והוצאות לכל חודש, ו-hash של מזהי התנועות.

**דוח התאמה:** `scripts/migrate/reconcile.ts` מדפיס רק משתמשים עם הבדל. **היעד: אפס הבדלים.** הבדלים צפויים (ומתועדים) רק במקרים של נתונים פגומים, למשל תנועה בלי תאריך תקין.

**ההרצה:**
1. staging עם נתוני בדיקה (העתק Firestore של staging או משתמשי בדיקה).
2. הייצור, **במצב קריאה בלבד מ-Firestore**. אין כתיבה אליו, והמסד החדש עדיין לא בשימוש.

**נקודת בדיקה:** דוח התאמה נקי בייצור, ושורת הסיכום תואמת למספרים בקונסולת Firebase (מספר משתמשים) ולסכום החודשי של כמה משתמשים שבדקת ידנית באפליקציה.
**חזרה לאחור:** `TRUNCATE` על כל הטבלאות והרצה מחדש. אין תלות בנתונים האלה.

---

## צעד 9 – כתיבה כפולה ברקע (shadow)

**מטרה:** Postgres מתעדכן אוטומטית מכל מה שנכתב ל-Firestore, בלי שינוי בלקוח. כך אפשר לבדוק דיוק במשך שבוע-שבועיים בלי סיכון.

- פונקציית ענן `syncFirestoreToPostgres` מסוג `onDocumentWritten` על `users/{uid}/data/{docId}` ועל `users/{uid}`, `advisor_links/{id}`, `subscriptions/{uid}`. אותה שיטה כמו `functions/advisorSnapshotSync.js` שכבר פרוס.
- היא משווה את הקודם לחדש לפי מזהי פריטים ומעדכנת רק את מה שהשתנה (כולל מחיקות).
- שגיאה לא מפילה את הכתיבה המקורית: נכנסת ל-Cloud Tasks לניסיון חוזר, ולאחר 5 ניסיונות לטבלת `sync_failures` + התראה.
- **התאמה לילית:** Cloud Scheduler מריץ `reconcile` על 10% מהמשתמשים (מתחלף), ושולח לך מייל אם יש הבדל.
- הפריסה: `firebase deploy --only functions:syncFirestoreToPostgres` (ידני, שלך).

**נקודת בדיקה:** 7 לילות ברצף של **אפס הבדלים**, אפס רשומות פתוחות ב-`sync_failures`, והשהיה ממוצעת מכתיבה ל-Firestore ועד Postgres מתחת ל-10 שניות.
**חזרה לאחור:** `firebase functions:delete syncFirestoreToPostgres`. הלקוח לא הושפע.

---

## צעד 10 – פונקציות השרת

אלה כותבות היום ל-Firestore מבלי לעבור את הלקוח, ולכן חייבות לדעת לאן לכתוב לפי המשתמש.

| פונקציה | שינוי | הערה |
|---|---|---|
| `logApplePayExpense` | אם המשתמש בקבוצת Postgres: `INSERT ... ON CONFLICT (household_id, event_id) DO NOTHING` ושדרוג מונה `signals`. אחרת כמו היום | הכתובת `/api/apple-pay` ו-`/api/wallet-ingest` לא משתנה. הטוקן נבדק מול `api_tokens.token_hash`. מכאן **נעלם** ה-read-modify-write של כל מערך התנועות. |
| `chatWithFinancialAdvisor`, AI Gateway | קורא `month_summaries` במקום לקבל הקשר מהלקוח | מכאן גם שיפור מהירות (ראו `cal2save-ai-advisor-latency`) |
| `tranzilaWebhook`, `scheduledSubscriptionRenewal`, `cancelSubscription`, `getSubscriptionStatus` | מעבר ל-Postgres **ביום אחד לכל הקבוצה**, כשהחידוש היומי מושבת בצד אחד ופועל בצד השני | לפני המעבר: תיקון `tranzilaGateway.js` כך שמצב ייצור נקבע ב-`TRANZILA_ENV` מפורש וכשל סגור אם חסר. עדכון `notifyUrl` בצד Tranzila אם הכתובת משתנה. |
| `syncAdvisorSnapshotOnFinancesWrite` | מפסיקים רק כשהיועץ קורא ישירות מ-Postgres (צעד 11) | |

**נקודת בדיקה:** בדיקת קליטה מ-Shortcut של iOS ומאפליקציית Android למשתמש בדיקה בקבוצת Postgres. תנועה מופיעה פעם אחת גם כששולחים אותה פעמיים. חידוש מנוי של משתמש בדיקה ב-sandbox של Tranzila עובד.
**חזרה לאחור:** דגל לכל פונקציה (`USE_POSTGRES_FOR_<NAME>`), חוזרים ל-Firestore בלי פריסה מחדש של הקוד (משתנה סביבה).

---

## צעד 11 – מעבר משתמשים בקבוצות

**תנאי כניסה:** צעד 3 עבר (≥85% בגרסה החדשה), צעד 9 נקי שבוע, צעד 10 בבדיקה.

**איך קבוצה נקבעת:** מסמך `config/backend` (נכתב על ידך דרך סקריפט, לקריאה בלבד ללקוחות) עם רשימת uid ואחוז. `getDataLayer(uid)` בוחר מימוש לפי זה.

| קבוצה | מי | משך | תנאי המשך |
|---|---|---|---|
| A | רק החשבון שלך | 3 ימים | אפס שגיאות; כל פעולה בדוקה ב-3 מכשירים |
| B | החברים שבודקים Apple Pay | שבוע | קליטה תקינה, ללא כפילויות |
| C | 5% | שבוע | שיעור שגיאות < 1%, אפס בקשות תמיכה על נתונים חסרים |
| D | 25% | שבוע | כנ"ל + עלות ו-latency כמצופה |
| E | 100% | | |

**שני תנאים חשובים לכל קבוצה:**
1. מעבר משתמש הוא **קודם סנכרון אחרון** מ-Firestore (כדי ש-Postgres עדכני) ואז הדגל. אחרי הדגל, ה-trigger מצעד 9 ממשיך להעתיק מ-Firestore כל כתיבה של גרסה ישנה, כך שמכשיר ישן לא מאבד נתונים.
2. **חזרה לאחור מורחבת** (עדכון להמלצה בסעיף 6 בתוכנית הראשית): במקום סנכרון הפוך רציף (שהיה מחזיר את מסמך ה-1MB), יש שני כלים: (א) `export_to_firestore.ts` שבונה מחדש את מסמכי Firestore של משתמש מ-Postgres, להרצה לפי צורך; (ב) ייצוא לילי של Postgres ל-Cloud Storage. החזרת משתמש אחד לוקחת דקות, והמחיר הוא שמכשיר שכבר נכתב ל-Postgres בלבד יאבד, במקרה הגרוע, את מה שנכתב מאז הסנכרון האחרון ל-Firestore. לכן שומרים על קבוצות קטנות בהתחלה.

**מדדים בכל שלב** (לוג ב-BigQuery + דף בדשבורד): שיעור שגיאות, p95 latency, מספר החזרות ללקוח (retries), הבדלים מהתאמה, תלונות.

**נקודת בדיקה:** לפי הטבלה. **חזרה לאחור:** מורידים את ה-uid מהרשימה והדגל חוזר ל-Firestore מיד; אם נכתבו נתונים חדשים, מריצים את `export_to_firestore.ts` למשתמשים האלה.

---

## צעד 12 – BigQuery ודשבורד ניהול

```bash
bq mk --location=europe-west1 --dataset cal2save:c2s_analytics
```
- Cloud Run Job לילי שמייצא ל-BigQuery **טבלאות אנונימיות בלבד**: אגרגטים לפי חודש, קטגוריה, אזור, טווח הכנסה (בלי אימייל, שם או תוכן שיחות). סף פרטיות 3 משתמשים נשמר.
- `ai_usage_events` נכתב ישירות ל-BigQuery בזמן אמת (Storage Write API).
- הדשבורד הקיים (`admin-dashboard/`, כתובת c2s-admin) עובר לקרוא מ-BigQuery. החשבון הקריאה-בלבד הקיים מקבל `roles/bigquery.dataViewer` ו-`roles/bigquery.jobUser`.

**נקודת בדיקה:** המספרים בדשבורד תואמים לשאילתות ישירות על Postgres. **חזרה לאחור:** הדשבורד חוזר לקרוא מ-Firestore.

---

## צעד 13 – סגירת Firestore

**תנאים:** 100% בקבוצה E לפחות 30 יום, גרסה מינימלית נאכפת (חוסמים גרסאות ישנות), אפס קריאות כתיבה של לקוחות ל-Firestore ב-14 הימים האחרונים (נמדד בקונסולה).

1. `syncFirestoreToPostgres` מושבת.
2. ייצוא אחרון: `gcloud firestore export gs://cal2save-backups/final-<DATE>`. שומרים לפחות 90 יום.
3. `firestore.rules` מוחלף ל-`allow read, write: if false` (חוץ מ-`signals` ו-`config`).
4. הסרת הקוד ב-`src/data/firestore/` ואת חבילות Firestore מה-bundle. `public/sw.js` מתעדכן.
5. אחרי 30 ימים נוספים, אם הכול יציב: מחיקת הנתונים הישנים ב-Firestore.

**חזרה לאחור:** שחזור מהייצוא האחרון ל-Firestore, והדגל חוזר. אפשרי עד שמוחקים בשלב 5.

---

## 14. מה בונים **ראשון** – אחרי אישור, בסדר הזה

1. **צעד 1.1–1.2**: קומיטים מסודרים ובדיקת המפתח של Apple. זה הבסיס לכל מה שבא אחר כך.
2. **צעד 1.3–1.5 (אתה):** התראת תקציב, גיבוי Firestore ו-staging. 30 דקות עם הפקודות למעלה.
3. **צעד 2.1:** `src/data/types.ts` + `profileRepo` ל-`customerProfile`. זה הקומיט הראשון בקוד, קטן ובטוח.
4. **צעד 2.2–2.4**: שאר הנתונים הקטנים, אחרי כל אחד נבדק באתר ב-staging.
5. במקביל, אחרי שהתקציב והגיבוי קיימים: **צעד 4** ב-staging, כדי שיהיה מסד לעבוד מולו בזמן שמתקדמים עם שכבת הגישה.

אני מציע לא להתחיל ב-`TransactionContext` (2.7) לפני שכל השאר עבר ובדוק, כי שם נמצא הקוד הרגיש ביותר והבאג שהיה בנסיעות.

---

## 15. כללי עבודה שאני מציע לכל התהליך

- **עבודה בענפים קטנים:** ענף לכל תת-שלב, מיזוג רק אחרי שהבדיקות והבדיקה הידנית עוברות.
- **פריסות:** אני מכין את הפקודה המדויקת, ואתה מריץ. auto mode חוסם `firebase deploy` ופריסות ייצור שאני מבקש.
- **אין מחיקה ואין הקפאת כתיבה** בלי אישור שלך באותו רגע.
- **סטטוס שבועי:** אחרי כל צעד, הודעה קצרה: מה הסתיים, מה נבדק, מספרים ומה הצעד הבא.
- **עצירה חופשית:** צעדים 1–3 שווים גם אם נחליט בסוף לא לעבור. מי שמעוניין לעצור שם, מקבל קוד נקי יותר, גיבוי ו-staging.

---

## 16. החלטות שנדרשות ממך לפני שמתחילים

| # | החלטה | ברירת מחדל שלי |
|---|---|---|
| 1 | אישור להתחיל בצעדים 1–3 (ללא ענן חדש, רק הכנות וקוד) | כן |
| 2 | אזור המסד | `europe-west1` |
| 3 | תקרת תקציב חודשי להתראה | 200$ |
| 4 | האם `household_id` נכנס מההתחלה | כן (משק בית של אדם אחד) |
| 5 | חשבון GitHub פרטי כ-remote | כן |
