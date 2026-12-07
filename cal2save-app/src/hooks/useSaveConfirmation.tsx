'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '@/context/TransactionContext';
import SaveConfirmOverlay, { SaveConfirmState } from '@/components/SaveConfirmOverlay';

export interface ConfirmSaveOptions {
  /** Shown after the server acknowledged the write, e.g. "היעד עודכן!" */
  title: string;
  summary?: string;
  /**
   * For data outside the finances document (mortgage, wishlist, portfolio...): the Firestore
   * write itself (setDoc resolves only after the server acknowledged it).
   * Omit it for finances data (goals, shifts, cards, budgets, categories, transactions, trips):
   * the hook then waits for a server-acknowledged write that contains the change.
   */
  write?: Promise<unknown>;
  /** Time the change was made (default: now; call confirmSave right after the change). */
  sinceMs?: number;
  timeoutMs?: number;
  unconfirmedMessage?: string;
  /** Called when the overlay closes (after the success / kept-on-device message). */
  onDone?: (confirmed: boolean) => void;
}

const DEFAULT_UNCONFIRMED = 'עדיין אין אישור מהענן. השינוי לא יאבד ויסונכרן אוטומטית כשיהיה חיבור.';

/**
 * App-wide save feedback, same behaviour as the transaction modal:
 * "saving" spinner until Firestore's server acknowledged the write, then the success animation;
 * no ack within the timeout -> "saved on the device, will sync" (never a false success).
 *
 *   const { confirmSave, saveOverlay } = useSaveConfirmation();
 *   updateGoal(...); confirmSave({ title: 'היעד עודכן!' });
 *   return <>{...}{saveOverlay}</>;
 */
export function useSaveConfirmation() {
  const { waitForFinancesSaved } = useApp();
  const [view, setView] = useState<{
    state: SaveConfirmState;
    title: string;
    summary?: string;
    unconfirmedMessage?: string;
  } | null>(null);
  const seqRef = useRef(0);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onDoneRef = useRef<((confirmed: boolean) => void) | undefined>(undefined);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const close = useCallback(() => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
    seqRef.current += 1; // ignore a late answer for this save
    setView(null);
  }, []);

  const confirmSave = useCallback((opts: ConfirmSaveOptions): Promise<boolean> => {
    const seq = ++seqRef.current;
    const sinceMs = typeof opts.sinceMs === 'number' ? opts.sinceMs : Date.now();
    const timeoutMs = opts.timeoutMs ?? 15000;
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    onDoneRef.current = opts.onDone;
    setView({
      state: 'saving',
      title: opts.title,
      summary: opts.summary,
      unconfirmedMessage: opts.unconfirmedMessage || DEFAULT_UNCONFIRMED,
    });

    const ack: Promise<boolean> = opts.write
      ? Promise.race([
          opts.write.then(() => true, () => false),
          new Promise<boolean>((resolve) => setTimeout(() => resolve(false), timeoutMs)),
        ])
      : waitForFinancesSaved(sinceMs, timeoutMs);

    return ack.then((confirmed) => {
      if (!mountedRef.current || seq !== seqRef.current) return confirmed;
      setView((v) => (v ? { ...v, state: confirmed ? 'confirmed' : 'unconfirmed' } : v));
      if (confirmed && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try { navigator.vibrate(20); } catch {}
      }
      closeTimerRef.current = setTimeout(() => {
        if (!mountedRef.current || seq !== seqRef.current) return;
        setView(null);
        onDoneRef.current?.(confirmed);
      }, confirmed ? 1600 : 3500);
      return confirmed;
    });
  }, [waitForFinancesSaved]);

  const saveOverlay = view ? (
    <SaveConfirmOverlay
      state={view.state}
      title={view.title}
      summary={view.summary}
      unconfirmedMessage={view.unconfirmedMessage}
      onClose={close}
    />
  ) : null;

  return { confirmSave, saveOverlay, isSaving: view?.state === 'saving' };
}
