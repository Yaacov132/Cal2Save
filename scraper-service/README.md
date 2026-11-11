# Cal2Save Financial Scraper Service (Backend)

שירות Backend ייעודי למשיכת נתונים אוטומטית מחשבונות בנק ישראליים וכרטיסי אשראי (Pepper, Max, הפועלים, לאומי, דיסקונט, מזרחי, כאל, ישראכרט ועוד) באמצעות הספרייה `israeli-bank-scrapers`.

## תכונות מרכזיות
- **אבטחה מקסימלית (In-Memory Only):** פרטי ההזדהות (שם משתמש/סיסמה) אינם נשמרים לעולם בדיסק או במסד נתונים, ונמחקים מהזיכרון מיד עם תום ההתחברות.
- **תמיכה באימות דו-שלבי (SMS OTP):** מנגנון אירועים (EventEmitter) שמשהה את התהליך ומאפשר הזנת קוד SMS בממשק המשתמש.
- **נרמול נתונים אוטומטי:** המרה ישירה למבנה התנועות של Cal2Save (`StandardTransaction`).
- **זיהוי חיוב אשראי כולל בעו"ש:** תנועות בעו"ש שמזוהות כחיוב כרטיס אשראי (כמו כאל, מקס, ישראכרט) מסומנות לצורך מניעת כפילויות מול משיכת האשראי הפרטנית.

---

## פריסה מהירה ל-Google Cloud Run

פקודה יחידה לפריסת הקונטיינר לענן:

```bash
gcloud run deploy cal2save-scraper \
  --source . \
  --platform managed \
  --region me-west1 \
  --memory 2Gi \
  --cpu 2 \
  --concurrency 10 \
  --allow-unauthenticated
```

לאחר הפריסה, העתק את ה-URL שיוחזר מ-Cloud Run והגדר אותו באפליקציה (או במשתנה `NEXT_PUBLIC_SCRAPER_API_URL`).

---

## הרצה מקומית (Development)

```bash
cd scraper-service
npm install
npm start
```
השרת ירוץ על פורט `8080`.
