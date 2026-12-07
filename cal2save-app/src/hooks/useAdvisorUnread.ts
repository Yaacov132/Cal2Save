'use client';

/**
 * In-app unread signal for advisor notes/tasks (client side).
 * One shared Firestore listener per signed-in user, however many components ask.
 * Unread = link.advisorActivityAt is newer than link.clientSeenAdvisorAt.
 */

import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { subscribeClientActiveLink, hasUnreadAdvisorActivity } from '@/services/advisorClientsService';

let currentUid: string | null = null;
let unsubscribe: (() => void) | null = null;
let unread = false;
const listeners = new Set<(v: boolean) => void>();

function setUnread(v: boolean) {
  if (v === unread) return;
  unread = v;
  listeners.forEach(l => l(v));
}

function ensureSubscribed(uid: string) {
  if (currentUid === uid && unsubscribe) return;
  if (unsubscribe) unsubscribe();
  currentUid = uid;
  setUnread(false);
  unsubscribe = subscribeClientActiveLink(uid, link => setUnread(hasUnreadAdvisorActivity(link)));
}

function release() {
  if (listeners.size > 0) return;
  if (unsubscribe) unsubscribe();
  unsubscribe = null;
  currentUid = null;
  unread = false;
}

export function useAdvisorUnread(): boolean {
  const { user } = useAuth();
  const uid = user?.uid || null;
  const [value, setValue] = useState(unread);

  useEffect(() => {
    if (!uid) { setValue(false); return; }
    listeners.add(setValue);
    ensureSubscribed(uid);
    setValue(unread);
    return () => {
      listeners.delete(setValue);
      release();
    };
  }, [uid]);

  return uid ? value : false;
}
