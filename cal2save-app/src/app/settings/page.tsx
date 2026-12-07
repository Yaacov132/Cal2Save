'use client';


import React from 'react';
import Link from 'next/link';
import { Settings, User, CreditCard, Plus, Trash2, Copy, RefreshCw, Play, ChevronDown, Sparkles, ShieldCheck, ExternalLink, FileSpreadsheet, Database, Moon, Smartphone } from 'lucide-react';
import { useApp } from '@/context/TransactionContext';
import { useSubscription } from '@/context/SubscriptionContext';
import UnifiedHeader from '@/components/UnifiedHeader';
import ThemeToggleButton from '@/components/ThemeToggleButton';
import AutoSyncSettings from '@/components/AutoSyncSettings';
import UserProfileModal from '@/components/UserProfileModal';
import ApplePayGuideModal from '@/components/ApplePayGuideModal';
import GoogleSheetsSyncModal from '@/components/GoogleSheetsSyncModal';
import AdvisorExcelModal from '@/components/AdvisorExcelModal';
import { getGSheetSettings } from '@/services/googleSheetsSyncService';
import { useSaveConfirmation } from '@/hooks/useSaveConfirmation';
import { getActiveAdvisorCode, findAdvisorByCode } from '@/services/advisorExcelService';

/* ------------------------------------------------------------------ */
/* Shared building blocks: every settings row uses the same styling.   */
/* ------------------------------------------------------------------ */

const ICON_CHIP = 'bg-blue-50 text-blue-600 w-10 h-10 rounded-xl shrink-0 flex items-center justify-center';
const ACTION_PILL = 'min-h-[36px] shrink-0 flex items-center justify-center gap-1 text-blue-600 font-bold text-xs bg-white border border-blue-200 px-3 py-1.5 rounded-xl shadow-2xs hover:bg-blue-50 transition-colors';
const ROW = 'p-3.5 sm:p-4 flex items-center justify-between gap-3 select-none';
const ROW_CLICKABLE = `${ROW} cursor-pointer hover:bg-slate-50 transition-colors`;
const PANEL = 'px-3.5 pb-4 pt-3 sm:px-4 sm:pb-5 bg-slate-50 border-t border-slate-100 space-y-3.5 animate-in fade-in slide-in-from-top-2 duration-300';
const BOX = 'bg-white border border-slate-200 p-4 rounded-2xl';
const BTN_PRIMARY = 'min-h-[40px] flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs px-4 py-2 rounded-xl shadow-sm transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]';
const BTN_SECONDARY = 'min-h-[40px] flex items-center justify-center gap-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold text-xs px-4 py-2 rounded-xl transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]';
const BADGE_NEW = 'bg-emerald-100 text-emerald-700 text-[10px] font-extrabold px-2 py-0.5 rounded-full';

function SettingsSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="px-1 text-xs font-extrabold text-slate-500 tracking-wide">{title}</h2>
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden divide-y divide-slate-100">
        {children}
      </div>
    </section>
  );
}

function RowText({ title, description, badges }: { title: string; description: string; badges?: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 flex-wrap">
        <h3 className="font-bold text-slate-800 text-xs sm:text-sm">{title}</h3>
        {badges}
      </div>
      <p className="text-[11px] text-slate-500 mt-0.5">{description}</p>
    </div>
  );
}

function ExpandToggle({ open }: { open: boolean }) {
  return (
    <div className="flex items-center gap-2 shrink-0">
      <span className="hidden sm:inline-block text-[11px] text-slate-500 font-medium">{open ? 'סגור' : 'פתח'}</span>
      <div className={`w-7 h-7 rounded-lg bg-slate-100 flex items-center justify-center transition-transform duration-300 ${open ? 'rotate-180' : ''}`}>
        <ChevronDown size={15} className="text-slate-600" />
      </div>
    </div>
  );
}

const AppleLogo = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 384 512" fill="currentColor" aria-hidden="true">
    <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z"/>
  </svg>
);

export default function SettingsPage() {
  const {
    paymentCards,
    addPaymentCard,
    deletePaymentCard,
    syncToken,
    regenerateSyncToken
  } = useApp();

  const { subscription, isTrial, trialDaysLeft } = useSubscription();
  const { confirmSave, saveOverlay } = useSaveConfirmation();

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
    confirmSave({ title: 'הכרטיס נשמר!', summary: `${newCardName.trim()} • ${newCardLast4.trim()}` });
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

      <div className="max-w-2xl mx-auto space-y-5">

        {/* ============ 1. Account & subscription ============ */}
        <SettingsSection title="חשבון ומנוי">
          {/* Personal Profile */}
          <div onClick={() => setIsProfileModalOpen(true)} className={ROW_CLICKABLE}>
            <div className="flex items-center gap-3 min-w-0">
              <div className={ICON_CHIP}><User size={18} /></div>
              <RowText title="פרופיל אישי וסנכרון ענן" description="עריכת שם, צפייה בפרטי החשבון, התנתקות וסנכרון" />
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsProfileModalOpen(true);
              }}
              className={`${ACTION_PILL} cursor-pointer c2s-btn-tap active:scale-[0.98]`}
            >
              ערוך
            </button>
          </div>

          {/* My Subscription & Payments */}
          <Link href="/subscription" className={ROW_CLICKABLE}>
            <div className="flex items-center gap-3 min-w-0">
              <div className={ICON_CHIP}><Sparkles size={18} /></div>
              <RowText
                title="המנוי שלי ותשלומים"
                description="ניהול מסלול פרימיום, תאריכי חיוב וביטול מנוי"
                badges={<>
                  {subscription?.status === 'active' && (
                    <span className="bg-emerald-100 text-emerald-700 text-[10px] font-extrabold px-2 py-0.5 rounded-full">פעיל</span>
                  )}
                  {isTrial && (
                    <span className="bg-blue-100 text-blue-700 text-[10px] font-extrabold px-2 py-0.5 rounded-full tabular-nums">ניסיון ({trialDaysLeft} ימים)</span>
                  )}
                </>}
              />
            </div>
            <span className={ACTION_PILL}>נהל</span>
          </Link>
        </SettingsSection>

        {/* ============ 2. Display ============ */}
        <SettingsSection title="תצוגה">
          <div className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 select-none">
            <div className="flex items-center gap-3 min-w-0">
              <div className={ICON_CHIP}><Moon size={18} /></div>
              <RowText title="ערכת נושא (מצב כהה)" description="מעבר בין מצב בהיר, מצב כהה או התאמה אוטומטית למערכת" />
            </div>
            <ThemeToggleButton variant="segmented" className="w-full sm:w-auto sm:min-w-[230px]" />
          </div>
        </SettingsSection>

        {/* ============ 3. Automatic expense capture ============ */}
        <SettingsSection title="קליטת הוצאות אוטומטית">

          {/* ---- Apple Pay ---- */}
          <div className="flex flex-col">
            <div className={ROW_CLICKABLE} onClick={() => setShowApplePay(!showApplePay)}>
              <div className="flex items-center gap-3 min-w-0">
                <div className={ICON_CHIP}><AppleLogo className="w-[18px] h-[18px]" /></div>
                <RowText
                  title="חיבור אוטומטי ל-Apple Pay (אייפון)"
                  description="פתיחת האפליקציה עם פרטי העסקה לבחירת קטגוריה ואישור"
                  badges={<span className={BADGE_NEW}>חדש</span>}
                />
              </div>
              <ExpandToggle open={showApplePay} />
            </div>

            {showApplePay && (
              <div className={PANEL}>

                {/* Personal Sync Token */}
                <div className={`${BOX} flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3`}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-800">מפתח סנכרון אישי (Sync Token)</span>
                      <span className="text-[10px] bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-full font-bold">פרטי</span>
                    </div>
                    <p dir="ltr" className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums text-left break-all">{syncToken || 'טוען מפתח...'}</p>
                  </div>
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(syncToken);
                        setCopiedToken(true);
                        setTimeout(() => setCopiedToken(false), 2000);
                      }}
                      className={`${BTN_PRIMARY} flex-1 sm:flex-none`}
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
                      className="w-10 h-10 flex items-center justify-center text-slate-500 hover:text-slate-800 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
                      title="רענן מפתח"
                      aria-label="רענן מפתח"
                    >
                      <RefreshCw size={14} />
                    </button>
                  </div>
                </div>

                {/* Guide Modal Trigger */}
                <button onClick={() => setIsGuideModalOpen(true)} className={`${BTN_PRIMARY} w-full min-h-[46px] text-xs sm:text-sm`}>
                  <Sparkles size={16} />
                  <span>פתח מדריך התקנה מלא שלב־אחר־שלב (4 שלבים)</span>
                </button>

                {/* Recommended method: iCloud Shortcut */}
                <div className={`${BOX} space-y-3`}>
                  <div>
                    <h4 className="font-bold text-slate-800 text-sm">⚡ השיטה המומלצת: התקנה דרך קיצור Cal2Save</h4>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      הקיצור אוסף את נתוני העסקה מ-Wallet (סכום, בית עסק בעברית/אנגלית, כרטיס, תאריך ומזהה ייחודי) ומעביר אותם אוטומטית לאפליקציה.
                    </p>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl text-xs">
                    <p className="font-bold text-slate-800 mb-1">🔒 שיוך אישי ומניעת שיתוף סודות</p>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      הקיצור המשותף מוגדר עם <strong>שאלת הגדרה ב־iOS</strong>: בעת ההתקנה, האייפון ישאל: <em>"הדבק כאן את מפתח הסנכרון האישי שלך"</em>.
                      כל לקוח מדביק את ה־Sync Token האישי שלו, כך שאין טוקן משותף שמופץ לאחרים.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <a
                      href="https://www.icloud.com/shortcuts/4b4c272cdeff40cc9f5a295ba1231f93"
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`${BTN_PRIMARY} min-h-[46px]`}
                    >
                      <AppleLogo className="w-4 h-4" />
                      <span>התקנת Cal2Save (קישור iCloud)</span>
                    </a>
                    <a
                      href="/Cal2Save.shortcut"
                      download="Cal2Save.shortcut"
                      className={`${BTN_SECONDARY} min-h-[46px]`}
                    >
                      <span>📥</span>
                      <span>הורדת קובץ קיצור ישיר (.shortcut)</span>
                    </a>
                  </div>

                  {/* 5-step quick guide */}
                  <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-xl space-y-2.5">
                    <h5 className="font-bold text-slate-800 text-xs">מדריך התקנה מהיר (5 שלבים)</h5>
                    <ol className="space-y-2.5 text-xs text-slate-600 leading-relaxed">
                      <li className="flex items-start gap-2">
                        <span className="bg-blue-50 text-blue-700 border border-blue-200 font-bold px-2 py-0.5 rounded-md text-[11px] shrink-0">שלב 1</span>
                        <div>
                          <strong>התקנת הקיצור:</strong> לחצו על כפתור ההתקנה למעלה. כאשר iOS יציג את מסך <em>"הגדרת קיצור דרך"</em>, הדביקו את מפתח הסנכרון האישי שלכם (יש כפתור העתקה למעלה).
                        </div>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="bg-blue-50 text-blue-700 border border-blue-200 font-bold px-2 py-0.5 rounded-md text-[11px] shrink-0">שלב 2</span>
                        <div>
                          <strong>יצירת אוטומציה:</strong> פתחו באייפון את אפליקציית <strong>"קיצורים" (Shortcuts)</strong> → עברו ללשונית <strong>"אוטומציה" (Automation)</strong> למטה → לחצו על <strong>+</strong> בפינה העליונה → בחרו ב־<strong>"עסקה" (Transaction)</strong> תחת Wallet.
                        </div>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="bg-blue-50 text-blue-700 border border-blue-200 font-bold px-2 py-0.5 rounded-md text-[11px] shrink-0">שלב 3</span>
                        <div>
                          <strong>בחירת כרטיסים:</strong> לחצו על שדה <em>"כרטיס"</em>.
                          אם מופיעה באייפון אפשרות <strong>"כל כרטיס" (Any Card)</strong> — בחרו בה.
                          אם המכשיר מאפשר בחירת כרטיס בודד בלבד — בחרו את הכרטיס הראשי (עבור כרטיסים נוספים ניתן לשכפל את האוטומציה תוך 10 שניות).
                        </div>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="bg-blue-50 text-blue-700 border border-blue-200 font-bold px-2 py-0.5 rounded-md text-[11px] shrink-0">שלב 4</span>
                        <div>
                          <strong>הפעלה מיידית (ללא שאלות):</strong> סמנו <strong>"הפעל מיד" (Run Immediately)</strong>, וכבו את המתג <strong>"שלח הודעה בעת הפעלה" (Notify When Run)</strong> כדי לאפשר פעולה אוטונומית שקטה. לחצו "הבא".
                        </div>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="bg-blue-50 text-blue-700 border border-blue-200 font-bold px-2 py-0.5 rounded-md text-[11px] shrink-0">שלב 5</span>
                        <div>
                          <strong>חיבור לקיצור:</strong> בחרו בפעולה <strong>"הפעל קיצור" (Run Shortcut)</strong>, ובחרו בקיצור <strong>Cal2Save</strong>. סיימו בלחיצה על "סיום".
                        </div>
                      </li>
                    </ol>
                  </div>
                </div>

                {/* Simulation / Ingestion Test */}
                <div className={`${BOX} flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3`}>
                  <div className="flex items-start gap-3">
                    <div className={ICON_CHIP}><Play size={18} /></div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-bold text-slate-800 text-sm">בדיקת קליטה באפליקציה (בדיקת דמה)</h4>
                        <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full font-bold">סימולציה</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                        בודק שהאפליקציה מקבלת סכום (<span dir="ltr" className="tabular-nums">₪49.90</span>), מזינה את בית העסק ("סופר-פארם") ישירות להערה, קולטת תאריך ומבצעת מניעת כפילויות.
                        <span className="block text-[11px] text-amber-700 mt-0.5">
                          ⚠️ שים לב: בדיקה זו בודקת את האפליקציה בלבד, ואינה מהווה בדיקה לחילוץ נתונים מ-Wallet במכשיר.
                        </span>
                      </p>
                    </div>
                  </div>
                  <button onClick={handleRunSimulation} className={`${BTN_SECONDARY} w-full sm:w-auto shrink-0`}>
                    <Play size={13} />
                    <span>הרץ סימולציית קליטה</span>
                  </button>
                </div>

                {/* Direct Personal URL */}
                <div className={`${BOX} space-y-3`}>
                  <div className="flex items-center justify-between gap-2">
                    <h5 className="font-bold text-slate-800 text-xs">כתובת אישית ישירה (כולל תאריך ומזהה אירוע)</h5>
                    <button
                      onClick={() => {
                        const personalUrl = `https://cal2save.web.app/?token=${syncToken}&amount=[סכום]&merchant=[בית_עסק]&card=[כרטיס]&date=[תאריך]&event_id=[מזהה_UUID]`;
                        navigator.clipboard.writeText(personalUrl);
                        setCopiedUrl(true);
                        setTimeout(() => setCopiedUrl(false), 2000);
                      }}
                      className={`${BTN_SECONDARY} min-h-[34px] px-3 py-1 shrink-0 whitespace-nowrap`}
                    >
                      <Copy size={12} />
                      {copiedUrl ? 'הועתק!' : 'העתק כתובת'}
                    </button>
                  </div>
                  <code className="block text-[11px] text-blue-700 font-mono text-left w-full overflow-x-auto whitespace-nowrap bg-slate-50 p-2.5 rounded-lg border border-slate-200" dir="ltr">
                    {`https://cal2save.web.app/?token=${syncToken}&amount=[סכום]&merchant=[בית_עסק]&card=[כרטיס]&date=[תאריך]&event_id=[מזהה_עסקה]`}
                  </code>
                  <div className="text-[11px] text-slate-500 space-y-1.5 border-t border-slate-100 pt-2">
                    <p>
                      🔹 <strong>תאריך עסקה מול מועד קליטה:</strong> אם מועבר תאריך מ-Wallet, הוא נשמר במדויק. אם אינו זמין, נשמר מועד הקליטה בפועל.
                    </p>
                    <p>
                      🔹 <strong>מניעת כפילויות חכמה (Idempotency):</strong> הקיצור מייצר מזהה ייחודי (UUID) פר אירוע תשלום. בריענון עמוד או ניסיון שליחה חוזר, המערכת מזהה את אותו ה-event_id וחוסמת כפילות. לעומת זאת, שתי רכישות שונות באותו בית עסק ובאותו סכום מקבלות UUID נפרד ונשמרות כראוי.
                    </p>
                  </div>
                </div>

                {/* Disconnect and Revocation */}
                <div className="bg-rose-50 border border-rose-200 p-4 rounded-2xl space-y-3">
                  <h5 className="font-bold text-rose-800 text-xs sm:text-sm">🚫 ביטול וניתוק החיבור</h5>
                  <p className="text-xs text-rose-800 leading-relaxed">
                    <strong>להשבתה מלאה באייפון:</strong> פתחו את אפליקציית "קיצורי דרך" (Shortcuts) באייפון ← עברו ללשונית "פעולות אוטומטיות" (Automation) ← החליקו שמאלה על האוטומציה של Cal2Save ולחצו על <strong>"מחק"</strong>.
                  </p>
                  <div className="border-t border-rose-200 pt-2.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <p className="text-[11px] text-rose-700">
                      <strong>פסילת מפתח נוכחי:</strong> אם ברצונך לחסום מידית כל שליחה עתידית מקיצורים קודמים, תוכל להנפיק מפתח חדש.
                    </p>
                    <button
                      onClick={() => {
                        if (window.confirm('האם לבטל את מפתח הסנכרון הנוכחי ולהנפיק מפתח חדש? קיצורים שמשתמשים במפתח הישן ייחסמו מיידית בשרת.')) {
                          regenerateSyncToken();
                        }
                      }}
                      className="min-h-[38px] flex items-center justify-center bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs px-3.5 py-2 rounded-xl transition-colors shrink-0 cursor-pointer shadow-sm c2s-btn-tap active:scale-[0.98]"
                    >
                      פסילת מפתח והחלפה בחדש
                    </button>
                  </div>
                </div>

              </div>
            )}
          </div>

          {/* ---- Android / Google Wallet ---- */}
          <div className="flex flex-col">
            <div className={ROW_CLICKABLE} onClick={() => setShowGooglePay(!showGooglePay)}>
              <div className="flex items-center gap-3 min-w-0">
                <div className={ICON_CHIP}><Smartphone size={18} /></div>
                <RowText
                  title="אנדרואיד: קליטת Google Wallet והתראות"
                  description="הורדת אפליקציית Android, קליטת עסקאות מ-Google Wallet ותזכורת הוצאות כל יומיים"
                  badges={<span className={BADGE_NEW}>חדש</span>}
                />
              </div>
              <ExpandToggle open={showGooglePay} />
            </div>

            {showGooglePay && (
              <div className={PANEL}>
                {/* Native Android Notification Listener Component */}
                <AutoSyncSettings />

                {/* Web / MacroDroid alternative */}
                <div className={`${BOX} space-y-3`}>
                  <div>
                    <h4 className="font-bold text-slate-800 text-sm">🌐 חלופה למשתמשי דפדפן רגיל (Web / MacroDroid)</h4>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      אם אינך משתמש ב-APK הנייטיבי ומפעיל את האפליקציה ישירות מדפדפן כרום, ניתן להשתמש באפליקציית MacroDroid כחלופה לפתיחת קישור עם פרטי ההתראה:
                    </p>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-xl">
                    <h5 className="font-bold text-slate-800 text-xs mb-1.5">איך להגדיר באפליקציית MacroDroid:</h5>
                    <ol className="list-decimal list-inside text-xs text-slate-600 space-y-2.5 leading-relaxed">
                      <li>הורד את אפליקציית <strong>MacroDroid</strong> מה-Play Store בחינם.</li>
                      <li>באפליקציה, לחץ על <strong>הוסף מאקרו (Add Macro)</strong>.</li>
                      <li><strong>טריגרים (Triggers):</strong> בחר <em>אירועי מכשיר</em> {'->'} <em>התראה (Notification)</em> {'->'} <em>התראה התקבלה</em> {'->'} בחר את האפליקציה <strong>Google Wallet / Google Pay / האפליקציה של הבנק שלך</strong>.</li>
                      <li>
                        <strong>פעולות (Actions):</strong> בחר <em>אפליקציות</em> {'->'} <em>פתיחת אתר אינטרנט / HTTP GET</em>.
                        <div className="mt-2 bg-white border border-slate-200 p-2.5 rounded-lg flex flex-col gap-2">
                          <span className="text-slate-500">הדבק את הקישור הבא בכתובת ה-URL:</span>
                          <code className="text-[11px] text-blue-700 font-mono text-left w-full overflow-x-auto whitespace-nowrap" dir="ltr">
                            https://cal2save.web.app/?raw_text=[not_title] [not_ticker]
                          </code>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              navigator.clipboard.writeText("https://cal2save.web.app/?raw_text=[not_title] [not_ticker]");
                              alert('הקישור לאנדרואיד הועתק ללוח! הדבק אותו בפעולה ב-MacroDroid.');
                            }}
                            className={`${BTN_SECONDARY} min-h-[34px] px-3 py-1.5 w-fit`}
                          >
                            <Copy size={12} />
                            העתק קישור
                          </button>
                        </div>
                      </li>
                    </ol>
                    <p className="text-[11px] text-slate-500 mt-3 border-t border-slate-200 pt-2">
                      💡 <strong>הערה חשובה:</strong> לאחר הדבקת הקישור ב-MacroDroid, לחץ על כפתור <strong>[...] (כפתור המשתנים הכחול)</strong> כדי להחליף את המילים בסוגריים במשתנים אמיתיים מתוך הרשימה: בחר ב-<strong>Notification Title</strong> וב-<strong>Notification Text</strong>. כך נדע לזהות ולחלץ את הסכום ושם העסק מתוך ההתראה!
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* ---- Card Mapping ---- */}
          <div className="flex flex-col">
            <div className={ROW_CLICKABLE} onClick={() => setShowCardMapping(!showCardMapping)}>
              <div className="flex items-center gap-3 min-w-0">
                <div className={ICON_CHIP}><CreditCard size={18} /></div>
                <RowText
                  title="מיפוי כרטיסי אשראי ואמצעי תשלום"
                  description="מיפוי השם המתקבל מ-Apple Wallet לכינוי הכרטיס ו-4 ספרות פנימיות"
                  badges={
                    <span className="bg-slate-100 text-slate-600 text-[10px] font-bold px-2 py-0.5 rounded-full tabular-nums">
                      {paymentCards.length} כרטיסים
                    </span>
                  }
                />
              </div>
              <ExpandToggle open={showCardMapping} />
            </div>

            {showCardMapping && (
              <div className={PANEL}>
                {/* Existing Cards List */}
                {paymentCards.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {paymentCards.map(c => (
                      <div key={c.id} className="bg-white border border-slate-200 p-3.5 rounded-2xl flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div dir="ltr" className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center font-mono font-bold text-slate-700 text-xs tabular-nums shrink-0">
                            *{c.last4}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="font-bold text-slate-800 text-sm">{c.name}</h4>
                              <span dir="ltr" className="font-mono text-[9px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded tabular-nums" title="מזהה קבוע לאוטומציה">
                                ID: {c.id}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {c.walletLabel ? `זיהוי ב-Wallet: "${c.walletLabel}"` : 'זיהוי לפי ID אוטומציה'}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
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
                                confirmSave({ title: 'הכרטיס נמחק', summary: c.name });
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
                )}

                {/* Two cards of the same brand tip */}
                <div className="bg-amber-50 border border-amber-200 p-3.5 rounded-2xl text-xs text-amber-900 space-y-1">
                  <p className="font-bold">💡 פתרון לשני כרטיסים מאותו מותג (למשל שני כרטיסי Mastercard):</p>
                  <p className="text-[11px] text-amber-800 leading-relaxed">
                    אם שניהם מחזירים מ-Wallet את אותו השם, באפליקציית הקיצורים צור אוטומציה נפרדת לכל כרטיס ב-Wallet, והוסף בקישור של כל אוטומציה את הפרמטר הייעודי שלו: <code dir="ltr" className="bg-white border border-amber-200 px-1 rounded font-mono">card_id=card-1</code> לראשון ו-<code dir="ltr" className="bg-white border border-amber-200 px-1 rounded font-mono">card_id=card-2</code> לשני. כך האפליקציה תדע להבדיל ביניהם בוודאות מלאה!
                  </p>
                </div>

                {/* Add New Card Form */}
                {isAddingCard ? (
                  <form onSubmit={handleAddCardSubmit} className={`${BOX} space-y-3`}>
                    <h4 className="text-xs font-bold text-slate-800">הוספת כרטיס חדש</h4>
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
                      <button type="button" onClick={() => setIsAddingCard(false)} className={BTN_SECONDARY}>
                        ביטול
                      </button>
                      <button type="submit" className={BTN_PRIMARY}>
                        שמור כרטיס
                      </button>
                    </div>
                  </form>
                ) : (
                  <button
                    onClick={() => setIsAddingCard(true)}
                    className="w-full min-h-[44px] py-2.5 bg-white border border-dashed border-slate-300 hover:border-blue-400 hover:bg-blue-50 rounded-2xl text-xs font-bold text-slate-600 hover:text-blue-700 flex items-center justify-center gap-1.5 transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
                  >
                    <Plus size={15} />
                    <span>הוסף כרטיס אשראי למיפוי</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </SettingsSection>

        {/* ============ 4. Data sync & sharing ============ */}
        <SettingsSection title="סנכרון ושיתוף נתונים">
          {/* Financial Advisor & Custom Excel */}
          <div onClick={() => setIsAdvisorModalOpen(true)} className={ROW_CLICKABLE}>
            <div className="flex items-center gap-3 min-w-0">
              <div className={ICON_CHIP}><FileSpreadsheet size={18} /></div>
              <RowText
                title="חיבור ליועץ פיננסי ואקסל מותאם"
                description="הזנת קוד יועץ, התאמת קטגוריות והורדת דוח אקסל בפורמט שהיועץ שלך דורש"
                badges={<span className="bg-blue-100 text-blue-700 text-[10px] font-bold px-2 py-0.5 rounded-full">ללקוחות יועצים</span>}
              />
            </div>
            <span className={`${ACTION_PILL} max-w-[40%] truncate`}>{currentAdvisorLabel}</span>
          </div>

          {/* Google Sheets Sync */}
          <div onClick={() => setIsGSheetModalOpen(true)} className={ROW_CLICKABLE}>
            <div className="flex items-center gap-3 min-w-0">
              <div className={ICON_CHIP}><Database size={18} /></div>
              <RowText title="סנכרון נתונים (Google Sheets)" description="חיבור גיליון Google Sheets, סנכרון בזמן אמת וייצוא נתונים" />
            </div>
            <button
              type="button"
              className={gSheetConnected
                ? 'min-h-[36px] shrink-0 flex items-center justify-center font-bold text-xs px-3 py-1.5 rounded-xl border shadow-2xs bg-emerald-50 text-emerald-700 border-emerald-200 cursor-pointer c2s-btn-tap active:scale-[0.98]'
                : `${ACTION_PILL} cursor-pointer c2s-btn-tap active:scale-[0.98]`}
            >
              {gSheetConnected ? 'מחובר ✅' : 'הגדר'}
            </button>
          </div>
        </SettingsSection>

        {/* ============ 5. Privacy & legal ============ */}
        <SettingsSection title="פרטיות ומידע">
          {/* Privacy Policy (App Store & Google Play mandatory) */}
          <Link href="/privacy" className={ROW_CLICKABLE}>
            <div className="flex items-center gap-3 min-w-0">
              <div className={ICON_CHIP}><ShieldCheck size={18} /></div>
              <RowText title="מדיניות פרטיות והגנת מידע" description="אבטחת מידע, סריקות עו״ש, תנאי שימוש וזכויות משתמש" />
            </div>
            <span className={ACTION_PILL}>
              צפה <ExternalLink size={12} />
            </span>
          </Link>
        </SettingsSection>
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
      {saveOverlay}
    </div>
  );
}
