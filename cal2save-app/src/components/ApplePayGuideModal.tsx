'use client';

import React, { useState } from 'react';
import { 
  X, 
  ArrowLeft, 
  ArrowRight, 
  Copy, 
  Check, 
  ExternalLink, 
  Download, 
  Smartphone, 
  CreditCard, 
  Sparkles, 
  CheckCircle2, 
  Play, 
  Loader2, 
  AlertCircle 
} from 'lucide-react';

interface ApplePayGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  syncToken: string;
}

type GuideStep = 'welcome' | 1 | 2 | 3 | 4 | 'complete';

export default function ApplePayGuideModal({
  isOpen,
  onClose,
  syncToken
}: ApplePayGuideModalProps) {
  const [currentStep, setCurrentStep] = useState<GuideStep>('welcome');
  const [copiedToken, setCopiedToken] = useState(false);
  const [testStatus, setTestStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [testMessage, setTestMessage] = useState('');

  if (!isOpen) return null;

  const handleCopyToken = () => {
    if (!syncToken) return;
    navigator.clipboard.writeText(syncToken);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 2500);
  };

  const handleRunTest = async () => {
    if (!syncToken) {
      setTestStatus('error');
      setTestMessage('לא נמצא מפתח סנכרון תקין');
      return;
    }

    setTestStatus('loading');
    setTestMessage('שולח עסקת בדיקה לשרת...');

    try {
      const testEventId = 'test-guide-' + Date.now();
      const apiKey = 'AIzaSyCawJYZn6tG-rZ_cZg5w-MuP79OnoGqxIw';
      const url = `https://firestore.googleapis.com/v1/projects/cal2save/databases/(default)/documents/apple_pay_inbox?documentId=${testEventId}&key=${apiKey}`;

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            token: { stringValue: syncToken },
            amount: { doubleValue: 12.5 },
            currency: { stringValue: 'ILS' },
            merchant: { stringValue: 'בדיקת חיבור Apple Pay' },
            cardName: { stringValue: 'כרטיס בדיקה' },
            date: { stringValue: new Date().toISOString() },
            eventId: { stringValue: testEventId },
            createdAt: { stringValue: new Date().toISOString() }
          }
        })
      });

      if (res.ok) {
        setTestStatus('success');
        setTestMessage('בדיקת התקשורת לשרת הצליחה! העסקה נקלטה ותופיע מיד בעסקאות האחרונות.');
      } else {
        const errorData = await res.json().catch(() => ({}));
        setTestStatus('error');
        setTestMessage(`השרת דחה את הבקשה (${res.status}): ${errorData?.error?.message || 'שגיאת הרשאה'}`);
      }
    } catch (err: any) {
      setTestStatus('error');
      setTestMessage(`שגיאת תקשורת: ${err?.message || 'אנא בדוק את החיבור לרשת'}`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      data-modal="true"
    >
      <div 
        className="bg-slate-900 border border-slate-800 text-slate-100 rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[92vh]"
        dir="rtl"
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800/80 flex items-center justify-between bg-slate-900/60">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-white/10 flex items-center justify-center text-white shrink-0">
              <svg className="w-4 h-4 text-white" viewBox="0 0 384 512" fill="currentColor">
                <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z"/>
              </svg>
            </div>
            <div>
              <h3 className="font-black text-sm sm:text-base text-white">חיבור אוטומטי ל־Apple Pay</h3>
              <p className="text-[11px] text-slate-400">קליטת הוצאות ברקע ללא צורך בפתיחת האפליקציה</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            aria-label="סגור"
            className="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors c2s-btn-tap active:scale-[0.98]"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 text-sm leading-relaxed flex-1">
          {/* Welcome Screen */}
          {currentStep === 'welcome' && (
            <div className="space-y-6 text-center py-4">
              <div className="w-16 h-16 rounded-3xl bg-blue-600/20 text-blue-400 flex items-center justify-center mx-auto border border-blue-500/30 shadow-inner">
                <Sparkles size={32} />
              </div>

              <div className="space-y-2">
                <h4 className="text-lg sm:text-xl font-black text-white">
                  חיבור קל ומהיר ב־4 שלבים
                </h4>
                <p className="text-slate-300 text-sm max-w-sm mx-auto leading-relaxed">
                  מחברים פעם אחת, והוצאות Apple Pay נכנסות אוטומטית. אפשר לערוך את הקטגוריה בכל זמן.
                </p>
              </div>

              <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-4 text-right space-y-2.5 text-xs text-slate-300">
                <div className="flex items-center gap-2 text-emerald-400 font-bold">
                  <CheckCircle2 size={16} />
                  <span>שמירה אוטונומית מיידית ברקע</span>
                </div>
                <div className="flex items-center gap-2 text-emerald-400 font-bold">
                  <CheckCircle2 size={16} />
                  <span>התראה בסיום הקליטה עם קישור מהיר לעריכה</span>
                </div>
                <div className="flex items-center gap-2 text-emerald-400 font-bold">
                  <CheckCircle2 size={16} />
                  <span>מיפוי חכם של בתי עסק לקטגוריות המדויקות שלך</span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  onClick={() => setCurrentStep(1)}
                  className="flex-1 min-h-[46px] bg-blue-600 hover:bg-blue-500 text-white font-bold py-3 px-4 rounded-xl shadow-lg transition-all active:scale-[0.98] c2s-btn-tap"
                >
                  מתחילים
                </button>
                <button
                  onClick={onClose}
                  className="flex-1 min-h-[46px] bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold py-3 px-4 rounded-xl transition-all active:scale-[0.98] c2s-btn-tap"
                >
                  אחר כך
                </button>
              </div>
            </div>
          )}

          {/* Step 1 */}
          {currentStep === 1 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-black flex items-center justify-center tabular-nums">1</span>
                <h4 className="font-bold text-white text-base">מוסיפים את הקיצור</h4>
              </div>

              <p className="text-slate-300 text-xs sm:text-sm">
                לחצו על הקישור ואשרו את הוספת הקיצור המוכן של Cal2Save לאייפון שלכם.
              </p>

              {/* Personal Sync Token */}
              <div className="bg-slate-800/80 border border-blue-500/30 rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-blue-300">מפתח הסנכרון האישי שלך:</span>
                  <button
                    onClick={handleCopyToken}
                    className="min-h-[32px] flex items-center gap-1.5 text-xs bg-blue-600 hover:bg-blue-500 text-white px-2.5 py-1 rounded-lg transition-colors font-bold c2s-btn-tap active:scale-[0.98]"
                  >
                    {copiedToken ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copiedToken ? 'הועתק!' : 'העתק מפתח'}</span>
                  </button>
                </div>
                <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 font-mono text-[11px] text-slate-300 break-all select-all text-left dir-ltr" dir="ltr">
                  {syncToken || 'טוען מפתח...'}
                </div>
                <p className="text-[11px] text-slate-400">
                  💡 בעת התקנת הקיצור באייפון, תתבקש להדביק את המפתח הזה (Import Question).
                </p>
              </div>

              {/* Buttons for shortcut download */}
              <div className="space-y-2 pt-1">
                <a
                  href="https://www.icloud.com/shortcuts/4b4c272cdeff40cc9f5a295ba1231f93"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 text-white font-bold py-3 px-4 rounded-xl shadow-md transition-all active:scale-[0.98] c2s-btn-tap text-xs sm:text-sm"
                >
                  <ExternalLink size={16} />
                  <span>התקנת הקיצור המוכן (קישור iCloud)</span>
                </a>

                <a
                  href="/Cal2Save.shortcut"
                  download="Cal2Save.shortcut"
                  className="w-full min-h-[42px] flex items-center justify-center gap-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold py-2.5 px-4 rounded-xl transition-all active:scale-[0.98] c2s-btn-tap text-xs"
                >
                  <Download size={15} />
                  <span>הורדת קובץ ישיר (Cal2Save.shortcut)</span>
                </a>
              </div>
            </div>
          )}

          {/* Step 2 */}
          {currentStep === 2 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-black flex items-center justify-center tabular-nums">2</span>
                <h4 className="font-bold text-white text-base">פותחים אוטומציית ארנק</h4>
              </div>

              <p className="text-slate-300 text-xs sm:text-sm">
                היכנסו באייפון לאפליקציית קיצורי דרך וצרו אוטומציה חדשה:
              </p>

              <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-4 space-y-3">
                <div className="flex items-center gap-3 text-slate-200 text-xs">
                  <div className="w-8 h-8 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0 font-bold tabular-nums">1</div>
                  <span>פתחו את אפליקציית <strong>קיצורי דרך (Shortcuts)</strong></span>
                </div>
                <div className="flex items-center gap-3 text-slate-200 text-xs">
                  <div className="w-8 h-8 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0 font-bold tabular-nums">2</div>
                  <span>עברו ללשונית <strong>״פעולות אוטומטיות״ (Automation)</strong> בתחתית המסך</span>
                </div>
                <div className="flex items-center gap-3 text-slate-200 text-xs">
                  <div className="w-8 h-8 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0 font-bold tabular-nums">3</div>
                  <span>לחצו על כפתור ה־<strong>＋</strong> בפינה העליונה</span>
                </div>
                <div className="flex items-center gap-3 text-slate-200 text-xs">
                  <div className="w-8 h-8 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0 font-bold tabular-nums">4</div>
                  <span>גללו מטה ובחרו באפשרות <strong>״עסקה״ (Transaction)</strong> תחת <strong>ארנק (Wallet)</strong></span>
                </div>
              </div>
            </div>
          )}

          {/* Step 3 */}
          {currentStep === 3 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-black flex items-center justify-center tabular-nums">3</span>
                <h4 className="font-bold text-white text-base">בוחרים כרטיסים</h4>
              </div>

              <p className="text-slate-300 text-xs sm:text-sm">
                בחרו את הכרטיסים למעקב, השאירו את כל קטגוריות הרכישה מסומנות וללא סינון בתי עסק. בחרו ״הפעלה מיידית״ במקום המתאים בגרסת המכשיר והמשיכו.
              </p>

              <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-4 space-y-3 text-xs text-slate-200">
                <div className="flex items-start gap-2.5">
                  <CreditCard size={18} className="text-blue-400 shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-white block">בחירת כרטיסים:</strong>
                    בחרו את הכרטיס הראשי או כל הכרטיסים שתרצו לנטר. השאירו את קטגוריות הרכישה ללא שינוי (הכל מסומן).
                  </div>
                </div>

                <div className="flex items-start gap-2.5 border-t border-slate-700/60 pt-3">
                  <Smartphone size={18} className="text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-white block">הפעלה מיידית (Run Immediately):</strong>
                    סמנו <strong>״הפעלה מיידית״</strong> וכבו את המתג ״שלח הודעה בעת הפעלה״. זה מבטיח שהאוטומציה תרוץ ברקע ללא צורך באישור ידני בכל רכישה.
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Step 4 */}
          {currentStep === 4 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-black flex items-center justify-center tabular-nums">4</span>
                <h4 className="font-bold text-white text-base">מחברים לקיצור המוכן</h4>
              </div>

              <p className="text-slate-300 text-xs sm:text-sm">
                בחרו בקיצור Cal2Save שהוספתם ושמרו באמצעות ״סיום״.
              </p>

              <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-4 space-y-3 text-xs text-slate-300">
                <p>
                  1. לחצו על <strong>״הפעל קיצור״ (Run Shortcut)</strong>.
                </p>
                <p>
                  2. בחרו מתוך הרשימה בקיצור <strong>Cal2Save</strong>.
                </p>
                <p className="text-amber-300/90 bg-amber-500/10 p-2.5 rounded-xl border border-amber-500/20">
                  ℹ️ <strong>חשוב:</strong> אין צורך להגדיר ידנית שדות, סכומים או תאריכים בתוך הקיצור. הקיצור מחלץ הכל ישירות מאירוע העסקה של Wallet. אם נדרשת בחירת קלט במכשירך, ודא שנבחר ״קלט קיצור דרך״ (Shortcut Input).
                </p>
                <p>
                  3. לחצו על <strong>״סיום״ (Done)</strong> לשמירת האוטומציה.
                </p>
              </div>
            </div>
          )}

          {/* Complete Screen */}
          {currentStep === 'complete' && (
            <div className="space-y-5 text-center py-2">
              <div className="w-14 h-14 rounded-3xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/30">
                <CheckCircle2 size={32} />
              </div>

              <div className="space-y-2">
                <h4 className="text-lg font-black text-white">ההגדרה הושלמה!</h4>
                <p className="text-slate-300 text-xs sm:text-sm max-w-sm mx-auto leading-relaxed">
                  אחרי תשלום Apple Pay הבא בכרטיס שבחרתם, בדקו שההוצאה מופיעה בעסקאות האחרונות. לחצו על העיפרון כדי לערוך.
                </p>
              </div>

              {/* Server Verification Test */}
              <div className="bg-slate-800/70 border border-slate-700 rounded-2xl p-4 text-right space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">בדיקת תקשורת עם השרת:</span>
                  <span className="text-[10px] text-slate-400">אופציונלי</span>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  השלמת ההדרכה אינה אימות שרת. באפשרותך לשלוח כעת עסקת דמה לשרת כדי לוודא שמפתח הסנכרון תקין והקליטה פועלת בזמן אמת.
                </p>

                {testStatus === 'idle' && (
                  <button
                    onClick={handleRunTest}
                    className="w-full min-h-[42px] flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2.5 px-4 rounded-xl transition-all text-xs shadow-md c2s-btn-tap active:scale-[0.98]"
                  >
                    <Play size={14} />
                    <span>בדוק תקשורת עם השרת כעת</span>
                  </button>
                )}

                {testStatus === 'loading' && (
                  <div className="flex items-center justify-center gap-2 bg-slate-900 text-slate-300 py-2.5 px-4 rounded-xl text-xs border border-slate-800">
                    <Loader2 size={15} className="animate-spin text-blue-400" />
                    <span>{testMessage}</span>
                  </div>
                )}

                {testStatus === 'success' && (
                  <div className="flex items-start gap-2 bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 p-3 rounded-xl text-xs">
                    <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
                    <span>{testMessage}</span>
                  </div>
                )}

                {testStatus === 'error' && (
                  <div className="space-y-2">
                    <div className="flex items-start gap-2 bg-rose-500/15 border border-rose-500/30 text-rose-300 p-3 rounded-xl text-xs">
                      <AlertCircle size={16} className="shrink-0 mt-0.5" />
                      <span>{testMessage}</span>
                    </div>
                    <button
                      onClick={handleRunTest}
                      className="w-full min-h-[38px] flex items-center justify-center gap-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold py-2 px-3 rounded-xl transition-all text-xs c2s-btn-tap active:scale-[0.98]"
                    >
                      <span>נסה שוב</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer Navigation */}
        {currentStep !== 'welcome' && (
          <div className="p-4 border-t border-slate-800 bg-slate-900/80 flex items-center justify-between gap-3">
            {currentStep === 'complete' ? (
              <button
                onClick={onClose}
                className="w-full min-h-[46px] bg-blue-600 hover:bg-blue-500 text-white font-bold py-3 px-4 rounded-xl shadow-lg transition-all active:scale-[0.98] c2s-btn-tap text-xs sm:text-sm"
              >
                סיום וסגירה
              </button>
            ) : (
              <>
                <button
                  onClick={() => {
                    if (currentStep === 1) setCurrentStep('welcome');
                    else if (typeof currentStep === 'number') setCurrentStep((currentStep - 1) as GuideStep);
                  }}
                  className="min-h-[40px] flex items-center gap-1.5 text-xs font-bold text-slate-400 hover:text-white px-3 py-2 rounded-xl hover:bg-slate-800 transition-colors c2s-btn-tap active:scale-[0.98]"
                >
                  <ArrowRight size={14} />
                  <span>הקודם</span>
                </button>

                {/* Step indicator */}
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4].map(s => (
                    <div
                      key={s}
                      className={`h-1.5 rounded-full transition-all ${
                        currentStep === s 
                          ? 'w-6 bg-blue-500' 
                          : typeof currentStep === 'number' && s < currentStep 
                            ? 'w-2 bg-emerald-500' 
                            : 'w-2 bg-slate-700'
                      }`}
                    />
                  ))}
                </div>

                <button
                  onClick={() => {
                    if (currentStep === 4) setCurrentStep('complete');
                    else if (typeof currentStep === 'number') setCurrentStep((currentStep + 1) as GuideStep);
                  }}
                  className="min-h-[40px] flex items-center gap-1.5 text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-xl transition-all shadow-md active:scale-[0.98] c2s-btn-tap"
                >
                  <span>{currentStep === 4 ? 'השלמת הגדרה' : 'הבא'}</span>
                  <ArrowLeft size={14} />
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
