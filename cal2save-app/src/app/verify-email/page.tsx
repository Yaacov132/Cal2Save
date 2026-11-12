'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { 
  Mail, 
  CheckCircle2, 
  AlertCircle, 
  RefreshCw, 
  LogOut, 
  ShieldCheck, 
  Sparkles,
  ArrowRight,
  ExternalLink
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import Logo from '@/components/Logo';

export default function VerifyEmailPage() {
  const router = useRouter();
  const { user, firebaseUser, reloadUser, sendVerificationEmail, logout, loading } = useAuth();

  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [checking, setChecking] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);
  const pollingRef = useRef<NodeJS.Timeout | null>(null);

  // Cooldown timer
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  // Check verification logic
  const checkStatus = async (showFeedback = false) => {
    if (checking || isSuccess) return;
    setChecking(true);
    try {
      await reloadUser();
      const verified = Boolean(firebaseUser?.emailVerified || user?.emailVerified);
      if (verified) {
        setIsSuccess(true);
        setStatusNotice({
          type: 'success',
          text: 'מעולה! כתובת האימייל אומתה בהצלחה. מעביר אותך לאפליקציה...'
        });
        setTimeout(() => {
          router.replace('/');
        }, 1500);
      } else if (showFeedback) {
        setStatusNotice({
          type: 'info',
          text: 'האימייל טרם אומת. אם כבר לחצת על הקישור במייל, המתן מספר שניות ונסה שוב.'
        });
      }
    } catch (e) {
      console.warn('Verification check notice:', e);
    } finally {
      setChecking(false);
    }
  };

  // Auto-polling every 3.5 seconds
  useEffect(() => {
    if (!user || isSuccess) return;

    // Initial check
    if (firebaseUser?.emailVerified || user?.emailVerified) {
      setIsSuccess(true);
      router.replace('/');
      return;
    }

    pollingRef.current = setInterval(() => {
      checkStatus(false);
    }, 3500);

    return () => {
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
      }
    };
  }, [user, firebaseUser?.emailVerified, isSuccess]);

  const handleResend = async () => {
    if (resendCooldown > 0 || resending) return;
    setResending(true);
    setStatusNotice(null);
    try {
      const res = await sendVerificationEmail();
      if (res.success) {
        setResendCooldown(45);
        setStatusNotice({
          type: 'success',
          text: 'מייל אימות חדש נשלח בהצלחה! אנא בדוק את תיבת הדואר שלך (כולל תיקיית הספאם / קידומי מכירות).'
        });
      } else {
        setStatusNotice({
          type: 'error',
          text: res.error || 'שגיאה בשליחת מייל אימות. אנא המתן מספר שניות ונסה שוב.'
        });
      }
    } catch (err: any) {
      setStatusNotice({
        type: 'error',
        text: err?.message || 'שגיאה בשליחת מייל אימות.'
      });
    } finally {
      setResending(false);
    }
  };

  const handleLogout = async () => {
    if (pollingRef.current) clearInterval(pollingRef.current);
    await logout();
    router.replace('/auth');
  };

  if (loading) {
    return null;
  }

  // If not logged in at all, redirect to auth
  if (!user) {
    if (typeof window !== 'undefined') router.replace('/auth');
    return null;
  }

  const emailAddress = user.email || firebaseUser?.email || '';

  return (
    <div className="w-full min-h-full flex flex-col justify-start sm:justify-center items-center px-4 py-2 sm:py-6 pb-20 sm:pb-8 relative z-10" dir="rtl">
      {/* Container Card */}
      <div className="w-full max-w-md bg-white border border-slate-200/90 rounded-3xl shadow-xl backdrop-blur-md overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 bg-gradient-to-b from-slate-50 to-white border-b border-slate-100 text-center relative">
          <div className="flex justify-center mb-1.5">
            <Logo size="sm" />
          </div>
          <h1 className="text-base sm:text-lg font-black text-slate-800">
            אימות כתובת אימייל
          </h1>
          <p className="text-[11px] text-slate-500">
            השלב האחרון להפעלת החשבון המאובטח שלך
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-3.5 text-right">
          {/* Animated Mail Graphic */}
          <div className="flex flex-col items-center text-center space-y-2">
            <div className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl flex items-center justify-center shadow-md transition-all ${
              isSuccess 
                ? 'bg-emerald-500 text-white animate-bounce' 
                : 'bg-gradient-to-br from-blue-500 to-indigo-600 text-white'
            }`}>
              {isSuccess ? (
                <CheckCircle2 size={30} />
              ) : (
                <div className="relative">
                  <Mail size={28} className="animate-pulse" />
                  <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-amber-400 border-2 border-white rounded-full animate-ping" />
                </div>
              )}
            </div>

            <div>
              <h2 className="text-sm sm:text-base font-black text-slate-800">
                {isSuccess ? 'החשבון אומת בהצלחה!' : 'נשלח קישור אימות למייל שלך'}
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5 max-w-xs mx-auto leading-tight">
                {isSuccess
                  ? 'האימייל שלך אושר. המערכת מכינה עבורך את הדאשבורד...'
                  : 'כדי להבטיח את סנכרון הנתונים, לחץ על הקישור שנשלח לכתובת:'}
              </p>
            </div>

            {/* Email Address Display Box */}
            <div className="w-full bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-400 font-bold shrink-0 text-[11px]">נשלח אל:</span>
              <span className="font-mono font-bold text-blue-700 truncate dir-ltr select-all text-xs" dir="ltr">
                {emailAddress}
              </span>
            </div>
          </div>

          {/* Feedback Notices */}
          {statusNotice && (
            <div className={`p-2.5 rounded-xl text-xs flex items-start gap-2 animate-in fade-in duration-300 ${
              statusNotice.type === 'success'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold'
                : statusNotice.type === 'error'
                ? 'bg-rose-50 border border-rose-200 text-rose-800 font-medium'
                : 'bg-blue-50 border border-blue-200 text-blue-800 font-medium'
            }`}>
              {statusNotice.type === 'success' ? (
                <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" />
              ) : statusNotice.type === 'error' ? (
                <AlertCircle size={15} className="text-rose-600 shrink-0 mt-0.5" />
              ) : (
                <RefreshCw size={15} className="text-blue-600 shrink-0 mt-0.5" />
              )}
              <span className="leading-relaxed text-[11px]">{statusNotice.text}</span>
            </div>
          )}

          {/* Instructions Box */}
          <div className="bg-amber-50/80 border border-amber-200/80 p-2.5 sm:p-3 rounded-xl text-[10.5px] text-amber-900 leading-relaxed space-y-1">
            <p className="font-bold flex items-center gap-1.5 text-amber-950 text-[11px]">
              <span>💡</span> לא מוצא את המייל?
            </p>
            <ul className="list-disc list-inside space-y-0.5 text-amber-900/90 pr-1">
              <li>בדוק את תיקיית <strong>דואר הזבל (Spam)</strong> או <strong>קידומי מכירות</strong>.</li>
              <li>ההודעה נשלחת מאת <strong>Firebase / Cal2Save</strong>.</li>
              <li>העמוד בודק את האימות אוטומטית ברקע ברגע שתלחץ על הקישור!</li>
            </ul>
          </div>

          {/* Action Buttons */}
          <div className="space-y-2 pt-0.5">
            {/* Direct Continue to App / Dashboard Button */}
            <button
              onClick={() => router.replace('/')}
              className="c2s-btn-tap active:scale-[0.98] w-full py-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-extrabold rounded-xl shadow-md transition-all text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer min-h-[46px]"
            >
              <span>המשך לאפליקציה (דלג בינתיים)</span>
              <ArrowRight size={16} />
            </button>

            {/* Manual Check / Refresh */}
            <button
              onClick={() => checkStatus(true)}
              disabled={checking || isSuccess}
              className="c2s-btn-tap active:scale-[0.98] w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-bold rounded-xl shadow-xs transition-all text-xs flex items-center justify-center gap-2 cursor-pointer min-h-[42px]"
            >
              <RefreshCw size={14} className={checking ? 'animate-spin' : ''} />
              <span>{checking ? 'בודק אימות מול הענן...' : 'בדקתי ואימתתי / רענן כעת'}</span>
            </button>

            {/* Resend Verification Email */}
            <button
              onClick={handleResend}
              disabled={resendCooldown > 0 || resending || isSuccess}
              className="c2s-btn-tap active:scale-[0.98] w-full py-2.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-slate-700 font-bold rounded-xl border border-slate-200 transition-all text-xs flex items-center justify-center gap-2 cursor-pointer min-h-[42px] tabular-nums"
            >
              <Mail size={14} />
              <span>
                {resendCooldown > 0
                  ? <>שליחה חוזרת זמינה בעוד <span dir="ltr">{resendCooldown}</span> שניות</>
                  : resending
                  ? 'שולח מייל חדש...'
                  : 'שלח שוב מייל אימות'}
              </span>
            </button>

            {/* Logout / Switch Email */}
            <button
              onClick={handleLogout}
              className="c2s-btn-tap active:scale-[0.98] w-full py-2 text-slate-400 hover:text-rose-600 text-[11px] font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer min-h-[38px]"
            >
              <LogOut size={12} />
              <span>טעית בכתובת המייל? התנתק והירשם מחדש</span>
            </button>
          </div>
        </div>

        {/* Security Footer */}
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 text-center text-[10px] text-slate-400 flex items-center justify-center gap-1.5">
          <ShieldCheck size={13} className="text-emerald-600" />
          <span>אימות האימייל מבטיח הגנה על החשבון וסנכרון מלא בענן</span>
        </div>
      </div>
    </div>
  );
}
