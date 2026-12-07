# הרשאות Google Cloud / Firebase חסרות – לפי Principal

מטרה: להעניק הרשאות **ממוקדות** בלבד לגיבויים ול-Staging. לא מבקשים Owner/Editor. כל תפקיד מפורט עם הסיבה. מומלץ להעניק ברמת **הפרויקט/הבאקט הרלוונטי בלבד** (לא ברמת ארגון).
סטטוס נוכחי: אין ל-Claude זהות gcloud/Firebase מאומתת, ולכן **שום משאב ענן לא נוצר ושום גיבוי ענן לא בוצע**. (בדיקת הזהות על המחשב: `gcloud auth list` ו-`gcloud config list project`. אם gcloud לא מותקן – ראו בסוף.)
הערה: שמות ההרשאות נבדקו מהידע הכללי ולא מול הפרויקט; לפני הענקה מומלץ `gcloud iam roles describe <ROLE>`.

## 0. פעולות חד-פעמיות שרק Jacob יכול לעשות (לא ניתן לאצול)
| פעולה | למה |
|---|---|
| יצירת פרויקט **cal2save-vault** (גיבויים בלבד) וקישור לחשבון חיוב | הפרדת הגיבויים מהפרויקט החי; דורש `roles/resourcemanager.projectCreator` + `roles/billing.user` על חשבון החיוב |
| יצירת פרויקט **cal2save-staging** וקישור חיוב | סביבת בדיקות נפרדת |
| יצירת Budget עם התראות 50/90/100% (תקרה $200) | דורש `roles/billing.costsManager` על חשבון החיוב; ניתן להעניק לי, אבל המלצה: Jacob מריץ פקודה אחת מהנספח |
| אישור נפרד ל-Bucket Lock (בלתי הפיך) | לא תחת הסמכות הנוכחית |

## 1. Service Account לגיבוי: `c2s-backup@cal2save-vault.iam.gserviceaccount.com` (נוצר ע"י Jacob)
| Role | על איזה משאב | מה זה מאפשר |
|---|---|---|
| `roles/datastore.importExportAdmin` | פרויקט **cal2save** | ייצוא Firestore (גיבוי עקבי עם `--snapshot-time`) |
| `roles/datastore.viewer` | פרויקט cal2save | קריאת מטא-דאטה / רשימת גיבויים |
| `roles/datastore.backupSchedulesAdmin` (או Custom עם `datastore.backupSchedules.*`) | פרויקט cal2save | הקמת גיבוי מתוזמן + הפעלת PITR (`datastore.databases.update` – ניתן בנפרד לפקודה חד-פעמית של Jacob) |
| `roles/storage.objectAdmin` | באקט הכספת בלבד (`gs://cal2save-vault-…`) | כתיבת ייצואים; **לא** מחיקה גורפת של הפרויקט |
| `roles/storage.objectViewer` | הבאקט של Storage של האפליקציה | העתקת קבצי משתמשים לכספת |
| `roles/firebaseauth.viewer` | cal2save | ייצוא Auth (כולל hash_config; **יש לאמת** שמספיק viewer – אחרת `roles/firebaseauth.admin` רק לפעולת הייצוא) |
| `roles/firebaserules.viewer`, `roles/cloudfunctions.viewer`, `roles/firebasehosting.viewer` | cal2save | צילום תצורה: rules, functions, hosting |
| `roles/serviceusage.serviceUsageConsumer` | cal2save + vault | שימוש ב-APIs |
**סוכן השירות של Firestore** (`service-<PROJECT_NUMBER>@gcp-sa-firestore.iam.gserviceaccount.com`) צריך `roles/storage.objectAdmin` על באקט הכספת (כדי לכתוב את הייצוא) – Jacob מריץ פקודת `gsutil iam ch`/`gcloud storage buckets add-iam-policy-binding` אחת.

## 2. Service Account להקמת Staging: `c2s-staging-deployer@cal2save-staging.iam.gserviceaccount.com`
(הרשאות רק בפרויקט cal2save-staging)
| Role | למה |
|---|---|
| `roles/cloudsql.admin` | יצירת מופע Postgres 16 (Enterprise) + משתמשי IAM (לא `gcloud sql users create` – ראו skill) |
| `roles/compute.networkAdmin` + `roles/servicenetworking.networksAdmin` | IP פרטי ל-Cloud SQL (ללא IP ציבורי) |
| `roles/iam.serviceAccountAdmin` + `roles/iam.serviceAccountUser` | יצירת חשבונות שירות לשרת ה-API/ה-Relay (בלי `projectIamAdmin`, כדי שלא יוכל להעניק לעצמו הרשאות) |
| `roles/run.admin` | Cloud Run ל-Relay/API בסטייג'ינג |
| `roles/cloudscheduler.admin`, `roles/pubsub.editor` (אם נדרש) | Sweeper לארכיון |
| `roles/secretmanager.admin` (על סודות staging בלבד) | סיסמת c2s_migrator – ערכים לא יודפסו |
| `roles/artifactregistry.admin`, `roles/cloudbuild.builds.editor` | בניית imagים |
| `roles/storage.admin` על באקטי staging בלבד | באקט ארכיון בדיקות (ללא Lock) |
| `roles/firebase.admin` **בפרויקט staging בלבד** | ניסוי SQL Connect (שלב 7) |
| `roles/logging.viewer`, `roles/monitoring.editor` | אבחון והתראות |
**ההענקות (IAM bindings) בין חשבונות השירות מבצע Jacob** – כך אין צורך ב-`resourcemanager.projectIamAdmin`.

## 3. Jacob (אדם) – הרשאות שאין לבקש מ-Claude
- החלפת/ביטול מפתחות פעילים, שינוי כללי אבטחה בפרודקשן, `firebase deploy`, שינוי Auth פעיל – **נשארים אצל Jacob**.
- ה-`firebase deploy` נחסם אוטומטית ב-auto mode במחשב; פקודות כאלה יינתנו כרשימה אחת להרצה ידנית.

## 4. מה בדיוק ייחסם ללא ההרשאות
| צעד | תלוי ב- |
|---|---|
| Firestore PITR/גיבוי מתוזמן/ייצוא עקבי | סעיף 1 |
| העתקת Auth/Storage/תצורה לכספת | סעיף 1 |
| Staging, Cloud SQL, בדיקות על Cloud SQL, ניסוי SQL Connect | סעיף 0 + 2 |
| בדיקות Firebase Emulator (Firestore rules) | לא הרשאות – דורש Java ו-firebase-tools במחשב/סביבה |

## 5. אם gcloud לא מותקן במחשב
אפשרויות: (א) התקנת Google Cloud CLI + `gcloud auth login` ע"י Jacob; (ב) Cloud Shell בדפדפן – אני מכין סקריפטים מוכנים להדבקה ב-`migration/ops/` (נבנים בשלב הבא), בלי שהם נוגעים בנתונים.
