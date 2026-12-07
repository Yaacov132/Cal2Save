'use client';

import React, { useState, useEffect } from 'react';
import { 
  BellRing, 
  CheckCircle2, 
  AlertCircle, 
  ExternalLink, 
  Play, 
  ShieldCheck, 
  ChevronDown, 
  ChevronUp, 
  Smartphone, 
  Globe, 
  HelpCircle,
  Save,
  Check,
  Send,
  Download,
  Bell,
  Sparkles,
  RefreshCw,
  BatteryCharging,
  Cloud
} from 'lucide-react';
import { useAutoTransactions } from '@/hooks/useAutoTransactions';
import { RawNotification } from '@/services/transactionParser';
import { 
  getReminderStatus, 
  setReminderEnabled, 
  sendTestReminder, 
  requestNotificationPermission,
  ReminderStatus
} from '@/services/expenseReminderService';

export default function AutoSyncSettings() {
  const {
    isNative,
    hasPermission,
    batteryExempt,
    autoNotifyCapture,
    captureStats,
    checkPermission,
    requestPermission,
    checkBatteryOptimization,
    requestBatteryOptimizationExemption,
    setAutoNotifyCapture,
    configureWebhook,
    simulateNotification,
    lastCapturedTx,
    toast,
    clearToast
  } = useAutoTransactions({ enableListeners: false });

  const [showGuide, setShowGuide] = useState(false);
  const [showDisclosureModal, setShowDisclosureModal] = useState(false);
  const [showWebhookSection, setShowWebhookSection] = useState(false);

  const handleOpenNotificationSettings = () => {
    const alreadyAccepted = typeof window !== 'undefined' && localStorage.getItem('c2s_notification_disclosure_accepted') === 'true';
    if (alreadyAccepted) {
      requestPermission();
    } else {
      setShowDisclosureModal(true);
    }
  };

  const handleConfirmDisclosure = () => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('c2s_notification_disclosure_accepted', 'true');
    }
    setShowDisclosureModal(false);
    requestPermission();
  };
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookToken, setWebhookToken] = useState('');
  const [isSavedWebhook, setIsSavedWebhook] = useState(false);
  const [selectedSimulation, setSelectedSimulation] = useState<number>(0);

  // 2-day reminder states
  const [reminderStatus, setReminderStatusState] = useState<ReminderStatus>({
    enabled: true,
    permission: 'unsupported',
    isNative: false,
    lastReminderTime: null,
    nextReminderTime: null,
    isDue: false
  });
  const [isTestingReminder, setIsTestingReminder] = useState(false);
  const [reminderTestFeedback, setReminderTestFeedback] = useState<string | null>(null);

  useEffect(() => {
    setReminderStatusState(getReminderStatus());
  }, []);

  const handleToggleReminder = (enabled: boolean) => {
    setReminderEnabled(enabled);
    setReminderStatusState(getReminderStatus());
  };

  const handleRequestPermission = async () => {
    await requestNotificationPermission();
    setReminderStatusState(getReminderStatus());
  };

  const handleTestNotification = async () => {
    setIsTestingReminder(true);
    setReminderTestFeedback(null);
    try {
      const res = await sendTestReminder();
      setReminderTestFeedback(res.message);
      setReminderStatusState(getReminderStatus());
    } catch (e: any) {
      setReminderTestFeedback('אירעה שגיאה בשליחת התראת הבדיקה');
    } finally {
      setIsTestingReminder(false);
      setTimeout(() => setReminderTestFeedback(null), 6000);
    }
  };

  // Load saved webhook settings from storage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedUrl = localStorage.getItem('c2s_android_webhook_url') || '';
      const savedToken = localStorage.getItem('c2s_android_webhook_token') || '';
      setWebhookUrl(savedUrl);
      setWebhookToken(savedToken);
    }
  }, []);

  const handleSaveWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    await configureWebhook(webhookUrl, webhookToken);
    if (typeof window !== 'undefined') {
      localStorage.setItem('c2s_android_webhook_url', webhookUrl);
      localStorage.setItem('c2s_android_webhook_token', webhookToken);
    }
    setIsSavedWebhook(true);
    setTimeout(() => setIsSavedWebhook(false), 3000);
  };

  const simulationSamples: { label: string; notification: RawNotification; note: string }[] = [
    {
      label: 'Google Wallet (עברית קלאסית)',
      notification: {
        packageName: 'com.google.android.apps.walletnfcrel',
        title: 'Google Wallet',
        text: 'שולם ₪45.90 עם Visa ב-ארומה אספרסו בר',
        bigText: 'שולם ₪45.90 עם Visa ב-ארומה אספרסו בר',
        timestamp: Date.now()
      },
      note: 'בודק זיהוי סכום, מטבע ₪, חברת כרטיס ושם בית עסק'
    },
    {
      label: 'Google Wallet (שם עסק בכותרת)',
      notification: {
        packageName: 'com.google.android.apps.walletnfcrel',
        title: 'סופר-פארם קניון עזריאלי',
        text: '₪120.00 עם Mastercard •••• 4092',
        bigText: '₪120.00 עם Mastercard •••• 4092',
        timestamp: Date.now()
      },
      note: 'בודק תבנית אנדרואיד עדכנית שבה שם העסק מגיע בכותרת והסכום בגוף'
    },
    {
      label: 'SMS חברת אשראי (אמור להידחות)',
      notification: {
        packageName: 'com.google.android.apps.messaging',
        title: 'הודעת חיוב',
        text: 'אושרה עסקה בכרטיס 1234 בסך 89.50 ש"ח ב-סופר שופרסל',
        bigText: 'אושרה עסקה בכרטיס 1234 בסך 89.50 ש"ח ב-סופר שופרסל בתאריך היום',
        timestamp: Date.now()
      },
      note: 'הודעות SMS לא נקלטות אוטומטית. הבדיקה מוודאת שההודעה נדחית ולא נוספת כהוצאה'
    },
    {
      label: 'אפליקציית Max / כאל (אמור להידחות)',
      notification: {
        packageName: 'com.max.mobile',
        title: 'עסקה חדשה',
        text: 'בוצעה עסקה ב-WOLT בסכום 64.00 ₪',
        bigText: 'בוצעה עסקה ב-WOLT בסכום 64.00 ₪',
        timestamp: Date.now()
      },
      note: 'התראות מאפליקציות אשראי לא נקלטות אוטומטית. הבדיקה מוודאת שההתראה נדחית'
    }
  ];

  const handleRunSelectedSimulation = () => {
    const sample = simulationSamples[selectedSimulation];
    if (sample) {
      simulateNotification({
        ...sample.notification,
        timestamp: Date.now()
      });
    }
  };

  return (
    <div className="bg-white text-slate-800 rounded-2xl p-4 md:p-5 border border-slate-200 space-y-5 dir-rtl text-right">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="flex items-center gap-3.5">
          <div className="bg-blue-50 text-blue-600 p-3 rounded-2xl shrink-0">
            <Smartphone size={26} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base md:text-lg font-black text-slate-800">
                קליטת הוצאות אוטומטית מהתראות (אנדרואיד)
              </h2>
              <span className="bg-emerald-100 text-emerald-700 text-[10px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider">
                Native
              </span>
            </div>
            <p className="text-xs md:text-sm text-slate-600 mt-0.5">
              חיבור נייטיבי ישיר ל-Google Wallet ו-Samsung Wallet בלבד
            </p>
          </div>
        </div>

        {/* Live Status Badge */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          {hasPermission ? (
            <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-700 px-3.5 py-1.5 rounded-full text-xs font-black">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>הסנכרון הנייטיבי פעיל ומאזין</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 text-amber-700 px-3.5 py-1.5 rounded-full text-xs font-black">
              <AlertCircle size={14} />
              <span>הרשאת התראות אינה מופעלת</span>
            </div>
          )}
        </div>
      </div>

      {/* Real-time Toast Feedback inside Card */}
      {toast && (
        <div 
          className={`p-4 rounded-2xl flex items-center justify-between gap-3 text-xs md:text-sm font-bold shadow-lg animate-in fade-in slide-in-from-top-2 duration-300 ${
            toast.type === 'success' 
              ? 'bg-emerald-600/90 text-white border border-emerald-400' 
              : toast.type === 'duplicate'
              ? 'bg-amber-600/90 text-white border border-amber-400'
              : 'bg-blue-600/90 text-white border border-blue-400'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {toast.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
            <span>{toast.message}</span>
          </div>
          <button 
            onClick={clearToast}
            className="text-xs bg-white/20 hover:bg-white/30 px-2.5 py-1 rounded-lg transition-colors"
          >
            סגור
          </button>
        </div>
      )}

      {/* 1. Android Installation Options: PWA & Native APK */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="p-3 bg-blue-50 text-blue-600 rounded-2xl shrink-0">
            <Smartphone size={26} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-black text-slate-800">גרסת התקנה לאנדרואיד (PWA & APK)</h3>
              <span className="bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] font-black px-2 py-0.5 rounded-full">
                נתמך מלא
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              התקן את האפליקציה באנדרואיד לקבלת אייקון ייעודי במסך הבית, חוויית אפליקציה מלאה ללא שורת כתובות, התראות כל יומיים לבדיקת ההוצאות וסנכרון Google Wallet.
            </p>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 w-full md:w-auto shrink-0">
          <button
            onClick={() => {
              alert('להתקנה באנדרואיד דרך כרום:\n1. לחץ על שלוש הנקודות (⋮) בפינה העליונה בדפדפן.\n2. בחר "התקנת אפליקציה" (או "הוסף למסך הבית").\n3. האפליקציה תותקן כאפליקציית אנדרואיד מלאה במסך הבית שלך!');
            }}
            className="min-h-[42px] flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-black text-xs sm:text-sm py-2.5 px-4 rounded-xl shadow-lg transition-all active:scale-[0.98] c2s-btn-tap cursor-pointer"
          >
            <Smartphone size={16} />
            <span>התקנה מהירה מהדפדפן (PWA)</span>
          </button>
        </div>
      </div>

      {/* 2. Recurring 2-Day Expense Reminder Card */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl shrink-0">
              <Bell size={20} />
            </div>
            <div>
              <h4 className="text-sm font-black text-slate-800 flex items-center gap-2">
                <span>התראות לבדיקת הוצאות כל יומיים</span>
                {reminderStatus.enabled && reminderStatus.permission === 'granted' && (
                  <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full font-bold">
                    מופעל במכשיר
                  </span>
                )}
              </h4>
              <p className="text-xs text-slate-600 mt-0.5">
                שליחת תזכורת באנדרואיד כל <span className="tabular-nums">48</span> שעות כדי לבדוק את התנועות האחרונות, לסווג קטגוריות ולוודא שהתקציב מעודכן.
              </p>
            </div>
          </div>

          <label className="relative inline-flex items-center cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={reminderStatus.enabled}
              onChange={(e) => handleToggleReminder(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
          </label>
        </div>

        <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex items-center gap-2 text-slate-600">
            <span>סטטוס הרשאת התראות:</span>
            <span className={`font-bold ${reminderStatus.permission === 'granted' ? 'text-emerald-600' : 'text-amber-600'}`}>
              {reminderStatus.permission === 'granted' 
                ? 'מורשה במכשיר ✅' 
                : reminderStatus.permission === 'denied' 
                ? 'חסום בהגדרות המכשיר ❌' 
                : 'טרם אושר 🔔'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {reminderStatus.permission !== 'granted' && (
              <button
                type="button"
                onClick={handleRequestPermission}
                className="min-h-[36px] px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
              >
                אפשר התראות
              </button>
            )}
            <button
              type="button"
              onClick={handleTestNotification}
              disabled={isTestingReminder}
              className="min-h-[36px] px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs transition-colors flex items-center gap-1.5 disabled:opacity-50 cursor-pointer c2s-btn-tap active:scale-[0.98]"
            >
              <Send size={13} />
              <span>{isTestingReminder ? 'שולח...' : 'שלח התראת בדיקה כעת'}</span>
            </button>
          </div>
        </div>

        {reminderTestFeedback && (
          <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-800 font-medium animate-in fade-in">
            {reminderTestFeedback}
          </div>
        )}
      </div>

      {/* Auto-Capture Status, Battery Exemption & Instant Confirmation Card */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl shrink-0">
              <Cloud size={20} />
            </div>
            <div>
              <h4 className="text-sm font-black text-slate-800 flex items-center gap-2 flex-wrap">
                <span>סנכרון אוטומטי לענן ברקע (Zero-Config)</span>
                {(captureStats?.hasSyncToken || !isNative) && (
                  <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full font-bold">
                    {isNative ? 'מסונכרן אוטומטית לחשבונך' : 'זמין ב-APK'}
                  </span>
                )}
              </h4>
              <p className="text-xs text-slate-600 mt-0.5">
                כל תשלום ב-Google Wallet נשלח אוטומטית לחשבונך גם כשהאפליקציה סגורה לחלוטין — ללא צורך בהגדרות ידניות.
              </p>
            </div>
          </div>

          <label className="relative inline-flex items-center gap-2 cursor-pointer shrink-0">
            <span className="text-[11px] font-bold text-slate-600">חיווי בקליטה</span>
            <input
              type="checkbox"
              checked={autoNotifyCapture}
              onChange={(e) => setAutoNotifyCapture(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600 relative"></div>
          </label>
        </div>

        <div className="pt-2.5 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex items-center gap-2 text-slate-600">
            <BatteryCharging size={16} className={batteryExempt ? 'text-emerald-600' : 'text-amber-600'} />
            <span>שרידות ברקע (חיסכון סוללה):</span>
            <span className={`font-bold ${batteryExempt ? 'text-emerald-600' : 'text-amber-600'}`}>
              {!isNative
                ? 'רלוונטי לאנדרואיד'
                : batteryExempt
                ? 'ללא הגבלה (פעיל 24/7) ✅'
                : 'מוגבל ע״י המערכת ⚠️'}
            </span>
          </div>

          {isNative && (
            <div className="flex items-center gap-2">
              {!batteryExempt && (
                <button
                  type="button"
                  onClick={requestBatteryOptimizationExemption}
                  className="min-h-[36px] px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-xl font-bold text-xs transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
                >
                  אפשר פעילות רציפה ברקע
                </button>
              )}
              <button
                type="button"
                onClick={checkBatteryOptimization}
                className="min-h-[36px] px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
              >
                בדוק שוב
              </button>
            </div>
          )}
        </div>

        <p className="text-[11px] text-slate-500 leading-relaxed bg-white border border-slate-200 rounded-xl px-3 py-2">
          <strong className="text-emerald-700">צריכת סוללה זניחה (כמעט 0%):</strong> האפליקציה אינה סורקת ברקע — היא ישנה לחלוטין ומתעוררת לשבריר שנייה רק ברגע שמגיעה התראת תשלום. ההחרגה נועדה רק למנוע מהמערכת לנתק את ההאזנה כשהמסך כבוי.
        </p>

        {captureStats && captureStats.lastCapturedMerchant && (
          <div className="p-2.5 bg-white border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
            <span>
              אחרונה שנקלטה במכשיר: <strong className="text-slate-800">{captureStats.lastCapturedMerchant}</strong> (<span dir="ltr" className="tabular-nums">₪{captureStats.lastCapturedAmount}</span>)
            </span>
            <span className="text-slate-500 tabular-nums">
              ממתינות בתור: {captureStats.pendingCount}
            </span>
          </div>
        )}
      </div>

      {/* Main Action Block */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Permission Setup Card */}
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-3.5 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-slate-800 font-bold text-sm">
              <ShieldCheck size={18} className="text-emerald-600" />
              <span>הרשאת שירות האזנה להתראות (Notification Listener)</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              כדי שהאפליקציה תוכל לזהות תשלומים בזמן אמת, אנדרואיד דורשת הפעלה חד-פעמית של גישה להתראות בהגדרות המכשיר.
            </p>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
            <button
              onClick={handleOpenNotificationSettings}
              className="flex-1 min-h-[44px] flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-black text-xs md:text-sm py-3 px-4 rounded-xl shadow-md transition-all active:scale-[0.98] c2s-btn-tap cursor-pointer"
            >
              <ExternalLink size={16} />
              <span>פתח הגדרות התראות באנדרואיד</span>
            </button>
            <button
              onClick={checkPermission}
              className="min-h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs py-3 px-3.5 rounded-xl transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
              title="רענן סטטוס הרשאה"
            >
              רענן
            </button>
          </div>
        </div>

        {/* Simulation / Dev Testing Card */}
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-slate-800 font-bold text-sm">
                <Play size={18} className="text-blue-600" />
                <span>סימולציה ובדיקת מנוע הפענוח (Web / Dev)</span>
              </div>
              {!isNative && (
                <span className="text-[11px] bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-md font-bold">
                  מצב דפדפן / סימולטור
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              הזרק התראת דמה כדי לבדוק שה-Regex, חילוץ הסכום, בית העסק והזנת העסקה עובדים מקצה לקצה.
            </p>
          </div>

          <div className="space-y-2.5">
            <select
              value={selectedSimulation}
              onChange={(e) => setSelectedSimulation(Number(e.target.value))}
              className="w-full min-h-[42px] bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-700 font-medium focus:outline-none focus:border-blue-500 cursor-pointer"
            >
              {simulationSamples.map((sample, idx) => (
                <option key={idx} value={idx}>
                  {sample.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 italic">
              💡 {simulationSamples[selectedSimulation]?.note}
            </p>

            <button
              onClick={handleRunSelectedSimulation}
              className="w-full min-h-[42px] flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-black text-xs md:text-sm py-2.5 px-4 rounded-xl shadow-md transition-all active:scale-[0.98] c2s-btn-tap cursor-pointer"
            >
              <Play size={15} />
              <span>הזרק התראת דמה כעת</span>
            </button>
          </div>
        </div>
      </div>

      {/* Android 13+ Restricted Settings Warning / Help Accordion */}
      <div className="bg-amber-50 border border-amber-200 rounded-2xl overflow-hidden transition-all">
        <button
          onClick={() => setShowGuide(!showGuide)}
          className="w-full p-4 flex items-center justify-between text-amber-700 hover:bg-amber-100 transition-colors text-xs md:text-sm font-bold cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <HelpCircle size={18} />
            <span>המתג באנדרואיד אפור? פתרון להגבלת אבטחה (Restricted Settings) באנדרואיד 13 ומעלה</span>
          </div>
          {showGuide ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </button>

        {showGuide && (
          <div className="p-4 pt-1 border-t border-amber-200 text-xs text-slate-600 space-y-2.5 font-medium leading-relaxed">
            <p className="text-amber-800 font-bold">
              כאשר מתקינים אפליקציה ישירות (Sideloading דרך APK), אנדרואיד חוסמת כברירת מחדל שירותי האזנה להתראות ומציגה את המתג בצבע אפור.
            </p>
            <ol className="list-decimal list-inside space-y-1.5 text-slate-600">
              <li>היכנסו ל-<strong>הגדרות המכשיר (Settings)</strong> {'->'} <strong>יישומים / אפליקציות (Apps)</strong>.</li>
              <li>חפשו ובחרו ב-<strong>Cal2Save</strong> ברשימת האפליקציות.</li>
              <li>לחצו על <strong>שלוש הנקודות בפינה העליונה (⋮)</strong>.</li>
              <li>בחרו ב-<strong>אפשר הגדרות מוגבלות (Allow restricted settings)</strong> ואשרו באמצעות טביעת אצבע/קוד.</li>
              <li>חזרו לכאן ולחצו שוב על <em>"פתח הגדרות התראות באנדרואיד"</em> — המתג של Cal2Save יהיה זמין להפעלה חלקה!</li>
            </ol>
          </div>
        )}
      </div>

      {/* Direct Cloud Webhook Accordion (for Background when App is Closed) */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl overflow-hidden transition-all">
        <button
          onClick={() => setShowWebhookSection(!showWebhookSection)}
          className="w-full p-4 flex items-center justify-between text-slate-600 hover:bg-slate-100 transition-colors text-xs md:text-sm font-bold cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <Globe size={18} className="text-blue-600" />
            <span>הגדרת Webhook ענן לקליטה שקטה ברקע (כשהאפליקציה סגורה)</span>
          </div>
          {showWebhookSection ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </button>

        {showWebhookSection && (
          <form onSubmit={handleSaveWebhook} className="p-4 pt-1 border-t border-slate-200 space-y-3.5">
            <p className="text-xs text-slate-600 leading-relaxed">
              כשהאפליקציה סגורה, השירות הנייטיבי שומר את העסקאות בתור פנימי ופורק אותן ברגע הפתיחה הבאה. 
              במידה ותרצה שההוצאה תירשם מיידית ישירות לשרת/Firebase/Google Sheets גם כשהמסך כבוי, הזן כתובת Webhook:
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">
                  כתובת URL ל-Webhook (HTTP POST)
                </label>
                <input
                  type="url"
                  placeholder="https://your-domain.com/api/transaction-webhook"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  dir="ltr"
                  className="w-full min-h-[42px] bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-700 focus:outline-none focus:border-blue-500 font-mono text-left dir-ltr"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">
                  טוקן אימות (Bearer Token - אופציונלי)
                </label>
                <input
                  type="text"
                  placeholder="Bearer your-secret-token"
                  value={webhookToken}
                  onChange={(e) => setWebhookToken(e.target.value)}
                  dir="ltr"
                  className="w-full min-h-[42px] bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-700 focus:outline-none focus:border-blue-500 font-mono text-left dir-ltr"
                />
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                className="min-h-[38px] flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs py-2 px-4 rounded-xl transition-all cursor-pointer c2s-btn-tap active:scale-[0.98]"
              >
                {isSavedWebhook ? <Check size={14} /> : <Save size={14} />}
                <span>{isSavedWebhook ? 'ההגדרות נשמרו!' : 'שמור הגדרות Webhook'}</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Last Captured Transaction Info */}
      {lastCapturedTx && (
        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-emerald-600 font-bold">עסקה אחרונה שנקלטה:</span>
            <span dir="ltr" className="font-bold text-slate-800 tabular-nums">₪{lastCapturedTx.amount.toFixed(2)}</span>
            <span className="text-slate-500">ב-{lastCapturedTx.merchant}</span>
          </div>
          <span className="text-[11px] text-slate-500 font-mono tabular-nums">
            מקור: {lastCapturedTx.source} | <span dir="ltr">{new Date(lastCapturedTx.timestamp).toLocaleTimeString('he-IL')}</span>
          </span>
        </div>
      )}

      {/* Google Play Prominent Disclosure Modal for Notification Listener */}
      {showDisclosureModal && (
        <div role="dialog" aria-modal="true" data-modal="true" className="c2s-modal-overlay fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200" dir="rtl">
          <div className="c2s-modal-card bg-white border border-slate-200 rounded-3xl p-5 md:p-6 max-w-lg w-full max-h-[92dvh] overflow-y-auto text-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 border-b border-slate-200 pb-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
                <ShieldCheck size={22} />
              </div>
              <div>
                <h3 className="font-black text-sm md:text-base text-slate-800">
                  גילוי נאות והרשאת התראות פיננסיות
                </h3>
                <p className="text-[11px] text-slate-500 font-medium">
                  בהתאם למדיניות השקיפות והפרטיות של Google Play
                </p>
              </div>
            </div>

            <div className="space-y-3 text-xs leading-relaxed text-slate-600">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                <p className="font-bold text-slate-800 text-[13px] flex items-center gap-1.5">
                  <BellRing size={15} className="text-teal-600" />
                  איזה מידע נקרא על ידי האפליקציה?
                </p>
                <p className="text-[12px] text-slate-600">
                  Cal2Save מבקשת גישה לשירות ההתראות (<span className="font-mono text-emerald-700 text-[11px]">Notification Listener</span>) אך ורק לצורך זיהוי התראות תשלום המגיעות מ-Google Wallet ומ-Samsung Wallet. התראות מאפליקציות אחרות, כולל הודעות SMS, אינן נקראות. המידע הנקרא כולל את <strong className="text-slate-800">סכום העסקה</strong>, <strong className="text-slate-800">שם בית העסק</strong> ו<strong className="text-slate-800">מועד החיוב</strong>.
                </p>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                <p className="font-bold text-slate-800 text-[13px] flex items-center gap-1.5">
                  <ShieldCheck size={15} className="text-emerald-600" />
                  התחייבות לפרטיות (On-Device Zero Leak)
                </p>
                <ul className="list-disc list-inside space-y-1 text-[11px] text-slate-600 pr-1">
                  <li><strong className="text-emerald-700">עיבוד מקומי בלבד:</strong> פענוח ההתראות מתבצע ישירות על גבי המכשיר שלך ולעולם אינו נשלח לשרת חיצוני.</li>
                  <li><strong className="text-emerald-700">בידוד מוחלט:</strong> האפליקציה מסננת ומתעלמת לחלוטין מכל הודעה אישית, צ׳אט (וואטסאפ/טלגרם) או מיילים.</li>
                  <li><strong className="text-emerald-700">ללא פרסום או מסחר במידע:</strong> המידע שלך אינו משותף עם צדדים שלישיים ואינו משמש לשום צורך שאינו ניהול תקציבך.</li>
                </ul>
              </div>

              <div className="text-[11px] text-slate-500">
                למידע מפורט נוסף, באפשרותך לעיין ב-
                <a 
                  href="/privacy" 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  className="text-teal-600 hover:text-teal-700 underline font-bold mx-1"
                >
                  מדיניות הפרטיות המלאה של Cal2Save
                </a>.
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={handleConfirmDisclosure}
                className="flex-1 min-h-[44px] py-3 px-4 bg-blue-600 hover:bg-blue-700 active:scale-[0.98] c2s-btn-tap text-white font-black text-xs md:text-sm rounded-xl shadow-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 size={16} />
                <span>הבנתי ומסכים, המשך להגדרות</span>
              </button>
              <button
                type="button"
                onClick={() => setShowDisclosureModal(false)}
                className="min-h-[44px] py-3 px-4 bg-slate-100 hover:bg-slate-200 active:scale-[0.98] c2s-btn-tap text-slate-600 font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center justify-center"
              >
                ביטול / לא כעת
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
