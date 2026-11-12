'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, ShieldCheck, Lock, EyeOff, Trash2, Mail, ExternalLink } from 'lucide-react';
import Logo from '@/components/Logo';

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 py-8 px-4 sm:px-6 lg:px-8" dir="rtl">
      <div className="max-w-3xl mx-auto space-y-8">
        
        {/* Navigation & Header */}
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="min-h-[40px] inline-flex items-center gap-2 text-sm font-bold text-blue-600 hover:text-blue-700 bg-white px-4 py-2 rounded-2xl border border-slate-200/90 shadow-xs transition-all c2s-btn-tap active:scale-[0.98]"
          >
            <ArrowRight size={16} />
            חזרה לאפליקציה
          </Link>
          <Logo size="md" />
        </div>

        {/* Title Card */}
        <div className="bg-white p-6 sm:p-8 rounded-3xl border border-slate-200/90 shadow-xs space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold border border-emerald-200/80">
            <ShieldCheck size={14} />
            מדיניות פרטיות והגנת מידע (Privacy Policy)
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            מדיניות הפרטיות של אפליקציית Cal2Save
          </h1>
          <p className="text-xs text-slate-400 tabular-nums">
            עודכן לאחרונה: 29 באוקטובר 2026 • תקף לכל משתמשי האתר, iOS ו-Android
          </p>
        </div>

        {/* Core Principles */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-1.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Lock size={16} />
            </div>
            <h2 className="text-sm font-black text-slate-900">בידוד מוחלט</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              הנתונים שלך שמורים תחת החשבון המאומת שלך בלבד. אף משתמש אחר אינו יכול לגשת אליהם.
            </p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-1.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <EyeOff size={16} />
            </div>
            <h2 className="text-sm font-black text-slate-900">אפס שמירת צילומים</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              צילומי מסך של חשבון בנק וקבלות מעובדים בזיכרון זמני ונמחקים מיד. איננו שומרים תמונות פיננסיות.
            </p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-1.5">
            <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <Trash2 size={16} />
            </div>
            <h2 className="text-sm font-black text-slate-900">שליטה ומחיקה מלאה</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              באפשרותך למחוק את החשבון ואת כל הנתונים שלך לצמיתות בכל רגע נתון ישירות מתוך האפליקציה.
            </p>
          </div>
        </div>

        {/* Detailed Sections */}
        <div className="bg-white p-6 sm:p-8 rounded-3xl border border-slate-200/90 shadow-xs space-y-6 text-sm leading-relaxed text-slate-700">
          
          <section className="space-y-2">
            <h2 className="text-base font-black text-slate-900">1. מבוא והתחייבות לפרטיות</h2>
            <p>
              אפליקציית Cal2Save (&quot;אנחנו&quot;, &quot;האפליקציה&quot;) פותחה במטרה להעניק לך כלי מתקדם, פשוט ומאובטח לניהול פיננסי אישי, תקציב חודשי, מעקב הוצאות, חישוב משמרות עבודה ותכנון יעדים. אנו מחויבים להגנה מלאה על פרטיותך ופועלים בהתאם לתקנות הגנת המידע הבינלאומיות (כולל GDPR, חוקי הפרטיות בישראל וכללי Apple App Store ו-Google Play).
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-black text-slate-900">2. הנתונים הנאספים על ידינו</h2>
            <p>האפליקציה אוספת אך ורק את המידע ההכרחי לתפעול השירותים שביקשת:</p>
            <ul className="list-disc list-inside space-y-1.5 pr-2 text-slate-600 text-xs sm:text-sm">
              <li><strong>פרטי חשבון:</strong> כתובת אימייל, שם משתמש ושם תצוגה לצורך כניסה מאובטחת.</li>
              <li><strong>נתונים פיננסיים אישיים:</strong> עסקאות (סכום, תאריך, בית עסק, קטגוריה), מגבלות תקציב, יעדי חיסכון, יומן משמרות ושכר. כל המידע מוזן על ידך או מסונכרן לבקשתך בלבד.</li>
              <li><strong>הרשאות מצלמה וגלריה:</strong> הרשאה זו מבוקשת אך ורק כאשר אתה בוחר לסרוק קבלה או צילום מסך של תנועות לצורך חילוץ מהיר של ההוצאות.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-black text-slate-900">3. אבטחת סריקות וצילומי עובר-ושב (Zero-Retention Policy)</h2>
            <p className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80 text-xs text-slate-700">
              <strong>התחייבות מפורשת:</strong> כאשר אתה מעלה צילום מסך של חשבון בנק או קבלה, התמונה מועברת בחיבור מוצפן (HTTPS / TLS 1.3), מעובדת בזיכרון RAM זמני בלבד לצורך פיענוח הטקסט, <strong>ונמחקת מיד מהזיכרון</strong>. איננו שומרים את תמונות הבנק שלך באף שרת, באף מסד נתונים, ואיננו מעבירים אותן לאף גורם צד שלישי.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-black text-slate-900">4. שיתוף מידע עם צדדים שלישיים</h2>
            <p>
              <strong>איננו מוכרים, משכירים או מוסרים את המידע האישי או הפיננסי שלך לאף גורם מסחרי או מפרסם.</strong> השירות משתמש בספקי תשתית ענן מובילים ומאובטחים בלבד (Google Firebase / Google Cloud) לצורך אחסון מוצפן ומאומת של חשבונך.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-black text-slate-900">5. מחיקת חשבון והזכות להישכח (Right to be Forgotten)</h2>
            <p>
              לכל משתמש שמורה הזכות המלאה למחוק את כל המידע שלו לצמיתות בכל עת.  
              ניתן לבצע מחיקה עצמאית ומיידית ישירות מתוך האפליקציה:
            </p>
            <ol className="list-decimal list-inside space-y-1 pr-2 text-slate-600 text-xs sm:text-sm">
              <li>היכנס ל-<strong>הגדרות</strong> &gt; לחץ על <strong>פרופיל משתמש</strong>.</li>
              <li>לחץ על הכפתור <strong>&quot;מחיקת החשבון וכל הנתונים לצמיתות&quot;</strong>.</li>
              <li>אשר את הפעולה. כל העסקאות, התקציבים, המשמרות והפרופיל שלך יימחקו באופן בלתי הפיך משרתי המערכת.</li>
            </ol>
            <p className="text-xs text-slate-500">
              בנוסף, ניתן לשלוח בקשת מחיקה ידנית בכל עת לכתובת האימייל: <span dir="ltr" className="font-mono text-blue-600">itielmahlev@gmail.com</span>, והבקשה תטופל תוך <span className="tabular-nums">48</span> שעות.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-black text-slate-900">6. יצירת קשר ופניות בנושאי פרטיות</h2>
            <p>לכל שאלה, הבהרה או בקשה בנושא פרטיות ואבטחת מידע, ניתן לפנות אל צוות Cal2Save:</p>
            <div className="flex items-center gap-2 pt-1 font-bold text-slate-800 text-xs sm:text-sm">
              <Mail size={16} className="text-blue-600" />
              <span>דוא&quot;ל:</span>
              <a href="mailto:itielmahlev@gmail.com" className="text-blue-600 hover:underline font-mono" dir="ltr">
                itielmahlev@gmail.com
              </a>
            </div>
          </section>

        </div>

        {/* Footer */}
        <div className="text-center text-xs text-slate-400 py-4 tabular-nums">
          © 2026 Cal2Save. כל הזכויות שמורות.
        </div>

      </div>
    </div>
  );
}
