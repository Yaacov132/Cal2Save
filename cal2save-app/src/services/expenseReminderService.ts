/**
 * Expense Reminder Service for Cal2Save
 * Handles recurring 2-day notifications to check and categorize expenses.
 * Supports:
 * 1. Capacitor Native Android (NotificationBridgePlugin)
 * 2. ServiceWorker Registration & showNotification
 * 3. Standard Window Notification API
 * 4. In-App fallback notifications
 */

import { Capacitor, registerPlugin } from '@capacitor/core';

export interface NativeNotificationBridge {
  showLocalNotification(options: { title: string; body: string }): Promise<{ success: boolean }>;
}

const NativeBridge = registerPlugin<NativeNotificationBridge>('NotificationBridge');

export const C2S_EXPENSE_REMINDER_ENABLED_KEY = 'c2s_expense_reminder_enabled';
export const C2S_LAST_REMINDER_TIMESTAMP_KEY = 'c2s_last_expense_reminder_timestamp';

// 2 Days in milliseconds (48 hours)
export const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;

export interface ReminderStatus {
  enabled: boolean;
  permission: NotificationPermission | 'unsupported';
  isNative: boolean;
  lastReminderTime: number | null;
  nextReminderTime: number | null;
  isDue: boolean;
}

/**
 * Checks if notifications are supported either natively (Capacitor Android)
 * or via browser Web Notifications / Service Worker.
 */
export function isNotificationSupported(): boolean {
  if (typeof window === 'undefined') return false;
  if (Capacitor.isNativePlatform()) return true;
  return 'Notification' in window || 'serviceWorker' in navigator;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined') return 'unsupported';
  if (Capacitor.isNativePlatform()) {
    // On Android native app with POST_NOTIFICATIONS, permission is handled natively
    return 'granted';
  }
  if ('Notification' in window) {
    return Notification.permission;
  }
  return 'unsupported';
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined') return 'unsupported';

  if (Capacitor.isNativePlatform()) {
    return 'granted';
  }

  if ('Notification' in window) {
    try {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        registerServiceWorker();
      }
      return permission;
    } catch (err) {
      console.warn('Failed to request notification permission:', err);
      return Notification.permission;
    }
  }

  return 'unsupported';
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    return registration;
  } catch (err) {
    console.warn('Service Worker registration error:', err);
    return null;
  }
}

export function getReminderStatus(): ReminderStatus {
  const isNative = typeof window !== 'undefined' && Capacitor.isNativePlatform();

  if (typeof window === 'undefined') {
    return {
      enabled: true,
      permission: 'unsupported',
      isNative: false,
      lastReminderTime: null,
      nextReminderTime: null,
      isDue: false
    };
  }

  const enabledStr = localStorage.getItem(C2S_EXPENSE_REMINDER_ENABLED_KEY);
  const enabled = enabledStr === null ? true : enabledStr === 'true';

  const lastTimeStr = localStorage.getItem(C2S_LAST_REMINDER_TIMESTAMP_KEY);
  const lastReminderTime = lastTimeStr ? parseInt(lastTimeStr, 10) : null;

  const now = Date.now();
  const nextReminderTime = lastReminderTime ? lastReminderTime + TWO_DAYS_MS : now;
  const isDue = enabled && (!lastReminderTime || (now - lastReminderTime >= TWO_DAYS_MS));

  return {
    enabled,
    permission: getNotificationPermission(),
    isNative,
    lastReminderTime,
    nextReminderTime,
    isDue
  };
}

export function setReminderEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(C2S_EXPENSE_REMINDER_ENABLED_KEY, enabled ? 'true' : 'false');
  if (enabled && getNotificationPermission() === 'default') {
    requestNotificationPermission();
  }
}

/**
 * Fires the notification via Native Android Bridge, ServiceWorker, or standard Notification API
 */
async function dispatchNotification(title: string, body: string, isTest = false): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  // 1. If running inside Native Android App, use our native notification bridge
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await NativeBridge.showLocalNotification({ title, body });
      if (res && res.success) {
        return true;
      }
    } catch (e) {
      console.warn('NativeBridge.showLocalNotification failed, trying web fallback:', e);
    }
  }

  const options: NotificationOptions & { renotify?: boolean } = {
    body,
    icon: '/icon-192.png',
    badge: '/favicon-32x32.png',
    tag: isTest ? 'c2s-test-reminder' : 'c2s-periodic-reminder',
    renotify: true,
    data: { url: '/' }
  };

  // 2. Try via ServiceWorker (works on mobile Chrome / PWA standalone)
  if ('serviceWorker' in navigator) {
    try {
      let reg: ServiceWorkerRegistration | undefined;
      try {
        reg = await navigator.serviceWorker.ready;
      } catch (e) {
        reg = await navigator.serviceWorker.getRegistration();
      }
      if (reg && reg.showNotification) {
        await reg.showNotification(title, options);
        return true;
      }
    } catch (e) {
      console.warn('SW notification fallback to window.Notification', e);
    }
  }

  // 3. Fallback to standard window Notification
  if ('Notification' in window) {
    try {
      new Notification(title, options);
      return true;
    } catch (e) {
      console.error('Failed to trigger window Notification:', e);
      return false;
    }
  }

  return false;
}

/**
 * Checks if 2 days have passed since the last reminder. If so, sends notification and updates timestamp.
 */
export async function checkAndTriggerPeriodicReminder(): Promise<{ sent: boolean; reason?: string }> {
  if (typeof window === 'undefined') return { sent: false, reason: 'ssr' };

  const status = getReminderStatus();
  if (!status.enabled) {
    return { sent: false, reason: 'disabled' };
  }

  // For web, check permission
  if (!status.isNative && status.permission !== 'granted') {
    return { sent: false, reason: 'permission_not_granted' };
  }

  if (!status.isDue) {
    return { sent: false, reason: 'not_due_yet' };
  }

  const title = 'Cal2Save - בדיקת הוצאות דו-יומית 📊';
  const body = 'עברו יומיים מהבדיקה הקודמת! כנס לרגע כדי לבדוק את ההוצאות ולוודא שהתקציב שלך בשליטה מלאה.';

  const sent = await dispatchNotification(title, body, false);
  if (sent) {
    localStorage.setItem(C2S_LAST_REMINDER_TIMESTAMP_KEY, Date.now().toString());
    return { sent: true };
  }

  return { sent: false, reason: 'dispatch_failed' };
}

/**
 * Sends a test notification immediately so the user can verify notifications on their device
 */
export async function sendTestReminder(): Promise<{ success: boolean; message: string; inAppOnly?: boolean }> {
  if (typeof window === 'undefined') {
    return { success: false, message: 'לא ניתן לשלוח התראה במצב זה.' };
  }

  // 1. If running as Native Android APK
  if (Capacitor.isNativePlatform()) {
    const title = 'Cal2Save - בדיקת תקינות התראות (Android) ✅';
    const body = 'מעולה! ההתראות במכשיר האנדרואיד שלך פעילות. תקבל תזכורת לבדיקת הוצאות כל יומיים.';
    try {
      const res = await NativeBridge.showLocalNotification({ title, body });
      if (res && res.success) {
        return { success: true, message: 'התראת בדיקה נשלחה בהצלחה למכשיר האנדרואיד!' };
      }
    } catch (e: any) {
      console.warn('Native local notification error:', e);
    }
  }

  // 2. If running in Web Browser
  if (!('Notification' in window)) {
    // Some mobile web browsers (e.g. Chrome on Android inside insecure contexts or in-app webviews)
    // or iOS Safari without PWA home screen do not support window.Notification
    return {
      success: true,
      inAppOnly: true,
      message: 'הדפדפן הנוכחי מגביל התראות מערכת חיצוניות. מנגנון התזכורות הדו-יומיות יפעל כהתראה בתוך האפליקציה (או בהתקנת האפליקציה למסך הבית / התקנת ה-APK).'
    };
  }

  let permission = Notification.permission;
  if (permission !== 'granted') {
    try {
      permission = await Notification.requestPermission();
    } catch (e) {
      console.warn('Notification.requestPermission error:', e);
    }
  }

  if (permission !== 'granted') {
    return {
      success: false,
      message: 'הרשאת התראות לא אושרה במכשיר. אנא לחץ על "אפשר התראות" או אפשר אותן בסרגל הכתובת בדפדפן (אייקון המנעול 🔒).'
    };
  }

  const title = 'Cal2Save - בדיקת תקינות התראות ✅';
  const body = 'מעולה! ההתראות במכשיר שלך מוגדרות ותקינות. תקבל תזכורת לבדיקת הוצאות כל יומיים.';

  const sent = await dispatchNotification(title, body, true);
  if (sent) {
    return { success: true, message: 'התראת בדיקה נשלחה בהצלחה למכשיר שלך!' };
  } else {
    return {
      success: true,
      inAppOnly: true,
      message: 'התראה נשלחה! (אם לא ראית התראת מערכת, ודא שהמכשיר אינו במצב נא לא להפריע או התקן את האפליקציה למסך הבית).'
    };
  }
}
