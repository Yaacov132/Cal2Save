'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { registerPlugin, Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { parseNotification, RawNotification, ParsedTransaction } from '@/services/transactionParser';
import { useApp } from '@/context/TransactionContext';
import { useAuth } from '@/context/AuthContext';
import { detectCategoryForMerchant } from '@/lib/merchantCategorizer';
import { pauseFirestoreNetwork, resumeFirestoreNetwork } from '@/lib/firebase';

export interface CaptureStats {
  pendingCount: number;
  hasSyncToken: boolean;
  autoNotifyCapture: boolean;
  lastCapturedAmount: string;
  lastCapturedMerchant: string;
  lastCapturedAt: string;
}

export interface NotificationBridgePluginInterface {
  checkPermission(): Promise<{ granted: boolean }>;
  requestPermission(): Promise<void>;
  getPendingTransactions(): Promise<{ transactions: RawNotification[] }>;
  acknowledgeTransactions(options: { eventIds: string[]; timestamps: number[] }): Promise<{ remaining: number }>;
  configureWebhook(options: { url: string; token: string }): Promise<void>;
  syncSettings(options: {
    syncToken?: string;
    cloudEndpointUrl?: string;
    autoNotifyCapture?: boolean;
    paymentCards?: Array<{ id: string; name: string; last4: string; walletLabel?: string }>;
  }): Promise<void>;
  checkBatteryOptimization(): Promise<{ ignoring: boolean }>;
  requestBatteryOptimizationExemption(): Promise<void>;
  getCaptureStats(): Promise<CaptureStats>;
  addListener(
    eventName: 'onTransactionNotification',
    listenerFunc: (notification: RawNotification) => void
  ): Promise<{ remove: () => void }>;
}

export const NotificationBridge = registerPlugin<NotificationBridgePluginInterface>('NotificationBridge');

export interface AutoTransactionToast {
  id: string;
  type: 'success' | 'duplicate' | 'info';
  message: string;
  amount?: number;
  merchant?: string;
}

const DEFAULT_CLOUD_ENDPOINT = 'https://cal2save.web.app/api/apple-pay';
const C2S_AUTO_NOTIFY_KEY = 'c2s_android_auto_notify_capture';

// Module-level coordination lock prevents duplicate queue drains across remounts
let isGlobalQueueDrainActive = false;

export function useAutoTransactions(options?: { enableListeners?: boolean }) {
  const enableListeners = options?.enableListeners !== false;
  const { user, loading: authLoading } = useAuth();
  const {
    addTransaction,
    allTransactions,
    paymentCards,
    syncToken,
    isCloudSynced,
    openAddModal
  } = useApp();

  const [isNative, setIsNative] = useState<boolean>(false);
  const [hasPermission, setHasPermission] = useState<boolean>(false);
  const [batteryExempt, setBatteryExempt] = useState<boolean>(false);
  const [autoNotifyCapture, setAutoNotifyCaptureState] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = localStorage.getItem(C2S_AUTO_NOTIFY_KEY);
    return saved === null ? true : saved === 'true';
  });
  const [captureStats, setCaptureStats] = useState<CaptureStats | null>(null);
  const [lastCapturedTx, setLastCapturedTx] = useState<ParsedTransaction | null>(null);
  const [toast, setToast] = useState<AutoTransactionToast | null>(null);

  const allTransactionsRef = useRef(allTransactions);
  const paymentCardsRef = useRef(paymentCards);
  useEffect(() => {
    allTransactionsRef.current = allTransactions;
  }, [allTransactions]);
  useEffect(() => {
    paymentCardsRef.current = paymentCards;
  }, [paymentCards]);

  const clearToast = useCallback(() => {
    setToast(null);
  }, []);

  const showToast = useCallback((msg: AutoTransactionToast) => {
    setToast(msg);
    setTimeout(() => {
      setToast(current => (current?.id === msg.id ? null : current));
    }, 5000);
  }, []);

  /**
   * Process a raw notification into an app transaction with smart categorization and card mapping.
   * Returns { parsed, acknowledged } so queue callers know whether to ACK the native item.
   */
  const processRawNotification = useCallback((
    raw: RawNotification,
    opts?: { silentIfCloudSyncedDuplicate?: boolean }
  ): ParsedTransaction | null => {
    const parsed = parseNotification(raw);
    if (!parsed) {
      return null;
    }

    const txDate = parsed.occurredAt || new Date(parsed.timestamp || Date.now()).toISOString();
    const capturedAt = parsed.capturedAt || new Date().toISOString();

    // 1. Smart historical + dictionary categorization (never overwrite a custom historical match with generic)
    const historicalCategory = detectCategoryForMerchant(parsed.merchant, allTransactionsRef.current);
    const finalCategory =
      historicalCategory && historicalCategory !== 'אחר' && historicalCategory !== 'ללא קטגוריה'
        ? historicalCategory
        : (parsed.category && parsed.category !== 'ללא קטגוריה' ? parsed.category : 'אחר');

    // 2. Match user's configured paymentCards (by last4 or label)
    let resolvedPaymentMethod = parsed.paymentMethod || 'Google Pay';
    let matchedCardId: string | undefined = undefined;
    if (parsed.cardLast4 || parsed.cardLabel) {
      const matchedCard = paymentCardsRef.current.find(c =>
        (parsed.cardLast4 && c.last4 === parsed.cardLast4) ||
        (parsed.cardLabel && c.walletLabel && c.walletLabel.toLowerCase() === parsed.cardLabel.toLowerCase()) ||
        (parsed.cardLabel && c.name.toLowerCase().includes(parsed.cardLabel.toLowerCase()))
      );
      if (matchedCard) {
        resolvedPaymentMethod = `${matchedCard.name} *${matchedCard.last4}`;
        matchedCardId = matchedCard.id;
      }
    }

    const result = addTransaction({
      amount: parsed.amount,
      type: 'expense',
      category: finalCategory,
      isFixed: false,
      date: txDate,
      paymentMethod: resolvedPaymentMethod,
      merchant: parsed.merchant,
      note: parsed.merchant,
      currency: parsed.currency || 'ILS',
      cardLast4: parsed.cardLast4,
      cardLabel: parsed.cardLabel,
      cardId: matchedCardId,
      eventId: parsed.eventId,
      source: 'wallet',
      autoChannel: parsed.source,
      capturedAt,
      occurredAt: txDate
    });

    setLastCapturedTx(parsed);

    if (result.isDuplicate) {
      if (!(opts?.silentIfCloudSyncedDuplicate && parsed.cloudSynced)) {
        showToast({
          id: `dup-${Date.now()}`,
          type: 'duplicate',
          message: `עסקה על סך ₪${parsed.amount.toFixed(2)} ב-${parsed.merchant} כבר נקלטה (מניעת כפילות)`,
          amount: parsed.amount,
          merchant: parsed.merchant
        });
      }
    } else {
      showToast({
        id: `tx-${Date.now()}`,
        type: 'success',
        message: `נקלטה הוצאה חדשה: ₪${parsed.amount.toFixed(2)} ב-${parsed.merchant}`,
        amount: parsed.amount,
        merchant: parsed.merchant
      });
    }

    return parsed;
  }, [addTransaction, showToast]);

  const checkPermission = useCallback(async (): Promise<boolean> => {
    if (!Capacitor.isNativePlatform()) {
      return false;
    }
    try {
      const res = await NotificationBridge.checkPermission();
      setHasPermission(res.granted);
      return res.granted;
    } catch (err) {
      console.warn('Error checking notification permission:', err);
      setHasPermission(false);
      return false;
    }
  }, []);

  const requestPermission = useCallback(async () => {
    if (!Capacitor.isNativePlatform()) {
      alert('פעולה זו נתמכת רק באפליקציית Android (APK/Capacitor).');
      return;
    }
    try {
      await NotificationBridge.requestPermission();
    } catch (err) {
      console.error('Error requesting notification listener permission:', err);
    }
  }, []);

  const checkBatteryOptimization = useCallback(async (): Promise<boolean> => {
    if (!Capacitor.isNativePlatform()) return true;
    try {
      const res = await NotificationBridge.checkBatteryOptimization();
      setBatteryExempt(Boolean(res?.ignoring));
      return Boolean(res?.ignoring);
    } catch {
      return false;
    }
  }, []);

  const requestBatteryOptimizationExemption = useCallback(async () => {
    if (!Capacitor.isNativePlatform()) return;
    try {
      await NotificationBridge.requestBatteryOptimizationExemption();
    } catch (err) {
      console.warn('Could not open battery optimization settings:', err);
    }
  }, []);

  const refreshCaptureStats = useCallback(async () => {
    if (!Capacitor.isNativePlatform()) return null;
    try {
      const stats = await NotificationBridge.getCaptureStats();
      setCaptureStats(stats);
      return stats;
    } catch {
      return null;
    }
  }, []);

  const setAutoNotifyCapture = useCallback(async (enabled: boolean) => {
    setAutoNotifyCaptureState(enabled);
    if (typeof window !== 'undefined') {
      localStorage.setItem(C2S_AUTO_NOTIFY_KEY, enabled ? 'true' : 'false');
    }
    if (Capacitor.isNativePlatform()) {
      try {
        await NotificationBridge.syncSettings({ autoNotifyCapture: enabled });
      } catch (err) {
        console.warn('Error syncing autoNotifyCapture:', err);
      }
    }
  }, []);

  const configureWebhook = useCallback(async (url: string, token: string) => {
    if (!Capacitor.isNativePlatform()) {
      if (typeof window !== 'undefined') {
        localStorage.setItem('c2s_android_webhook_url', url);
        localStorage.setItem('c2s_android_webhook_token', token);
      }
      return;
    }
    try {
      await NotificationBridge.configureWebhook({ url, token });
    } catch (err) {
      console.error('Error configuring webhook:', err);
    }
  }, []);

  /**
   * Peek and transactionally ACK pending notifications from Android SharedPreferences queue.
   * Waits for an authenticated user so queued expenses are never lost or orphaned.
   */
  const fetchPendingTransactions = useCallback(async () => {
    if (!Capacitor.isNativePlatform() || isGlobalQueueDrainActive) return;
    if (authLoading || !user?.uid) return;

    isGlobalQueueDrainActive = true;
    try {
      const res = await NotificationBridge.getPendingTransactions();
      if (res && res.transactions && res.transactions.length > 0) {
        const ackEventIds: string[] = [];
        const ackTimestamps: number[] = [];

        for (const raw of res.transactions) {
          processRawNotification(raw, { silentIfCloudSyncedDuplicate: true });
          if (raw.eventId) ackEventIds.push(raw.eventId);
          if (typeof raw.timestamp === 'number' && raw.timestamp > 0) ackTimestamps.push(raw.timestamp);
        }

        if (ackEventIds.length > 0 || ackTimestamps.length > 0) {
          await NotificationBridge.acknowledgeTransactions({
            eventIds: ackEventIds,
            timestamps: ackTimestamps
          });
        }
        refreshCaptureStats();
      }
    } catch (err) {
      console.warn('Error fetching pending transactions:', err);
    } finally {
      isGlobalQueueDrainActive = false;
    }
  }, [authLoading, user?.uid, processRawNotification, refreshCaptureStats]);

  const simulateNotification = useCallback((sample: RawNotification): ParsedTransaction | null => {
    return processRawNotification(sample);
  }, [processRawNotification]);

  // Automatically sync user's syncToken & cards to Android native layer (Zero-Config Cloud Sync)
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    if (authLoading) return;

    const tokenToSync = user?.uid && syncToken ? syncToken : '';
    NotificationBridge.syncSettings({
      syncToken: tokenToSync,
      cloudEndpointUrl: DEFAULT_CLOUD_ENDPOINT,
      autoNotifyCapture,
      paymentCards: paymentCards.map(c => ({
        id: c.id,
        name: c.name,
        last4: c.last4,
        walletLabel: c.walletLabel
      }))
    }).catch(err => {
      console.warn('Native settings sync notice:', err);
    });
  }, [user?.uid, authLoading, syncToken, paymentCards, autoNotifyCapture]);

  // Initial permission/battery status check on mount
  useEffect(() => {
    const native = Capacitor.isNativePlatform();
    setIsNative(native);
    if (!native) return;

    checkPermission();
    checkBatteryOptimization();
    refreshCaptureStats();
  }, [checkPermission, checkBatteryOptimization, refreshCaptureStats]);

  // Drain pending queue once cloud sync & auth are ready
  useEffect(() => {
    if (!enableListeners || !Capacitor.isNativePlatform()) return;
    if (!authLoading && user?.uid && isCloudSynced) {
      fetchPendingTransactions();
    }
  }, [enableListeners, authLoading, user?.uid, isCloudSynced, fetchPendingTransactions]);

  // Real-time listeners (only registered on primary watcher instance)
  useEffect(() => {
    if (!enableListeners || !Capacitor.isNativePlatform()) return;

    let listenerRemover: { remove: () => void } | null = null;
    NotificationBridge.addListener('onTransactionNotification', (notification: RawNotification) => {
      processRawNotification(notification);
      if (notification.eventId || notification.timestamp) {
        NotificationBridge.acknowledgeTransactions({
          eventIds: notification.eventId ? [notification.eventId] : [],
          timestamps: typeof notification.timestamp === 'number' ? [notification.timestamp] : []
        }).catch(() => {});
      }
      refreshCaptureStats();
    }).then(handle => {
      listenerRemover = handle;
    }).catch(err => {
      console.warn('Could not register notification listener:', err);
    });

    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let networkPauseTimer: ReturnType<typeof setTimeout> | null = null;

    const startForegroundPolling = () => {
      if (pollTimer) return;
      pollTimer = setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
          fetchPendingTransactions();
        }
      }, 20000);
    };

    const stopForegroundPolling = () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const syncOnWake = () => {
      if (networkPauseTimer) {
        clearTimeout(networkPauseTimer);
        networkPauseTimer = null;
      }
      resumeFirestoreNetwork();
      startForegroundPolling();
      checkPermission();
      checkBatteryOptimization();
      fetchPendingTransactions();
      refreshCaptureStats();
    };

    const onEnterBackground = () => {
      stopForegroundPolling();
      if (networkPauseTimer) clearTimeout(networkPauseTimer);
      // Grace delay (4s) lets any pending Firestore setDoc finish before closing sockets
      networkPauseTimer = setTimeout(() => {
        pauseFirestoreNetwork();
      }, 4000);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncOnWake();
      } else {
        onEnterBackground();
      }
    };

    window.addEventListener('focus', syncOnWake);
    document.addEventListener('visibilitychange', handleVisibility);

    let appStateHandle: { remove: () => void } | null = null;
    let appResumeHandle: { remove: () => void } | null = null;
    let appUrlHandle: { remove: () => void } | null = null;

    App.addListener('appStateChange', (state) => {
      if (state.isActive) {
        syncOnWake();
      } else {
        onEnterBackground();
      }
    }).then(h => { appStateHandle = h; }).catch(() => {});

    App.addListener('resume', () => {
      syncOnWake();
    }).then(h => { appResumeHandle = h; }).catch(() => {});

    App.addListener('appUrlOpen', (event) => {
      try {
        const parsedUrl = new URL(event.url);
        const openTxId = parsedUrl.searchParams.get('open_tx');
        if (openTxId) {
          const findAndOpen = () => {
            const target = allTransactionsRef.current.find(
              t => t.id === openTxId || t.eventId === openTxId
            );
            if (target) {
              openAddModal({ editingTransaction: target });
              return true;
            }
            return false;
          };
          if (!findAndOpen()) {
            setTimeout(findAndOpen, 600);
            setTimeout(findAndOpen, 1800);
          }
        }
      } catch {
        // ignore non-URL schemes
      }
    }).then(h => { appUrlHandle = h; }).catch(() => {});

    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      startForegroundPolling();
    }

    return () => {
      if (listenerRemover) listenerRemover.remove();
      if (appStateHandle) appStateHandle.remove();
      if (appResumeHandle) appResumeHandle.remove();
      if (appUrlHandle) appUrlHandle.remove();
      stopForegroundPolling();
      if (networkPauseTimer) clearTimeout(networkPauseTimer);
      window.removeEventListener('focus', syncOnWake);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [
    enableListeners,
    checkPermission,
    checkBatteryOptimization,
    fetchPendingTransactions,
    processRawNotification,
    refreshCaptureStats,
    openAddModal
  ]);

  return {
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
    refreshCaptureStats,
    configureWebhook,
    fetchPendingTransactions,
    simulateNotification,
    lastCapturedTx,
    toast,
    clearToast
  };
}
