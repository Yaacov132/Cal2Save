# רשימת חשבונות, הרשאות ופרטי גישה נדרשים להפעלה מסחרית (Production Checklist)

להלן רשימת החשבונות וההגדרות הנדרשים לצורך מעבר מסביבת הבדיקות (Sandbox) לפעילות מסחרית חיה:

---

## 1. מסוף סליקה Tranzila (טרנזילה)
| פריט | תיאור | סטטוס נוכחי | פעולה נדרשת להפעלה חיה |
| :--- | :--- | :--- | :--- |
| **שם ספק / מסוף (Supplier)** | מזהה המסוף של Cal2Save בטרנזילה | מוגדר כעת למסוף בדיקות (`cal2savetest`) | קבלת Terminal ID חי מטרנזילה והגדרתו כמשתנה `TRANZILA_SUPPLIER` ב-Cloud Functions |
| **סיסמת מסוף (TranzilaPW)** | סיסמת API לאימות מול ממשק השרת | ריק / מדומה | הפקת סיסמת API בממשק ניהול טרנזילה והגדרתה ב-Secret Manager כ-`TRANZILA_PASSWORD` |
| **הרשאת טוקניזציה (Tokenization / TranzilaTK)** | אפשרות לשמירת טוקן לצורך חיובים חוזרים | נבדק ומדומה בסביבת בדיקה | אישור פתיחת מודול Tokenization / הוראות קבע במסוף מול נציג טרנזילה |
| **כתובת Webhook מאושרת (notify_url)** | כתובת לקבלת הודעות שרת אסינכרוניות | מוגדר לפונקציה `tranzilaWebhook` | הגדרת ה-Webhook בלוח הבקרה של טרנזילה והפעלת חתימת אבטחה |
| **אישור חברות אשראי (Merchant ID / Shva)** | מספר בית עסק בשבא (ויזה, ישראכרט, מקס, דיינרס) | סביבת בדיקות | השלמת הסכמי סליקה מול חברות האשראי וחיבורם למסוף טרנזילה |

---

## 2. Apple App Store & TestFlight
| פריט | תיאור | סטטוס נוכחי | פעולה נדרשת להפעלה חיה |
| :--- | :--- | :--- | :--- |
| **חשבון Apple Developer** | חשבון מפתח של Cal2Save | פעיל (מוגדר ב-Codemagic) | תקין |
| **In-App Purchase Product** | יצירת מזהה מוצר מסוג Auto-Renewable Subscription | טרם הוגדר ב-App Store Connect | יצירת מוצר Subscription ב-App Store Connect בשם `com.cal2save.monthly` |
| **Shared Secret / StoreKit 2 Private Key** | מפתח לאימות קבלות (Receipt Verification) | חסר | הפקת In-App Purchase Key ב-App Store Connect לחיבור אימות שרת |
| **App Store Server Notifications V2** | שליחת אירועי חידוש וביטול ישירות לשרת Cal2Save | טרם הוגדר | הגדרת כתובת ה-Webhook ב-App Store Connect |

---

## 3. Google Play Console
| פריט | תיאור | סטטוס נוכחי | פעולה נדרשת להפעלה חיה |
| :--- | :--- | :--- | :--- |
| **חשבון מפתח Google Play** | חשבון פעיל עם הרשאות סוחר (Merchant Account) | טרם הוגדר מנוי | פתיחת פרופיל תשלומים (Merchant Profile) ב-Google Play Console |
| **מנוי Google Play Billing** | מוצר מנוי חודשי | טרם הוגדר | הקמת מוצר Subscription ב-Play Console עם Base Plan חודשי |
| **Google Cloud Pub/Sub** | Real-Time Developer Notifications (RTDN) | טרם הוגדר | יצירת נושא Pub/Sub וחיבורו ל-Cloud Function של Cal2Save |

---

## 4. שרתי ענן (Firebase & Google Cloud)
| פריט | תיאור | סטטוס נוכחי | פעולה נדרשת להפעלה חיה |
| :--- | :--- | :--- | :--- |
| **תוכנית תשלום Blaze ב-Firebase** | נדרש להפעלת Cloud Functions ו-Cloud Scheduler | פעיל | תקין |
| **Google Secret Manager** | אחסון מאובטח של סיסמאות ומפתחות API | פעיל | הוספת `TRANZILA_PASSWORD` ו-`TRANZILA_SUPPLIER` ל-Secret Manager |
| **Cloud Scheduler Job** | הפעלת פונקציית החידוש היומית (`0 3 * * *`) | הקוד מומש במלואו | פריסה חיה (Deploy) באמצעות `firebase deploy --only functions` |
