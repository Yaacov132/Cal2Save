'use client';

import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Capacitor } from '@capacitor/core';

/**
 * Universal Haptic Feedback utility for Cal2Save
 * Supports:
 * 1. Native iOS & Android via @capacitor/haptics (Taptic Engine)
 * 2. Web / Mobile Browsers via navigator.vibrate
 * 3. Graceful fallback on desktop/unsupported devices
 */

export const triggerHaptic = async (
  type: 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error' | 'selection' = 'light'
) => {
  if (typeof window === 'undefined') return;

  try {
    if (Capacitor.isNativePlatform()) {
      switch (type) {
        case 'light':
          await Haptics.impact({ style: ImpactStyle.Light });
          break;
        case 'medium':
          await Haptics.impact({ style: ImpactStyle.Medium });
          break;
        case 'heavy':
          await Haptics.impact({ style: ImpactStyle.Heavy });
          break;
        case 'success':
          await Haptics.notification({ type: NotificationType.Success });
          break;
        case 'warning':
          await Haptics.notification({ type: NotificationType.Warning });
          break;
        case 'error':
          await Haptics.notification({ type: NotificationType.Error });
          break;
        case 'selection':
          await Haptics.selectionChanged();
          break;
        default:
          await Haptics.impact({ style: ImpactStyle.Light });
      }
    } else if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      // Web vibration fallback
      switch (type) {
        case 'light':
          navigator.vibrate(12);
          break;
        case 'medium':
          navigator.vibrate(25);
          break;
        case 'heavy':
          navigator.vibrate(45);
          break;
        case 'success':
          navigator.vibrate([15, 40, 20]);
          break;
        case 'warning':
          navigator.vibrate([25, 30, 25]);
          break;
        case 'error':
          navigator.vibrate([35, 50, 35, 50, 35]);
          break;
        case 'selection':
          navigator.vibrate(8);
          break;
        default:
          navigator.vibrate(12);
      }
    }
  } catch {
    // Silently ignore errors on devices without vibration hardware
  }
};
