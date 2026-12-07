'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import UnifiedHeader from '@/components/UnifiedHeader';
import { useRouter } from 'next/navigation';
import { 
  ShieldCheck, 
  Sparkles, 
  CheckCircle2, 
  CreditCard, 
  Calendar, 
  ExternalLink, 
  AlertCircle, 
  Lock, 
  ArrowRight, 
  RefreshCw, 
  HelpCircle,
  Smartphone,
  Check,
  XCircle,
  Loader2
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useSubscription } from '@/context/SubscriptionContext';
import { CONFIGURED_PLANS, createCheckoutSession, getDaysRemaining } from '@/services/subscriptionService';
import { Capacitor } from '@capacitor/core';
import Logo from '@/components/Logo';

export default function SubscriptionPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { 
    subscription, 
    loading: subLoading, 
    isEntitled, 
    isTrial, 
    trialDaysLeft, 
    refreshSubscription,
    cancelRenewal 
  } = useSubscription();

  const [initiatingCheckout, setInitiatingCheckout] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  // Cancel renewal state
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('לא זקוק לזה כרגע');
  const [canceling, setCanceling] = useState(false);
  const [cancelResult, setCancelResult] = useState<{ success: boolean; message?: string } | null>(null);

  const plan = CONFIGURED_PLANS['cal2save_monthly'];
  const platform = Capacitor.getPlatform(); // 'web' | 'ios' | 'android'
  const isNative = Capacitor.isNativePlatform();
  const isIOS = platform === 'ios';
  const isAndroid = platform === 'android';

  // 1. Primary Purchase Action Handler based on Channel Rules
  const handlePrimaryPurchase = async () => {
    setCheckoutError(null);
    setInitiatingCheckout(true);

    try {
      // Check if user already has an active cross-provider subscription
      if (subscription?.status === 'active' && subscription?.source !== 'tranzila') {
        const sourceName = subscription.source === 'apple_iap' ? 'Apple App Store' : 'Google Play';
        setCheckoutError(`קיים ברשותך כבר מנוי פעיל דרך ${sourceName}. אין צורך לרכוש שוב.`);
        setInitiatingCheckout(false);
        return;
      }

      // If on Web or permitted environment: Initiate secure web checkout handoff
      if (!isNative || platform === 'web') {
        const returnUrl = typeof window !== 'undefined' ? `${window.location.origin}/subscription` : 'cal2save://subscription-return';
        const res = await createCheckoutSession(returnUrl);

        if (res.success && res.checkoutPath) {
          router.push(res.checkoutPath);
        } else {
          setCheckoutError(res.error || 'אירעה שגיאה ביצירת סשן תשלום');
          setInitiatingCheckout(false);
        }
        return;
      }

      // If in iOS Native App (Israel storefront):
      // Apple Guideline 3.1.1 strictly prohibits directing users to external payment without an Apple Entitlement.
      if (isIOS) {
        // Here Apple IAP flow would be invoked via StoreKit / capacitor-in-app-purchase
        setCheckoutError('רכישת מנוי דרך Apple App Store (In-App Purchase) תהיה זמינה בגרסת החנות הקרובה. בינתיים הנך נהנה מתקופת הניסיון של 45 ימים ללא עלות, או מסנכרון מנוי שנרכש באתר.');
        setInitiatingCheckout(false);
        return;
      }

      // If in Android Native App:
      if (isAndroid) {
        setCheckoutError('רכישה דרך Google Play Billing תהיה זמינה בקרוב. בינתיים הנך נהנה מתקופת הניסיון של 45 ימים ללא עלות, או מסנכרון מנוי שנרכש באתר.');
        setInitiatingCheckout(false);
        return;
      }
    } catch (err: any) {
      setCheckoutError(err?.message || 'תקלה בלתי צפויה בהפעלת המנוי');
      setInitiatingCheckout(false);
    }
  };

  // 2. Cancellation Handler
  const handleConfirmCancel = async () => {
    setCanceling(true);
    setCancelResult(null);

    try {
      const res = await cancelRenewal(cancelReason);
      if (res.success) {
        setCancelResult({
          success: true,
          message: res.message || 'החידוש האוטומטי בוטל בהצלחה'
        });
        await refreshSubscription();
      } else if (res.requiresStoreAction && res.managementUrl) {
        setCancelResult({
          success: false,
          message: res.message
        });
      } else {
        setCancelResult({
          success: false,
          message: res.message || 'שגיאה בביטול המנוי'
        });
      }
    } catch (e: any) {
      setCancelResult({
        success: false,
        message: e?.message || 'שגיאה בלתי צפויה'
      });
    } finally {
      setCanceling(false);
    }
  };

  const hasPaidActiveSub = subscription?.status === 'active' || (subscription?.status === 'canceled' && isEntitled);

  return (
    <div className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-4 md:space-y-6 pb-24 md:pb-8 animate-in fade-in duration-500" dir="rtl">
      
      {/* Unified Header */}
      <UnifiedHeader
        title="מנוי Cal2Save פרימיום"
        subtitle="סנכרון ענן, AI חכם וניהול פיננסי ללא הגבלה"
        icon={<Sparkles className="text-amber-500 fill-amber-500 shrink-0" size={20} />}
        backHref="/settings"
        action={
          <button
            onClick={() => refreshSubscription()}
            className="c2s-btn-tap active:scale-[0.98] p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200 transition-all flex items-center gap-1.5 text-xs font-semibold cursor-pointer min-h-[40px]"
            title="רענן מצב מנוי מהשרת"
            aria-label="רענן מצב מנוי מהשרת"
          >
            <RefreshCw size={14} className={subLoading ? 'animate-spin text-blue-600' : ''} />
            <span className="hidden sm:inline">רענן</span>
          </button>
        }
      />

      <div className="max-w-2xl mx-auto space-y-4">
      {/* Subscription Status Card */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 text-white rounded-3xl p-5 sm:p-6 shadow-xl relative overflow-hidden">
        {/* Glow Effects */}
        <div className="absolute top-0 right-0 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-64 h-64 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-[10px] tracking-wider uppercase font-black px-2.5 py-1 rounded-full bg-white/10 text-slate-200 border border-white/10 backdrop-blur-sm">
                סטטוס מנוי נוכחי
              </span>
              <h2 className="text-xl sm:text-2xl font-black mt-2 text-white flex items-center gap-2">
                {plan.name}
              </h2>
            </div>
            
            {/* Status Pill */}
            {subscription?.status === 'active' && subscription.autoRenew && (
              <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-bold px-3 py-1 rounded-full flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                מנוי פעיל
              </span>
            )}

            {subscription?.status === 'active' && !subscription.autoRenew && (
              <span className="bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-bold px-3 py-1 rounded-full flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                חידוש מבוטל (גישה פעילה)
              </span>
            )}

            {isTrial && (
              <span className="bg-blue-500/20 text-blue-300 border border-blue-500/30 text-xs font-bold px-3 py-1 rounded-full flex items-center gap-1.5 tabular-nums">
                <Sparkles size={13} className="text-blue-300 shrink-0" />
                <span>תקופת ניסיון (<span dir="ltr">{trialDaysLeft}</span> ימים)</span>
              </span>
            )}

            {subscription?.status === 'expired' && (
              <span className="bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-bold px-3 py-1 rounded-full flex items-center gap-1.5">
                <XCircle size={13} />
                פג תוקף
              </span>
            )}
          </div>

          {/* Detailed Status Description */}
          <div className="bg-white/5 border border-white/10 rounded-2xl p-4 text-xs space-y-2 backdrop-blur-sm">
            {isTrial && (
              <div>
                <p className="font-semibold text-slate-200">
                  הנך נמצא בתקופת ניסיון חינמית ל-45 ימים ללא כרטיס אשראי.
                </p>
                <p className="text-slate-400 text-[11px] mt-0.5 tabular-nums">
                  תקופת הניסיון מסתיימת ב-<span dir="ltr">{subscription?.trialEndsAt ? new Date(subscription.trialEndsAt).toLocaleDateString('he-IL') : '45 יום'}</span>.
                  בסיום הניסיון לא יבוצע שום חיוב אוטומטי אלא אם תבחר להפעיל מנוי.
                </p>
              </div>
            )}

            {subscription?.status === 'active' && (
              <div className="space-y-1.5 tabular-nums">
                <div className="flex justify-between items-center text-slate-300">
                  <span>ערוץ רכישה:</span>
                  <span className="font-bold text-white">
                    {subscription.source === 'tranzila' && 'אתר Cal2Save (סליקת Tranzila)'}
                    {subscription.source === 'apple_iap' && 'Apple App Store'}
                    {subscription.source === 'google_play' && 'Google Play Store'}
                    {subscription.source === 'trial' && 'תקופת ניסיון'}
                  </span>
                </div>
                {subscription.paymentMethodMask && (
                  <div className="flex justify-between items-center text-slate-300">
                    <span>אמצעי תשלום:</span>
                    <span className="font-mono font-bold text-white" dir="ltr">{subscription.paymentMethodMask}</span>
                  </div>
                )}
                <div className="flex justify-between items-center text-slate-300">
                  <span>{subscription.autoRenew ? 'מועד החיוב הבא:' : 'מועד סיום הגישה:'}</span>
                  <span className="font-bold text-white" dir="ltr">
                    {subscription.currentPeriodEnd ? new Date(subscription.currentPeriodEnd).toLocaleDateString('he-IL') : '-'}
                  </span>
                </div>
                <div className="flex justify-between items-center text-slate-300">
                  <span>מחיר חודשי:</span>
                  <span className="font-bold text-emerald-400" dir="ltr">₪19.90 / חודש</span>
                </div>
              </div>
            )}

            {subscription?.status === 'expired' && (
              <p className="text-rose-300 font-medium">
                תקופת הניסיון או המנוי פגו. כדי להמשיך להשתמש בסנכרון הענן ובסריקת ה-AI, הפעל מנוי חודשי.
              </p>
            )}
          </div>

          {/* Action button in Card if active */}
          {subscription?.status === 'active' && subscription.autoRenew && (
            <div className="pt-1 flex justify-end">
              <button
                onClick={() => setShowCancelModal(true)}
                className="text-xs text-slate-400 hover:text-rose-300 underline font-medium transition-colors cursor-pointer py-1 px-2"
              >
                ביטול חידוש אוטומטי
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Plan Details & Features Card */}
      <div className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-xs space-y-5">
        <div className="border-b border-slate-100 pb-4">
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
            <div>
              <h3 className="text-lg font-black text-slate-800">מה כולל המנוי?</h3>
              <p className="text-xs text-slate-500 mt-0.5">כל הכלים המתקדמים לחיסכון, מעקב ושליטה פיננסית</p>
            </div>
            <div className="text-right sm:text-left">
              <div className="text-2xl font-black text-blue-600 tabular-nums" dir="ltr">₪19.90</div>
              <div className="text-[11px] text-slate-400 font-medium">חיוב חודשי אוטומטי • ביטול בכל עת</div>
            </div>
          </div>
        </div>

        {/* Feature List */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {plan.features.map((feature, idx) => (
            <div key={idx} className="flex items-start gap-2.5 p-2 rounded-xl bg-slate-50/70 border border-slate-100">
              <CheckCircle2 size={16} className="text-emerald-500 shrink-0 mt-0.5" />
              <span className="text-xs font-semibold text-slate-700 leading-snug">{feature}</span>
            </div>
          ))}
        </div>

        {/* Cross-Device Single Purchase Guarantee */}
        <div className="bg-blue-50/80 border border-blue-100 rounded-2xl p-4 flex items-start gap-3">
          <Smartphone size={20} className="text-blue-600 shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <h4 className="font-bold text-blue-900">רכישה אחת שמזוהה בכל המכשירים שלך</h4>
            <p className="text-blue-800/80 leading-relaxed text-[11px]">
              המנוי משויך לחשבונך ב-Cal2Save. מנוי שמופעל כאן מזוהה אוטומטית באפליקציית iOS, באפליקציית Android ובדפדפן, ללא כל תשלום נוסף.
            </p>
          </div>
        </div>

        {/* Terms & Auto-Renewal Notice (Consumer Protection Compliance) */}
        <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 text-[11px] text-slate-500 space-y-1.5 leading-relaxed">
          <div className="flex items-center gap-1.5 font-bold text-slate-700">
            <ShieldCheck size={14} className="text-blue-600" />
            <span>תנאי מנוי וחיוב שקופים</span>
          </div>
          <p>
            • <strong>חידוש אוטומטי:</strong> המנוי מתחדש מדי חודש בסך 19.90 ₪, עד לביטול על ידך.
          </p>
          <p>
            • <strong>ביטול קל ומהיר:</strong> ניתן לבטל את החידוש האוטומטי בכל שלב בקליק אחד ממסך זה. בעת ביטול, הגישה תישמר עד תום החודש שכבר שולם עליו.
          </p>
          <p>
            • <strong>אבטחת סליקה:</strong> הסליקה מבוצעת באמצעות ספק מורשה בתקן PCI-DSS המחמיר (Tranzila). פרטי הכרטיס המלאים וקוד ה-CVV אינם נשמרים בשרתינו.
          </p>
        </div>

        {checkoutError && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs flex items-start gap-2">
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <span>{checkoutError}</span>
          </div>
        )}

        {/* Primary Call to Action Button */}
        {!hasPaidActiveSub && (
          <div className="pt-2">
            <button
              onClick={handlePrimaryPurchase}
              disabled={initiatingCheckout}
              className="c2s-btn-tap active:scale-[0.98] w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold py-3.5 px-6 rounded-2xl shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 text-sm min-h-[48px]"
            >
              {initiatingCheckout ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  <span>מעביר לתשלום מאובטח...</span>
                </>
              ) : (
                <>
                  <CreditCard size={18} />
                  <span>הפעל מנוי חודשי ב-<span dir="ltr" className="tabular-nums">₪19.90</span></span>
                </>
              )}
            </button>
            <p className="text-[11px] text-center text-slate-400 mt-2">
              בלחיצה על הכפתור תועבר לעמוד תשלום מאובטח באמצעות טוקן חד-פעמי
            </p>
          </div>
        )}
      </div>

      {/* Cancellation Modal */}
      {showCancelModal && (
        <div 
          className="c2s-modal-overlay fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in"
          role="dialog"
          aria-modal="true"
          data-modal="true"
        >
          <div className="c2s-modal-card w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2 text-rose-600">
                <AlertCircle size={22} className="shrink-0" />
                <h3 className="font-black text-slate-800 text-base">ביטול חידוש מנוי אוטומטי</h3>
              </div>
              <button
                onClick={() => { setShowCancelModal(false); setCancelResult(null); }}
                className="c2s-btn-tap active:scale-[0.98] w-10 h-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 text-sm font-bold cursor-pointer"
                aria-label="סגור"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed tabular-nums">
              האם אתה בטוח שברצונך לבטל את החידוש האוטומטי?
              <br />
              <strong>לתשומת לבך:</strong> הגישה לכל תכונות הפרימיום תישאר פתוחה עד לסיום החודש שכבר שילמת עליו (עד <span dir="ltr">{subscription?.currentPeriodEnd ? new Date(subscription.currentPeriodEnd).toLocaleDateString('he-IL') : 'סוף התקופה'}</span>).
              לא יבוצע חיוב בחודש הבא.
            </p>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-600 block">סיבת הביטול (אופציונלי):</label>
              <select
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full text-xs p-3 rounded-xl border border-slate-200 bg-slate-50 focus:outline-none focus:border-blue-500 min-h-[44px]"
              >
                <option value="לא זקוק לזה כרגע">לא זקוק לזה כרגע</option>
                <option value="מחיר גבוה מדי">מחיר גבוה מדי</option>
                <option value="חסרות לי תכונות מסוימות">חסרות לי תכונות מסוימות</option>
                <option value="תקלה טכנית">תקלה טכנית</option>
                <option value="אחר">אחר</option>
              </select>
            </div>

            {cancelResult && (
              <div className={`p-3 rounded-xl text-xs font-medium ${cancelResult.success ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
                {cancelResult.message}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => { setShowCancelModal(false); setCancelResult(null); }}
                className="c2s-btn-tap active:scale-[0.98] px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-all cursor-pointer min-h-[42px]"
              >
                חזור (השאר מנוי פעיל)
              </button>
              
              {!cancelResult?.success && (
                <button
                  type="button"
                  onClick={handleConfirmCancel}
                  disabled={canceling}
                  className="c2s-btn-tap active:scale-[0.98] px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 min-h-[42px]"
                >
                  {canceling ? <Loader2 size={14} className="animate-spin" /> : null}
                  <span>אשר ביטול חידוש</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
    </div>
  );
}