'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { registerPlugin, Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { parseNotification, RawNotification, ParsedTransaction } from '@/services/transactionParser';
import { useApp } from '@/context/TransactionContext';

export interface NotificationBridgePluginInterface {
  checkPermission(): Promise<{ granted: boolean }>;
  requestPermission(): Promise<void>;
  getPendingTransactions(): Promise<{ transactions: RawNotification[] }>;
  configureWebhook(options: { url: string; token: string }): Promise<void>;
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

export function useAutoTransactions() {
  const { addTransaction } = useApp();
  const [isNative, setIsNative] = useState<boolean>(false);
  const [hasPermission, setHasPermission] = useState<boolean>(false);
  const [lastCapturedTx, setLastCapturedTx] = useState<ParsedTransaction | null>(null);
  const [toast, setToast] = useState<AutoTransactionToast | null>(null);
  const isProcessingRef = useRef<boolean>(false);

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
   * Process a raw notification into an app transaction
   */
  const processRawNotification = useCallback((raw: RawNotification): ParsedTransaction | null => {
    const parsed = parseNotification(raw);
    if (!parsed) {
      console.log('Notification parsed: not a financial transaction', raw);
      return null;
    }

    const txDate = new Date(parsed.timestamp || Date.now()).toISOString();
    const result = addTransaction({
      amount: parsed.amount,
      type: 'expense',
      category: (parsed.category && parsed.category !== 'ללא קטגוריה') ? parsed.category : 'אחר',
      isFixed: false,
      date: txDate,
      paymentMethod: parsed.paymentMethod || 'Google Pay',
      merchant: parsed.merchant,
      note: parsed.merchant, // Exactly merchant name in note (e.g. "משקר")
      currency: parsed.currency || 'ILS',
      cardLast4: parsed.cardLast4,
      cardLabel: parsed.cardLabel,
      source: 'wallet',
      capturedAt: new Date().toISOString(),
      occurredAt: txDate
    });

    setLastCapturedTx(parsed);

    if (result.isDuplicate) {
      showToast({
        id: `dup-${Date.now()}`,
        type: 'duplicate',
        message: `עסקה על סך ₪${parsed.amount.toFixed(2)} ב-${parsed.merchant} כבר נקלטה (מניעת כפילות)`,
        amount: parsed.amount,
        merchant: parsed.merchant
      });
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

  /**
   * Check Android notification listener permission
   */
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

  /**
   * Open Android Notification Listener Settings
   */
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

  /**
   * Configure background webhook endpoint
   */
  const configureWebhook = useCallback(async (url: string, token: string) => {
    if (!Capacitor.isNativePlatform()) {
      // In web, save to localStorage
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
   * Drain pending transactions from SharedPreferences
   */
  const fetchPendingTransactions = useCallback(async () => {
    if (!Capacitor.isNativePlatform() || isProcessingRef.current) return;
    isProcessingRef.current = true;
    try {
      const res = await NotificationBridge.getPendingTransactions();
      if (res && res.transactions && res.transactions.length > 0) {
        console.log(`Processing ${res.transactions.length} pending transactions from Android queue`);
        for (const raw of res.transactions) {
          processRawNotification(raw);
        }
      }
    } catch (err) {
      console.warn('Error fetching pending transactions:', err);
    } finally {
      isProcessingRef.current = false;
    }
  }, [processRawNotification]);

  /**
   * Simulation method for web testing & development
   */
  const simulateNotification = useCallback((sample: RawNotification): ParsedTransaction | null => {
    return processRawNotification(sample);
  }, [processRawNotification]);

  // Initial check on mount
  useEffect(() => {
    const native = Capacitor.isNativePlatform();
    setIsNative(native);

    if (native) {
      checkPermission();
      fetchPendingTransactions();

      // 1. Listen for incoming real-time notifications from native layer
      let listenerRemover: { remove: () => void } | null = null;
      NotificationBridge.addListener('onTransactionNotification', (notification: RawNotification) => {
        console.log('Received real-time transaction notification event:', notification);
        processRawNotification(notification);
      }).then(handle => {
        listenerRemover = handle;
      }).catch(err => {
        console.warn('Could not register notification listener:', err);
      });

      // 2. Real-time background wake-up triggers
      const syncOnWake = () => {
        checkPermission();
        fetchPendingTransactions();
      };

      // App focus / resume listeners
      window.addEventListener('focus', syncOnWake);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          syncOnWake();
        }
      });

      // Capacitor App State Change (when user switches back from Google Wallet / home screen)
      let appStateHandle: { remove: () => void } | null = null;
      let appResumeHandle: { remove: () => void } | null = null;

      App.addListener('appStateChange', (state) => {
        if (state.isActive) {
          syncOnWake();
        }
      }).then(h => { appStateHandle = h; }).catch(() => {});

      App.addListener('resume', () => {
        syncOnWake();
      }).then(h => { appResumeHandle = h; }).catch(() => {});

      // 3. Periodic backup sync polling while app is active
      const pollTimer = setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
          fetchPendingTransactions();
        }
      }, 20000);

      return () => {
        if (listenerRemover) listenerRemover.remove();
        if (appStateHandle) appStateHandle.remove();
        if (appResumeHandle) appResumeHandle.remove();
        clearInterval(pollTimer);
        window.removeEventListener('focus', syncOnWake);
      };
    }
  }, [checkPermission, fetchPendingTransactions, processRawNotification]);

  return {
    isNative,
    hasPermission,
    checkPermission,
    requestPermission,
    configureWebhook,
    fetchPendingTransactions,
    simulateNotification,
    lastCapturedTx,
    toast,
    clearToast
  };
}
