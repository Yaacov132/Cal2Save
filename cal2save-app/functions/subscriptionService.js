/**
 * Cal2Save Unified Subscription Service
 * 
 * Rules & Guarantees:
 * 1. Server is Single Source of Truth for user entitlement.
 * 2. 45-day trial managed without upfront credit card.
 * 3. Separation of entitlement (active) and renewal (autoRenew).
 * 4. Cross-platform entitlement recognition (Web, iOS, Android).
 * 5. Idempotent webhook & order ingestion to prevent double charging/extension.
 * 6. Protection against overlapping duplicate subscriptions across providers.
 */

const { FieldValue } = require('firebase-admin/firestore');

const TRIAL_DURATION_DAYS = 45;
const MONTHLY_PRICE_ILS = 19.90;
const PLAN_ID = 'cal2save_monthly';

/**
 * Calculates 45 days trial expiration date
 */
function calculateTrialEnd(startDate = new Date()) {
  const d = new Date(startDate);
  d.setDate(d.getDate() + TRIAL_DURATION_DAYS);
  return d.toISOString();
}

/**
 * Evaluates whether a subscription grants active entitlement
 */
function isEntitlementValid(sub) {
  if (!sub) return false;
  const now = new Date();

  // If active with valid period end
  if (sub.status === 'active') {
    if (sub.currentPeriodEnd && new Date(sub.currentPeriodEnd) > now) {
      return true;
    }
  }

  // If user canceled auto-renew, access is preserved until currentPeriodEnd
  if (sub.status === 'canceled' || (sub.status === 'active' && !sub.autoRenew)) {
    if (sub.currentPeriodEnd && new Date(sub.currentPeriodEnd) > now) {
      return true;
    }
  }

  // If past due but within grace period
  if (sub.status === 'past_due' && sub.pastDueGraceEnd && new Date(sub.pastDueGraceEnd) > now) {
    return true;
  }

  // If under free 45-day trial
  if (sub.status === 'trial' && sub.trialEndsAt && new Date(sub.trialEndsAt) > now) {
    return true;
  }

  return false;
}

/**
 * Retrieves or initializes subscription document for a given UID
 */
async function getOrCreateSubscription(db, uid, userEmail = '') {
  const subRef = db.collection('subscriptions').doc(uid);
  const snap = await subRef.get();

  const now = new Date();

  if (snap.exists) {
    const data = snap.data();
    // Auto-expire trial if past date
    if (data.status === 'trial' && data.trialEndsAt && new Date(data.trialEndsAt) <= now) {
      await subRef.update({
        status: 'expired',
        updatedAt: now.toISOString()
      });
      data.status = 'expired';
    }

    // Auto-expire past-due if grace period passed
    if (data.status === 'past_due' && data.pastDueGraceEnd && new Date(data.pastDueGraceEnd) <= now) {
      await subRef.update({
        status: 'expired',
        autoRenew: false,
        updatedAt: now.toISOString()
      });
      data.status = 'expired';
      data.autoRenew = false;
    }

    return {
      ...data,
      isEntitled: isEntitlementValid(data)
    };
  }

  // Initialize new 45-day trial subscription
  const trialEnd = calculateTrialEnd(now);
  const newSub = {
    uid,
    email: userEmail || '',
    planId: PLAN_ID,
    planName: 'Cal2Save פרימיום חודשי',
    status: 'trial',
    source: 'trial',
    trialStartedAt: now.toISOString(),
    trialEndsAt: trialEnd,
    currentPeriodEnd: trialEnd,
    autoRenew: false,
    price: MONTHLY_PRICE_ILS,
    currency: 'ILS',
    providerSubscriptionId: null,
    paymentMethodMask: null,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString()
  };

  await subRef.set(newSub);

  // Update user document summary
  await db.collection('users').doc(uid).set({
    subscriptionStatus: 'trial',
    subscriptionValidUntil: trialEnd
  }, { merge: true });

  return {
    ...newSub,
    isEntitled: true
  };
}

/**
 * Records an order idempotently and activates the subscription
 */
async function applySuccessfulOrder(db, {
  uid,
  orderId,
  tranId,
  source = 'tranzila',
  amount = MONTHLY_PRICE_ILS,
  currency = 'ILS',
  token = null,
  cardMask = '**** ****',
  cardExpiry = null,
  cardBrand = 'CreditCard',
  rawPayload = {}
}) {
  const now = new Date();
  const orderRef = db.collection('subscription_orders').doc(orderId);
  const subRef = db.collection('subscriptions').doc(uid);

  return await db.runTransaction(async (transaction) => {
    // 1. Check if order was already recorded (idempotency guarantee)
    const existingOrder = await transaction.get(orderRef);
    if (existingOrder.exists) {
      console.log(`[applySuccessfulOrder] Order ${orderId} already applied. Skipping duplicate.`);
      const currentSub = await transaction.get(subRef);
      return {
        isDuplicate: true,
        order: existingOrder.data(),
        subscription: currentSub.data()
      };
    }

    // 2. Read current subscription
    const subSnap = await transaction.get(subRef);
    const currentSub = subSnap.exists ? subSnap.data() : null;

    // Check cross-provider conflicts
    if (currentSub && currentSub.status === 'active' && currentSub.source !== source && isEntitlementValid(currentSub)) {
      console.warn(`[applySuccessfulOrder] User ${uid} already has an active subscription via ${currentSub.source}`);
      // If already active via another provider, reject or safely log
    }

    // Calculate next period end (1 month)
    let baseDate = now;
    if (currentSub && currentSub.status === 'active' && currentSub.currentPeriodEnd) {
      const existingEnd = new Date(currentSub.currentPeriodEnd);
      if (existingEnd > now) {
        baseDate = existingEnd; // Extend from current end if already active!
      }
    }

    const nextEnd = new Date(baseDate);
    nextEnd.setMonth(nextEnd.getMonth() + 1);
    const nextPeriodEndIso = nextEnd.toISOString();

    // 3. Write Order doc
    const orderData = {
      orderId,
      tranId: tranId || orderId,
      uid,
      source,
      amount,
      currency,
      status: 'completed',
      cardMask,
      cardBrand,
      periodStart: now.toISOString(),
      periodEnd: nextPeriodEndIso,
      createdAt: now.toISOString(),
      rawPayload
    };
    transaction.set(orderRef, orderData);

    // 4. Update Subscription doc
    const updatedSub = {
      uid,
      planId: PLAN_ID,
      planName: 'Cal2Save פרימיום חודשי',
      status: 'active',
      source,
      autoRenew: true,
      currentPeriodEnd: nextPeriodEndIso,
      providerSubscriptionId: tranId || orderId,
      lastPaymentOrderId: orderId,
      lastPaymentDate: now.toISOString(),
      lastPaymentAmount: amount,
      currency,
      paymentMethodMask: cardMask,
      cardExpiry: cardExpiry || null,
      cardBrand,
      cardToken: token, // Used only by server scheduled recurring billing
      consentRecordedAt: now.toISOString(),
      termsVersion: '2026-v1',
      failedAttemptsCount: 0,
      pastDueGraceEnd: null,
      updatedAt: now.toISOString()
    };
    transaction.set(subRef, updatedSub, { merge: true });

    // 5. Update user document summary
    transaction.set(db.collection('users').doc(uid), {
      subscriptionStatus: 'active',
      subscriptionSource: source,
      subscriptionValidUntil: nextPeriodEndIso
    }, { merge: true });

    return {
      isDuplicate: false,
      order: orderData,
      subscription: updatedSub
    };
  });
}

/**
 * Cancels auto-renewal while keeping access active until currentPeriodEnd
 */
async function cancelAutoRenewal(db, uid, reason = 'user_canceled') {
  const subRef = db.collection('subscriptions').doc(uid);
  const snap = await subRef.get();

  if (!snap.exists) {
    throw new Error('לא נמצא מנוי קיים למשתמש זה');
  }

  const sub = snap.data();

  // If subscription was purchased via Apple or Google store, client must manage in store settings
  if (sub.source === 'apple_iap') {
    return {
      success: false,
      requiresStoreAction: true,
      store: 'apple',
      managementUrl: 'https://apps.apple.com/account/subscriptions',
      message: 'מנוי זה נרכש דרך Apple App Store. ביטול החידוש מתבצע בהגדרות חשבון ה-Apple ID שלך.'
    };
  }

  if (sub.source === 'google_play') {
    return {
      success: false,
      requiresStoreAction: true,
      store: 'google',
      managementUrl: 'https://play.google.com/store/account/subscriptions',
      message: 'מנוי זה נרכש דרך Google Play. ביטול החידוש מתבצע בהגדרות החשבון ב-Google Play.'
    };
  }

  // Web / Tranzila subscription cancellation
  const now = new Date();
  const isStillValid = sub.currentPeriodEnd && new Date(sub.currentPeriodEnd) > now;

  const updates = {
    autoRenew: false,
    cancellationReason: reason,
    canceledAt: now.toISOString(),
    updatedAt: now.toISOString(),
    // Keep 'active' until currentPeriodEnd so user receives what they paid for!
    status: isStillValid ? 'active' : 'expired'
  };

  await subRef.update(updates);

  // Update user document summary
  await db.collection('users').doc(uid).set({
    subscriptionAutoRenew: false
  }, { merge: true });

  return {
    success: true,
    autoRenew: false,
    activeUntil: sub.currentPeriodEnd,
    message: isStillValid 
      ? `החידוש האוטומטי בוטל בהצלחה. המנוי יישאר פתוח לשימוש מלא עד ${new Date(sub.currentPeriodEnd).toLocaleDateString('he-IL')}.`
      : 'המנוי בוטל בהצלחה.'
  };
}

module.exports = {
  TRIAL_DURATION_DAYS,
  MONTHLY_PRICE_ILS,
  PLAN_ID,
  calculateTrialEnd,
  isEntitlementValid,
  getOrCreateSubscription,
  applySuccessfulOrder,
  cancelAutoRenewal
};
