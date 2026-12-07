# Cal2Save – נספח פקודות V2 (להרצה **רק לאחר אישור**)

> 7.12.2026. **לא הורץ שום דבר מהמסמך הזה.** הוא נספח ל-[`MIGRATION_PLAN_V2.md`](MIGRATION_PLAN_V2.md).
> **סימון אימות:** ✔ = השם והדגלים נבדקו מול תיעוד Google/Firebase רשמי ב-7.12.2026. ⚠ = לא אומת במלואו (שם דגל, ערך או התנהגות). **לפני כל פקודה עם ⚠ מריצים `gcloud <הפקודה> --help` ומתאימים.**
> מריצים ב-**Cloud Shell** (shell.cloud.google.com) או Git Bash, לא ב-PowerShell. ערכים כמו `<BILLING_ACCOUNT>` צריך להחליף.
> כל פריסה (`firebase deploy`, `gcloud run deploy`, `wrangler deploy`, migrations) דורשת את אישורך לאותה פריסה. פקודות הרסניות מסומנות 🔴 ולא מורצות בלי אישור באותו רגע.

משתני עזר לכל הפקודות:
```bash
export PROD=cal2save
export STG=cal2save-staging
export DR=cal2save-dr
export VAULT=cal2save-backup-vault
export REGION=europe-west1
export BILLING=<BILLING_ACCOUNT>
export VAULT_BUCKET=c2s-vault-<מזהה-ייחודי>      # שם דלי גלובלי ייחודי
```

---

## צעד 1 – הכנות ובטיחות

### 1.1 סריקת סודות (לפני remote, על קבצים **ועל כל ההיסטוריה**)
```bash
cd <תיקיית הפרויקט>            # שורש ה-git
# gitleaks: היסטוריה מלאה וגם קבצי working tree שלא במעקב
gitleaks detect --source . --log-opts="--all" --redact --report-format json --report-path ../gitleaks-history.json        # ⚠
gitleaks detect --source . --no-git --redact --report-format json --report-path ../gitleaks-tree.json                      # ⚠
# trufflehog: רק ממצאים שאומתו כפעילים, כדי להפחית רעש
trufflehog git file://. --only-verified                                                                                   # ⚠
trufflehog filesystem . --only-verified                                                                                  # ⚠
```
דוחות נשמרים **מחוץ** ל-repo ולא מועלים. גם הדוחות עצמם יכולים לחשוף סודות (`--redact` מצמצם).

### 1.2 תיקוני `.gitignore` (הצעה, לא הוחל)
```
*.p8
.claude/settings.local.json
_backup*/
_backups/
_rules_snapshot_tmp.rules
step7.json
live_site.html
```
`*.shortcut` רק אחרי בדיקה אם הקובץ מכיל sync token אישי.

### 1.3 קומיטים סלקטיביים (לא `git add -A`)
```bash
git status --short                       # סקירה
git add <נתיבים-מפורשים>                 # או: git add -p
git diff --cached --stat                 # בדיקה לפני commit
git commit                               # עם הכיתוב לפי כללי הפרויקט
```
אין `git reset --hard`, אין `git clean`, אין `git checkout -- .` על שינויים שלא נשמרו.

### 1.4 יצירת remote פרטי (רק אחרי 1.1 נקי)
```bash
gh repo create <name> --private --source=. --remote=origin            # ⚠ ללא --push
# הגנת סודות ב-GitHub: ל-repo פרטי נדרש מוצר GitHub בתשלום (Secret Protection). לבדוק זכאות לפני
# חלופה חינמית: hook מקומי
gitleaks protect --staged --redact                                      # ⚠ כ-pre-commit hook
git push -u origin <ענף>                                                # רק באישור
```

### 1.5 התראת תקציב
```bash
gcloud services enable billingbudgets.googleapis.com --project=$PROD                                  # ✔ שם שירות מוכר
gcloud billing budgets create --billing-account=$BILLING --display-name=c2s-monthly \
  --budget-amount=200USD --threshold-rule=percent=0.5 --threshold-rule=percent=0.9                    # ⚠
```

### 1.6 מפקד גדלים (קריאה בלבד מ-Firestore ייצור)
סקריפט `scripts/migrate/size_census.ts` (יכתב באישור), עם `firebase-admin` וחשבון שירות לקריאה בלבד:
- עובר על `collectionGroup('data')` לפי `finances`, עמודים של 200.
- מחשב גודל משוער (`Buffer.byteLength(JSON.stringify(doc))`, מוכפל ב-1.1 למרווח, שדות מערך נספרים).
- פלט: היסטוגרמה (חציון, p90, p99, כמה מעל 600KB / 800KB / 1MB), **בלי** uid, מזהים או נתונים פיננסיים (uid ב-hash חד-כיווני).
- עלות: קריאה אחת למסמך. ~0.03$ ל-100K קריאות [אומת מחירון Firestore: לא נבדק, **⚠ לאמת**].

---

## צעד 2 – גיבוי מלא מס' 1

### 2.1 פרויקט כספת ודלי
```bash
gcloud projects create $VAULT                                                                          # ✔
gcloud billing projects link $VAULT --billing-account=$BILLING                                         # ✔
gcloud storage buckets create gs://$VAULT_BUCKET --project=$VAULT --location=eu \
  --uniform-bucket-level-access --public-access-prevention --soft-delete-duration=30d                  # ✔ כל הדגלים אומתו
# Retention (לא נעול) ו-versioning
gcloud storage buckets update gs://$VAULT_BUCKET --retention-period=P90D                              # ⚠ פורמט הערך
gcloud storage buckets update gs://$VAULT_BUCKET --versioning                                          # ⚠
# חשבון שירות לגיבוי: יצירה בלבד, בלי מחיקה
gcloud iam service-accounts create c2s-backup --project=$PROD                                          # ✔
gcloud storage buckets add-iam-policy-binding gs://$VAULT_BUCKET \
  --member=serviceAccount:c2s-backup@$PROD.iam.gserviceaccount.com --role=roles/storage.objectCreator  # ⚠ שם פקודה
```
🔴 **נעילת הדלי (Bucket Lock) בלתי הפיכה.** לא מריצים עד אחרי תרגיל DR ראשון ואישור מפורש (החלטה D10).

### 2.2 Firestore: PITR, גיבוי מתוזמן, הגנת מחיקה
```bash
gcloud firestore databases describe --database='(default)' --project=$PROD \
  --format='value(locationId,pointInTimeRecoveryEnablement)'                                           # ✔ describe קיים
gcloud firestore databases update --database='(default)' --enable-pitr --project=$PROD                 # ✔
gcloud firestore databases update --database='(default)' --delete-protection --project=$PROD           # ✔
# גיבוי מתוזמן: מותר אחד יומי ואחד שבועי לכל מסד. 14 שבועות = 98 ימים
gcloud firestore backups schedules create --database='(default)' --recurrence=daily  --retention=98d --project=$PROD                    # ✔
gcloud firestore backups schedules create --database='(default)' --recurrence=weekly --day-of-week=SUN --retention=98d --project=$PROD   # ✔
```
PITR מחזיק 7 ימים וגורר עלות אחסון נוספת [אומת בתיעוד]. פעולה זו אינה מחיקה ואינה משנה נתונים.

### 2.3 ייצוא עקבי שבועי לכספת
```bash
# הרשאת סוכן השירות של Firestore לכתוב לדלי (נדרש כשהדלי בפרויקט אחר)
PN=$(gcloud projects describe $PROD --format='value(projectNumber)')
gcloud storage buckets add-iam-policy-binding gs://$VAULT_BUCKET \
  --member=serviceAccount:service-$PN@gcp-sa-firestore.iam.gserviceaccount.com --role=roles/storage.admin     # ✔ שם הסוכן מהתיעוד; ⚠ אפשר להצר תפקיד
# snapshot עקבי: דקה שלמה, בטווח 7 הימים, PITR פעיל
SNAP=$(date -u -d '10 minutes ago' +%Y-%m-%dT%H:%M:00Z)
gcloud firestore export gs://$VAULT_BUCKET/firestore/$(date -u +%Y%m%d) \
  --snapshot-time="$SNAP" --database='(default)' --project=$PROD                                       # ✔
gcloud firestore operations list --project=$PROD                                                       # ✔ לעקוב אחרי סיום
```
**אזהרה:** `gcloud firestore export` **בלי** `--snapshot-time` אינו עקבי [אומת]. אסור להשתמש בו כגיבוי.

### 2.4 Firebase Auth
```bash
firebase auth:export auth-$(date +%F).json --project $PROD                                             # ✔ (ל-JSON/CSV לפי סיומת)
```
- `hash_config` (אלגוריתם, signer key, salt separator, rounds, mem_cost) נלקח **ידנית** מקונסולת Firebase: Authentication → Users → תפריט שלוש נקודות [אומת]. נשמר ב-Secret Manager בפרויקט הכספת, **לא** בקובץ.
- הקובץ כולל hash וסיסמאות מוצפנות: **מוצפן לפני העלאה** (`age -r <public-key> -o auth.json.age auth.json`, או gpg) **⚠ התקנת כלי**, ואז העלאה: `gcloud storage cp auth.json.age gs://$VAULT_BUCKET/auth/`.
- הגדרות Auth (providers, דומיינים מורשים): `curl -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "x-goog-user-project: $PROD" https://identitytoolkit.googleapis.com/admin/v2/projects/$PROD/config` **⚠**.
- הקובץ המקומי נמחק אחרי העלאה ואימות (🔴 מחיקה של קובץ זמני שלך בלבד).

### 2.5 Rules, Indexes, Functions, Hosting
```bash
firebase firestore:indexes --project $PROD > firestore.indexes.json                                    # ⚠ אין היום קובץ כזה ב-repo
# Rules הפרוסים בפועל (כולל Storage Rules שלא קיימים ב-repo): דרך Firebase Rules API
TOKEN=$(gcloud auth print-access-token)
curl -s -H "Authorization: Bearer $TOKEN" -H "x-goog-user-project: $PROD" \
  "https://firebaserules.googleapis.com/v1/projects/$PROD/releases"                                    # ⚠ רשימת releases; משם ruleset name -> GET הקובץ
gcloud functions list --v2 --project=$PROD --format=json > functions-list.json                         # ⚠
gcloud functions describe <name> --gen2 --region=$REGION --project=$PROD --format=yaml                 # ⚠ לסנן ערכי env לפני שמירה
```
כל הקבצים נשמרים ב-git ובכספת. אם מצאנו ש-Storage Rules פתוחים מדי, זה ממצא ביטחוני לטפל בו **לפני** המעבר.

### 2.6 Storage, קוד וסודות (מטא-דאטה בלבד)
```bash
gcloud storage rsync -r gs://cal2save.firebasestorage.app gs://$VAULT_BUCKET/storage/$(date +%F)/      # ⚠ לאמת שם הדלי
git bundle create ../cal2save-$(date +%F).bundle --all && git bundle verify ../cal2save-$(date +%F).bundle
gcloud secrets list --project=$PROD --format='table(name,createTime)'                                  # ⚠ מטא-דאטה בלבד
```
**לעולם לא** `gcloud secrets versions access` לצורך גיבוי.

### 2.7 Manifest
```bash
sha256sum auth-*.json.age firestore.indexes.json functions-list.json ../cal2save-*.bundle > manifest.sha256
# manifest-YYYYMMDD.json נבנה מהמידע לפי סעיף 4.3 בתוכנית, עם "restore_verified": false
gcloud storage cp manifest* gs://$VAULT_BUCKET/manifests/
```

---

## צעד 3 – תרגיל DR (באישור D14)
```bash
gcloud projects create $DR && gcloud billing projects link $DR --billing-account=$BILLING                      # ✔
firebase projects:addfirebase $DR                                                                              # ✔
# Firestore ב-DR: אותו location, ואז ייבוא (import אינו מפעיל Functions)
gcloud firestore databases create --location=<LOCATION> --project=$DR                                          # ✔ (הדגל --database ברירת מחדל)
gcloud firestore import gs://$VAULT_BUCKET/firestore/<DATE>/ --project=$DR                                     # ✔
# Auth: לפענח את הקובץ המוצפן ואז
firebase auth:import auth.json --hash-algo=SCRYPT --hash-key=<..> --salt-separator=<..> --rounds=<..> --mem-cost=<..> --project $DR   # ✔ שמות הדגלים אומתו
```
הסבר: ב-DR מגדירים Auth עם מספרי בדיקה בלבד, Tranzila ב-mock, ללא `notifyUrl`, ללא SMS אמיתי, ללא Cloudflare ייצור.
קריטריוני אימות: סעיף 4.6 בתוכנית. הדוח כולל RTO שנמדד. 🔴 סגירת פרויקט DR: `gcloud projects delete $DR` **רק באישורך**.

---

## צעד 6 – Cloud SQL ב-staging (אותן פקודות לייצור בצעד 9, עם `$PROD`)

### 6.1 תשתית
```bash
P=$STG
gcloud config set project $P
gcloud services enable sqladmin.googleapis.com run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com secretmanager.googleapis.com pubsub.googleapis.com \
  cloudscheduler.googleapis.com cloudtasks.googleapis.com                                              # ✔

gcloud sql instances create c2s-pg --project=$P --database-version=POSTGRES_16 --edition=ENTERPRISE \
  --region=$REGION --tier=db-custom-1-3840 --storage-type=SSD --storage-size=10 --storage-auto-increase \
  --availability-type=ZONAL --backup-start-time=01:00 --enable-point-in-time-recovery \
  --retained-backups-count=14 --retained-transaction-log-days=7 --backup-location=eu \
  --deletion-protection --database-flags=cloudsql.iam_authentication=on \
  --maintenance-window-day=SUN --maintenance-window-hour=2                                              # ✔ כל הדגלים קיימים; ⚠ ערך backup-location, ערך הדגל iam_authentication (on)
gcloud sql databases create cal2save --instance=c2s-pg --project=$P                                     # ✔
```
- אין `--assign-ip` מוגבל ואין רשימת כתובות מורשות: גישה רק דרך Cloud SQL connector/Proxy מאומת. הוספת `--ssl-mode=ENCRYPTED_ONLY` ⚠ לבדוק ערך.
- **HA לפני קבוצה ג':** `gcloud sql instances patch c2s-pg --availability-type=REGIONAL` ⚠. פעולה זו עלולה לגרום להפסקה קצרה, ולכן מבצעים בחלון מתוכנן.

### 6.2 סיסמת `postgres` (break-glass בלבד) ו-IAM
```bash
PW=$(openssl rand -base64 32)
gcloud sql users set-password postgres --instance=c2s-pg --password="$PW" --project=$P                  # ✔
printf '%s' "$PW" | gcloud secrets create c2s-pg-postgres-breakglass --data-file=- --project=$P         # ✔
unset PW
```
**חשוב:** לא משתמשים ב-`gcloud sql users create` ליצירת המשתמשים של האפליקציה בלי בדיקה: משתמשי BUILT_IN שנוצרים כך הופכים אוטומטית ל-`cloudsqlsuperuser` [אומת]. את התפקידים יוצרים ב-SQL (6.3). משתמשי IAM ל-שירותים:
```bash
gcloud iam service-accounts create c2s-api --project=$P                                                 # ✔
gcloud iam service-accounts create c2s-ai --project=$P
gcloud iam service-accounts create c2s-billing --project=$P
gcloud iam service-accounts create c2s-analytics --project=$P
gcloud iam service-accounts create c2s-sync --project=$P
gcloud iam service-accounts create c2s-ingest --project=$P
for SA in c2s-api c2s-ai c2s-billing c2s-analytics c2s-sync c2s-ingest; do
  gcloud projects add-iam-policy-binding $P --member=serviceAccount:$SA@$P.iam.gserviceaccount.com --role=roles/cloudsql.client        # ✔
  gcloud projects add-iam-policy-binding $P --member=serviceAccount:$SA@$P.iam.gserviceaccount.com --role=roles/cloudsql.instanceUser  # ✔ (login)
  gcloud sql users create $SA@$P.iam --instance=c2s-pg --type=cloud_iam_service_account --project=$P    # ⚠ ערך --type; שם משתמש לפי הפורמט sa-name@project-id.iam ✔
done
```
**מיד אחרי היצירה, בודקים ב-SQL שאף אחד מהם לא נכנס ל-`cloudsqlsuperuser`** (6.4) ומסירים אם כן: `REVOKE cloudsqlsuperuser FROM "c2s-api@PROJECT.iam";`.

### 6.3 תפקידים והקשחה (חיבור כ-`postgres` דרך Proxy, פעם אחת)
```bash
cloud-sql-proxy $P:$REGION:c2s-pg --port 5433 &                                                         # ✔ כלי רשמי
PGPASSWORD="$(gcloud secrets versions access latest --secret=c2s-pg-postgres-breakglass --project=$P)" \
  psql "host=127.0.0.1 port=5433 dbname=cal2save user=postgres sslmode=disable"                         # ✔ (Proxy כבר מצפין)
```
```sql
-- בעלים ו-migrator (migrator עם סיסמה ב-Secret Manager, מועבר ב-:'pw' ולא בטקסט)
CREATE ROLE c2s_owner NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE c2s_migrator LOGIN PASSWORD :'pw' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS IN ROLE c2s_owner;

-- תפקידי הרשאה (NOLOGIN). השירותים מקבלים אותם דרך משתמש ה-IAM שלהם
CREATE ROLE c2s_app        NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE c2s_ai_reader  NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE c2s_billing    NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE c2s_analytics  NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
GRANT c2s_app       TO "c2s-api@PROJECT.iam", "c2s-sync@PROJECT.iam", "c2s-ingest@PROJECT.iam";
GRANT c2s_ai_reader TO "c2s-ai@PROJECT.iam";
GRANT c2s_billing   TO "c2s-billing@PROJECT.iam";
GRANT c2s_analytics TO "c2s-analytics@PROJECT.iam";

-- סגירת ברירות מחדל
REVOKE ALL ON DATABASE cal2save FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE cal2save TO c2s_app, c2s_ai_reader, c2s_billing, c2s_analytics, c2s_migrator;
CREATE SCHEMA app AUTHORIZATION c2s_owner;
CREATE SCHEMA ai AUTHORIZATION c2s_owner;
CREATE SCHEMA analytics AUTHORIZATION c2s_owner;
GRANT USAGE ON SCHEMA app TO c2s_app, c2s_billing;
GRANT USAGE ON SCHEMA ai TO c2s_ai_reader;
GRANT USAGE ON SCHEMA analytics TO c2s_analytics;
-- אין DELETE פיזי על טבלאות פיננסיות; מחיקה היא soft delete
ALTER DEFAULT PRIVILEGES FOR ROLE c2s_owner IN SCHEMA app GRANT SELECT, INSERT, UPDATE ON TABLES TO c2s_app;
ALTER DEFAULT PRIVILEGES FOR ROLE c2s_owner IN SCHEMA app GRANT USAGE, SELECT ON SEQUENCES TO c2s_app;
```
ההרשאות הפרטניות (UPDATE ברמת עמודה, `subscriptions` רק ל-`c2s_billing`) נקבעות ב-migrations, לא ידנית.

### 6.4 בדיקת קבלה לתפקידים (SEC-DBROLE-001). חייבת לרוץ אוטומטית
```sql
-- אף אחד מהמשתמשים/התפקידים של האפליקציה לא חבר בתפקיד חזק
SELECT m.roleid::regrole AS parent_role, m.member::regrole AS member, m.admin_option
FROM pg_auth_members m
WHERE m.member::regrole::text ~ '^(c2s_|"?c2s-)' OR m.roleid::regrole::text ~ '^c2s_'
ORDER BY 1,2;
-- ציפייה: אין שורה עם parent_role = cloudsqlsuperuser, ואין admin_option = true עבור c2s_app
SELECT rolname, rolsuper, rolcreaterole, rolcreatedb, rolbypassrls
FROM pg_roles WHERE rolname LIKE 'c2s\_%' ESCAPE '\' OR rolname LIKE 'c2s-%@%';
-- ציפייה: הכול false
SELECT n.nspname, c.relname, pg_get_userbyid(c.relowner)
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname IN ('app','ai','analytics') AND pg_get_userbyid(c.relowner) NOT IN ('c2s_owner');
-- ציפייה: 0 שורות (אף טבלה לא בבעלות c2s_app או c2s_migrator)
```

### 6.5 דוגמה ל-RLS (שלד, הסכמה המלאה ב-migrations)
```sql
CREATE FUNCTION app.current_uid() RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT NULLIF(current_setting('app.uid', true), '') $$;

-- בדיקת שיוך למשק בית: SECURITY DEFINER כדי למנוע רקורסיה. household_members אינה FORCE
CREATE FUNCTION app.is_member(h uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, app AS
  $$ SELECT EXISTS (SELECT 1 FROM app.household_members m WHERE m.household_id = h AND m.uid = app.current_uid()) $$;
CREATE FUNCTION app.can_write(h uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, app AS
  $$ SELECT EXISTS (SELECT 1 FROM app.household_members m WHERE m.household_id = h AND m.uid = app.current_uid() AND m.role IN ('owner','member')) $$;
REVOKE EXECUTE ON FUNCTION app.is_member(uuid), app.can_write(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION app.is_member(uuid), app.can_write(uuid) TO c2s_app, c2s_ai_reader;

ALTER TABLE app.household_members ENABLE ROW LEVEL SECURITY;           -- בלי FORCE (במכוון)
CREATE POLICY hm_self ON app.household_members FOR SELECT TO c2s_app USING (uid = app.current_uid());

ALTER TABLE app.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.transactions FORCE  ROW LEVEL SECURITY;
CREATE POLICY tx_sel ON app.transactions FOR SELECT TO c2s_app USING (app.is_member(household_id));
CREATE POLICY tx_ins ON app.transactions FOR INSERT TO c2s_app WITH CHECK (app.can_write(household_id));
CREATE POLICY tx_upd ON app.transactions FOR UPDATE TO c2s_app USING (app.can_write(household_id)) WITH CHECK (app.can_write(household_id));
-- אין policy ל-DELETE: מחיקה פיזית נחסמת
GRANT UPDATE (amount, type, category, tx_date, merchant, note, deleted_at, rev, updated_at) ON app.transactions TO c2s_app;  -- הרשאת עמודות מפורשת
```
זהות בקשה, **בתוך טרנזקציה בלבד:**
```sql
BEGIN;
SELECT set_config('app.uid', $1, true);   -- true = מוגבל לטרנזקציה; אסור false (session)
-- ... שאילתות עם פרמטרים ($1, $2) ...
COMMIT;
```

### 6.6 הפעלת audit ל-DDL ותפקידים **⚠**
```bash
gcloud sql instances patch c2s-pg --database-flags=cloudsql.iam_authentication=on,cloudsql.enable_pgaudit=on --project=$P   # ⚠ לבדוק שם דגל; שים לב: patch על database-flags מחליף את כל הרשימה
```
```sql
CREATE EXTENSION pgaudit;  ALTER SYSTEM-like הגדרה דרך flag pgaudit.log='ddl,role'   -- ⚠
```

---

## צעד 7 – API, Journal Relay, ארכיון

### 7.1 נושא Pub/Sub וארכיון journal לכספת
```bash
gcloud pubsub topics create c2s-journal --project=$P                                                        # ✔
gcloud pubsub topics update c2s-journal --message-retention-duration=7d --project=$P                       # ⚠ שם הדגל
PN_PS=$(gcloud projects describe $P --format='value(projectNumber)')
gcloud storage buckets add-iam-policy-binding gs://$VAULT_BUCKET \
  --member=serviceAccount:service-$PN_PS@gcp-sa-pubsub.iam.gserviceaccount.com --role=roles/storage.objectCreator   # ⚠
gcloud storage buckets add-iam-policy-binding gs://$VAULT_BUCKET \
  --member=serviceAccount:service-$PN_PS@gcp-sa-pubsub.iam.gserviceaccount.com --role=roles/storage.legacyBucketReader  # ⚠
gcloud pubsub subscriptions create c2s-journal-archive --topic=c2s-journal --project=$P \
  --cloud-storage-bucket=$VAULT_BUCKET --cloud-storage-file-prefix=journal/ \
  --cloud-storage-output-format=text --cloud-storage-max-duration=5m \
  --message-retention-duration=7d --enable-message-ordering                                                 # ✔ הדגלים של Cloud Storage אומתו; ⚠ enable-message-ordering
```

### 7.2 פריסת ה-API
```bash
gcloud run deploy c2s-api --source ./api --region=$REGION --project=$P \
  --service-account=c2s-api@$P.iam.gserviceaccount.com \
  --add-cloudsql-instances=$P:$REGION:c2s-pg \
  --set-env-vars=DB_NAME=cal2save,DB_USER=c2s-api@$P.iam,INSTANCE=$P:$REGION:c2s-pg \
  --min-instances=0 --max-instances=10 --concurrency=80 --allow-unauthenticated                              # ⚠ בדיקת דגלים. האימות הוא Firebase ID token בקוד
```
- התחברות IAM דורשת **Cloud SQL connector** בקוד (`authType: IAM`) והמשתמש בפורמט `sa-name@project-id.iam` (אורך עד 63, אותיות קטנות) [אומת]. ללא סיסמה.
- כלל Hosting (אחרי אישור פריסה): `{ "source": "/api/v1/**", "run": { "serviceId": "c2s-api", "region": "europe-west1" } }` ב-`firebase.json`. **אפליקציות Capacitor** פונות לכתובת מלאה `https://cal2save.web.app/api/v1` ולכן CORS לשני מקורות: `capacitor://localhost`, `https://localhost`.
- **מגבלת חיבורים:** `max-instances × גודל pool לכל מופע` < ~70% מ-`max_connections` (בודקים `SHOW max_connections;`).

---

## צעד 10–13 – Shadow, Backfill, Cutover, Rollback

### 10.1 סדר חובה
1. פריסת `syncFirestoreToPostgres` (Shadow) **לפני** Backfill (באישור): `firebase deploy --only functions:syncFirestoreToPostgres`.
2. `node scripts/migrate/backfill.js --mode=full` (מהמחשב, דרך Proxy), ולאחר מכן `--mode=delta`.
3. `node scripts/migrate/reconcile.js --all` (9.2). לילה אחר לילה עד שבעה נקיים.

### 10.2 מעבר משק בית (מצב אורקסטרטור, ייכתב בצעד 7)
```bash
node scripts/migrate/route.js plan     --household <ID>     # בדיקות תנאי כניסה, בלי שינוי
node scripts/migrate/route.js freeze   --household <ID>     # FREEZE (<60 שניות)
node scripts/migrate/route.js drain    --household <ID>
node scripts/migrate/route.js verify   --household <ID>     # reconcile ברמת רשומה
node scripts/migrate/route.js cutover  --household <ID> --confirm   # epoch+1, backend=postgres
```
כל פקודה כותבת ל-`migration_audit` ו**מסרבת** לרוץ אם התנאי הקודם לא התקיים. `--confirm` נדרש במפורש.

### 10.3 חזרה מתוכננת
```bash
node scripts/migrate/route.js rollback-freeze --household <ID>
node scripts/migrate/route.js replay          --household <ID>     # בונה מצב ב-Firestore, מסמן _origin=replay
node scripts/migrate/route.js verify          --household <ID>     # חייב להיות אפס הבדלים לא מוסברים
node scripts/migrate/route.js rollback        --household <ID> --confirm   # רק אחרי verify נקי
```
הפקודה האחרונה **נדחית** אם: Replay לא הסתיים, outbox לא ריק, אין checkpoint תקין ב-rev הנוכחי, או שגודל משק הבית מעל סף החזרה (3.3).

### 10.4 שחזור Postgres (השחתה לוגית)
```bash
# PITR לנקודה לפני האירוע: יוצר מופע חדש
gcloud sql instances clone c2s-pg c2s-pg-restore --point-in-time='2026-..-..T..:..:..Z' --project=$P        # ⚠ לבדוק שם הדגל והפורמט
# החלת journal מהארכיון על המופע ששוחזר, מהנקודה שאחרי ה-PITR
node scripts/migrate/replay_archive.js --from-rev <R> --archive gs://$VAULT_BUCKET/journal/ --target <חיבור>
node scripts/migrate/reconcile.js --all --against <מקור>
```
החלפת מופע (שינוי `INSTANCE` ב-Cloud Run) מתבצעת **רק** אחרי reconcile נקי ובאישור.

---

## טבלת אימות פקודות

| פקודה/נושא | מצב |
|---|---|
| `gcloud firestore backups schedules create` (`--database --retention --recurrence --day-of-week`) | ✔ אומת (אחד יומי ואחד שבועי לכל מסד) |
| `gcloud firestore databases update --enable-pitr / --delete-protection` | ✔ אומת |
| `gcloud firestore export --snapshot-time` (דקה שלמה, 7 ימים, דורש PITR) | ✔ אומת. ייצוא בלי הדגל אינו עקבי |
| `gcloud firestore import` (לא מפעיל Functions, מחליף מסמכים באותו מזהה) | ✔ אומת |
| `gcloud firestore databases clone` (PITR לנקודת זמן) | ✔ מופיע בתיעוד PITR, ⚠ רלוונטי לאותו פרויקט בלבד |
| `firebase auth:export`, `auth:import` + דגלי hash | ✔ אומת (scrypt בלבד מיוצא עם hash) |
| `gcloud sql instances create` (`--backup-location`, `--availability-type`, `--retained-*`, `--deletion-protection`, `--database-flags`, `--edition`, maintenance) | ✔ הדגלים קיימים, ⚠ ערכים |
| `gcloud sql users create` ו-`cloudsqlsuperuser` אוטומטי למשתמשי BUILT_IN | ✔ אומת (זו הסיבה לשינוי ב-V2). ⚠ ערכי `--type` ל-IAM |
| שם משתמש IAM לחשבון שירות: `sa-name@project-id.iam`, דגל `cloudsql.iam_authentication`, צורך ב-connector | ✔ אומת (ערך הדגל לא צוין בתיעוד, ⚠ `on`) |
| `gcloud storage buckets create` (`--soft-delete-duration`, `--retention-period`, `--public-access-prevention`, `--uniform-bucket-level-access`) | ✔ אומת. ⚠ פורמט ערך retention |
| `gcloud storage buckets update --versioning` | ⚠ |
| `gcloud pubsub subscriptions create` (דגלי `--cloud-storage-*`) | ✔ אומת. ⚠ ordering ושם דגל retention בנושא |
| `gcloud sql instances clone --point-in-time` | ⚠ לא אומת (תיעוד השחזור אישר ש-PITR יוצר מופע חדש תמיד) |
| `firebase firestore:indexes`, Firebase Rules API, Identity Toolkit admin config | ⚠ |
| `gcloud functions list/describe --v2/--gen2` | ⚠ |
| `gcloud billing budgets create` | ⚠ |
| Secret scanning ב-GitHub ל-repo פרטי (דורש תשלום) | ⚠ לבדוק זכאות; חלופה: gitleaks hook |
| `gitleaks`, `trufflehog` (דגלים) | ⚠ תלוי גרסה |
| `pgaudit` flag name, `pgvector` זמינות | ⚠ |
| תחביר SQL של RLS, GRANT עמודות, SECURITY DEFINER | ✔ תקן PostgreSQL. ⚠ התנהגות ספציפית ב-Cloud SQL נבדקת ב-staging (SEC-RLS-004) |
