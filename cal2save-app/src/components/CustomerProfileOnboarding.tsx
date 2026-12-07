'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { X, Sparkles, ChevronLeft, ChevronRight, ShieldCheck, Loader2, Trash2, UserRound } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  AGE_OPTIONS,
  FAMILY_OPTIONS,
  CHILDREN_OPTIONS,
  REGION_OPTIONS,
  OCCUPATION_OPTIONS,
  HOUSING_OPTIONS,
  INCOME_OPTIONS,
  GOAL_OPTIONS,
  OPEN_CUSTOMER_PROFILE_EVENT,
  type ChoiceOption,
  type CustomerProfile,
  loadCustomerProfile,
  readLocalCustomerProfile,
  saveCustomerProfile,
  clearCustomerProfileAnswers,
  hasAnyAnswer,
  isNewSignup,
  clearNewSignup,
} from '@/lib/customerProfile';

const SNOOZE_DAYS = 7;
const PROMPT_DELAY_MS = 4000;
const LAUNCH_COUNT_KEY = (uid: string) => `c2s_customer_profile_launches_${uid}`;
const SESSION_COUNTED_KEY = (uid: string) => `c2s_customer_profile_session_counted_${uid}`;
const HIDDEN_PATH_PREFIXES = ['/auth', '/verify-email', '/privacy', '/advisor-link'];

type Draft = Omit<CustomerProfile, 'version'>;

/** Counts app launches per user (once per browser/app session). */
function bumpLaunchCount(uid: string): number {
  if (typeof window === 'undefined') return 0;
  try {
    const current = Number(localStorage.getItem(LAUNCH_COUNT_KEY(uid)) || '0') || 0;
    if (sessionStorage.getItem(SESSION_COUNTED_KEY(uid))) return current;
    sessionStorage.setItem(SESSION_COUNTED_KEY(uid), '1');
    const next = current + 1;
    localStorage.setItem(LAUNCH_COUNT_KEY(uid), String(next));
    return next;
  } catch {
    return 0;
  }
}

function ChipGroup<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ChoiceOption<T>[];
  value?: T;
  onChange: (v: T | undefined) => void;
}) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-xs font-bold text-slate-700 mb-1.5">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const selected = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(selected ? undefined : opt.value)}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98] ${
                selected
                  ? 'bg-blue-600 border-blue-600 text-white shadow-sm'
                  : 'bg-white border-slate-200 text-slate-600 hover:border-blue-300 hover:text-blue-700'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export default function CustomerProfileOnboarding() {
  const { user, loading, pendingInitialVerification } = useAuth();
  const pathname = usePathname() || '/';
  const uid = user?.uid || '';

  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [loadedUid, setLoadedUid] = useState<string>('');
  const [showPrompt, setShowPrompt] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [step, setStep] = useState<0 | 1>(0);
  const [draft, setDraft] = useState<Draft>({});
  const [consent, setConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uiUid, setUiUid] = useState<string>(uid);

  const isHiddenPath = HIDDEN_PATH_PREFIXES.some((p) => pathname.startsWith(p));
  const canShow = Boolean(user) && !loading && !pendingInitialVerification && !isHiddenPath;

  // Load the stored profile whenever the signed-in user changes
  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    loadCustomerProfile(uid).then((p) => {
      if (cancelled) return;
      setProfile(p);
      setLoadedUid(uid);
    });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  const openSheet = useCallback(() => {
    const current = (uid && readLocalCustomerProfile(uid)) || profile || null;
    const { version: _v, ...rest } = current || { version: 1 };
    void _v;
    setDraft(rest);
    setConsent(Boolean(current?.consentInsights));
    setStep(0);
    setError(null);
    setShowPrompt(false);
    setSheetOpen(true);
  }, [uid, profile]);

  // Decide whether to auto-open (new sign-up) or show the soft prompt (existing users)
  useEffect(() => {
    if (!canShow || !uid || loadedUid !== uid || sheetOpen) return;
    if (user?.isAdvisor) return; // advisors manage clients; never auto-prompt them
    if (profile?.completedAt || profile?.dismissedAt) {
      clearNewSignup(uid);
      return;
    }

    if (isNewSignup(uid)) {
      // Let the dashboard paint first, then open the step for the brand-new user
      const t = setTimeout(openSheet, 600);
      return () => clearTimeout(t);
    }

    if (profile?.snoozedUntil && new Date(profile.snoozedUntil).getTime() > Date.now()) return;

    // Existing user: only from the second launch after this feature shipped, after a short delay
    const launches = bumpLaunchCount(uid);
    if (launches < 2) return;
    const t = setTimeout(() => setShowPrompt(true), PROMPT_DELAY_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canShow, uid, loadedUid, profile?.completedAt, profile?.dismissedAt, profile?.snoozedUntil, user?.isAdvisor]);

  // Manual open from anywhere (profile modal button)
  useEffect(() => {
    const handler = () => {
      if (uid) openSheet();
    };
    window.addEventListener(OPEN_CUSTOMER_PROFILE_EVENT, handler);
    return () => window.removeEventListener(OPEN_CUSTOMER_PROFILE_EVENT, handler);
  }, [uid, openSheet]);

  const snooze = async () => {
    setShowPrompt(false);
    setSheetOpen(false);
    if (!uid) return;
    clearNewSignup(uid);
    if (profile?.completedAt) return; // editing an existing profile; closing changes nothing
    const until = new Date(Date.now() + SNOOZE_DAYS * 24 * 60 * 60 * 1000).toISOString();
    setProfile(await saveCustomerProfile(uid, { snoozedUntil: until }));
  };

  const dismissForever = async () => {
    setShowPrompt(false);
    if (!uid) return;
    clearNewSignup(uid);
    setProfile(await saveCustomerProfile(uid, { dismissedAt: new Date().toISOString() }));
  };

  const handleSave = async () => {
    if (!uid) return;
    if (!hasAnyAnswer({ version: 1, ...draft })) {
      setError('בחרו לפחות פרט אחד, או לחצו "דלג".');
      return;
    }
    if (!consent) {
      setError('כדי לשמור, יש לאשר את השימוש במידע להתאמת תובנות.');
      return;
    }
    setSaving(true);
    setError(null);
    const now = new Date().toISOString();
    const saved = await saveCustomerProfile(uid, {
      ...draft,
      consentInsights: true,
      consentAt: draft.consentAt || now,
      completedAt: now,
      snoozedUntil: undefined,
      dismissedAt: undefined,
    });
    clearNewSignup(uid);
    setProfile(saved);
    setSaving(false);
    setSheetOpen(false);
  };

  const handleDeleteAnswers = async () => {
    if (!uid) return;
    setSaving(true);
    setProfile(await clearCustomerProfileAnswers(uid));
    setSaving(false);
    setSheetOpen(false);
  };

  const set = <K extends keyof Draft>(key: K) => (value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  // Different user signed in on this device -> drop any UI left from the previous one
  if (uiUid !== uid) {
    setUiUid(uid);
    setShowPrompt(false);
    setSheetOpen(false);
  }

  if (!canShow) return null;

  return (
    <>
      {/* Soft, skippable prompt for existing users */}
      {showPrompt && !sheetOpen && (
        <div
          className="fixed z-[90] bottom-20 md:bottom-6 left-3 right-3 md:left-6 md:right-auto md:w-[360px] animate-fadeIn"
          dir="rtl"
          role="dialog"
          aria-label="היכרות קצרה"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 p-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shrink-0">
                <Sparkles size={18} />
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="font-black text-slate-800 text-sm">בואו נכיר קצת יותר?</h4>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  כמה שאלות קצרות (פחות מדקה) כדי שנתאים לך תובנות והמלצות. הכל רשות.
                </p>
              </div>
              <button
                type="button"
                onClick={dismissForever}
                aria-label="לא להציג שוב"
                title="לא להציג שוב"
                className="w-8 h-8 flex items-center justify-center rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex gap-2 mt-3">
              <button
                type="button"
                onClick={openSheet}
                className="flex-1 min-h-[40px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer c2s-btn-tap active:scale-[0.98]"
              >
                בואו נתחיל
              </button>
              <button
                type="button"
                onClick={snooze}
                className="min-h-[40px] px-4 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold cursor-pointer c2s-btn-tap active:scale-[0.98]"
              >
                אחר כך
              </button>
            </div>
          </div>
        </div>
      )}

      {/* The "get to know you" sheet */}
      {sheetOpen && (
        <div
          className="c2s-modal-overlay c2s-modal-sheet fixed inset-0 z-[110] flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/50 backdrop-blur-sm"
          dir="rtl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-profile-title"
          data-modal="true"
        >
          <div
            className="c2s-modal-panel w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 max-h-[92dvh] flex flex-col animate-fadeIn"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
          >
            {/* Header */}
            <div className="p-4 bg-gradient-to-r from-blue-50 to-indigo-50 border-b border-slate-100 flex items-center justify-between rounded-t-3xl shrink-0">
              <div className="flex items-center gap-2">
                <UserRound size={18} className="text-blue-600" />
                <div>
                  <h3 id="customer-profile-title" className="font-bold text-slate-800 text-sm">
                    נעים להכיר!
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    שלב {step + 1} מתוך 2 · כל השאלות רשות
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={snooze}
                aria-label="סגור"
                className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-white text-slate-400 hover:text-slate-600 transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
              >
                <X size={18} />
              </button>
            </div>

            {/* Progress */}
            <div className="h-1 bg-slate-100 shrink-0">
              <div
                className="h-full bg-blue-600 transition-all duration-300"
                style={{ width: step === 0 ? '50%' : '100%' }}
              />
            </div>

            {/* Body */}
            <div className="p-5 space-y-5 overflow-y-auto flex-1">
              {step === 0 ? (
                <>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    כדי שנוכל להתאים לך תובנות, יעדים והמלצות, ספרו לנו קצת על עצמכם.
                  </p>
                  <ChipGroup label="גיל" options={AGE_OPTIONS} value={draft.ageRange} onChange={set('ageRange')} />
                  <ChipGroup label="מצב משפחתי" options={FAMILY_OPTIONS} value={draft.familyStatus} onChange={set('familyStatus')} />
                  <ChipGroup label="ילדים" options={CHILDREN_OPTIONS} value={draft.childrenCount} onChange={set('childrenCount')} />
                  <ChipGroup label="אזור מגורים" options={REGION_OPTIONS} value={draft.region} onChange={set('region')} />
                </>
              ) : (
                <>
                  <ChipGroup label="תעסוקה" options={OCCUPATION_OPTIONS} value={draft.occupation} onChange={set('occupation')} />
                  <div className="space-y-1.5">
                    <label htmlFor="c2s-occupation-field" className="text-xs font-bold text-slate-700">
                      תחום עיסוק <span className="font-normal text-slate-400">(לא חובה)</span>
                    </label>
                    <input
                      id="c2s-occupation-field"
                      type="text"
                      maxLength={60}
                      value={draft.occupationField || ''}
                      onChange={(e) => set('occupationField')(e.target.value || undefined)}
                      placeholder="לדוגמה: הייטק, חינוך, מסחר"
                      className="w-full min-h-[40px] text-sm border border-slate-200 rounded-xl px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400"
                    />
                  </div>
                  <ChipGroup label="מגורים" options={HOUSING_OPTIONS} value={draft.housing} onChange={set('housing')} />
                  <ChipGroup label="הכנסה חודשית נטו של משק הבית" options={INCOME_OPTIONS} value={draft.incomeRange} onChange={set('incomeRange')} />
                  <ChipGroup label="היעד הפיננסי העיקרי שלך" options={GOAL_OPTIONS} value={draft.mainGoal} onChange={set('mainGoal')} />

                  {/* Consent */}
                  <label className="flex items-start gap-2.5 p-3 bg-emerald-50/70 border border-emerald-200/80 rounded-2xl cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => {
                        setConsent(e.target.checked);
                        setError(null);
                      }}
                      className="mt-0.5 w-4 h-4 accent-emerald-600 shrink-0"
                    />
                    <span className="text-[11px] text-emerald-900 leading-relaxed">
                      <span className="inline-flex items-center gap-1 font-bold">
                        <ShieldCheck size={12} /> אני מאשר/ת
                      </span>{' '}
                      שהפרטים ישמשו להתאמת תובנות והמלצות אישיות באפליקציה, כולל יועץ ה-AI (שמקבל רק את
                      הנתונים הכלליים, בלי שם או פרטי קשר). המידע נשמר בחשבון שלך, ואפשר לערוך או למחוק
                      אותו בכל עת מתוך הפרופיל.
                    </span>
                  </label>
                </>
              )}

              {error && (
                <p className="text-xs font-bold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  {error}
                </p>
              )}

              {step === 1 && hasAnyAnswer(profile) && (
                <button
                  type="button"
                  onClick={handleDeleteAnswers}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 text-[11px] font-bold text-red-500 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 size={12} /> מחיקת הפרטים ששמרתי
                </button>
              )}
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-slate-100 flex items-center gap-2 shrink-0">
              {step === 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold cursor-pointer c2s-btn-tap active:scale-[0.98]"
                  >
                    הבא <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={snooze}
                    className="min-h-[44px] px-4 rounded-xl text-slate-500 hover:bg-slate-50 text-sm font-bold cursor-pointer"
                  >
                    דלג
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving}
                    className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-bold cursor-pointer c2s-btn-tap active:scale-[0.98]"
                  >
                    {saving ? <Loader2 size={16} className="animate-spin" /> : null}
                    שמירה
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep(0)}
                    className="min-h-[44px] px-4 inline-flex items-center gap-1 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-bold cursor-pointer"
                  >
                    <ChevronRight size={16} /> חזרה
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
