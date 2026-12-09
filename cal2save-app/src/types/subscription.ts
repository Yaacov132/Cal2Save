/** Subscription document shape (kept free of Firebase imports so repos and tests can use it). */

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
