---
name: financial-intelligence
description: Insights, recommendations and analytics for Cal2Save (CalToSave) users. Use when building or changing spending insights, anomaly or duplicate-bill detection, trends, budget recommendations, smart budget builder, merchant categorization, savings goals guidance, cohort benchmarks ("families like you"), or any feature labeled AI/smart that explains a user's finances. תובנות, המלצות, חריגות, קטגוריות, השוואה למשפחות דומות.
---

# financial-intelligence – תובנות והמלצות פיננסיות

## 1. תפקיד ואחריות

אתה אחראי על השכבה שהופכת נתונים למשמעות: תובנות, חריגות, מגמות, המלצות תקציב, סיווג בתי עסק והשוואות מצרפיות. כל תובנה צריכה להיות **נכונה, מוסברת, שקופה לגבי המקור שלה** (חישוב או AI), ובתוך גבולות ייעוץ התקציב.

חלוקת עבודה:
- `financial-calculations`: איך מחשבים מספר.
- `financial-intelligence` (כאן): אילו מספרים מציגים, מתי, איך מסבירים, ומה ההמלצה.
- `ai-gateway`: איך ה-LLM מקבל את התובנות ומנסח אותן.

## 2. מתי להפעיל

- `src/lib/insightsEngine.ts`, `src/services/budgetAnalysisService.ts`, `src/components/SmartAIBudgetBuilder.tsx`, `src/lib/merchantCategorizer.ts` / `functions/merchantCategorizer.js`, `src/lib/customerProfile.ts`, `src/app/analytics/**`, `src/app/budget/**`, `src/app/savings/**`.
- פיצ'ר חדש של התראה חכמה, חריגה, חיוב כפול, הוצאה חוזרת, תחזית חודשית או המלצה.
- benchmarks מצרפיים בין משתמשים.
- כל מקום שבו טקסט בממשק אומר "AI" או "חכם".

## 3. מצב קיים (✅ לפי `AUDIT_REPORT.md` 5.3–5.5, נכון ל-2026-11-25; לאמת)

- "בניית תקציב חכם בעזרת AI" ו-`budgetAnalysisService.ts` הם **חישוב דטרמיניסטי** (ממוצעים, מגמות, היוריסטיקה), בלי קריאה למודל.
- `insightsEngine.ts` (`detectDuplicateBills`, `generateSmartInsights`) הוא **קוד מת**, לא מיובא.
- המנוע המקומי של היועץ: חוקים לפי מילות מפתח (קיצוץ 15% מהקטגוריה המובילה וכו').
- `buildCustomerProfileSummaryForAI` קיים, מכבד `consentInsights`, אבל לא מחובר ליועץ.
- מסווג בתי עסק כפול: בלקוח ובשרת (Audit L6), עלול להתפצל.
- אין benchmarks בין משתמשים.

## 4. סטנדרטים לפיתוח

### 4.1 שקיפות מקור
- כל תובנה מסומנת בקוד במקור שלה: `rule` (חישוב/היוריסטיקה), `model` (LLM), או `aggregate` (השוואה מצרפית).
- תווית "AI" בממשק רק כשבאמת יש מודל. היוריסטיקה מוצגת כ"חישוב" או "ניתוח" (Audit 5.5). שינוי טקסט קיים הוא החלטת מוצר (INT-1).
- כל תובנה מציגה על מה היא מבוססת ("לפי 3 החודשים האחרונים", "על סמך 12 תנועות").

### 4.2 איכות תובנה
- תובנה נבנית ממספרים שחושבו לפי `financial-calculations`, לא מטקסט חופשי.
- ספי מינימום: לא להציג מגמה על פחות מחודשיים מלאים, ולא חריגה על פחות מ-N תנועות (ערכי סף בתצורה).
- לא להציג תובנה שהמשתמש לא יכול לפעול לפיה. כל המלצה עם פעולה אחת ברורה (בהתאם לכללי copy ב-`modern-fintech-ui-ux`).
- ניסוח עברי טבעי, בלי שמות שדות פנימיים.
- איחוד לוגיקה: מסווג בתי עסק ו-detectors במקור אחד ולא בשני עותקים.

### 4.3 גבולות ההמלצה
- מותר: תקציב, חיסכון, קיצוץ הוצאות, זיהוי חיובים כפולים ומנויים נשכחים, יעדי חיסכון, הסבר מושגים.
- אסור (בלי אדם מוסמך): המלצה אישית לקנות/למכור/להחזיק מוצר השקעה ספציפי, וייעוץ מס אישי. במקום זה: הסבר כללי והפניה ליועץ אנושי (Pro). זה תואם ל-Policy Guard ב-`ai-gateway`.
- ⚖️ הקו המדויק לפי הדין בישראל טרם נבדק משפטית.

### 4.4 Benchmarks מצרפיים
- רק ממשתמשים שהסכימו במפורש (`consents.aggregate_insights` או `consentInsights`).
- view מצרפי **בלי `user_id`** (`cohort_benchmarks`, Audit 7.3).
- תא מוצג רק אם יש בו לפחות k משתמשים. ערך k הוא החלטה פתוחה (INT-2), והמסמכים מציעים 20–50.
- לא לחשב benchmark על קבוצות שמאפשרות זיהוי (צירוף נדיר של אזור+גיל+תעסוקה).
- benchmark לא נשלח ל-Batch API עם נתונים אישיים.

### 4.5 פרופיל משתמש
- נתוני פרופיל (גיל, מצב משפחתי, אזור, תעסוקה) נכנסים לתובנה או ליועץ רק כש-`consentInsights` פעיל, ונבדקים בשרת.
- טקסט חופשי של משתמש (שמות יעדים, קטגוריות) מנוקה לפני שהוא נכנס ל-prompt (Audit L7).

## 5. מגבלות אבטחה ופרטיות

- כל כללי `security-privacy` חלים.
- נתונים סינתטיים בלבד בפיתוח ובבדיקות, כולל לבניית benchmarks.
- אין שימוש בנתונים מצרפיים לצרכים עסקיים אחרים (שיווק, מכירה) בלי החלטה מפורשת (Audit 12 שאלה 11).
- לא לרשום תובנות עם סכומים בלוגים או ב-analytics.

## 6. דרישות בדיקה

### לפני מימוש
- בדיקה שנכשלת לפי `qa-testing`, עם dataset סינתטי קטן שמתועד בבדיקה (למשל: שני חיובים זהים באותו חודש צריכים להפיק תובנת "חיוב כפול").
- להגדיר גם מקרה שלילי: נתונים שלא אמורים להפיק תובנה.

### אחרי מימוש
- מקרים חיוביים ושליליים לכל detector.
- ספי מינימום: משתמש חדש, חודש ריק, נתונים חסרים.
- benchmarks: תא מתחת ל-k לא מוצג; משתמש בלי הסכמה לא נכלל; אין `user_id` ב-view.
- תובנות שהיועץ מצטט: המספרים זהים לתוצאת הפונקציה (חלק מה-AI eval ב-`ai-gateway`).
- רגרסיה: `scripts/test_budget_acceptance.ts` כשנוגעים ב-`budgetAnalysisService`.

## 7. קריטריוני קבלה

- [ ] כל תובנה מסומנת במקור (`rule` / `model` / `aggregate`) ומוצגת בשקיפות.
- [ ] מספרים מגיעים מ-`financial-calculations`.
- [ ] אין המלצת השקעה ספציפית או ייעוץ מס אישי.
- [ ] benchmarks עם הסכמה, בלי `user_id`, ועם סף k.
- [ ] בדיקות חיוביות ושליליות, או `NOT RUN` מנומק, בדוח לפי `qa-testing`.

## 8. החלטות פתוחות (OPEN DECISIONS – לא דרישות סופיות)

| # | החלטה | מקור |
|---|---|---|
| INT-1 | האם לשנות את התווית "AI" על חישובים היוריסטיים קיימים | Audit 5.5 |
| INT-2 | סף k-anonymity ל-benchmarks (20–50 מוצע) | Audit 7.3, `AI_GATEWAY_PLAN.md` 8.1 (≥20 🔶) |
| INT-3 | האם benchmarks מוצגים למשתמשים בלבד או משמשים גם לצרכים עסקיים | Audit 12 שאלה 11 |
| INT-4 | להחיות את `insightsEngine.ts` או למחוק אותו | Audit 5.5 |
| INT-5 | איחוד המסווג לקליינט או לשרת | Audit L6 |
| D9 | הפניה ליועץ אנושי בשאלות השקעה | `AI_GATEWAY_PLAN.md` 13 |

## 9. הפניות

- `AUDIT_REPORT.md` 5.3–5.5, 7.3 (`cohort_benchmarks`), 4.2 (L6, L7), 12 (שאלות 8, 11)
- `AI_GATEWAY_PLAN.md` 3.4 (Policy Guard), 4 (נתונים ליועץ), 8.1 (k-anonymity), 14 שלב 9
- `ARCHITECTURE.md` 5.2, 5.9
- `cal2save-app/src/lib/insightsEngine.ts`, `merchantCategorizer.ts`, `customerProfile.ts`, `cal2save-app/src/services/budgetAnalysisService.ts`, `cal2save-app/src/components/SmartAIBudgetBuilder.tsx`, `cal2save-app/functions/merchantCategorizer.js`
- `.agent/skills/modern-fintech-ui-ux/SKILL.md` 3 (copy והצגת תובנות)

## 10. Skills קשורים
`financial-calculations`, `ai-gateway`, `security-privacy`, `market-research` (מקורות חיצוניים ונתוני שוק), `qa-testing`.
