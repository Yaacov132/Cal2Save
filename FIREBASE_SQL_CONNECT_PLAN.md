# Cal2Save – תוכנית V3: Firestore → PostgreSQL בתוך Firebase (Firebase SQL Connect)

> 9.12.2026. **תכנון בלבד.** לא שונה קוד, לא הוקמה תשתית, לא נוצר שום משאב ענן.
> **מבוסס על V2** (`GCP_MIGRATION_PLAN_V2.md`) ולא מחליף אותו: כל מה שלא מוזכר כאן (Journal, ניתוב לפי משק בית, Shadow לפני Backfill, Rollback, גיבויים, DR, שערי בטיחות, 34 בדיקות החובה) נשאר בדיוק כמו ב-V2. המסמך הזה מתאר רק מה משתנה כשהשכבה בין האפליקציה ל-Postgres היא **Firebase SQL Connect** (לשעבר Data Connect) במקום API משלנו על Cloud Run.
> **[אומת]** = נבדק מול תיעוד/בלוג רשמי של Firebase ב-9.12.2026. **[הסקה]** = מסקנה שלי. **[לאמת]** = לבדוק בניסוי (סעיף 7) לפני שמסתמכים.
> הערה: שרת ה-MCP של Firebase לא התחבר בסשן הזה, ולכן לא נבדק שום דבר בפרויקט החי. הכול מבוסס על הקוד, על המסמכים הקיימים ועל התיעוד.

---

## 0. תקציר

1. **"Postgres בתוך Firebase"** = שירות SQL Connect + מופע Cloud SQL for PostgreSQL, שניהם באותו פרויקט Firebase (`cal2save`) ובאותו אזור (`europe-west1`, נתמך **[אומת]**). Firebase Auth, Storage, Hosting ו-Functions נשארים כמו שהם. ה-UID לא משתנה.
2. **שינוי מרכזי מול V2 (היפוך החלטה D7):** ב-V2 נדחה SQL Connect, כי לוגיקת ה-Journal, ה-revision והקונפליקטים צריכה לרוץ בשרת, ו-custom resolvers עדיין ניסיוניים. **הפתרון: "פונקציות Postgres הן ה-API".** הלוגיקה כבר כתובה ב-plpgsql ונבדקה (`app.apply_change`, `app.changes_since`, `app.route_transition`, ‏58 בדיקות). SQL Connect משמש רק כ"צינור מאומת": כל פעולה היא שורת Native SQL אחת שקוראת לפונקציית עטיפה `app.sc_*`, וה-UID מוזרק ע"י השרת (`{_expr: "auth.uid"}`) ולא ע"י הלקוח **[אומת]**. כך לא צריך custom resolvers בכלל.
3. **מה מרוויחים:** אין שרת API לבנות, לפרוס, לנטר ולאבטח; אימות Firebase Auth מובנה (בלי `verifyIdToken` משלנו); SDK מוקלד שנוצר אוטומטית ל-Web (שרץ גם ב-Capacitor); זמן אמת (`@refresh`) שמחליף את `signals/{uid}` שתוכנן ב-V2; App Check; תמחור לפי פעולה. הערכה: **חוסך 1–2 שבועות** פיתוח ותחזוקה שוטפת של שירות.
4. **מה SQL Connect לא נותן, ונשאר עלינו:** תור כתיבות אופליין (לא קיים **[אומת: לא מוזכר]**), ולכן ה-outbox בלקוח מ-V2 נשאר חובה. מטמון מתמיד (IndexedDB) לא מאומת, ולכן ה-localStorage הקיים נשאר המטמון הראשי. העברת זהות המשתמש לתוך Postgres לא קיימת, ולכן אנחנו עושים אותה בעצמנו בפונקציית העטיפה (2.3).
5. **הנתיב לשרת (Functions) לא עובר דרך SQL Connect:** קליטת Apple Pay, Tranzila, חידוש מנויים, Shadow Sync, ה-Relay וה-AI Gateway מתחברים ישירות ל-Cloud SQL עם Cloud SQL Node Connector ו-IAM, כל אחד בתפקיד DB משלו (כמו ב-V2). כך נשמרת הפרדת ההרשאות.
6. **יציאה זולה:** אם SQL Connect לא יעמוד בניסוי, או ייסגר בעתיד, אותן פונקציות `app.sc_*` נקראות מ-Cloud Run בלי שינוי בלוגיקה. זו הסיבה העיקרית שהסיכון בבחירה מוגבל.
7. **שער Go/No-Go:** ניסוי של שבוע ב-staging (סעיף 7), לפני כל קוד ייצור. אם קריטריון 1–3 נכשל, חוזרים לנתיב Cloud Run של V2. צעדים 1–6 זהים בשני הנתיבים, וצעד 4 (שכבת Data Access בלקוח) לא תלוי בהחלטה.
8. **עלות:** SQL Connect עולה ‎$0.90 למיליון פעולות, 250K חינם בחודש ב-Blaze **[אומת]**. בהערכה: ~1$ / ~11$ / ~55$ לחודש ב-1K / 10K / 50K משתמשים, במקום Cloud Run (~5 / ~35 / ~150) ב-V2. Cloud SQL עצמו נשאר כמו ב-V2 (סעיף 8).
9. **משך:** 13–17 שבועות (V2: ‏14–18).
10. **החלטות שדורשות אותך:** 6 חדשות (סעיף 9). העיקרית: לאשר את היפוך D7 בכפוף לניסוי.

---

## 1. מה SQL Connect יודע היום (דצמבר 2026)

| יכולת | מצב | משמעות לנו |
|---|---|---|
| חיבור ל-Cloud SQL **קיים** וסכמה קיימת | נתמך. `firebase dataconnect:sql:setup` עם סירוב ל-migrations מנוהלים; ה-setup מעניק תפקידי reader/writer, לא owner **[אומת]** | ה-migrations שלנו (`migration/db/migrations/*.sql`) נשארים מקור האמת של הסכמה. SQL Connect לא מנהל אותה |
| Native SQL | `_select`, `_selectFirst` בשאילתות; `_execute`, `_executeReturning`, `_executeReturningFirst` במוטציות; פרמטרים מיקומיים `$1..$n`; אסור DDL ואסור הערות `--` **[אומת]** | כל פעולה היא `SELECT app.sc_xxx($1, ...)`. מותר לקרוא לפונקציות ו-stored procedures **[אומת]** |
| ערך מהשרת | `{_expr: "auth.uid"}` כפרמטר **[אומת]** | הלקוח לא יכול לזייף UID |
| הרשאות | `@auth(level: USER)` וביטויי CEL; ברירת המחדל `NO_ACCESS`; `firebase deploy` מזהיר על פעולות פתוחות **[אומת]** | כל הפעולות `USER`. אף פעולה לא `PUBLIC` |
| ביצוע מול Postgres | "Operations are executed using the permissions granted to the SQL Connect service account" **[אומת]**. אין העברת זהות משתמש ל-session **[אומת: לא מוזכר]** | RLS לפי משתמש לא עובד מעצמו. פתרון בסעיף 2.3 |
| `@transaction` | כל השדות במוטציה בטרנזקציה אחת, הכול או כלום **[אומת]**. עם Native SQL: **לא מוזכר** | כל פעולה שלנו היא **שדה אחד** = משפט SQL אחד, ולכן אטומית ממילא ב-Postgres |
| זמן אמת | `subscribe()` על query; `@refresh(onMutationExecuted: …, condition: …)` ו-`@refresh(every: …)`; ב-Native SQL חובה `@refresh` מפורש **[אומת]**. Web JS SDK ‏12.12+, CLI ‏15.14+ **[אומת]** | מחליף את `signals/{uid}`. האפליקציה על `firebase ^13`, כלומר מעל הסף **[לאמת ב-lockfile]** |
| מטמון בלקוח | query-level + entity-level, `maxAge`, `maxSize`, `storage` (הדוגמה: `memory`) **[אומת]**. מטמון מתמיד: **לא מאומת** | לא סומכים עליו לאופליין |
| כתיבה אופליין | **לא מוזכרת** | outbox משלנו (V2 §2.4) נשאר חובה |
| Custom resolvers | "experimental public preview"; לא בתוך `@transaction` עם SQL **[אומת]** | **לא משתמשים** |
| טריגר Functions על מוטציה | `onMutationExecuted` (Node), באזור של השירות; אין snapshot "לפני" **[אומת]** | מאיץ את ה-Relay לארכיון (2.5) |
| App Check | מוצמד לכל בקשה **[אומת]** | אפשר להפעיל. ב-WebView של Capacitor **[לאמת]** |
| Postgres | גרסאות 12–18, ברירת מחדל 18; IP פרטי נתמך (לא PSC-only) **[אומת]** | ראו D17 |
| תמחור | ‎$0.90 למיליון פעולות, 250K חינם בחודש, עדכוני subscription נספרים כפעולות; Cloud SQL בנפרד; ניסיון 3 חודשים ל-db-f1-micro, שמסתיים אם משנים IP פרטי או גיבויים **[אומת]** | הניסיון החינמי טוב ל-staging בלבד. בייצור צריך גיבויים, ולכן אין ניסיון |
| Emulator | קיים **[אומת]**. האם הוא עובד מול Postgres מקומי עם plpgsql **[לאמת]** | בדיקות מקומיות (סעיף 10) |

---

## 2. ארכיטקטורה

### 2.1 תרשים

```
 לקוח v2+ (Web / Android / iOS ב-Capacitor)             לקוח ישן v1
   │ outbox מקומי (opId) + localStorage                   │ כותב למונוליט ב-Firestore
   │ SDK שנוצר ע"י SQL Connect (Firebase ID token +        ▼
   │ App Check מצורפים אוטומטית)                    Firestore ──onDocumentWritten──► Shadow Sync / Legacy Bridge
   ▼                                                                                (Function, c2s_sync)
 ┌──────── Firebase SQL Connect (europe-west1) ────────┐                                │
 │ connector "app": ~20 פעולות, כולן @auth(USER)        │                                │
 │ כל פעולה = SELECT app.sc_xxx({auth.uid}, ...)        │                                │
 └───────────────┬─────────────────────────────────────┘                                │
                 ▼ (תפקיד DB: c2s_sc, EXECUTE בלבד)                                      ▼
        Cloud SQL Postgres: סכימות app / ai / analytics; Journal, outbox, routing, RLS  ◄── Cloud SQL Connector + IAM
                 ▲                                                                       ▲
   Functions (Cloud SQL Connector + IAM, תפקיד לכל אחת):                                  │
   logApplePayExpense → c2s_ingest • Tranzila/חידוש → c2s_billing • AI Gateway → c2s_ai_reader
   Relay לארכיון → c2s_archiver (טריגר onMutationExecuted + סריקה מתוזמנת כל דקה)
                 │
                 ▼
   Pub/Sub → דלי כספת (כמו V2)
```

### 2.2 מה עובר דרך SQL Connect ומה לא

| מסלול | דרך | למה |
|---|---|---|
| כל קריאה וכתיבה של הלקוח | **SQL Connect** | זה מה ש-SQL Connect נבנה בשבילו: auth מובנה, SDK, זמן אמת |
| קליטת Apple Pay / Android / SMS | Function → Postgres ישירות (`c2s_ingest`) | אין משתמש מחובר (sync token); ה-URL הצרוב `cal2save.web.app/api/apple-pay` נשאר |
| Tranzila, webhook, חידוש יומי | Function → Postgres ישירות (`c2s_billing`) | טרנזקציות מרובות משפטים, נתונים רגישים (טוקן כרטיס), הפרדת הרשאות |
| Shadow Sync, Backfill, Legacy Bridge, Replay | Function / סקריפט → Postgres (`c2s_sync`) | `apply_replica_change`, לא מסלול לקוח |
| Relay לארכיון | Function → Postgres (`c2s_archiver`) | |
| AI Gateway | Function / Worker → Postgres (`c2s_ai_reader`) | Views מצרפיים בלבד (V2 §5.5) |
| דשבורד Admin | `c2s_analytics` | ללא שינוי |
| בדיקת שם משתמש לפני התחברות (`usernames`) | נשאר כמו היום (Firestore get) עד החלטה D19 | זו פעולה לפני התחברות, ופעולה `PUBLIC` ב-SQL Connect היא בדיוק החור שלא רוצים |

**חלופה שנבחנה ונדחתה:** Functions דרך Admin SDK של SQL Connect. היא מריצה פעולות `NO_ACCESS` עם הרשאות מלאות של חשבון השירות, ולכן מבטלת את הפרדת התפקידים (`c2s_billing` לא רואה תנועות וכו').

### 2.3 התבנית: "פונקציות Postgres הן ה-API"

**בעיה:** SQL Connect מתחבר ל-Postgres כחשבון שירות אחד, בלי זהות המשתמש. ה-RLS הקיים (`app.current_uid()` מתוך `app.uid`) מחזיר 0 שורות בלי זהות.

**פתרון:** לכל פעולה יש פונקציית עטיפה `app.sc_*` (migration חדש `0005_sql_connect.sql`):
1. מקבלת את ה-UID כפרמטר ראשון. ב-connector הוא **תמיד** `{_expr: "auth.uid"}`, ובדיקת lint ב-CI אוכפת זאת (SEC-SC-003).
2. קוראת ל-`app.begin_request(p_uid)`. הפונקציה קיימת, מגדירה `app.uid` מקומי לטרנזקציה, ונכשלת אם כבר יש זהות על החיבור (שומר מפני דליפה ב-pool).
3. קוראת לפונקציה הקיימת (`apply_change`, `changes_since`, ...) בלי שינוי. כל בדיקות ההרשאה (`can_write`, `is_member`, ניתוב, epoch) כבר שם.
4. **מחזירה `jsonb` עם `ok` ו-`code`**, ולא זורקת שגיאה. כך לא תלויים באופן שבו SQL Connect מעביר שגיאות Postgres ללקוח **[לאמת]**. כך הלקוח מבדיל בין `FROZEN` (להשאיר ב-outbox ולנסות שוב), `STALE_EPOCH` (לטעון ניתוב מחדש), `GONE` (tombstone) ו-`FORBIDDEN`.

```sql
-- 0005_sql_connect.sql (טיוטה, לא הורץ)
CREATE ROLE c2s_sc NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

CREATE FUNCTION app.sc_apply_change(
  p_uid text, p_household uuid, p_entity text, p_entity_id text, p_op text, p_payload jsonb,
  p_event_id uuid, p_base_rev bigint, p_epoch bigint, p_device text, p_client_ts timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
BEGIN
  PERFORM app.begin_request(p_uid);
  RETURN jsonb_build_object('ok', true) || app.apply_change(
    p_household, p_entity, p_entity_id, p_op, p_payload, p_event_id, p_base_rev, p_epoch, p_device, p_client_ts, 'client');
EXCEPTION
  WHEN SQLSTATE 'C2F01' THEN RETURN jsonb_build_object('ok', false, 'code', 'FROZEN');
  WHEN SQLSTATE 'C2E01' THEN RETURN jsonb_build_object('ok', false, 'code', 'STALE_EPOCH');
  WHEN SQLSTATE 'C2R01' THEN RETURN jsonb_build_object('ok', false, 'code', 'ROUTED_TO_FIRESTORE');
  WHEN SQLSTATE '42501' THEN RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  -- tombstone / קונפליקט: לפי הקודים ש-_apply_core מחזיר
END $$;
REVOKE ALL ON FUNCTION app.sc_apply_change(text,uuid,text,text,text,jsonb,uuid,bigint,bigint,text,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.sc_apply_change(text,uuid,text,text,text,jsonb,uuid,bigint,bigint,text,timestamptz) TO c2s_sc;
```

```graphql
# dataconnect/app/mutations.gql (טיוטה; טיפוסי Any/Int64 לפרמטרים [לאמת])
mutation ApplyChangeV1($householdId: UUID!, $entity: String!, $entityId: String!, $op: String!,
  $payload: Any!, $eventId: UUID!, $baseRev: Int64, $epoch: Int64!, $deviceId: String, $clientTs: Timestamp)
  @auth(level: USER) {
  result: _executeReturningFirst(
    sql: "SELECT app.sc_apply_change($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) AS r",
    params: [{_expr: "auth.uid"}, $householdId, $entity, $entityId, $op, $payload, $eventId, $baseRev, $epoch, $deviceId, $clientTs]
  )
}
```

**הרשאות התפקיד של SQL Connect (הגנה כפולה):**
- חשבון השירות של SQL Connect מקבל ב-Postgres **רק** חברות ב-`c2s_sc`, שיש לו `EXECUTE` על `app.sc_*` ושום הרשאת טבלה. מסירים ממנו את הרשאות ה-reader/writer שה-setup מעניק, אם הן חלות על `app`/`ai` **[לאמת: שמות התפקידים ועל איזו סכימה ה-setup מעניק]**.
- התוצאה: גם אם ייפרס בטעות query שנוצר מ-`@table`, הוא ייכשל ב-permission denied. וגם אילו הייתה הרשאה, ה-RLS היה מחזיר 0 שורות בלי `app.uid`.
- בדיקה SEC-SC-002 (ו-SEC-DBROLE מ-V2) רצה אחרי ה-setup ובכל פריסה: אין לתפקיד שום `SELECT/INSERT/UPDATE/DELETE` על טבלה, ואינו חבר ב-`cloudsqlsuperuser`.
- **כלל: שדה אחד לכל פעולה.** שתי קריאות `sc_*` באותה טרנזקציה ייכשלו ב-`begin_request` (זהות כבר קיימת). זה מכוון.

**סכמת GraphQL:** מינימלית. לא ממפים טבלאות ל-`@table` (כל הגישה דרך Native SQL), ולא מפעילים migrations מנוהלים. האם שירות עם סכמה ריקה או כמעט ריקה נפרס, ובאיזה מצב אימות סכמה (STRICT/COMPATIBLE) **[לאמת בניסוי]**.

### 2.4 רשימת הפעולות (connector `app`, גרסה V1)

| פעולה | סוג | פונקציה | הערה |
|---|---|---|---|
| `BootstrapV1` | mutation | `sc_bootstrap` → `ensure_self_household` + ניתוב + `head_rev` | בהתחברות הראשונה |
| `HouseholdHeadV1` | query + `subscribe` | `sc_household_head` → `{rev, epoch, state}` | המקור לזמן אמת (2.5) |
| `ChangesSinceV1` | query | `sc_changes_since` | סנכרון דלתא; `resync_required` → Snapshot |
| `SnapshotPageV1` | query | `sc_snapshot_page(entity, cursor)` | טעינה מלאה, לפי עמודים |
| `ApplyChangeV1` | mutation | `sc_apply_change` | פריט אחד. ריקון outbox = פעולה לכל פריט |
| `ApplyChangesV1` | mutation | `sc_apply_changes(jsonb)` | אופציונלי, אם פרמטר `Any` עם מערך עובד **[לאמת]** |
| `RoutingV1` | query | `sc_get_route` | |
| `ProfileGetV1` / `ProfileUpsertV1` | query / mutation | `customer_profiles` | |
| `ConsentGrantV1` / `ConsentRevokeV1` | mutation | `consents` | |
| `ApiTokenCreateV1` / `ApiTokenRevokeV1` | mutation | שומר hash בלבד, מחזיר את הטוקן פעם אחת | |
| `SubscriptionStatusV1` | query + `subscribe` | עמודות מותרות בלבד (לא `provider_token_enc`) | מחליף את `onSnapshot` על `subscriptions/{uid}` |
| `AdvisorLookupV1`, `AdvisorLinkCreateV1`, `AdvisorLinkUpdateV1`, `AdvisorClientMonthV1`, `AdvisorTasks*V1` | | פונקציות היועץ הקיימות | הפרדת תפקידי לקוח/יועץ נשארת ב-SQL |
| `RegisterDeviceV1` | mutation | `client_devices` | דיווח גרסה (V2 §2.5) |

**תאימות לאחור של פעולות (חדש, חשוב):** האפליקציות המותקנות מכילות SDK שנוצר לפי שמות פעולות וחתימות. **פריסת connector שמשנה או מוחקת פעולה שובר אפליקציות בטלפונים.** הכלל: שינויים מוסיפים בלבד; שינוי חתימה = פעולה חדשה עם סיומת `V2`; מחיקת פעולה רק אחרי `hard_min_version`. נבדק ב-INT-SC-004.

### 2.5 זמן אמת וסנכרון

- הלקוח עושה `subscribe` ל-`HouseholdHeadV1(householdId)` עם:
  - `@refresh(onMutationExecuted: {operation: "ApplyChangeV1", condition: "mutation.variables.householdId == request.variables.householdId"})`: כל כתיבה של כל חבר במשק הבית מרעננת את כל המכשירים שלו. התנאי לפי משק בית בטוח, כי הרענון רץ מחדש **תחת ה-auth של המנוי** והעטיפה בודקת חברות.
  - `@refresh(every: {seconds: 60})` כגיבוי לכתיבות שלא עוברות ב-SQL Connect (קליטת Apple Pay, Shadow), שלא מפעילות `onMutationExecuted` **[הסקה]**.
- כש-`rev` משתנה, הלקוח קורא `ChangesSinceV1(cursor)`. זה בדיוק מודל הסנכרון של V2, רק שבמקום `signals/{uid}` ב-Firestore.
- **השהיה בקליטת Apple Pay:** עד 60 שניות למכשיר אחר, אלא אם הפונקציה תפעיל מוטציה ריקה `TouchHouseholdV1` דרך Admin SDK, ונבדוק שזה מפעיל רענון **[לאמת]**. ההחלטה בין זה לבין מרווח קצר יותר היא D18.
- **אופליין:** ה-outbox בלקוח (V2 צעד 4) והמטמון ב-localStorage נשארים. המטמון של SQL Connect מוגדר `storage: memory` ומשמש רק להאצה.
- חובה `clientCache` עם `maxAge: 5s` ב-SDK כשמשתמשים בזמן אמת, ואסור לשלב עם ה-bindings של TanStack **[אומת]**. האפליקציה לא משתמשת ב-TanStack.

### 2.6 מה לא משתנה מ-V2
`household_routing` ו-epoch, Journal ו-Outbox, tombstones קבועים, Legacy Bridge המצומצם, Shadow לפני Backfill עם כלל `updateTime`, Replay ו-VERIFY לפני חזרה, ההבחנה בין משקים קטנים לגדולים בגבול ה-1MB, הקבוצות A–E, Firestore נשאר לקריאה בלבד ולא נמחק.

---

## 3. Rollback, גיבוי ו-DR (תוספות ל-V2 §3–4)

- **קוד ה-connector וקבצי `dataconnect/` ב-git** עם tag לכל פריסה. Rollback של קוד = פריסה מחדש של ה-connector מה-tag הקודם (רק אם הוא לא מוחק פעולות שלקוחות משתמשים בהן, 2.4).
- **רכיב 15 במטריצת הגיבוי:** הגדרת שירות SQL Connect (`dataconnect.yaml`, `connector.yaml`, שם השירות, המופע, האזור) ב-git + צילום `firebase dataconnect:services:list` **[לאמת שם הפקודה]**.
- **תרגיל DR:** מוסיפים לצעד (6) ב-V2 §4.6 הקמת שירות SQL Connect ב-`cal2save-dr` מול המופע המשוחזר, ופריסת connector מה-tag. קריטריון: האפליקציה מול DR עוברת את בדיקות החוזה.
- **נפילת SQL Connect עצמו** (תרחיש חדש ב-V2 §3.4): הנתונים לא נפגעים (RPO=0), והלקוחות שומרים ב-outbox. RTO תלוי ב-Google. מסלול חירום: אותן פונקציות `sc_*` מאחורי Cloud Run (2.3, יציאה זולה). הכנת המסלול הזה היא החלטה D20, לא חובה בשלב הראשון.

---

## 4. אבטחה (תוספות ל-V2 §5)

| נושא | כלל |
|---|---|
| `@auth` | כל הפעולות `USER`. `firebase deploy` עם **אפס** אזהרות insecure (אין `insecureReason`) |
| זהות | UID רק מ-`{_expr: "auth.uid"}`, פרמטר ראשון בכל `sc_*`. לקוח לא שולח `uid` אף פעם |
| מה הלקוח יכול להריץ | רק פעולות שנפרסו ב-connector, לא GraphQL ולא SQL חופשי **[לאמת]** |
| תפקיד DB | `c2s_sc`: EXECUTE על `sc_*` בלבד (2.3) |
| אימות קלט | ב-Postgres: CHECK constraints, `entity_registry.allowed_columns`, אורכים, enums (קיים) |
| App Check | להפעיל במצב ניטור, ולאכוף רק אחרי שמוכח שהוא עובד ב-WebView של Capacitor ב-iOS וב-Android (D16) |
| יועץ | רק דרך `sc_advisor_*`, שקוראות לפונקציות הקיימות (`advisor_client_month` וכו') |
| AI | לא דרך SQL Connect. Views `ai.*` דרך `c2s_ai_reader` (V2 §5.5) |
| Pool | ה-pool בידי SQL Connect. ההגנה: `set_config(..., true)` מקומי לטרנזקציה + `begin_request` שנכשל אם כבר יש זהות. נבדק ב-SEC-SC-005 מול Cloud SQL אמיתי |
| הרשאות IAM לפריסה | `firebase deploy --only dataconnect` דורש `roles/cloudsql.admin` **[אומת]**. נותנים את זה רק לך, לא ל-CI ולא לחשבונות השירות |

---

## 5. בדיקות (תוספות ל-34 הבדיקות של V2 §9)

| ID | בדיקה | קריטריון קבלה | חומרה |
|---|---|---|---|
| SEC-SC-001 | כל פעולה ב-connector היא `@auth(level: USER)` ואין `insecureReason` | סריקה סטטית + פלט deploy נקי | Critical |
| SEC-SC-002 | הרשאות תפקיד SQL Connect ב-Postgres | אין הרשאת טבלה; EXECUTE רק על `sc_*`; לא `cloudsqlsuperuser` | Critical |
| SEC-SC-003 | זיוף UID | lint: בכל `sc_*` הפרמטר `$1` הוא `{_expr: "auth.uid"}`; אין פעולה שמקבלת `uid` כמשתנה | Critical |
| SEC-SC-004 | Cross-tenant דרך SQL Connect | משתמש A עם `householdId` של B מקבל `FORBIDDEN` בכל פעולה | Critical |
| SEC-SC-005 | דליפת זהות ב-pool של SQL Connect | 1,000 פעולות מתחלפות משני משתמשים במקביל, גם אחרי שגיאה: אפס דליפה | Critical |
| INT-SC-001 | Capacitor iOS + Android: query, mutation, subscribe, חידוש token אחרי שעה | הכול עובד במכשיר אמיתי | Critical (Go/No-Go) |
| INT-SC-002 | מיפוי תוצאות | `FROZEN` / `STALE_EPOCH` / `GONE` / `FORBIDDEN` מגיעים ללקוח כקוד | High |
| INT-SC-003 | זמן אמת | מכשיר ב' רואה כתיבה של מכשיר א' תוך ≤5 שניות; קליטת Apple Pay תוך מרווח הגיבוי | High |
| INT-SC-004 | תאימות פעולות | אפליקציה עם SDK ישן עובדת אחרי פריסת connector חדש | Critical |
| INT-SC-005 | אטומיות | ביטול באמצע `apply_change`: אין שורה בלי journal ואין journal בלי outbox | Critical |
| LOAD-SC-001 | ביצועים מישראל ל-europe-west1 | p95 < 400ms ל-`ApplyChangeV1` ול-`ChangesSinceV1` עם 100K תנועות סינתטיות | High |

ה-58 הבדיקות הקיימות ב-`migration/tests` נשארות. מוסיפים בדיקות ל-`sc_*` שמתחברות **כתפקיד `c2s_sc`** ל-Postgres המקומי, כדי לבדוק את גבול ההרשאות בלי ענן.

---

## 6. מה קורה לקוד הלקוח

- **צעד 4 של V2 (Stage 0) לא משתנה ולא תלוי בהחלטה:** ממשקי repository (`financesRepo`, `profileRepo`, `advisorRepo`, `subscriptionRepo`), outbox עם `opId`, `device_id`, דיווח גרסה, ותמיכה בניתוב. מימוש ראשון מעל Firestore, בלי שינוי התנהגות.
- **מימוש Postgres** ב-`src/data/postgres/` עוטף את ה-SDK שנוצר (`firebase dataconnect:sdk:generate`). אותן בדיקות חוזה רצות על שני המימושים.
- `TransactionContext` (`onSnapshot` על `finances`) עובר אחרון, כמו ב-V2.
- `SubscriptionContext` עובר ל-`subscribe(SubscriptionStatusV1)`.
- `apple_pay_inbox` (כתיבה ישירה של Shortcuts ישנים ל-Firestore REST) נשאר ב-Firestore, ו-Shadow מעביר אותו. לא נוגעים בזה עד שכל הקיצורים משתמשים ב-endpoint של ה-Function (V2, FIREBASE_DEPENDENCIES §9.5).

---

## 7. ניסוי Go/No-Go (שבוע אחד, staging בלבד)

מוסיפים `sc_apply_change`, `sc_changes_since`, `sc_household_head` ו-`sc_bootstrap` על מופע staging (אפשר על ניסיון ה-3 חודשים החינמי של db-f1-micro).

| # | קריטריון | אם נכשל |
|---|---|---|
| 1 | SDK ה-Web עובד ב-WebView של Capacitor, ב-iOS ובאנדרואיד, כולל `subscribe` וחידוש token | **No-Go** → Cloud Run |
| 2 | Native SQL שקורא לפונקציית `SECURITY DEFINER` עם `{_expr: "auth.uid"}` עובד, ו-`app.uid` לא דולף בין בקשות (SEC-SC-005 מקוצר) | **No-Go** |
| 3 | אפשר להגביל את תפקיד SQL Connect ל-EXECUTE בלבד, השירות עדיין נפרס, ו-SQL Connect לא משנה את הסכמה שלנו | **No-Go** |
| 4 | תוצאות `jsonb` מגיעות ללקוח כמו שהן (פרמטר `Any`) | עוקפים: מחזירים text ומפענחים |
| 5 | `@refresh` לפי `householdId` מרענן גם חבר אחר במשק הבית | חוזרים ל-`signals/{uid}` ב-Firestore |
| 6 | p95 < 400ms מישראל | בודקים אם מקור האיטיות ב-SQL Connect או במסד |
| 7 | עלות שנמדדה לכל משתמש פעיל בחודש תואמת להערכה (±50%) | מעדכנים את ההערכה |

**תוצר:** מסמך החלטה קצר עם הפלטים. **ברירת מחדל בספק: Cloud Run** (V2). הפונקציות `sc_*` משמשות את שני הנתיבים, ולכן העבודה לא הולכת לאיבוד.

---

## 8. עלויות (שינוי מול V2 §10)

הנחות: 40% פעילים; ~100 פעולות SQL Connect לפעיל ביום (פתיחות, דלתא, כתיבות, רענוני זמן אמת, ריענון 60 שניות רק כשהאפליקציה פתוחה). **[הסקה]**, ונמדד בקריטריון 7.

| רכיב (לחודש) | 1,000 | 10,000 | 50,000 |
|---|---|---|---|
| פעולות SQL Connect | 1.2M → ~1$ (אחרי 250K חינם) | 12M → ~11$ | 60M → ~54$ |
| Functions (קליטה, מנויים, Shadow, Relay) | ~2 | ~10 | ~45 |
| **במקום** Cloud Run + Functions ב-V2 | ~5 | ~35 | ~150 |
| Cloud SQL, גיבויים, כספת, ניטור | כמו V2 | כמו V2 | כמו V2 |
| **סה"כ ייצור עם HA (מעודכן)** | **~123** | **~282** | **~879** |

- Staging יכול לרוץ 3 חודשים על הניסיון החינמי, אבל הניסיון מסתיים אם מפעילים IP פרטי או גיבויים **[אומת]**. ייצור לא יהיה על הניסיון.
- egress של SQL Connect: 10GiB בחודש חינם **[אומת]**. מעבר לזה, תעריף רגיל.

---

## 9. החלטות פתוחות

החלטות D1–D14 של V2 נשארות, חוץ מ-D7 שמוחלפת.

| # | החלטה | המלצה |
|---|---|---|
| **D7′** | **SQL Connect כנתיב הלקוח** (היפוך D7) | **כן, בכפוף לניסוי (סעיף 7)**. נתיב Cloud Run נשאר כחלופה מוכנה |
| D15 | Functions מתחברות ישירות (Connector + IAM) או דרך Admin SDK של SQL Connect | ישירות, כדי לשמור על הפרדת התפקידים |
| D16 | App Check | ניטור קודם; אכיפה אחרי הוכחה ב-Capacitor |
| D17 | גרסת Postgres | 18 (ברירת המחדל של SQL Connect), ולהריץ את 58 הבדיקות המקומיות על 18 לפני הקמה. חלופה: 16, שעליה הבדיקות עברו |
| D18 | השהיית Apple Pay למכשירים אחרים | 60 שניות בהתחלה. מוטציית `TouchHousehold` אם יתברר שזה מפריע |
| D19 | התחברות עם שם משתמש (`usernames` לפני התחברות) | נשאר ב-Firestore בשלב הזה. בהמשך: Function עם הגבלת קצב |
| D20 | מסלול חירום Cloud Run מוכן מראש | לא בשלב הראשון. לבנות רק אם SQL Connect יאכזב ב-staging |

---

## 10. סדר עבודה (מעודכן מ-V2 §12)

שערי הבטיחות של V2 לא משתנים: אין מחיקת Firestore, אין Cutover לפני Rollback מאומת, אין Cloud SQL בייצור לפני הוכחה ב-staging, ואין פעולה הרסנית או פריסה בלי אישור מפורש שלך.

| # | צעד | שינוי מול V2 | זמן |
|---|---|---|---|
| 1–3 | הכנות, גיבוי מלא, תרגיל DR | ללא שינוי. **חסום** כרגע על הרשאות GCP (`GCP_PERMISSIONS_NEEDED.md`) | 2–3 שבועות |
| 4 | Stage 0 בלקוח: repositories, outbox, `device_id`, ניתוב | ללא שינוי. **לא תלוי בענן, ואפשר להתחיל עכשיו** | 2–3 שבועות |
| 5 | גרסה v2 לחנויות + מדידת אימוץ | ללא שינוי | במקביל |
| 6 | Cloud SQL ב-staging + **שירות SQL Connect ב-staging** (`sql:setup` בלי migrations מנוהלים), migrations 0001–0005, הגבלת תפקיד `c2s_sc` | + SQL Connect | 1–2 שבועות |
| **7א** | **ניסוי Go/No-Go** (סעיף 7) | חדש | שבוע |
| 7ב | connector מלא (2.4), `src/data/postgres/` מעל ה-SDK, Shadow/Relay/Legacy Bridge ב-Functions | במקום בניית API ב-Cloud Run | 2–3 שבועות (V2: ‏3–4) |
| 8–15 | הוכחת התאמה ב-staging, Cloud SQL ו-SQL Connect בייצור, Shadow → Backfill, Functions, תרגיל חזרה, קבוצות A–E, Views, סגירה | + פריסת connector לייצור בצעד 9; + בדיקות SEC-SC ו-INT-SC בשערים | כמו V2 |

### מה אפשר לעשות כבר עכשיו, בלי ענן ובלי הרשאות
1. **[בוצע 2026-12-09, 25 בדיקות עוברות מקומית] `0005_sql_connect.sql`**: תפקיד `c2s_sc` ופונקציות `sc_*`, עם בדיקות שמתחברות כ-`c2s_sc` ל-Postgres המקומי (SEC-SC-002, SEC-SC-004, INT-SC-005 ברמת המסד).
   **[בוצע 2026-12-09, 25 בדיקות נוספות, סה"כ 114 עוברות מקומית; לא נפרס ל-staging] `0006_sql_connect_account.sql`**: 19 עטיפות `sc_*` לפרופיל, הסכמות, טוקני קליטה (השרת מייצר, נשמר רק SHA-256, מוחזר פעם אחת), סטטוס מנוי (קריאה בלבד, עמודות מותרות), יועץ (קישור, הרשאות שיתוף, חודש לקוח, משימות) ורישום מכשיר (טבלה חדשה `app.client_devices`). כולל תיקון לבאג שהיה ב-`0003`: `advisor_client_month` הוגדרה `STABLE` אך ביצעה `UPDATE`, ולכן נכשלה בכל קריאה. **עדיין אין פעולות connector** (`.gql`) לעטיפות האלה: הן ייכתבו כשפריסת SQL Connect תעבוד.
2. **שלד `dataconnect/`** (`dataconnect.yaml`, connector עם ארבע פעולות הניסוי) + lint ל-SEC-SC-001 ו-SEC-SC-003. בדיקה אם ה-emulator עובד מול Postgres מקומי עם plpgsql **[לאמת]**.
3. **צעד 4 (Stage 0)** בלקוח.

שלושתם לא נוגעים בייצור ולא דורשים פריסה.

---

## 11. סיכונים ייחודיים ל-SQL Connect

| סיכון | הקטנה |
|---|---|
| מוצר צעיר, שהוחלף לו השם ב-2026; סטטוס GA של Native SQL לא מצוין במפורש | הלוגיקה ב-plpgsql. מעבר ל-Cloud Run = שכבה דקה (2.3, D20) |
| שינוי תמחור עתידי | מדידה חודשית של פעולות לכל משתמש; התראת תקציב |
| שבירת אפליקציות מותקנות בפריסת connector | שמות עם גרסה, שינויים מוסיפים בלבד, INT-SC-004 |
| WebView של Capacitor (זמן אמת, App Check) | קריטריון 1 בניסוי, לפני כל השקעה |
| ניפוי באגים: שגיאות SQL עוברות דרך שכבה נוספת | תוצאות `jsonb` עם `code`, ולוג ב-`migration_audit` לכל `ok:false` לא צפוי |
| ה-setup מעניק לחשבון השירות הרשאות רחבות מהנדרש | SEC-SC-002 אחרי כל setup ופריסה |
| כתיבות שלא עוברות ב-SQL Connect לא מפעילות `@refresh` | `@refresh(every)` כגיבוי + D18 |

---

## 12. מקורות
- [Firebase SQL Connect – תיעוד](https://firebase.google.com/docs/sql-connect) · [ניהול שירותים ומסדים (מסד קיים, תפקידים, אזורים)](https://firebase.google.com/docs/sql-connect/manage-services-and-databases) · [Native SQL](https://firebase.google.com/docs/sql-connect/native-sql) · [הרשאות ואבטחה](https://firebase.google.com/docs/sql-connect/authorization-and-security) · [זמן אמת](https://firebase.google.com/docs/sql-connect/realtime) · [מוטציות ו-@transaction](https://firebase.google.com/docs/sql-connect/mutations-guide) · [טריגרים ל-Functions](https://firebase.google.com/docs/sql-connect/extend-data-connect-with-functions) · [Custom resolvers](https://firebase.google.com/docs/sql-connect/custom-resolvers) · [תמחור](https://firebase.google.com/docs/sql-connect/pricing)
- [Firebase Blog: מ-Data Connect ל-SQL Connect (אפריל 2026)](https://firebase.blog/posts/2026/04/whats-new-sql-connect/) · [Firebase Blog: Native SQL (מרץ 2026)](https://firebase.blog/posts/2026/03/fdc-native-sql/)
- מסמכי הפרויקט: `GCP_MIGRATION_PLAN_V2.md`, `GCP_EXECUTION_PLAN.md`, `MIGRATION_PROGRESS.md`, `FIREBASE_DEPENDENCIES.md`, `migration/db/migrations/0001–0004`
