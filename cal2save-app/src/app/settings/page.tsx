'use client';


import React from 'react';
import Link from 'next/link';
import { Menu, Settings, User, Bell, Lock, Database, CreditCard, Plus, Trash2, Copy, RefreshCw, Play, ChevronDown, Sparkles, ShieldCheck, ExternalLink, FileSpreadsheet, UserCheck, Moon } from 'lucide-react';
import { useSidebar } from '@/context/SidebarContext';
import { useApp } from '@/context/TransactionContext';
import { useSubscription } from '@/context/SubscriptionContext';
import Logo from '@/components/Logo';
import UnifiedHeader from '@/components/UnifiedHeader';
import ThemeToggleButton from '@/components/ThemeToggleButton';
import AutoSyncSettings from '@/components/AutoSyncSettings';
import UserProfileModal from '@/components/UserProfileModal';
import ApplePayGuideModal from '@/components/ApplePayGuideModal';
import GoogleSheetsSyncModal from '@/components/GoogleSheetsSyncModal';
import AdvisorExcelModal from '@/components/AdvisorExcelModal';
import { getGSheetSettings } from '@/services/googleSheetsSyncService';
import { getActiveAdvisorCode, findAdvisorByCode } from '@/services/advisorExcelService';

export default function SettingsPage() {
  const { toggle } = useSidebar();

  const { 
    paymentCards, 
    addPaymentCard, 
    deletePaymentCard, 
    syncToken, 
    regenerateSyncToken 
  } = useApp();

  const { subscription, isTrial, trialDaysLeft } = useSubscription();

  const [isProfileModalOpen, setIsProfileModalOpen] = React.useState(false);
  const [isGuideModalOpen, setIsGuideModalOpen] = React.useState(false);
  const [isGSheetModalOpen, setIsGSheetModalOpen] = React.useState(false);
  const [gSheetConnected, setGSheetConnected] = React.useState(false);
  const [isAdvisorModalOpen, setIsAdvisorModalOpen] = React.useState(false);
  const [currentAdvisorLabel, setCurrentAdvisorLabel] = React.useState('ברירת מחדל');

  React.useEffect(() => {
    setGSheetConnected(getGSheetSettings().isConnected);
    const code = getActiveAdvisorCode();
    const adv = findAdvisorByCode(code);
    setCurrentAdvisorLabel(adv?.name || 'ברירת מחדל');
  }, [isAdvisorModalOpen]);
  const [showApplePay, setShowApplePay] = React.useState(false);
  const [showGooglePay, setShowGooglePay] = React.useState(false);
  const [showCardMapping, setShowCardMapping] = React.useState(false);
  const [copiedToken, setCopiedToken] = React.useState(false);
  const [copiedUrl, setCopiedUrl] = React.useState(false);

  const [newCardName, setNewCardName] = React.useState('');
  const [newCardLast4, setNewCardLast4] = React.useState('');
  const [newCardWalletLabel, setNewCardWalletLabel] = React.useState('');
  const [isAddingCard, setIsAddingCard] = React.useState(false);

  const handleAddCardSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCardName || !newCardLast4) return;
    addPaymentCard({
      name: newCardName.trim(),
      last4: newCardLast4.trim(),
      walletLabel: newCardWalletLabel.trim() || undefined
    });
    setNewCardName('');
    setNewCardLast4('');
    setNewCardWalletLabel('');
    setIsAddingCard(false);
  };

  const handleRunSimulation = () => {
    const dummyEventId = 'sim-' + Date.now();
    const simUrl = `/?token=${syncToken}&amount=49.90&merchant=${encodeURIComponent('סופר-פארם')}&card=Mastercard&card_last4=4092&event_id=${dummyEventId}`;
    window.location.href = simUrl;
  };

  return (
    <div className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-4 md:space-y-6 pb-24 md:pb-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <UnifiedHeader
        title="הגדרות מתקדמות"
        subtitle="נהל את החשבון, ההתראות והסנכרון שלך"
        icon={<Settings className="text-blue-600 shrink-0" size={20} />}
        showProfilePill={true}
      />

      <div className="max-w-2xl mx-auto space-y-4">
      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden divide-y divide-slate-100">
        {/* Display & Dark Mode Row */}
        <div className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 select-none">
          <div className="flex items-center gap-3">
            <div className="bg-indigo-50 p-2 sm:p-2.5 rounded-xl shrink-0">
              <Moon size={18} className="text-indigo-600" />
            </div>
            <div>
              <h3 className="font-bold text-slate-800 text-xs sm:text-sm">תצוגה וערכת נושא (Dark Mode)</h3>
              <p className="text-[11px] text-slate-500">מעבר בין מצב בהיר, מצב חשוך או התאמה אוטומטית למערכת</p>
            </div>
          </div>
          <ThemeToggleButton variant="segmented" className="w-full sm:w-auto sm:min-w-[230px]" />
        </div>

        {/* Personal Profile Row */}
        <div 
          onClick={() => setIsProfileModalOpen(true)}
          className="p-3.5 sm:p-4 hover:bg-blue-50/40 transition-colors flex items-center justify-between cursor-pointer select-none"
        >
          <div className="flex items-center gap-3">
            <div className="bg-blue-50 p-2 sm:p-2.5 rounded-xl shrink-0">
              <User size={18} className="text-blue-600" />
            </div>
            <div>
              <h3 className="font-bold text-slate-800 text-xs sm:text-sm">פרופיל אישי וסנכרון ענן</h3>
              <p className="text-[11px] text-slate-500">עריכת שם, צפייה בפרטי החשבון, התנתקות וסנכרון</p>
            </div>
          </div>
          <button 
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsProfileModalOpen(true);
            }}
            className="min-h-[36px] flex items-center justify-center text-blue-600 font-bold text-xs bg-white border border-blue-200 px-3 py-1.5 rounded-xl shadow-2xs hover:bg-blue-600 hover:text-white transition-all cursor-pointer c2s-btn-tap active:scale-[0.98]"
          >
            ערוך
          </button>
        </div>

        {/* My Subscription & Payments Row */}
        <Link 
          href="/subscription"
          className="p-3.5 sm:p-4 hover:bg-amber-50/40 transition-colors flex items-center justify-between cursor-pointer select-none group"
        >
          <div className="flex items-center gap-3">
            <div className="bg-amber-50 p-2 sm:p-2.5 rounded-xl shrink-0 group-hover:bg-amber-100 transition-colors">
              <Sparkles size={18} className="text-amber-600" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-slate-800 text-xs sm:text-sm">המנוי שלי ותשלומים</h3>
                {subscription?.status === 'active' && (
                  <span className="bg-emerald-100 text-emerald-700 text-[10px] font-extrabold px-2 py-0.5 rounded-full">
                    פעיל
                  </span>
                )}
                {isTrial && (
                  <span className="bg-blue-100 text-blue-700 text-[10px] font-extrabold px-2 py-0.5 rounded-full tabular-nums">
                    ניסיון ({trialDaysLeft} ימים)
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500">ניהול מסלול פרימיום, תאריכי חיוב וביטול מנוי</p>
            </div>
          </div>
          <span className="min-h-[36px] flex items-center justify-center text-amber-600 font-bold text-xs bg-white border border-amber-200 px-3 py-1.5 rounded-xl shadow-2xs group-hover:bg-amber-500 group-hover:text-white transition-all">
            נהל
          </span>
        </Link>

        {/* Apple Pay Integration */}
        <div className="bg-gradient-to-l from-slate-900 to-slate-800 text-white flex flex-col transition-all">
          <div 
            className="p-3.5 sm:p-4 flex items-center justify-between cursor-pointer select-none hover:bg-white/5 transition-colors" 
            onClick={() => setShowApplePay(!showApplePay)}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="bg-white/10 p-2 sm:p-2.5 rounded-xl backdrop-blur-sm shrink-0">
                <svg className="w-5 h-5 text-white" viewBox="0 0 384 512" fill="currentColor">
                  <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z"/>
                </svg>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h3 className="font-bold text-white text-xs sm:text-sm">חיבור אוטומטי ל-Apple Pay</h3>
                  <span className="bg-emerald-500 text-[9px] font-black px-1.5 py-0.2 rounded-full text-white uppercase tracking-wider">חדש</span>
                </div>
                <p className="text-[11px] text-slate-300 mt-0.5 truncate">פתיחת האפליקציה עם פרטי העסקה לבחירת קטגוריה ואישור</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 mr-2">
              <span className="hidden sm:inline-block text-[11px] text-slate-300 font-medium">
                {showApplePay ? 'סגור' : 'לחץ להגדרה'}
              </span>
              <div className={`w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center transition-transform duration-300 ${showApplePay ? 'rotate-180 bg-white/20' : ''}`}>
                <ChevronDown size={15} className="text-white" />
              </div>
            </div>
          </div>
          
          {showApplePay && (
            <div className="px-3.5 pb-4 sm:px-4 sm:pb-5 bg-slate-800/80 border-t border-slate-700/80 animate-in fade-in slide-in-from-top-2 duration-300 text-slate-200 space-y-4">
              
              {/* User Personal Sync Token */}
              <div className="bg-slate-900/90 border border-slate-700 p-4 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-white">מפתח סנכרון אישי (Sync Token):</span>
                    <span className="text-[10px] bg-blue-500/20 text-blue-300 border border-blue-500/40 px-2 py-0.5 rounded-full font-mono">פרטי</span>
                  </div>
                  <p dir="ltr" className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums text-left">{syncToken || 'טוען מפתח...'}</p>
                </div>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(syncToken);
                      setCopiedToken(true);
                      setTimeout(() => setCopiedToken(false), 2000);
                    }}
                    className="flex-1 sm:flex-none min-h-[38px] flex items-center justify-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-white px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
                  >
                    <Copy size={13} />
                    <span>{copiedToken ? 'הועתק!' : 'העתק מפתח'}</span>
                  </button>
                  <button
                    onClick={() => {
                      if (window.confirm('האם לייצר מפתח סנכרון חדש? (תצטרך לעדכן את הקישור באייפון)')) {
                        regenerateSyncToken();
                      }
                    }}
                    className="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
                    title="רענן מפתח"
                    aria-label="רענן מפתח"
                  >
                    <RefreshCw size={14} />
                  </button>
                </div>
              </div>

              {/* Guide Modal Trigger Button */}
              <button
                onClick={() => setIsGuideModalOpen(true)}
                className="w-full min-h-[46px] flex items-center justify-center gap-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-black py-3 px-4 rounded-2xl shadow-lg transition-all active:scale-[0.98] c2s-btn-tap text-xs sm:text-sm cursor-pointer"
              >
                <Sparkles size={16} />
                <span>פתח מדריך התקנה מלא שלב־אחר־שלב (4 שלבים)</span>
              </button>

              {/* Simulation / Ingestion Test Button */}
              <div className="bg-gradient-to-r from-emerald-950/60 to-slate-900 border border-emerald-500/40 p-4 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="bg-emerald-500/20 p-2.5 rounded-xl text-emerald-400 shrink-0">
                    <Play size={20} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="font-bold text-white text-sm">בדיקת קליטה באפליקציה (בדיקת דמה)</h4>
                      <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-500/30">סימולציה</span>
                    </div>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      בודק שהאפליקציה מקבלת סכום (<span dir="ltr" className="tabular-nums">₪49.90</span>), מזינה את בית העסק ("סופר-פארם") ישירות להערה, קולטת תאריך ומבצעת מניעת כפילויות.
                      <span className="block text-[11px] text-amber-300/90 mt-0.5">
                        ⚠️ שים לב: בדיקה זו בודקת את האפליקציה בלבד, ואינה מהווה בדיקה לחילוץ נתונים מ-Wallet במכשיר.
                      </span>
                    </p>
                  </div>
                </div>
                <button
                  onClick={handleRunSimulation}
                  className="w-full sm:w-auto min-h-[40px] flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-md transition-all active:scale-[0.98] c2s-btn-tap shrink-0 cursor-pointer"
                >
                  <span>הרץ סימולציית קליטה</span>
                </button>
              </div>

              {/* Main Method: iCloud Shortcut */}
              <div className="bg-gradient-to-br from-blue-600/30 to-indigo-600/20 border border-blue-500/40 p-4 rounded-2xl">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xl">⚡</span>
                  <h4 className="font-black text-white text-base">השיטה המומלצת: התקנה דרך קיצור Cal2Save</h4>
                </div>
                <p className="text-xs text-blue-200 mb-3 leading-relaxed">
                  הקיצור אוסף את נתוני העסקה מ-Wallet (סכום, בית עסק בעברית/אנגלית, כרטיס, תאריך ומזהה ייחודי) ומעביר אותם אוטומטית לאפליקציה.
                </p>

                <div className="bg-slate-900/90 border border-blue-500/30 p-3 rounded-xl mb-4 text-xs text-blue-100">
                  <p className="font-bold mb-1 flex items-center gap-1.5">
                    <span>🔒</span> שיוך אישי ומניעת שיתוף סודות:
                  </p>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    הקיצור המשותף מוגדר עם <strong>שאלת הגדרה ב־iOS</strong>: בעת ההתקנה, האייפון ישאל: <em>"הדבק כאן את מפתח הסנכרון האישי שלך"</em>. 
                    כל לקוח מדביק את ה־Sync Token האישי שלו, כך שאין טוקן משותף שמופץ לאחרים.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-4">
                  {/* Primary iCloud Link */}
                  <a 
                    href="https://www.icloud.com/shortcuts/4b4c272cdeff40cc9f5a295ba1231f93"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[46px] flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 text-white font-black text-xs sm:text-sm py-3 px-4 rounded-xl shadow-lg transition-all active:scale-[0.98] c2s-btn-tap"
                  >
                    <svg className="w-4 h-4 text-white" viewBox="0 0 384 512" fill="currentColor">
                      <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z"/>
                    </svg>
                    <span>התקנת Cal2Save (קישור iCloud)</span>
                  </a>

                  {/* Direct .shortcut file download */}
                  <a 
                    href="/Cal2Save.shortcut"
                    download="Cal2Save.shortcut"
                    className="min-h-[46px] flex items-center justify-center gap-2 bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-bold text-xs sm:text-sm py-3 px-4 rounded-xl shadow-md transition-all active:scale-[0.98] c2s-btn-tap"
                  >
                    <span>📥</span>
                    <span>הורדת קובץ קיצור ישיר (.shortcut)</span>
                  </a>
                </div>

                {/* 5-Step Exact Setup Guide */}
                <div className="bg-slate-900/90 border border-slate-700/80 p-4 rounded-xl space-y-3">
                  <h5 className="font-black text-white text-sm flex items-center gap-2">
                    <span className="bg-blue-600 text-white w-5 h-5 rounded-full flex items-center justify-center text-xs">✓</span>
                    מדריך התקנה מהיר (5 שלבים):
                  </h5>
                  <ol className="space-y-2.5 text-xs text-slate-300 font-medium leading-relaxed">
                    <li className="flex items-start gap-2">
                      <span className="bg-slate-800 text-blue-400 font-bold px-2 py-0.5 rounded-md text-[11px] shrink-0">שלב 1</span>
                      <div>
                        <strong>התקנת הקיצור:</strong> לחצו על כפתור ההתקנה למעלה. כאשר iOS יציג את מסך <em>"הגדרת קיצור דרך"</em>, הדביקו את מפתח הסנכרון האישי שלכם (יש כפתור העתקה למעלה).
                      </div>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="bg-slate-800 text-blue-400 font-bold px-2 py-0.5 rounded-md text-[11px] shrink-0">שלב 2</span>
                      <div>
                        <strong>יצירת אוטומציה:</strong> פתחו באייפון את אפליקציית <strong>"קיצורים" (Shortcuts)</strong> → עברו ללשונית <strong>"אוטומציה" (Automation)</strong> למטה → לחצו על <strong>+</strong> בפינה העליונה → בחרו ב־<strong>"עסקה" (Transaction)</strong> תחת Wallet.
                      </div>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="bg-slate-800 text-blue-400 font-bold px-2 py-0.5 rounded-md text-[11px] shrink-0">שלב 3</span>
                      <div>
                        <strong>בחירת כרטיסים:</strong> לחצו על שדה <em>"כרטיס"</em>. 
                        אם מופיעה באייפון אפשרות <strong>"כל כרטיס" (Any Card)</strong> — בחרו בה. 
                        אם המכשיר מאפשר בחירת כרטיס בודד בלבד — בחרו את הכרטיס הראשי (עבור כרטיסים נוספים ניתן לשכפל את האוטומציה תוך 10 שניות).
                      </div>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="bg-slate-800 text-blue-400 font-bold px-2 py-0.5 rounded-md text-[11px] shrink-0">שלב 4</span>
                      <div>
                        <strong>הפעלה מיידית (ללא שאלות):</strong> סמנו <strong>"הפעל מיד" (Run Immediately)</strong>, וכבו את המתג <strong>"שלח הודעה בעת הפעלה" (Notify When Run)</strong> כדי לאפשר פעולה אוטונומית שקטה. לחצו "הבא".
                      </div>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="bg-slate-800 text-blue-400 font-bold px-2 py-0.5 rounded-md text-[11px] shrink-0">שלב 5</span>
                      <div>
                        <strong>חיבור לקיצור:</strong> בחרו בפעולה <strong>"הפעל קיצור" (Run Shortcut)</strong>, ובחרו בקיצור <strong>Cal2Save</strong>. סיימו בלחיצה על "סיום".
                      </div>
                    </li>
                  </ol>
                </div>
              </div>

              {/* Direct Personal URL with full parameters */}
              <div className="bg-slate-900/60 border border-slate-700 p-4 rounded-2xl space-y-3">
                <div className="flex items-center justify-between">
                  <h5 className="font-bold text-white text-xs">כתובת אישית ישירה (כולל תאריך ומזהה אירוע):</h5>
                  <button 
                    onClick={() => {
                      const personalUrl = `https://cal2save.web.app/?token=${syncToken}&amount=[סכום]&merchant=[בית_עסק]&card=[כרטיס]&date=[תאריך]&event_id=[מזהה_UUID]`;
                      navigator.clipboard.writeText(personalUrl);
                      setCopiedUrl(true);
                      setTimeout(() => setCopiedUrl(false), 2000);
                    }}
                    className="min-h-[34px] flex items-center justify-center bg-blue-600 hover:bg-blue-500 text-white px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
                  >
                    {copiedUrl ? 'הועתק!' : 'העתק כתובת'}
                  </button>
                </div>
                <code className="block text-[11px] text-blue-400 font-mono text-left w-full overflow-x-auto whitespace-nowrap dir-ltr bg-slate-950 p-2.5 rounded-lg border border-slate-800" dir="ltr">
                  {`https://cal2save.web.app/?token=${syncToken}&amount=[סכום]&merchant=[בית_עסק]&card=[כרטיס]&date=[תאריך]&event_id=[מזהה_עסקה]`}
                </code>
                
                <div className="text-[11px] text-slate-400 space-y-1.5 border-t border-slate-800 pt-2">
                  <p>
                    🔹 <strong>תאריך עסקה מול מועד קליטה:</strong> אם מועבר תאריך מ-Wallet, הוא נשמר במדויק. אם אינו זמין, נשמר מועד הקליטה בפועל.
                  </p>
                  <p>
                    🔹 <strong>מניעת כפילויות חכמה (Idempotency):</strong> הקיצור מייצר מזהה ייחודי (UUID) פר אירוע תשלום. בריענון עמוד או ניסיון שליחה חוזר, המערכת מזהה את אותו ה-event_id וחוסמת כפילות. לעומת זאת, שתי רכישות שונות באותו בית עסק ובאותו סכום מקבלות UUID נפרד ונשמרות כראוי.
                  </p>
                </div>
              </div>

              {/* Disconnect and Revocation Section */}
              <div className="bg-rose-950/40 border border-rose-500/30 p-4 rounded-2xl space-y-3">
                <div className="flex items-center gap-2">
                  <span className="text-base">🚫</span>
                  <h5 className="font-bold text-white text-xs sm:text-sm">ביטול וניתוק החיבור:</h5>
                </div>
                <p className="text-xs text-rose-200/90 leading-relaxed">
                  <strong>להשבתה מלאה באייפון:</strong> פתחו את אפליקציית "קיצורי דרך" (Shortcuts) באייפון ← עברו ללשונית "פעולות אוטומטיות" (Automation) ← החליקו שמאלה על האוטומציה של Cal2Save ולחצו על <strong>"מחק"</strong>.
                </p>
                <div className="border-t border-rose-900/50 pt-2.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <p className="text-[11px] text-slate-300">
                    <strong>פסילת מפתח נוכחי:</strong> אם ברצונך לחסום מידית כל שליחה עתידית מקיצורים קודמים, תוכל להנפיק מפתח חדש.
                  </p>
                  <button
                    onClick={() => {
                      if (window.confirm('האם לבטל את מפתח הסנכרון הנוכחי ולהנפיק מפתח חדש? קיצורים שמשתמשים במפתח הישן ייחסמו מיידית בשרת.')) {
                        regenerateSyncToken();
                      }
                    }}
                    className="min-h-[38px] flex items-center justify-center bg-rose-700 hover:bg-rose-600 text-white font-bold text-xs px-3.5 py-2 rounded-xl transition-colors shrink-0 cursor-pointer shadow-sm c2s-btn-tap active:scale-[0.98]"
                  >
                    פסילת מפתח והחלפה בחדש
                  </button>
                </div>
              </div>

            </div>
          )}
        </div>

        {/* Card Mapping Section */}
        <div className="bg-white flex flex-col transition-all">
          <div 
            className="p-3.5 sm:p-4 flex items-center justify-between cursor-pointer select-none hover:bg-slate-50/80 transition-colors" 
            onClick={() => setShowCardMapping(!showCardMapping)}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="bg-emerald-50 p-2 sm:p-2.5 rounded-xl shrink-0">
                <CreditCard className="text-emerald-600" size={20} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h3 className="font-bold text-slate-800 text-xs sm:text-sm">מיפוי כרטיסי אשראי ואמצעי תשלום</h3>
                  <span className="bg-slate-100 text-slate-600 text-[10px] font-bold px-1.5 py-0.2 rounded-full tabular-nums">
                    {paymentCards.length} כרטיסים
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate">מיפוי השם המתקבל מ-Apple Wallet לכינוי הכרטיס ו-4 ספרות פנימיות</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 mr-2">
              <span className="hidden sm:inline-block text-[11px] text-slate-500 font-medium">
                {showCardMapping ? 'סגור' : 'נהל כרטיסים'}
              </span>
              <div className={`w-7 h-7 rounded-lg bg-slate-100 flex items-center justify-center transition-transform duration-300 ${showCardMapping ? 'rotate-180 bg-slate-200' : ''}`}>
                <ChevronDown size={15} className="text-slate-600" />
              </div>
            </div>
          </div>

          {showCardMapping && (
            <div className="px-3.5 pb-4 sm:px-4 sm:pb-5 space-y-3.5 animate-in fade-in slide-in-from-top-2 duration-300 border-t border-slate-100 pt-3">
              
              {/* Existing Cards List */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {paymentCards.map(c => (
                  <div key={c.id} className="bg-slate-50 border border-slate-200 p-3.5 rounded-2xl flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div dir="ltr" className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center font-mono font-bold text-slate-700 text-xs shadow-sm tabular-nums">
                        *{c.last4}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="font-bold text-slate-800 text-sm">{c.name}</h4>
                          <span dir="ltr" className="font-mono text-[9px] bg-slate-200/80 text-slate-600 px-1.5 py-0.5 rounded tabular-nums" title="מזהה קבוע לאוטומציה">
                            ID: {c.id}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {c.walletLabel ? `זיהוי ב-Wallet: "${c.walletLabel}"` : 'זיהוי לפי ID אוטומציה'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(`card_id=${c.id}`);
                          alert(`הפרמטר card_id=${c.id} הועתק! הדבק אותו באוטומציה של כרטיס זה.`);
                        }}
                        className="min-h-[36px] px-2.5 flex items-center justify-center text-blue-600 hover:bg-blue-50 rounded-lg text-xs font-bold transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
                        title="העתק פרמטר card_id לקיצורים"
                      >
                        העתק ID
                      </button>
                      <button
                        onClick={() => {
                          if (window.confirm(`האם למחוק את הכרטיס "${c.name}"?`)) {
                            deletePaymentCard(c.id);
                          }
                        }}
                        className="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
                        title="מחק כרטיס"
                        aria-label={`מחק כרטיס ${c.name}`}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Multiple Cards of Same Brand Tip */}
              <div className="bg-amber-50/60 border border-amber-200/80 p-3.5 rounded-2xl text-xs text-amber-900 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <span>💡</span> פתרון לשני כרטיסים מאותו מותג (למשל שני כרטיסי Mastercard):
                </p>
                <p className="text-[11px] text-amber-800/90 leading-relaxed">
                  אם שניהם מחזירים מ-Wallet את אותו השם, באפליקציית הקיצורים צור אוטומציה נפרדת לכל כרטיס ב-Wallet, והוסף בקישור של כל אוטומציה את הפרמטר הייעודי שלו: <code dir="ltr" className="bg-amber-100 px-1 rounded font-mono">card_id=card-1</code> לראשון ו-<code dir="ltr" className="bg-amber-100 px-1 rounded font-mono">card_id=card-2</code> לשני. כך האפליקציה תדע להבדיל ביניהם בוודאות מלאה!
                </p>
              </div>

              {/* Add New Card Form */}
              {isAddingCard ? (
                <form onSubmit={handleAddCardSubmit} className="bg-slate-50 border border-slate-200 p-4 rounded-2xl space-y-3">
                  <h4 className="text-xs font-bold text-slate-700">הוספת כרטיס חדש:</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] text-slate-500 font-bold block mb-1">כינוי כרטיס (לדוגמה: ויזה כאל)</label>
                      <input 
                        type="text" 
                        required
                        value={newCardName}
                        onChange={e => setNewCardName(e.target.value)}
                        placeholder="שם הכרטיס..."
                        className="w-full min-h-[42px] bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-500 font-bold block mb-1">4 ספרות אחרונות</label>
                      <input 
                        type="text" 
                        required
                        maxLength={4}
                        value={newCardLast4}
                        onChange={e => setNewCardLast4(e.target.value)}
                        placeholder="למשל 4092"
                        dir="ltr"
                        className="w-full min-h-[42px] bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 focus:outline-none focus:border-blue-500 font-mono tabular-nums text-left"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-500 font-bold block mb-1">שם ב-Wallet (אופציונלי)</label>
                      <input 
                        type="text" 
                        value={newCardWalletLabel}
                        onChange={e => setNewCardWalletLabel(e.target.value)}
                        placeholder="למשל Mastercard / Cal"
                        className="w-full min-h-[42px] bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2 justify-end pt-1">
                    <button 
                      type="button" 
                      onClick={() => setIsAddingCard(false)}
                      className="min-h-[38px] px-3 py-1.5 text-xs font-bold text-slate-500 hover:text-slate-700 cursor-pointer c2s-btn-tap active:scale-[0.98]"
                    >
                      ביטול
                    </button>
                    <button 
                      type="submit" 
                      className="min-h-[38px] bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-4 py-1.5 rounded-xl transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
                    >
                      שמור כרטיס
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  onClick={() => setIsAddingCard(true)}
                  className="w-full min-h-[44px] py-2.5 border border-dashed border-slate-300 hover:border-emerald-500 hover:bg-emerald-50/50 rounded-2xl text-xs font-bold text-slate-600 hover:text-emerald-700 flex items-center justify-center gap-1.5 transition-all cursor-pointer c2s-btn-tap active:scale-[0.98]"
                >
                  <Plus size={15} />
                  <span>הוסף כרטיס אשראי למיפוי</span>
                </button>
              )}

            </div>
          )}
        </div>

        {/* Google Pay Integration */}
        <div className="bg-gradient-to-l from-slate-900 to-slate-800 text-white flex flex-col transition-all border-t border-slate-800">
          <div 
            className="p-3.5 sm:p-4 flex items-center justify-between cursor-pointer select-none hover:bg-white/5 transition-colors" 
            onClick={() => setShowGooglePay(!showGooglePay)}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="bg-white/10 p-2 sm:p-2.5 rounded-xl backdrop-blur-sm shrink-0">
                <svg className="w-5 h-5 text-emerald-400" viewBox="0 0 576 512" fill="currentColor">
                  <path d="M420.5 401l-10-27.1c-1.8-5-7.4-7.5-12.4-5.7L374.8 377c-40.4-18.1-85-28.1-131.7-28.1s-91.3 9.9-131.7 28.1l-23.4-8.8c-5-1.9-10.6.7-12.4 5.7l-10 27.1C28.2 422 0 464 0 512h486c0-48-28.2-90-65.5-111zM114.7 483c-11 0-19.8-8.9-19.8-19.8s8.9-19.8 19.8-19.8 19.8 8.9 19.8 19.8-8.9 19.8-19.8 19.8zm256.5 0c-11 0-19.8-8.9-19.8-19.8s8.9-19.8 19.8-19.8 19.8 8.9 19.8 19.8-8.9 19.8-19.8 19.8zM243 0h-89.9v69.6c28.6-6 58.7-9.3 89.9-9.3V0z"/>
                </svg>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h3 className="font-bold text-white text-xs sm:text-sm">גרסת אנדרואיד, קליטת Google Wallet והתראות</h3>
                  <span className="bg-emerald-500 text-[9px] font-black px-1.5 py-0.2 rounded-full text-white uppercase tracking-wider">חדש</span>
                </div>
                <p className="text-[11px] text-slate-300 mt-0.5 truncate">הורדת אפליקציית Android (APK), קליטת עסקאות מ-Google Wallet ותזכורת הוצאות כל יומיים</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 mr-2">
              <span className="hidden sm:inline-block text-[11px] text-slate-300 font-medium">
                {showGooglePay ? 'סגור' : 'לחץ להגדרה'}
              </span>
              <div className={`w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center transition-transform duration-300 ${showGooglePay ? 'rotate-180 bg-white/20' : ''}`}>
                <ChevronDown size={15} className="text-white" />
              </div>
            </div>
          </div>
          
          {showGooglePay && (
            <div className="px-3.5 pb-4 sm:px-4 sm:pb-5 space-y-4 animate-in fade-in slide-in-from-top-2 duration-300 border-t border-slate-700/80 pt-3">
              {/* Native Android Notification Listener Component */}
              <AutoSyncSettings />

              <div className="bg-slate-800/80 border border-slate-700/80 p-5 rounded-2xl text-slate-200">
                <div className="bg-gradient-to-br from-emerald-600/30 to-teal-600/20 border border-emerald-500/40 p-4 rounded-2xl mb-5">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-xl">🌐</span>
                    <h4 className="font-black text-white text-base">חלופה למשתמשי דפדפן רגיל (Web / MacroDroid)</h4>
                  </div>
                  <p className="text-xs text-emerald-100 mb-3 leading-relaxed">
                    אם אינך משתמש ב-APK הנייטיבי ומפעיל את האפליקציה ישירות מדפדפן כרום, ניתן להשתמש באפליקציית MacroDroid כחלופה לפתיחת קישור עם פרטי ההתראה:
                  </p>

                <div className="bg-slate-900/80 border border-slate-700/80 p-3 rounded-xl">
                  <h5 className="font-bold text-white text-xs mb-1.5 flex items-center gap-1.5">
                    איך להגדיר באפליקציית MacroDroid:
                  </h5>
                  <ol className="list-decimal list-inside text-xs text-slate-300 space-y-2.5 font-medium leading-relaxed">
                    <li>הורד את אפליקציית <strong>MacroDroid</strong> מה-Play Store בחינם.</li>
                    <li>באפליקציה, לחץ על <strong>הוסף מאקרו (Add Macro)</strong>.</li>
                    <li><strong>טריגרים (Triggers):</strong> בחר <em>אירועי מכשיר</em> {'->'} <em>התראה (Notification)</em> {'->'} <em>התראה התקבלה</em> {'->'} בחר את האפליקציה <strong>Google Wallet / Google Pay / האפליקציה של הבנק שלך</strong>.</li>
                    <li>
                      <strong>פעולות (Actions):</strong> בחר <em>אפליקציות</em> {'->'} <em>פתיחת אתר אינטרנט / HTTP GET</em>.
                      <div className="mt-2 bg-slate-950 border border-slate-700 p-2.5 rounded-lg flex flex-col gap-2">
                        <span className="text-slate-400">הדבק את הקישור הבא בכתובת ה-URL:</span>
                        <code className="text-[11px] text-emerald-400 font-mono text-left w-full overflow-x-auto whitespace-nowrap dir-ltr" dir="ltr">
                          https://cal2save.web.app/?raw_text=[not_title] [not_ticker]
                        </code>
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            navigator.clipboard.writeText("https://cal2save.web.app/?raw_text=[not_title] [not_ticker]");
                            alert('הקישור לאנדרואיד הועתק ללוח! הדבק אותו בפעולה ב-MacroDroid.');
                          }}
                          className="min-h-[34px] bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-lg text-xs font-bold w-fit cursor-pointer c2s-btn-tap active:scale-[0.98]"
                        >
                          העתק קישור
                        </button>
                      </div>
                    </li>
                  </ol>
                  <p className="text-[11px] text-emerald-300/80 mt-3 border-t border-emerald-900/30 pt-2">
                    💡 <strong>הערה חשובה:</strong> לאחר הדבקת הקישור ב-MacroDroid, לחץ על כפתור <strong>[...] (כפתור המשתנים הכחול)</strong> כדי להחליף את המילים בסוגריים במשתנים אמיתיים מתוך הרשימה: בחר ב-<strong>Notification Title</strong> וב-<strong>Notification Text</strong>. כך נדע לזהות ולחלץ את הסכום ושם העסק מתוך ההתראה!
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
        </div>

        {/* Financial Advisor & Custom Excel Integration */}
        <div 
          onClick={() => setIsAdvisorModalOpen(true)}
          className="p-3.5 sm:p-4 hover:bg-blue-50/40 transition-colors flex items-center justify-between cursor-pointer select-none border-b border-slate-100"
        >
          <div className="flex items-center gap-3">
            <div className="bg-blue-50 p-2 sm:p-2.5 rounded-xl shrink-0">
              <FileSpreadsheet size={18} className="text-blue-600" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-slate-800 text-xs sm:text-sm">חיבור ליועץ פיננסי ואקסל מותאם</h3>
                <span className="bg-blue-100 text-blue-700 text-[10px] font-bold px-2 py-0.5 rounded-full">
                  ללקוחות יועצים
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                הזנת קוד יועץ, התאמת קטגוריות והורדת דוח אקסל בפורמט שהיועץ שלך דורש
              </p>
            </div>
          </div>
          <span className="min-h-[36px] flex items-center justify-center text-blue-600 font-bold text-xs bg-white border border-blue-200 px-3 py-1.5 rounded-xl shadow-2xs hover:bg-blue-50 transition-all">
            {currentAdvisorLabel}
          </span>
        </div>

        {/* Google Sheets Sync */}
        <div 
          onClick={() => setIsGSheetModalOpen(true)}
          className="p-3.5 sm:p-4 hover:bg-slate-50 transition-colors flex items-center justify-between cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className="bg-emerald-50 p-2 sm:p-2.5 rounded-xl shrink-0">
              <Database size={18} className="text-emerald-600" />
            </div>
            <div>
              <h3 className="font-bold text-slate-800 text-xs sm:text-sm">סנכרון נתונים (Google Sheets)</h3>
              <p className="text-[11px] text-slate-500">חיבור גיליון Google Sheets, סנכרון בזמן אמת וייצוא נתונים</p>
            </div>
          </div>
          <button 
            type="button"
            className={`min-h-[36px] flex items-center justify-center font-bold text-xs px-3 py-1.5 rounded-xl border shadow-2xs transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98] ${
              gSheetConnected 
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {gSheetConnected ? 'מחובר ✅' : 'לחץ להגדרה'}
          </button>
        </div>

        {/* Privacy Policy & Data Security Link (App Store & Google Play Mandatory) */}
        <Link 
          href="/privacy"
          className="p-3.5 sm:p-4 hover:bg-blue-50/40 transition-colors flex items-center justify-between select-none"
        >
          <div className="flex items-center gap-3">
            <div className="bg-slate-100 p-2 sm:p-2.5 rounded-xl shrink-0 text-slate-600">
              <ShieldCheck size={18} />
            </div>
            <div>
              <h3 className="font-bold text-slate-800 text-xs sm:text-sm">מדיניות פרטיות והגנת מידע</h3>
              <p className="text-[11px] text-slate-500">אבטחת מידע, סריקות עו״ש, תנאי שימוש וזכויות משתמש</p>
            </div>
          </div>
          <span className="min-h-[36px] px-2.5 flex items-center gap-1 text-xs text-blue-600 font-bold">
            צפה <ExternalLink size={12} />
          </span>
        </Link>

      </div>
      </div>



      {/* User Profile Edit Modal */}
      {isProfileModalOpen && (
        <UserProfileModal 
          isOpen={isProfileModalOpen} 
          onClose={() => setIsProfileModalOpen(false)} 
        />
      )}

      {/* Apple Pay Onboarding Guide Modal */}
      {isGuideModalOpen && (
        <ApplePayGuideModal
          isOpen={isGuideModalOpen}
          onClose={() => setIsGuideModalOpen(false)}
          syncToken={syncToken}
        />
      )}

      {/* Google Sheets Sync Modal */}
      {isGSheetModalOpen && (
        <GoogleSheetsSyncModal
          isOpen={isGSheetModalOpen}
          onClose={() => {
            setIsGSheetModalOpen(false);
            setGSheetConnected(getGSheetSettings().isConnected);
          }}
        />
      )}

      {/* Financial Advisor Custom Excel Modal */}
      {isAdvisorModalOpen && (
        <AdvisorExcelModal
          isOpen={isAdvisorModalOpen}
          onClose={() => setIsAdvisorModalOpen(false)}
        />
      )}
    </div>
  );
}




