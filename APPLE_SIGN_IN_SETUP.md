# התחברות עם Apple – מה שונה ומה נשאר לך לעשות

ענף: `feature/apple-sign-in` (בתיקייה `Cal2Save` במחשב). שום דבר לא הועלה ל-Production.

---

## 1. הגדרת ספק Apple ב-Firebase Console (ידני, אצלך)

1. נכנסים ל-https://console.firebase.google.com ← פרויקט **cal2save**.
2. **Build ← Authentication ← Sign-in method ← Add new provider ← Apple** (אם Apple כבר ברשימה, לוחצים עליו כדי לערוך).
3. מפעילים את **Enable**.
4. ממלאים את השדות (בחלק "OAuth code flow configuration"):

   | שדה ב-Firebase | ערך |
   |---|---|
   | Services ID | `com.cal2save.web` |
   | Apple team ID | `XWVJ688SZG` |
   | Key ID | `4SMWK938ZC` |
   | Private key | פותחים את קובץ ה-‎.p8 בעורך טקסט ומדביקים את **כל** התוכן, כולל השורות `-----BEGIN PRIVATE KEY-----` ו-`-----END PRIVATE KEY-----` |

5. בתחתית החלון Firebase מציג **callback URL**. מוודאים שהוא `https://cal2save.firebaseapp.com/__/auth/handler`. אם מופיעה שם כתובת אחרת, מעתיקים בדיוק אותה ל-Apple (סעיף 2).
6. **Save**.
7. **Authentication ← Settings ← Authorized domains**: מוודאים שיש `cal2save.web.app`, `cal2save.firebaseapp.com` ו-`localhost` (לבדיקות). אם חסר, מוסיפים עם **Add domain**.
8. **Authentication ← Settings ← User account linking**: משאירים על **Link accounts that use the same email** (ברירת המחדל). כך משתמש לא יכול לקבל שני חשבונות נפרדים עם אותו אימייל.

> את ה-‎.p8 לא שולחים לצ'אט ולא שומרים בקוד או ב-git. אחרי ההדבקה ב-Firebase כדאי לשמור את הקובץ במקום מוצפן (מנהל סיסמאות), כי Apple מאפשרת להוריד אותו פעם אחת בלבד.

## 2. Apple Developer (השלמות)

1. **Identifiers ← com.cal2save.app**: לוודא ש-**Sign In with Apple** מסומן (Enable as a primary App ID). Save.
2. **Identifiers ← Services IDs ← com.cal2save.web ← Sign In with Apple ← Configure**:
   - Primary App ID: `com.cal2save.app`
   - Domains and Subdomains: `cal2save.firebaseapp.com`, `cal2save.web.app`
   - Return URLs: `https://cal2save.firebaseapp.com/__/auth/handler`, `https://cal2save.web.app/__/auth/handler`
3. **Keys ← 4SMWK938ZC**: לוודא ש-Sign in with Apple מסומן ומשויך ל-`com.cal2save.app`.
4. **Profiles**: כי הוספנו יכולת חדשה ל-App ID, ה-Provisioning Profile הישן לא תקף. ב-Codemagic החתימה האוטומטית יוצרת פרופיל חדש בבנייה הבאה. אם יש פרופיל ידני, צריך ליצור אותו מחדש.
5. **Email relay** (רשות, מומלץ): Certificates, Identifiers & Profiles ← Services ← **Sign in with Apple for Email Communication** ← להוסיף את הדומיין/כתובת שממנה Cal2Save שולחת מיילים. בלי זה, מיילים למשתמשים שבחרו "Hide My Email" לא יגיעו.

## 3. מה שונה בקוד

| קובץ | שינוי |
|---|---|
| `src/lib/appleSignIn.ts` (חדש) | לוגיקה טהורה: בחירת זרימה לפי פלטפורמה, nonce מאובטח + SHA-256, זרימה נייטיבית ל-iOS, מיון שגיאות והודעות בעברית, בחירת שם משתמש שלא תופס שם של משתמש אחר |
| `src/context/AuthContext.tsx` | `loginWithApple`: באתר/PC חלון קופץ של Firebase; באפליקציית iOS חלון Apple המקורי ואז `signInWithCredential`. אם האימייל כבר רשום בחשבון אחר, Apple נשמר בזיכרון ומחובר לאותו חשבון אחרי התחברות רגילה (רק אם האימייל זהה). מחיקת חשבון של משתמש Apple: אישור מחדש מול Apple לפני מחיקת נתונים + ביטול הטוקן מול Apple (דרישת App Store) |
| `src/app/auth/page.tsx` | כפתור שחור "המשך באמצעות Apple" מתחת לכפתור Google, במסך ההתחברות וגם בהרשמה |
| `package.json`, `package-lock.json` | `@capacitor-community/apple-sign-in@6.0.0` (רק תוספת, בלי שינוי לחבילות אחרות) |
| `ios/App/Podfile` | Pod של הפלאגין |
| `ios/App/App/App.entitlements` (חדש) | `com.apple.developer.applesignin = Default` |
| `ios/App/App.xcodeproj/project.pbxproj` | `CODE_SIGN_ENTITLEMENTS = App/App.entitlements` ב-Debug וב-Release |
| `scripts/test_apple_sign_in.ts` (חדש) | 58 בדיקות |

**שמירה על חשבונות קיימים:** משתמש קיים שמתחבר עם Apple ואותו אימייל לא מקבל חשבון חדש. Firebase מחזיר "החשבון קיים", האפליקציה מבקשת להתחבר בדרך הרגילה, ואז Apple מתחבר לאותו uid עם כל הנתונים הפיננסיים. משתמש שבחר "Hide My Email" מקבל כתובת relay של Apple, ולכן ייווצר לו חשבון חדש. זו מגבלה של Apple ולא ניתן לזהות אותו אוטומטית.

## 4. בדיקות שהורצו

| בדיקה | תוצאה |
|---|---|
| `scripts/test_apple_sign_in.ts` לפני המימוש | נכשל (המודול לא קיים), כצפוי |
| `scripts/test_apple_sign_in.ts` אחרי המימוש | **58/58 עברו** |
| `tsc --noEmit` לכל הפרויקט | עבר |
| `functions/test_subscription_flow.js` (רגרסיה) | 11/11 עברו |
| `scripts/test_budget_acceptance.ts` (רגרסיה) | 10/10 עברו |
| eslint על 4 הקבצים שהשתנו | 0 שגיאות. אזהרה אחת ישנה ב-`auth/page.tsx` שורה 541 (לא קשורה לשינוי) |
| `next build` | **לא הורץ**: הבנייה חורגת ממגבלת הזמן (3 דקות) של החיבור למחשב. צריך להריץ `npm run build` אצלך או ב-Codemagic |

**לא נבדק (דורש מכשיר/קונסולה):** התחברות אמיתית מול Apple באתר ובאייפון, ביטול טוקן במחיקת חשבון. הבדיקות האוטומטיות מכסות את הלוגיקה עם mocks בלבד.

## 5. בדיקה ידנית אחרי ההגדרות

**אתר:** `npm run dev` ← http://localhost:3000/auth ← "המשך באמצעות Apple" ← אמור להיפתח חלון Apple ולחזור מחובר.

**iOS:** `npm run build && npx cap sync ios` ← לפתוח `ios/App/App.xcworkspace` ב-Xcode ← Signing & Capabilities: לוודא ש-Sign In with Apple מופיע ← להריץ על אייפון אמיתי (בסימולטור Apple לפעמים נכשל) ← ללחוץ על הכפתור.

**תרחישים לבדוק:**
1. משתמש חדש עם Apple ← נוצר חשבון ומסך "להכיר אותך".
2. משתמש קיים (סיסמה) עם אותו אימייל ← הודעה "כבר קיים חשבון" ← התחברות עם סיסמה ← ביציאה וכניסה מחדש עם Apple מגיעים לאותו חשבון עם אותם נתונים.
3. ביטול חלון Apple ← הודעה "ההתחברות בוטלה", בלי קריסה.
4. מחיקת חשבון Apple ← מבקש אישור Apple ← החשבון נמחק, ובהגדרות Apple ID באייפון (Sign in with Apple) האפליקציה כבר לא מופיעה.

## 6. מגבלות ידועות
- **Android:** הכפתור מוצג אבל מחזיר הודעה שהאפשרות זמינה באתר ובאייפון. חלון קופץ בתוך WebView של Android לא אמין. אפשר להוסיף בהמשך.
- **לא נעשה commit.** הענף `feature/apple-sign-in` נוצר, אבל ב-`AuthContext.tsx` וב-`auth/page.tsx` כבר היו שינויים לא שמורים מלפני כן, כך ש-`git diff` מראה גם אותם. השינויים שלי בלבד נמצאים ב-`apple-sign-in.patch` (ליד הקובץ הזה). commit דרך החיבור מהענן משאיר קבצי `.lock` ב-git, אז עדיף לעשות אותו אצלך.
- בתיקייה `cal2save-app/node_modules/.c2s-tmp` נשארו 3 קבצי התקנה זמניים (לא מנעתי מחיקה). אפשר למחוק, או פשוט להריץ `npm install` שיסדר את `node_modules`.
