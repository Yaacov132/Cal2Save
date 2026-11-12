'use client';

import React, { Suspense, useState, useEffect } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
  ShieldCheck, 
  CreditCard, 
  Lock, 
  CheckCircle2, 
  AlertCircle, 
  Loader2, 
  ArrowRight,
  ExternalLink,
  Sparkles,
  Info
} from 'lucide-react';
import Logo from '@/components/Logo';
import { exchangeCheckoutCode, processWebPayment, UserSubscription } from '@/services/subscriptionService';
import { useAuth } from '@/context/AuthContext';
import { useSubscription } from '@/context/SubscriptionContext';

function CheckoutContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const code = searchParams.get('code');

  const { user } = useAuth();
  const { refreshSubscription } = useSubscription();

  const [loadingSession, setLoadingSession] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [sessionData, setSessionData] = useState<any>(null);

  // Form states
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [testScenario, setTestScenario] = useState<'success' | 'decline' | 'expired'>('success');

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [paymentSuccess, setPaymentSuccess] = useState<boolean>(false);
  const [completedOrder, setCompletedOrder] = useState<any>(null);

  // 1. Exchange one-time code on page load
  useEffect(() => {
    let isMounted = true;

    async function initSession() {
      // If code is provided in URL, exchange it via server
      if (code) {
        const res = await exchangeCheckoutCode(code);
        if (!isMounted) return;

        if (res.success && res.data) {
          setSessionData(res.data);
          setLoadingSession(false);
        } else {
          setSessionError(res.error || 'קוד הרכישה אינו תקף, פג תוקפו או שכבר נוצל');
          setLoadingSession(false);
        }
      } else {
        // Direct web access by logged-in user
        if (user) {
          setSessionData({
            uid: user.uid,
            email: user.email,
            returnUrl: typeof window !== 'undefined' ? `${window.location.origin}/subscription` : 'cal2save://subscription-return'
          });
          setLoadingSession(false);
        } else {
          setSessionError('סשן התשלום דורש כניסה לחשבון או קוד רכישה מאומת');
          setLoadingSession(false);
        }
      }
    }

    initSession();

    return () => {
      isMounted = false;
    };
  }, [code, user]);

  // Quick autofill test buttons (Sandbox Terminal)
  const setTestCard = (scenario: 'success' | 'decline' | 'expired') => {
    setTestScenario(scenario);
    setCardHolder('ישראל ישראלי');
    setTermsAccepted(true);

    if (scenario === 'success') {
      setCardNumber('4580 4092 1111 4092');
      setCardExpiry('12/29');
      setCardCvv('789');
    } else if (scenario === 'decline') {
      setCardNumber('4000 0000 0000 0002');
      setCardExpiry('08/28');
      setCardCvv('123');
    } else if (scenario === 'expired') {
      setCardNumber('4000 0000 0000 0033');
      setCardExpiry('01/22');
      setCardCvv('456');
    }
  };

  // Submit payment
  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaymentError(null);

    if (!termsAccepted) {
      setPaymentError('נא לאשר את תנאי המנוי והחיוב החודשי');
      return;
    }

    setSubmitting(true);

    try {
      const cardLast4 = cardNumber.replace(/\s+/g, '').slice(-4) || '4092';

      const res = await processWebPayment({
        sessionCode: code || undefined,
        cardLast4,
        scenario: testScenario,
        termsAccepted: true
      });

      if (res.success) {
        setPaymentSuccess(true);
        setCompletedOrder({
          orderId: res.orderId,
          cardLast4,
          amount: 19.90,
          nextPeriodEnd: res.subscription?.currentPeriodEnd
        });
        await refreshSubscription();
      } else {
        setPaymentError(res.error || 'התשלום נדחה על ידי חברת האשראי');
      }
    } catch (err: any) {
      setPaymentError(err?.message || 'תקלה בלתי צפויה בסליקה');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingSession) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-4 text-center">
        <Loader2 className="animate-spin text-blue-600 mb-3" size={36} />
        <p className="text-sm font-bold text-slate-700">מאמת ומכין סשן תשלום מאובטח...</p>
        <p className="text-xs text-slate-400 mt-1">אין צורך להזין מחדש סיסמה או פרטי התחברות</p>
      </div>
    );
  }

  if (sessionError) {
    return (
      <div className="max-w-md mx-auto my-12 p-6 bg-white rounded-3xl border border-slate-200 shadow-sm text-center space-y-4" dir="rtl">
        <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
          <AlertCircle size={28} />
        </div>
        <h2 className="text-lg font-black text-slate-800">קישור התשלום אינו תקף</h2>
        <p className="text-xs text-slate-500 leading-relaxed">{sessionError}</p>
        <div className="pt-2">
          <Link
            href="/subscription"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white font-bold text-xs hover:bg-blue-700 transition-colors"
          >
            חזרה לאפליקציה להפקת קוד חדש
          </Link>
        </div>
      </div>
    );
  }

  // Success Screen
  if (paymentSuccess) {
    return (
      <div className="max-w-md mx-auto my-8 p-6 sm:p-8 bg-white rounded-3xl border border-slate-200/90 shadow-xl text-center space-y-5 animate-in fade-in" dir="rtl">
        <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-inner">
          <CheckCircle2 size={36} />
        </div>

        <div>
          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-100">
            התשלום בוצע בהצלחה!
          </span>
          <h2 className="text-2xl font-black text-slate-800 mt-2">מזל טוב! מנוי Cal2Save פעיל</h2>
          <p className="text-xs text-slate-500 mt-1">המנוי שלך הופעל בהצלחה ומזוהה בכל המכשירים שלך.</p>
        </div>

        {/* Receipt Box */}
        <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 text-xs space-y-2 text-right tabular-nums">
          <div className="flex justify-between text-slate-600">
            <span>מספר אסמכתא:</span>
            <span className="font-mono font-bold text-slate-800" dir="ltr">{completedOrder?.orderId || 'TRAN-SUCCESS'}</span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>סכום שחויב:</span>
            <span className="font-bold text-slate-800" dir="ltr">₪19.90</span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>אמצעי תשלום:</span>
            <span className="font-mono text-slate-800" dir="ltr">**** {completedOrder?.cardLast4 || '4092'}</span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>מועד החידוש הבא:</span>
            <span className="font-bold text-slate-800" dir="ltr">
              {completedOrder?.nextPeriodEnd ? new Date(completedOrder.nextPeriodEnd).toLocaleDateString('he-IL') : 'בעוד חודש'}
            </span>
          </div>
        </div>

        {/* Action Buttons to return to App */}
        <div className="space-y-2 pt-2">
          <a
            href="cal2save://subscription-return?status=success"
            className="c2s-btn-tap active:scale-[0.98] w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold py-3 px-4 rounded-xl shadow-md text-xs transition-all min-h-[46px]"
          >
            חזרה לאפליקציית Cal2Save
          </a>
          <Link
            href="/"
            className="c2s-btn-tap active:scale-[0.98] w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors min-h-[42px]"
          >
            או המשך לשימוש בדפדפן
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-lg mx-auto px-4 py-6 sm:py-10 space-y-5 animate-in fade-in" dir="rtl">
      
      {/* Brand & Security Header */}
      <div className="text-center space-y-2">
        <div className="flex justify-center select-none">
          <Logo size="lg" />
        </div>
        <h1 className="text-xl sm:text-2xl font-black text-slate-800 flex items-center justify-center gap-2">
          <Lock size={20} className="text-emerald-600 shrink-0" />
          עמוד תשלום מאובטח (Tranzila)
        </h1>
        <p className="text-xs text-slate-500">
          סליקה בתקן PCI-DSS Level 1 • הצפנה מתקדמת 256-bit
        </p>
      </div>

      {/* Order Summary Card */}
      <div className="bg-white border border-slate-200/90 rounded-3xl p-5 shadow-xs space-y-3">
        <div className="flex justify-between items-center border-b border-slate-100 pb-3">
          <div>
            <h2 className="font-black text-slate-800 text-sm">Cal2Save פרימיום חודשי</h2>
            <p className="text-[11px] text-slate-400">חשבון משויך: <span dir="ltr">{sessionData?.email || user?.email || 'משתמש Cal2Save'}</span></p>
          </div>
          <div className="text-left">
            <span className="text-lg font-black text-blue-600 tabular-nums" dir="ltr">₪19.90</span>
            <span className="text-[10px] text-slate-400 block">/ חודש</span>
          </div>
        </div>

        <div className="text-[11px] text-slate-500 space-y-1 tabular-nums">
          <div className="flex justify-between">
            <span>חיוב מיידי:</span>
            <span className="font-bold text-slate-700" dir="ltr">₪19.90</span>
          </div>
          <div className="flex justify-between">
            <span>תדירות חיוב:</span>
            <span className="text-slate-700">מתחדש מדי חודש</span>
          </div>
          <div className="flex justify-between">
            <span>מדיניות ביטול:</span>
            <span className="text-emerald-600 font-medium">ביטול בקליק אחד בכל עת ללא התחייבות</span>
          </div>
        </div>
      </div>

      {/* Sandbox Test Banner */}
      <div className="bg-amber-50 border border-amber-200/80 rounded-2xl p-4 text-xs space-y-2.5">
        <div className="flex items-center gap-1.5 font-bold text-amber-900">
          <Info size={16} className="text-amber-600 shrink-0" />
          <span>מסוף בדיקות טרנזילה (Sandbox)</span>
        </div>
        <p className="text-amber-800/90 text-[11px] leading-relaxed">
          מסוף זה מוגדר כסביבת בדיקות מורשית. לא יבוצע שום חיוב בכרטיס אשראי אמיתי.
          ניתן לבחור תרחיש בדיקה לבדיקת התהליך:
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={() => setTestCard('success')}
            className={`c2s-btn-tap active:scale-[0.98] px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer min-h-[36px] ${
              testScenario === 'success' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            ✓ אישור עסקה תקין (000)
          </button>
          <button
            type="button"
            onClick={() => setTestCard('decline')}
            className={`c2s-btn-tap active:scale-[0.98] px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer min-h-[36px] ${
              testScenario === 'decline' ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            ✗ סירוב כרטיס (004)
          </button>
          <button
            type="button"
            onClick={() => setTestCard('expired')}
            className={`c2s-btn-tap active:scale-[0.98] px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer min-h-[36px] ${
              testScenario === 'expired' ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            ! כרטיס שפג תוקפו (033)
          </button>
        </div>
      </div>

      {/* Payment Form */}
      <form onSubmit={handleSubmitPayment} className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3 text-slate-800">
          <CreditCard size={18} className="text-blue-600 shrink-0" />
          <h3 className="font-black text-sm">פרטי אמצעי תשלום</h3>
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className="font-bold text-slate-700 block mb-1">שם בעל/ת הכרטיס</label>
            <input
              type="text"
              required
              placeholder="ישראל ישראלי"
              value={cardHolder}
              onChange={(e) => setCardHolder(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-200 focus:outline-none focus:border-blue-500 bg-slate-50/50 min-h-[44px]"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">מספר כרטיס אשראי</label>
            <input
              type="text"
              required
              dir="ltr"
              placeholder="4580 **** **** 4092"
              value={cardNumber}
              onChange={(e) => setCardNumber(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-200 focus:outline-none focus:border-blue-500 bg-slate-50/50 font-mono tabular-nums text-left min-h-[44px]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">תוקף (MM/YY)</label>
              <input
                type="text"
                required
                dir="ltr"
                placeholder="12/29"
                value={cardExpiry}
                onChange={(e) => setCardExpiry(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-200 focus:outline-none focus:border-blue-500 bg-slate-50/50 font-mono tabular-nums text-center min-h-[44px]"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">ספרות בגב הכרטיס (CVV)</label>
              <input
                type="password"
                maxLength={4}
                required
                dir="ltr"
                placeholder="•••"
                value={cardCvv}
                onChange={(e) => setCardCvv(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-200 focus:outline-none focus:border-blue-500 bg-slate-50/50 font-mono tabular-nums text-center min-h-[44px]"
              />
            </div>
          </div>
        </div>

        {/* Mandatory User Consent Checkbox */}
        <div className="pt-2 border-t border-slate-100">
          <label className="flex items-start gap-2.5 cursor-pointer select-none py-1">
            <input
              type="checkbox"
              required
              checked={termsAccepted}
              onChange={(e) => setTermsAccepted(e.target.checked)}
              className="mt-0.5 rounded text-blue-600 focus:ring-blue-500 h-4 w-4 shrink-0"
            />
            <span className="text-[11px] text-slate-600 leading-relaxed">
              אני מאשר/ת את תנאי המנוי, חיוב חודשי אוטומטי של <span dir="ltr" className="tabular-nums font-bold">₪19.90</span>, ומאשר/ת שקראתי את מדיניות הביטול לפיה ניתן לבטל את המנוי בכל עת.
            </span>
          </label>
        </div>

        {paymentError && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs flex items-start gap-2">
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <span>{paymentError}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || !termsAccepted}
          className="c2s-btn-tap active:scale-[0.98] w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold py-3.5 px-4 rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 text-xs sm:text-sm min-h-[48px]"
        >
          {submitting ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              <span>מבצע סליקה מאובטחת...</span>
            </>
          ) : (
            <>
              <Lock size={16} />
              <span>אישור תשלום <span dir="ltr" className="tabular-nums">₪19.90</span> והפעלת מנוי</span>
            </>
          )}
        </button>

        <p className="text-[10px] text-center text-slate-400">
          הסליקה מבוצעת במסוף בדיקות מאושר בתקן PCI-DSS. פרטי כרטיס מלאים אינם נשמרים אצלנו.
        </p>
      </form>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense fallback={
      <div className="min-h-[70vh] flex items-center justify-center p-4">
        <Loader2 className="animate-spin text-blue-600" size={32} />
      </div>
    }>
      <CheckoutContent />
    </Suspense>
  );
}
