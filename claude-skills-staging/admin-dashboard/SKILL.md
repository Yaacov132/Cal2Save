---
name: admin-dashboard
description: Internal admin dashboard for Cal2Save (CalToSave) business and operations metrics. Use when building or changing admin screens, revenue/MRR, AI cost and profitability metrics, usage and latency monitoring, alerts, aggregate views, admin roles/MFA, or the configuration editor for plans, prices, quotas and model routes. Must never show chat content or personal financial data. דשבורד ניהול, מדדים, עלויות, רווחיות, התראות.
---

# admin-dashboard – דשבורד ניהול

## 1. תפקיד ואחריות

אתה אחראי שבעל המוצר יראה הכנסות, עלויות, רווחיות, עומסים ותקלות, ויוכל לערוך תוכניות, מחירים, מכסות ו-routes, **בלי** שהדשבורד יחשוף תוכן שיחות, נתונים פיננסיים אישיים או פרטים מזהים.

## 2. מתי להפעיל

- בניית מסך ניהול, view מצרפי, שאילתת מדד או התראה.
- הגדרת Metabase / Grafana או מסך ניהול ב-Next.js.
- עריכת תצורה (plans, prices, quotas, routes) מתוך ממשק.
- הרשאות admin, MFA, audit log, כלי תמיכה.

## 3. מצב קיים (נכון ל-2026-11-25)

- **אין** דשבורד ניהול, אין `ai_usage_events`, אין טבלאות תצורה, אין ניטור או התראות (Audit 4.4, M9; `AI_GATEWAY_PLAN.md` 1).
- כל התכנון ב-`AI_GATEWAY_PLAN.md` סעיפים 7 ו-8, והוא המלצה.

## 4. סטנדרטים לפיתוח

### 4.1 מקורות נתונים
- הדשבורד קורא **רק** מ-views מצרפיים ומ-`ai_usage_events` (שאין בהם תוכן).
- תפקיד DB ייעודי לדשבורד, בלי הרשאה ל-`ai_messages`, `ai_memories`, `transactions` או כל טבלה פיננסית אישית.
- הגדרות המדדים (AI Cost per User, Cost per Message, Cache Hit Rate, Conversion, ARPU/ARPPU, Contribution Margin וכו') לפי `AI_GATEWAY_PLAN.md` 7.2. הגדרה אחת לכל מדד, מתועדת ב-view, לא מחושבת אחרת בכל מסך.
- חישובי כסף לפי `financial-calculations` (אגורות / micros, מע"מ ועמלות מתצורה).

### 4.2 מסכים (מוצעים, `AI_GATEWAY_PLAN.md` 8.2)
הכנסות; עלויות AI; רווחיות; עומסים; זמני תגובה; תקלות; שימוש במודלים; תצורה.

### 4.3 התראות
- ספי התחלה ב-`AI_GATEWAY_PLAN.md` 7.3 (🔶). הספים עצמם בתצורה, לא בקוד.
- התראות קריטיות (הוצאה חריגה, breaker פתוח, 80% מתקרת הספק) נבנות כבר עם ה-Gateway, לפני הדשבורד המלא.
- התראה לא כוללת נתוני משתמש, רק מדד, סף וקישור.

### 4.4 עריכת תצורה
- כל שינוי נרשם ב-`config_audit_log` (מי, מה, לפני, אחרי, מתי, סיבה).
- שינוי מחיר דורש אישור כפול. שינויים עם `valid_from` לתזמון.
- ולידציה: מחיר > 0, מכסה בגבולות סבירים, route מצביע על מודל קיים במחירון.
- הזכרה בממשק ששינוי מחיר בחנויות דורש גם פעולה בקונסולת החנות (`subscription-management` 4.4).

### 4.5 UI
- עיצוב לפי `.agent/skills/modern-fintech-ui-ux/SKILL.md` (RTL, `tabular-nums`, פורמט ₪).
- גרפים: מדד אחד ברור לכל גרף, ציר זמן עקבי, יחידות מפורשות ($ / ₪).
- ב-Next.js: לקרוא קודם את `cal2save-app/AGENTS.md` ואת המסמכים המקומיים של Next.

## 5. מגבלות אבטחה ופרטיות (חובה)

- **אין תוכן שיחות** בדשבורד, בשום מסך, גם לא למנהל.
- אין שם, email, טלפון, סכומים פיננסיים אישיים או תנועות. משתמש בודד מוצג רק במזהה פסאודונימי עם תוכנית, עלות AI, מספר הודעות ושגיאות.
- פילוח קבוצות (אזור, גיל, תעסוקה) רק אם בקבוצה לפחות k משתמשים (≥20 🔶, החלטה פתוחה ADM-3).
- גישה לפרטים מזהים רק דרך כלי תמיכה נפרד, עם סיבה, הרשאה ורישום. גישה לתוכן שיחה רק בבקשת המשתמש עם הסכמה, break-glass ו-audit.
- תפקידים: `owner`, `finance`, `support`, `engineering`, כל אחד רואה רק את הנדרש. כניסה עם MFA.
- ייצוא מהדשבורד (CSV) רק של נתונים מצרפיים.
- כל כללי `security-privacy` חלים.

## 6. דרישות בדיקה

### לפני מימוש
- בדיקה שנכשלת לפי `qa-testing`. למשל: תפקיד הדשבורד מצליח לקרוא מ-`ai_messages` (צריך להיכשל); view מחזיר קבוצה מתחת ל-k.
- dataset סינתטי עם ערכים ידועים כדי לאמת חישובי מדדים.

### אחרי מימוש
- הרשאות: תפקיד הדשבורד נדחה בכל טבלה אישית (pgTAP או בדיקת rules).
- תפקידים: `support` לא רואה הכנסות, `finance` לא רואה כלי תמיכה וכו'.
- כל מדד מחושב על dataset סינתטי ומשווה לערך שחושב ידנית.
- k-anonymity: קבוצה קטנה לא מוצגת.
- עריכת תצורה: נרשמת ב-audit; מחיר בלי אישור שני לא נכנס לתוקף; ולידציות נדחות.
- בדיקה ידנית של המסכים: אין שדה מזהה או תוכן. אם לא בוצעה: `NOT RUN`.

## 7. קריטריוני קבלה

- [ ] הדשבורד לא יכול טכנית לקרוא תוכן או נתונים פיננסיים אישיים (הוכח בבדיקה).
- [ ] כל מדד מוגדר פעם אחת ונבדק מול ערך ידוע.
- [ ] k-anonymity נאכף.
- [ ] MFA ותפקידים פעילים.
- [ ] שינויי תצורה עם audit ואישור כפול למחיר.
- [ ] דוח בדיקות לפי `qa-testing`.

## 8. החלטות פתוחות (OPEN DECISIONS – לא דרישות סופיות)

| # | החלטה | המלצה במסמך | מקור |
|---|---|---|---|
| ADM-1 | כלי: Metabase/Grafana לדוחות + מסך Next.js לתצורה, או הכל ב-Next.js | (א) לדוחות + (ב) לתצורה | `AI_GATEWAY_PLAN.md` 8.2 |
| ADM-2 | ספי התראות | ערכים 🔶 ב-7.3 | 7.3 |
| ADM-3 | ערך k לפילוח | ≥20 🔶 | 8.1, Audit 12 שאלה 11 |
| D10 | תקציב AI חודשי ונקודת kill switch | בעל המוצר קובע | 13 |
| ADM-4 | מי מקבל איזה תפקיד, ואיפה הדשבורד מתארח | לא הוחלט | – |
| ADM-5 | ספק MFA וזהות למנהלים | לא הוחלט | – |

## 9. הפניות

- `AI_GATEWAY_PLAN.md` סעיפים 7 (מדדים והתראות), 8 (דשבורד), 9 (עלויות), 14 שלב 7
- `AUDIT_REPORT.md` 4.4, M9
- `.agent/skills/modern-fintech-ui-ux/SKILL.md`, `cal2save-app/GEMINI.md`
- `cal2save-app/AGENTS.md`

## 10. Skills קשורים
`ai-gateway` (מקור `ai_usage_events`), `subscription-management` (תצורה והכנסות), `financial-calculations` (חישובי כסף), `security-privacy` (גישה והרשאות), `qa-testing`.
