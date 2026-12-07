'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  UserCheck,
  Building2,
  Lock,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Loader2,
  Trash2,
  Info,
  Calendar,
  FileSpreadsheet,
  HelpCircle,
  ExternalLink,
  MessageSquareText
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useApp } from '@/context/TransactionContext';
import {
  lookupAdvisorByCode,
  linkClientToAdvisor,
  normalizeAdvisorCode,
  unlinkClientFromAdvisor,
  getActiveClientAdvisorLink,
  subscribeClientActiveLink,
  hasUnreadAdvisorActivity,
  markAdvisorActivitySeen
} from '@/services/advisorClientsService';
import { AdvisorProfile } from '@/services/advisorExcelService';
import ClientAdvisorTasksCard from '@/components/ClientAdvisorTasksCard';

export default function AdvisorLinkPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { transactions, sharedBudgets, totalIncome, totalExpenses, currentMonth } = useApp();

  const [inputCode, setInputCode] = useState('');
  const [shareHistory, setShareHistory] = useState<'current_year' | 'full_history'>('current_year');

  const [isLoading, setIsLoading] = useState(true);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isLinking, setIsLinking] = useState(false);
  const [isUnlinking, setIsUnlinking] = useState(false);

  const [activeLink, setActiveLink] = useState<any | null>(null);
  const [matchedAdvisor, setMatchedAdvisor] = useState<AdvisorProfile | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [showUnlinkConfirm, setShowUnlinkConfirm] = useState(false);

  // Live copy of the link doc (notes, unread tracking). Kept apart from activeLink so the
  // existing link/unlink flow is unchanged.
  const [liveLink, setLiveLink] = useState<(Record<string, any> & { linkId: string }) | null>(null);
  const [seenError, setSeenError] = useState<string | null>(null);
  // clientSeenAdvisorAt as it was when this visit started: anything newer is marked "חדש"
  const seenBeforeRef = React.useRef<string | null>(null);
  const markingRef = React.useRef(false);

  useEffect(() => {
    if (!user?.uid) return;
    seenBeforeRef.current = null;
    return subscribeClientActiveLink(user.uid, link => {
      if (link && seenBeforeRef.current === null) seenBeforeRef.current = String(link.clientSeenAdvisorAt || '');
      setLiveLink(link);
    });
  }, [user?.uid]);

  // Opening the page marks the advisor's notes/tasks as seen (clears the sidebar badge)
  useEffect(() => {
    if (!liveLink || !hasUnreadAdvisorActivity(liveLink) || markingRef.current) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    markingRef.current = true;
    markAdvisorActivitySeen(liveLink.linkId, liveLink.advisorActivityAt)
      .then(() => setSeenError(null))
      .catch(err => {
        console.warn('Mark advisor activity seen failed:', err);
        setSeenError('לא הצלחנו לסמן את העדכונים מהיועץ כנקראו, ולכן הסימון בתפריט עשוי להישאר. נסה לרענן את הדף.');
      })
      .finally(() => { markingRef.current = false; });
  }, [liveLink]);

  // Load existing advisor link for logged-in user
  useEffect(() => {
    async function loadLink() {
      if (!user) {
        setIsLoading(false);
        return;
      }
      try {
        const link = await getActiveClientAdvisorLink(user.uid);
        setActiveLink(link);
      } catch (e) {
        console.warn('Error loading active advisor link:', e);
      } finally {
        setIsLoading(false);
      }
    }
    loadLink();

    // Re-read when the client returns to the app, so new advisor notes show up
    const handleVisible = async () => {
      if (document.visibilityState !== 'visible' || !user) return;
      try {
        const link = await getActiveClientAdvisorLink(user.uid);
        setActiveLink(link);
      } catch {}
    };
    document.addEventListener('visibilitychange', handleVisible);
    return () => document.removeEventListener('visibilitychange', handleVisible);
  }, [user]);

  // Step 1: Client enters name & code and clicks "הצטרף ליועץ"
  const handleVerifyAdvisor = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setMatchedAdvisor(null);

    if (!user) {
      setErrorMessage('יש להתחבר לחשבון כדי להצטרף ליועץ.');
      return;
    }

    const cleanCode = normalizeAdvisorCode(inputCode);

    if (!cleanCode) {
      setErrorMessage('נא להזין את קוד היועץ האישי.');
      return;
    }

    setIsVerifying(true);
    try {
      // 1. Validate Code
      const foundAdvisor = await lookupAdvisorByCode(cleanCode);
      if (!foundAdvisor) {
        setErrorMessage(`קוד היועץ "${cleanCode}" אינו קיים במערכת. אנא ודא את הקוד מול היועץ שלך.`);
        setIsVerifying(false);
        return;
      }

      // 2. The code is the identifier. The next step shows the advisor's name so the
      //    client confirms it is the right person (no need to type the name exactly).
      if (foundAdvisor.advisorUid && foundAdvisor.advisorUid === user.uid) {
        setErrorMessage('זה קוד היועץ שלך. כדי לצרף לקוח, שלח לו את הקוד והוא יזין אותו בחשבון שלו.');
        setIsVerifying(false);
        return;
      }

      // Valid code! Display preview confirmation step
      setMatchedAdvisor(foundAdvisor);
    } catch (err: any) {
      console.error('Verification error:', err);
      setErrorMessage(err.message || 'אירעה שגיאה בבדיקת פרטי היועץ. אנא נסה שוב.');
    } finally {
      setIsVerifying(false);
    }
  };

  // Step 2: Confirm linking after reviewing shared data disclosure
  const handleConfirmLink = async () => {
    if (!user || !matchedAdvisor || isLinking) return;

    setIsLinking(true);
    setErrorMessage(null);

    try {
      const curYear = currentMonth.getFullYear();
      const curMonthIdx = currentMonth.getMonth();
      const monthStr = `${curYear}-${String(curMonthIdx + 1).padStart(2, '0')}`;

      // Calculate recent transactions sample for this month
      const monthTxs = (transactions || []).filter(tx => {
        const d = new Date(tx.date);
        return d.getFullYear() === curYear && d.getMonth() === curMonthIdx;
      });

      const recentFormatted = monthTxs.slice(0, 8).map(tx => ({
        date: tx.date,
        description: tx.merchant || tx.note || 'הוצאה',
        amount: Number(tx.amount) || 0,
        category: tx.category || 'שונות',
        type: tx.type === 'income' ? ('income' as const) : ('expense' as const)
      }));

      // Sum budget limits
      const totalBudgetLimit = (sharedBudgets || []).reduce((sum, b) => sum + (Number(b.limit) || 0), 0);

      const res = await linkClientToAdvisor(
        user.uid,
        {
          name: user.displayName || user.username || 'לקוח Cal2Save',
          email: user.email,
          phone: (user as any).phone || '',
          activeMonth: monthStr,
          totalIncome: totalIncome || 0,
          totalExpenses: totalExpenses || 0,
          budgetLimit: totalBudgetLimit > 0 ? totalBudgetLimit : undefined,
          transactionsCount: monthTxs.length,
          recentTransactions: recentFormatted
        },
        matchedAdvisor.advisorCode,
        '',
        shareHistory,
        matchedAdvisor
      );

      if (!res.success) {
        setErrorMessage(res.error || 'שגיאה בחיבור ליועץ.');
        setIsLinking(false);
        return;
      }

      // Successfully linked!
      const activeData = {
        advisorUid: (matchedAdvisor as any).advisorUid || matchedAdvisor.id,
        advisorCode: matchedAdvisor.advisorCode,
        advisorName: matchedAdvisor.name,
        advisorFirm: matchedAdvisor.firmName || matchedAdvisor.name,
        advisorEmail: matchedAdvisor.email || '',
        advisorPhone: matchedAdvisor.phone || '',
        linkedAt: new Date().toISOString(),
        active: true,
        shareHistory
      };

      setActiveLink(activeData);
      setMatchedAdvisor(null);
      setInputCode('');
      setSuccessMessage(`השיוך ליועץ "${matchedAdvisor.name}" בוצע בהצלחה! היועץ יכול כעת לצפות בנתוניך.`);
    } catch (err: any) {
      console.error('Linking error:', err);
      setErrorMessage(err.message || 'אירעה שגיאה בביצוע השיוך. אנא נסה שוב.');
    } finally {
      setIsLinking(false);
    }
  };

  // Unlink client from current advisor
  const handleUnlink = async () => {
    if (!user || isUnlinking) return;
    setIsUnlinking(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      await unlinkClientFromAdvisor(user.uid, activeLink?.advisorUid);
      setActiveLink(null);
      setShowUnlinkConfirm(false);
      setSuccessMessage('השיוך ליועץ הוסר בהצלחה. הגישה לנתוניך נחסמה מיד.');
    } catch (err: any) {
      console.error('Unlink error:', err);
      setErrorMessage(err?.message || 'אירעה שגיאה בהסרת השיוך.');
    } finally {
      setIsUnlinking(false);
    }
  };

  // Notes/tasks come from the live link doc when available
  const advisorNotes: string = (liveLink?.advisorNotes ?? activeLink?.advisorNotes ?? '') as string;
  const seenBefore = seenBeforeRef.current || '';
  const notesAreNew = Boolean(advisorNotes.trim())
    && Boolean(liveLink?.advisorNotesUpdatedAt)
    && String(liveLink?.advisorNotesUpdatedAt) > seenBefore;
  const currentLinkId: string = liveLink?.linkId
    || (activeLink?.advisorUid && user?.uid ? `${activeLink.advisorUid}_${user.uid}` : '');

  return (
    <div className="w-full max-w-2xl mx-auto p-4 md:p-8 space-y-6 pb-24 md:pb-8 animate-in fade-in duration-300" dir="rtl">
      
      {/* Top Header */}
      <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 rounded-3xl p-6 text-white shadow-xl relative overflow-hidden border border-slate-700/60">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-blue-600/40 border border-blue-400/40 flex items-center justify-center text-white shrink-0">
            <UserCheck size={24} />
          </div>
          <div>
            <span className="bg-blue-500/20 text-blue-300 border border-blue-400/40 text-[10.5px] font-black px-2.5 py-0.5 rounded-full inline-block mb-1">
              ליווי פיננסי • שיוך לקוח
            </span>
            <h1 className="text-xl md:text-2xl font-black tracking-tight">השתייכות ליועץ</h1>
          </div>
        </div>
        <p className="text-xs text-slate-300 mt-2 leading-relaxed">
          חיבור החשבון האישי שלך ליועץ הפיננסי המלווה אותך. היועץ יוכל לעקוב אחר תזרים המזומנים שלך ולהפיק דוחות מותאמים אישית.
        </p>
      </div>

      {/* Messages */}
      {errorMessage && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-start gap-2.5 animate-in fade-in">
          <AlertCircle size={18} className="text-rose-600 shrink-0 mt-0.5" />
          <p className="leading-relaxed">{errorMessage}</p>
        </div>
      )}

      {successMessage && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-start gap-2.5 animate-in fade-in">
          <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
          <p className="leading-relaxed">{successMessage}</p>
        </div>
      )}

      {/* Loading state */}
      {isLoading ? (
        <div className="p-12 text-center text-slate-400 flex flex-col items-center justify-center gap-3">
          <Loader2 size={28} className="animate-spin text-blue-600" />
          <p className="text-xs font-bold">טוען נתוני שיוך ליועץ...</p>
        </div>
      ) : activeLink && activeLink.active ? (
        /* ALREADY LINKED VIEW */
        <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white font-black text-lg flex items-center justify-center shadow-xs">
                {activeLink.advisorName?.charAt(0) || 'י'}
              </div>
              <div>
                <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full inline-block">
                  משויך פעיל ✅
                </span>
                <h3 className="text-lg font-black text-slate-900 mt-1">{activeLink.advisorName}</h3>
                {activeLink.advisorFirm && (
                  <p className="text-xs text-slate-500 font-bold">{activeLink.advisorFirm}</p>
                )}
              </div>
            </div>

            <div className="text-left font-mono">
              <span className="text-[10px] text-slate-400 block font-sans">קוד יועץ:</span>
              <strong dir="ltr" className="text-sm font-black text-blue-900 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200 block">
                {activeLink.advisorCode}
              </strong>
            </div>
          </div>

          {seenError && (
            <p className="text-[11px] text-rose-700 font-bold bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5" role="alert">{seenError}</p>
          )}

          {/* Notes written by the advisor (read-only for the client) */}
          <div className={`rounded-2xl p-4 space-y-2 border ${notesAreNew ? 'bg-amber-50/40 border-amber-300 ring-2 ring-amber-200/60' : 'bg-blue-50/60 border-blue-200'}`}>
            <h4 className="font-black text-xs text-blue-950 flex items-center gap-1.5">
              <MessageSquareText size={16} className="text-blue-600 shrink-0" />
              <span>הערות מהיועץ שלך</span>
              {notesAreNew && (
                <span className="bg-rose-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full">חדש</span>
              )}
            </h4>
            {typeof advisorNotes === 'string' && advisorNotes.trim() ? (
              <p dir="auto" className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap break-words bg-white border border-blue-100 rounded-xl p-3">
                {advisorNotes}
              </p>
            ) : (
              <p className="text-xs text-slate-500 leading-relaxed">
                עדיין אין הערות. כשהיועץ יכתוב לך דגשים, המלצות או משימות, הן יופיעו כאן.
              </p>
            )}
          </div>

          {/* Goals / tasks from the advisor */}
          {currentLinkId && (
            <ClientAdvisorTasksCard linkId={currentLinkId} seenBefore={seenBeforeRef.current || ''} />
          )}

          {/* Details of shared data */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
            <h4 className="font-bold text-xs text-slate-800 flex items-center gap-1.5">
              <ShieldCheck size={16} className="text-emerald-600 shrink-0" />
              <span>פרטי השיתוף והרשאות הגישה:</span>
            </h4>
            <ul className="text-xs text-slate-600 space-y-1.5 pr-5 list-disc leading-relaxed">
              <li>היועץ רואה את סיכומי ההכנסות, ההוצאות והמאזן החודשי שלך.</li>
              <li>היועץ יכול להפיק דוח אקסל מותאם אישית הכולל את תנועותיך בלבד.</li>
              <li>
                תקופת היסטוריה משותפת:{' '}
                <strong className="text-slate-800">
                  {activeLink.shareHistory === 'full_history' ? 'היסטוריה מלאה' : 'החל משנת 2026 (שנה שוטפת)'}
                </strong>
              </li>
              <li>מועד ביצוע השיוך: <span dir="ltr" className="tabular-nums font-bold">{new Date(activeLink.linkedAt).toLocaleDateString('he-IL')}</span></li>
            </ul>
          </div>

          {/* Remove Link Button */}
          {!showUnlinkConfirm ? (
            <div className="pt-2 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
              <span className="text-[11px] text-slate-400">
                מעוניין להפסיק את הליווי או להחליף יועץ?
              </span>
              <button
                type="button"
                onClick={() => setShowUnlinkConfirm(true)}
                className="c2s-btn-tap active:scale-[0.98] px-4 py-2.5 text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 min-h-[40px]"
              >
                <Trash2 size={14} />
                <span>הסר שיוך ליועץ</span>
              </button>
            </div>
          ) : (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl space-y-3 animate-in fade-in">
              <p className="text-xs text-rose-800 font-bold leading-relaxed">
                האם אתה בטוח שברצונך להסיר את השיוך? היועץ לא יוכל יותר לצפות בנתונים שלך או להפיק דוחות חדשים.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowUnlinkConfirm(false)}
                  className="c2s-btn-tap active:scale-[0.98] px-3.5 py-2 bg-white border border-slate-200 text-slate-700 text-xs font-bold rounded-xl min-h-[38px] cursor-pointer"
                >
                  ביטול
                </button>
                <button
                  type="button"
                  disabled={isUnlinking}
                  onClick={handleUnlink}
                  className="c2s-btn-tap active:scale-[0.98] px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 min-h-[38px] cursor-pointer"
                >
                  {isUnlinking ? <Loader2 size={13} className="animate-spin text-white" /> : <Trash2 size={13} />}
                  <span>אישור הסרת שיוך</span>
                </button>
              </div>
            </div>
          )}
        </div>
      ) : matchedAdvisor ? (
        /* STEP 2: VERIFICATION & DATA SHARING DISCLOSURE */
        <div className="bg-white border border-blue-200 rounded-3xl p-6 shadow-md space-y-5 animate-in zoom-in-95 duration-200">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white font-black text-xl flex items-center justify-center shrink-0">
                {matchedAdvisor.name.charAt(0)}
              </div>
              <div>
                <span className="text-[10px] text-blue-700 font-bold bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full inline-block">
                  יועץ אומת בהצלחה ✨
                </span>
                <h3 className="text-lg font-black text-slate-900 mt-1">{matchedAdvisor.name}</h3>
                {matchedAdvisor.firmName && (
                  <p className="text-xs text-slate-500 font-bold">{matchedAdvisor.firmName}</p>
                )}
              </div>
            </div>
            <code dir="ltr" className="text-xs font-mono font-black text-blue-900 bg-blue-50 px-3 py-1.5 rounded-xl border border-blue-200">
              {matchedAdvisor.advisorCode}
            </code>
          </div>

          {/* Privacy & Data Sharing Explanation */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
            <h4 className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
              <Info size={15} className="text-blue-600 shrink-0" />
              <span>אילו נתונים ישותפו עם היועץ?</span>
            </h4>
            <ul className="text-xs text-slate-600 space-y-1.5 pr-5 list-disc leading-relaxed">
              <li>סיכומי הכנסות, הוצאות, מאזן חודשי ושיעור חיסכון.</li>
              <li>פירוט תנועות ועסקאות שהוזנו במערכת לצורך ניתוח תקציבי.</li>
              <li>מסגרות התקציב שהוגדרו (או ציון כי טרם הוגדרה מסגרת).</li>
            </ul>

            {/* Sharing Period Selection */}
            <div className="pt-2 border-t border-slate-200/80 space-y-1.5">
              <label className="text-xs font-bold text-slate-800 block">בחר תקופת היסטוריה לשיתוף:</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <label className={`p-3 rounded-xl border cursor-pointer flex items-center gap-2 transition-all min-h-[44px] ${
                  shareHistory === 'current_year'
                    ? 'border-blue-500 bg-blue-50/60 text-blue-900 font-bold'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}>
                  <input
                    type="radio"
                    name="history"
                    checked={shareHistory === 'current_year'}
                    onChange={() => setShareHistory('current_year')}
                    className="text-blue-600 shrink-0"
                  />
                  <span>שנה נוכחית בלבד (משנת 2026)</span>
                </label>

                <label className={`p-3 rounded-xl border cursor-pointer flex items-center gap-2 transition-all min-h-[44px] ${
                  shareHistory === 'full_history'
                    ? 'border-blue-500 bg-blue-50/60 text-blue-900 font-bold'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}>
                  <input
                    type="radio"
                    name="history"
                    checked={shareHistory === 'full_history'}
                    onChange={() => setShareHistory('full_history')}
                    className="text-blue-600 shrink-0"
                  />
                  <span>כל ההיסטוריה השמורה</span>
                </label>
              </div>
            </div>

            <p className="text-[11px] text-slate-400 pt-1">
              🔒 הגישה היא לצפייה ולהפקת דוחות בלבד. תוכל להסיר את השיוך בכל עת במסך זה.
            </p>
          </div>

          {/* Confirm & Cancel Buttons */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={isLinking}
              onClick={() => setMatchedAdvisor(null)}
              className="c2s-btn-tap active:scale-[0.98] px-4 py-2.5 text-xs font-bold text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-all cursor-pointer min-h-[44px]"
            >
              חזור וערוך
            </button>

            <button
              type="button"
              disabled={isLinking}
              onClick={handleConfirmLink}
              className="c2s-btn-tap active:scale-[0.98] px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-black text-xs rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-60 min-h-[44px]"
            >
              {isLinking ? (
                <>
                  <Loader2 size={15} className="animate-spin text-white" />
                  <span>מאשר שיוך ליועץ...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 size={15} />
                  <span>אשר שיוך ליועץ</span>
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        /* STEP 1: INITIAL JOIN FORM - 2 FIELDS & 1 BUTTON */
        <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm space-y-5">
          <div className="space-y-1">
            <h3 className="text-base font-black text-slate-900">הזנת פרטי היועץ</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              הזן את קוד היועץ האישי שנמסר לך על ידו כדי להצטרף לתיק הליווי שלו:
            </p>
          </div>

          <form onSubmit={handleVerifyAdvisor} className="space-y-4">
            {/* Field 2: Advisor Personal Code */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Lock size={14} className="text-blue-600 shrink-0" />
                <span>קוד היועץ האישי *</span>
              </label>
              <input
                type="text"
                required
                dir="ltr"
                value={inputCode}
                onChange={(e) => setInputCode(e.target.value)}
                placeholder="לדוגמה: ADV-7K3QXM"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-3 text-xs sm:text-sm font-mono font-black text-blue-900 text-left focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all placeholder:font-normal tracking-wider min-h-[46px]"
              />
            </div>

            {/* Submit Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={isVerifying}
                className="c2s-btn-tap active:scale-[0.98] w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-black text-xs sm:text-sm rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 min-h-[48px]"
              >
                {isVerifying ? (
                  <>
                    <Loader2 size={15} className="animate-spin text-white" />
                    <span>מאמת נתונים מול היועץ...</span>
                  </>
                ) : (
                  <>
                    <UserCheck size={16} />
                    <span>הצטרף ליועץ</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Helper Note */}
          <div className="p-3.5 bg-blue-50/60 border border-blue-200/80 rounded-2xl flex items-start gap-2 text-xs text-blue-900">
            <Info size={15} className="text-blue-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed text-[11.5px]">
              הקוד מזהה את היועץ. במסך הבא יופיע שם היועץ כדי שתוודא שבחרת באדם הנכון, ותתבקש לאשר את השיתוף לפני שהנתונים ייפתחו בפניו.
            </p>
          </div>
        </div>
      )}

    </div>
  );
}
