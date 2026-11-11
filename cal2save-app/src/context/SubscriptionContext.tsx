'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/context/AuthContext';
import { 
  UserSubscription, 
  checkSubscriptionEntitlement, 
  getDaysRemaining, 
  fetchServerSubscriptionStatus,
  cancelSubscriptionRenewal
} from '@/services/subscriptionService';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

interface SubscriptionContextType {
  subscription: UserSubscription | null;
  loading: boolean;
  isEntitled: boolean;
  isTrial: boolean;
  trialDaysLeft: number;
  refreshSubscription: () => Promise<void>;
  cancelRenewal: (reason?: string) => Promise<{ success: boolean; requiresStoreAction?: boolean; managementUrl?: string; message?: string }>;
}

const SubscriptionContext = createContext<SubscriptionContextType | undefined>(undefined);

export function SubscriptionProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [subscription, setSubscription] = useState<UserSubscription | null>(() => {
    if (typeof window !== 'undefined') {
      try {
        const savedUserStr = localStorage.getItem('c2s_active_user_session');
        const uid = savedUserStr ? JSON.parse(savedUserStr)?.uid : null;
        if (uid) {
          const cached = localStorage.getItem(`c2s_sub_${uid}`);
          if (cached) return JSON.parse(cached);
        }
      } catch {}
    }
    return null;
  });
  const [loading, setLoading] = useState(() => !subscription);

  // Active entitlement
  const isEntitled = checkSubscriptionEntitlement(subscription);
  const isTrial = subscription?.status === 'trial';
  const trialDaysLeft = isTrial ? getDaysRemaining(subscription?.trialEndsAt) : 0;

  // Manual or lifecycle refresh from the server (Server as Single Source of Truth)
  const refreshSubscription = useCallback(async () => {
    if (!user?.uid) return;
    try {
      const serverSub = await fetchServerSubscriptionStatus();
      if (serverSub) {
        setSubscription(serverSub);
        if (typeof window !== 'undefined') {
          localStorage.setItem(`c2s_sub_${user.uid}`, JSON.stringify(serverSub));
        }
      }
    } catch (err) {
      console.warn('Subscription refresh error:', err);
    }
  }, [user?.uid]);

  // Real-time Firestore listener on user's subscription doc
  useEffect(() => {
    if (!user?.uid) {
      setSubscription(null);
      setLoading(false);
      return;
    }

    const subDocRef = doc(db, 'subscriptions', user.uid);

    const unsubscribe = onSnapshot(
      subDocRef,
      (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data() as UserSubscription;
          setSubscription(data);
          if (typeof window !== 'undefined') {
            localStorage.setItem(`c2s_sub_${user.uid}`, JSON.stringify(data));
          }
          setLoading(false);
        } else {
          // Document does not exist yet -> initialize 45-day trial on server
          fetchServerSubscriptionStatus().then((initSub) => {
            if (initSub) {
              setSubscription(initSub);
              if (typeof window !== 'undefined') {
                localStorage.setItem(`c2s_sub_${user.uid}`, JSON.stringify(initSub));
              }
            }
            setLoading(false);
          });
        }
      },
      (error) => {
        console.warn('Subscription listener error:', error);
        // Fallback to server callable function
        fetchServerSubscriptionStatus().then((initSub) => {
          if (initSub) {
            setSubscription(initSub);
            if (typeof window !== 'undefined') {
              localStorage.setItem(`c2s_sub_${user.uid}`, JSON.stringify(initSub));
            }
          }
          setLoading(false);
        });
      }
    );

    return () => unsubscribe();
  }, [user?.uid]);

  // Listen to Capacitor native app resume & deep links (e.g. returning from Tranzila web checkout)
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let appStateHandle: any = null;
    let appUrlHandle: any = null;

    const setupListeners = async () => {
      try {
        appStateHandle = await CapApp.addListener('appStateChange', (state) => {
          if (state.isActive) {
            console.log('[SubscriptionProvider] App resumed -> refreshing subscription state from server');
            refreshSubscription();
          }
        });

        appUrlHandle = await CapApp.addListener('appUrlOpen', (event) => {
          console.log('[SubscriptionProvider] App opened via deep link:', event.url);
          if (event.url.includes('subscription')) {
            refreshSubscription();
          }
        });
      } catch (e) {
        console.warn('Capacitor listener setup notice:', e);
      }
    };

    setupListeners();

    return () => {
      if (appStateHandle && typeof appStateHandle.remove === 'function') appStateHandle.remove();
      if (appUrlHandle && typeof appUrlHandle.remove === 'function') appUrlHandle.remove();
    };
  }, [refreshSubscription]);

  // Cancel renewal action
  const handleCancelRenewal = async (reason = 'user_canceled') => {
    const res = await cancelSubscriptionRenewal(reason);
    if (res.success) {
      await refreshSubscription();
    }
    return res;
  };

  return (
    <SubscriptionContext.Provider
      value={{
        subscription,
        loading,
        isEntitled,
        isTrial,
        trialDaysLeft,
        refreshSubscription,
        cancelRenewal: handleCancelRenewal
      }}
    >
      {children}
    </SubscriptionContext.Provider>
  );
}

export function useSubscription() {
  const context = useContext(SubscriptionContext);
  if (!context) {
    throw new Error('useSubscription must be used within a SubscriptionProvider');
  }
  return context;
}
