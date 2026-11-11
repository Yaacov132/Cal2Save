/**
 * Cal2Save Subscription & Payment Service
 * Single-source-of-truth client interface to Cloud Functions & Firestore
 */

import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '@/lib/firebase';

export type SubscriptionStatus = 'trial' | 'active' | 'past_due' | 'canceled' | 'expired';
export type SubscriptionSource = 'trial' | 'tranzila' | 'apple_iap' | 'google_play' | 'promo';

export interface UserSubscription {
  uid: string;
  planId: string;
  planName: string;
  status: SubscriptionStatus;
  source: SubscriptionSource;
  trialStartedAt?: string;
  trialEndsAt?: string;
  currentPeriodEnd?: string;
  autoRenew: boolean;
  price: number;
  currency: string;
  providerSubscriptionId?: string | null;
  lastPaymentOrderId?: string | null;
  lastPaymentDate?: string;
  lastPaymentAmount?: number;
  paymentMethodMask?: string | null;
  cardExpiry?: string | null;
  cardBrand?: string | null;
  failedAttemptsCount?: number;
  pastDueGraceEnd?: string | null;
  canceledAt?: string;
  cancellationReason?: string;
  createdAt: string;
  updatedAt: string;
  isEntitled?: boolean;
}

export interface PlanConfig {
  id: string;
  name: string;
  price: number;
  currency: string;
  period: 'month' | 'year';
  formattedPrice: string;
  trialDays: number;
  features: string[];
  isAvailable: boolean;
}

// Configured Plans: Web monthly is officially 19.90 ₪ / month.
// Store and annual plans remain unconfirmed/configurable without hardcoded fake prices.
export const CONFIGURED_PLANS: Record<string, PlanConfig> = {
  cal2save_monthly: {
    id: 'cal2save_monthly',
    name: 'Cal2Save פרימיום חודשי',
    price: 19.90,
    currency: '₪',
    period: 'month',
    formattedPrice: '19.90 ₪ / חודש',
    trialDays: 45,
    features: [
      'סריקת AI חכמה של קבלות ודפי חשבון ללא הגבלה',
      'סנכרון ענן מאובטח בזמן אמת בין כל המכשירים שלך',
      'חיבור אוטומטי לעסקאות Apple Pay / Google Pay',
      'תכנון תקציב מתקדם, יעדי חיסכון והתראות חריגה',
      'מחשבונים פיננסיים, שכר שעתי ומעקב תיק השקעות',
      'חוויה נקייה וחלקה ללא פרסומות'
    ],
    isAvailable: true
  }
};

/**
 * Checks whether subscription grants full access
 */
export function checkSubscriptionEntitlement(sub: UserSubscription | null | undefined): boolean {
  if (!sub) return false;
  const now = new Date();

  // 1. Active with valid currentPeriodEnd
  if (sub.status === 'active') {
    if (sub.currentPeriodEnd && new Date(sub.currentPeriodEnd) > now) {
      return true;
    }
  }

  // 2. Canceled auto-renew: User retains access until end of paid period
  if (sub.status === 'canceled' || (sub.status === 'active' && !sub.autoRenew)) {
    if (sub.currentPeriodEnd && new Date(sub.currentPeriodEnd) > now) {
      return true;
    }
  }

  // 3. Past-due within grace period (3 days)
  if (sub.status === 'past_due' && sub.pastDueGraceEnd && new Date(sub.pastDueGraceEnd) > now) {
    return true;
  }

  // 4. Free 45-day trial period without credit card
  if (sub.status === 'trial' && sub.trialEndsAt && new Date(sub.trialEndsAt) > now) {
    return true;
  }

  return false;
}

/**
 * Calculates days remaining in trial or current billing cycle
 */
export function getDaysRemaining(targetDateIso?: string | null): number {
  if (!targetDateIso) return 0;
  const diffMs = new Date(targetDateIso).getTime() - Date.now();
  if (diffMs <= 0) return 0;
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

/**
 * Fetch verified subscription directly from server
 */
export async function fetchServerSubscriptionStatus(): Promise<UserSubscription | null> {
  try {
    const getSubCallable = httpsCallable<void, { success: boolean; subscription: UserSubscription }>(
      functions,
      'getSubscriptionStatus'
    );
    const result = await getSubCallable();
    if (result.data && result.data.subscription) {
      return result.data.subscription;
    }
    return null;
  } catch (err) {
    console.warn('Notice: fetchServerSubscriptionStatus error:', err);
    return null;
  }
}

/**
 * Generate short-lived single-use code for secure web checkout handoff
 */
export async function createCheckoutSession(returnUrl?: string): Promise<{
  success: boolean;
  code?: string;
  checkoutPath?: string;
  error?: string;
}> {
  try {
    const createSessionCallable = httpsCallable<
      { returnUrl?: string },
      { success: boolean; code: string; checkoutPath: string }
    >(functions, 'createCheckoutSession');

    const result = await createSessionCallable({ returnUrl: returnUrl || 'cal2save://subscription-return' });
    return {
      success: true,
      code: result.data.code,
      checkoutPath: result.data.checkoutPath
    };
  } catch (err: any) {
    console.error('Failed to create checkout session:', err);
    return {
      success: false,
      error: err?.message || 'לא ניתן היה להתחיל תהליך תשלום מאובטח'
    };
  }
}

/**
 * Exchange single-use handoff code on web checkout page
 */
export async function exchangeCheckoutCode(code: string): Promise<{
  success: boolean;
  data?: any;
  error?: string;
}> {
  try {
    const exchangeCallable = httpsCallable<{ code: string }, any>(functions, 'exchangeCheckoutCode');
    const result = await exchangeCallable({ code });
    return {
      success: true,
      data: result.data
    };
  } catch (err: any) {
    console.error('Failed to exchange checkout code:', err);
    return {
      success: false,
      error: err?.message || 'קוד הרכישה אינו תקף או שפג תוקפו'
    };
  }
}

/**
 * Process web subscription payment (Sandbox / Tranzila form)
 */
export async function processWebPayment(params: {
  sessionCode?: string;
  cardLast4?: string;
  scenario?: 'success' | 'decline' | 'expired';
  termsAccepted: boolean;
}): Promise<{
  success: boolean;
  orderId?: string;
  subscription?: UserSubscription;
  error?: string;
}> {
  try {
    const processCallable = httpsCallable<any, any>(functions, 'processWebSubscription');
    const result = await processCallable(params);
    return {
      success: true,
      orderId: result.data.orderId,
      subscription: result.data.subscription
    };
  } catch (err: any) {
    console.error('Payment processing failed:', err);
    return {
      success: false,
      error: err?.message || 'התשלום נדחה על ידי חברת האשראי'
    };
  }
}

/**
 * Cancel auto-renewal for current user
 */
export async function cancelSubscriptionRenewal(reason = 'user_canceled'): Promise<{
  success: boolean;
  requiresStoreAction?: boolean;
  managementUrl?: string;
  message?: string;
  error?: string;
}> {
  try {
    const cancelCallable = httpsCallable<{ reason: string }, any>(functions, 'cancelSubscription');
    const result = await cancelCallable({ reason });
    return result.data;
  } catch (err: any) {
    console.error('Failed to cancel subscription:', err);
    return {
      success: false,
      error: err?.message || 'שגיאה בביטול חידוש המנוי'
    };
  }
}
