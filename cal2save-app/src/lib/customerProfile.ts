'use client';

/**
 * "Get to know the customer" profile (age range, family status, region, occupation, etc.)
 *
 * Storage design (safe for existing users):
 *  - Stored in its OWN document: /users/{uid}/data/customerProfile
 *    (never on the root /users/{uid} doc, so existing profile writes and their
 *    Firestore rule validation are untouched).
 *  - Mirrored to localStorage per uid, so the app works offline and even before
 *    the updated Firestore rules are deployed (cloud write fails silently).
 *  - Absence of the document simply means "not answered yet" — no migration needed.
 */

import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export const CUSTOMER_PROFILE_VERSION = 1;
export const CUSTOMER_PROFILE_DOC_ID = 'customerProfile';
export const OPEN_CUSTOMER_PROFILE_EVENT = 'c2s:open-customer-profile';

export type AgeRange = '18-24' | '25-34' | '35-44' | '45-54' | '55-64' | '65+';
export type FamilyStatus = 'single' | 'relationship' | 'married' | 'divorced' | 'widowed';
export type ChildrenCount = '0' | '1' | '2' | '3' | '4+';
export type Region =
  | 'north' | 'haifa' | 'sharon' | 'center' | 'tel_aviv'
  | 'jerusalem' | 'shfela' | 'south' | 'judea_samaria' | 'abroad';
export type Occupation =
  | 'employee' | 'self_employed' | 'employee_and_self' | 'student'
  | 'soldier' | 'job_seeking' | 'retired' | 'other';
export type Housing = 'rent' | 'mortgage' | 'own' | 'family' | 'other';
export type IncomeRange = 'under_8k' | '8k_15k' | '15k_25k' | '25k_40k' | 'over_40k' | 'prefer_not';
export type MainGoal =
  | 'control_spending' | 'emergency_fund' | 'buy_home' | 'pay_debt'
  | 'retirement' | 'invest' | 'travel' | 'other';

export interface CustomerProfile {
  version: number;
  ageRange?: AgeRange;
  familyStatus?: FamilyStatus;
  childrenCount?: ChildrenCount;
  region?: Region;
  occupation?: Occupation;
  occupationField?: string;
  housing?: Housing;
  incomeRange?: IncomeRange;
  mainGoal?: MainGoal;
  /** User agreed that the answers may be used for personalized insights / AI advisor */
  consentInsights?: boolean;
  consentAt?: string;
  completedAt?: string;
  /** User chose "no thanks" — never prompt again automatically */
  dismissedAt?: string;
  /** User chose "later" — prompt again after this ISO date */
  snoozedUntil?: string;
  updatedAt?: string;
}

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
}

export const AGE_OPTIONS: ChoiceOption<AgeRange>[] = [
  { value: '18-24', label: '18-24' },
  { value: '25-34', label: '25-34' },
  { value: '35-44', label: '35-44' },
  { value: '45-54', label: '45-54' },
  { value: '55-64', label: '55-64' },
  { value: '65+', label: '65+' },
];

export const FAMILY_OPTIONS: ChoiceOption<FamilyStatus>[] = [
  { value: 'single', label: 'רווק/ה' },
  { value: 'relationship', label: 'בזוגיות' },
  { value: 'married', label: 'נשוי/אה' },
  { value: 'divorced', label: 'גרוש/ה' },
  { value: 'widowed', label: 'אלמן/ה' },
];

export const CHILDREN_OPTIONS: ChoiceOption<ChildrenCount>[] = [
  { value: '0', label: 'אין' },
  { value: '1', label: '1' },
  { value: '2', label: '2' },
  { value: '3', label: '3' },
  { value: '4+', label: '4+' },
];

export const REGION_OPTIONS: ChoiceOption<Region>[] = [
  { value: 'north', label: 'צפון' },
  { value: 'haifa', label: 'חיפה והקריות' },
  { value: 'sharon', label: 'השרון' },
  { value: 'center', label: 'מרכז' },
  { value: 'tel_aviv', label: 'תל אביב וגוש דן' },
  { value: 'jerusalem', label: 'ירושלים והסביבה' },
  { value: 'shfela', label: 'שפלה' },
  { value: 'south', label: 'דרום' },
  { value: 'judea_samaria', label: 'יהודה ושומרון' },
  { value: 'abroad', label: 'חו"ל' },
];

export const OCCUPATION_OPTIONS: ChoiceOption<Occupation>[] = [
  { value: 'employee', label: 'שכיר/ה' },
  { value: 'self_employed', label: 'עצמאי/ת' },
  { value: 'employee_and_self', label: 'שכיר/ה + עצמאי/ת' },
  { value: 'student', label: 'סטודנט/ית' },
  { value: 'soldier', label: 'חייל/ת' },
  { value: 'job_seeking', label: 'מחפש/ת עבודה' },
  { value: 'retired', label: 'פנסיונר/ית' },
  { value: 'other', label: 'אחר' },
];

export const HOUSING_OPTIONS: ChoiceOption<Housing>[] = [
  { value: 'rent', label: 'שכירות' },
  { value: 'mortgage', label: 'דירה בבעלות + משכנתא' },
  { value: 'own', label: 'דירה בבעלות' },
  { value: 'family', label: 'גר/ה עם המשפחה' },
  { value: 'other', label: 'אחר' },
];

export const INCOME_OPTIONS: ChoiceOption<IncomeRange>[] = [
  { value: 'under_8k', label: 'עד ₪8,000' },
  { value: '8k_15k', label: '₪8,000-15,000' },
  { value: '15k_25k', label: '₪15,000-25,000' },
  { value: '25k_40k', label: '₪25,000-40,000' },
  { value: 'over_40k', label: 'מעל ₪40,000' },
  { value: 'prefer_not', label: 'מעדיף/ה לא לציין' },
];

export const GOAL_OPTIONS: ChoiceOption<MainGoal>[] = [
  { value: 'control_spending', label: 'שליטה בהוצאות' },
  { value: 'emergency_fund', label: 'קרן חירום' },
  { value: 'buy_home', label: 'חיסכון לדירה' },
  { value: 'pay_debt', label: 'סגירת חובות' },
  { value: 'retirement', label: 'פנסיה ועתיד' },
  { value: 'invest', label: 'השקעות' },
  { value: 'travel', label: 'חופשות וטיולים' },
  { value: 'other', label: 'אחר' },
];

const ANSWER_FIELDS = [
  'ageRange', 'familyStatus', 'childrenCount', 'region',
  'occupation', 'occupationField', 'housing', 'incomeRange', 'mainGoal',
] as const;

const localKey = (uid: string) => `c2s_customer_profile_${uid}`;
const newSignupKey = (uid: string) => `c2s_customer_profile_new_signup_${uid}`;

function pickOption<T extends string>(options: ChoiceOption<T>[], value: unknown): T | undefined {
  return typeof value === 'string' && options.some((o) => o.value === value) ? (value as T) : undefined;
}

/** Normalizes any stored/remote object into a clean CustomerProfile (drops unknown keys & bad values). */
export function sanitizeCustomerProfile(raw: unknown): CustomerProfile {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown, max = 64) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
  const out: CustomerProfile = {
    version: CUSTOMER_PROFILE_VERSION,
    ageRange: pickOption(AGE_OPTIONS, r.ageRange),
    familyStatus: pickOption(FAMILY_OPTIONS, r.familyStatus),
    childrenCount: pickOption(CHILDREN_OPTIONS, r.childrenCount),
    region: pickOption(REGION_OPTIONS, r.region),
    occupation: pickOption(OCCUPATION_OPTIONS, r.occupation),
    occupationField: str(r.occupationField, 60),
    housing: pickOption(HOUSING_OPTIONS, r.housing),
    incomeRange: pickOption(INCOME_OPTIONS, r.incomeRange),
    mainGoal: pickOption(GOAL_OPTIONS, r.mainGoal),
    consentInsights: typeof r.consentInsights === 'boolean' ? r.consentInsights : undefined,
    consentAt: str(r.consentAt),
    completedAt: str(r.completedAt),
    dismissedAt: str(r.dismissedAt),
    snoozedUntil: str(r.snoozedUntil),
    updatedAt: str(r.updatedAt),
  };
  // Drop undefined keys so Firestore never receives them
  Object.keys(out).forEach((k) => {
    if (out[k as keyof CustomerProfile] === undefined) delete out[k as keyof CustomerProfile];
  });
  return out;
}

export function hasAnyAnswer(profile: CustomerProfile | null | undefined): boolean {
  if (!profile) return false;
  return ANSWER_FIELDS.some((f) => Boolean(profile[f]));
}

export function readLocalCustomerProfile(uid: string): CustomerProfile | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = localStorage.getItem(localKey(uid));
    return raw ? sanitizeCustomerProfile(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function writeLocalCustomerProfile(uid: string, profile: CustomerProfile) {
  if (typeof window === 'undefined' || !uid) return;
  try {
    localStorage.setItem(localKey(uid), JSON.stringify(profile));
  } catch {
    // ignore quota errors
  }
}

/** Reads from Firestore (with timeout); falls back to local cache. Never throws. */
export async function loadCustomerProfile(uid: string): Promise<CustomerProfile | null> {
  const local = readLocalCustomerProfile(uid);
  try {
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('customerProfile load timeout')), 4000)
    );
    const snap = await Promise.race([getDoc(doc(db, 'users', uid, 'data', CUSTOMER_PROFILE_DOC_ID)), timeout]);
    if (snap.exists()) {
      const remote = sanitizeCustomerProfile(snap.data());
      // Prefer whichever was updated last
      const pick = local?.updatedAt && remote.updatedAt && local.updatedAt > remote.updatedAt ? local : remote;
      writeLocalCustomerProfile(uid, pick);
      return pick;
    }
  } catch (e) {
    console.warn('[customerProfile] cloud load notice (using local cache):', e);
  }
  return local;
}

/** Saves locally first (instant), then best-effort to Firestore. Returns the merged profile. */
export async function saveCustomerProfile(
  uid: string,
  patch: Partial<CustomerProfile>
): Promise<CustomerProfile> {
  const current = readLocalCustomerProfile(uid) || { version: CUSTOMER_PROFILE_VERSION };
  const merged = sanitizeCustomerProfile({
    ...current,
    ...patch,
    version: CUSTOMER_PROFILE_VERSION,
    updatedAt: new Date().toISOString(),
  });
  writeLocalCustomerProfile(uid, merged);
  try {
    // Full overwrite (not merge) so cleared answers are removed in the cloud too
    await setDoc(doc(db, 'users', uid, 'data', CUSTOMER_PROFILE_DOC_ID), { ...merged, userId: uid });
  } catch (e) {
    console.warn('[customerProfile] cloud save notice (kept locally):', e);
  }
  return merged;
}

/** Removes the answers (keeps the "dismissed" marker so the user is not nagged again). */
export async function clearCustomerProfileAnswers(uid: string): Promise<CustomerProfile> {
  const now = new Date().toISOString();
  const cleared: CustomerProfile = { version: CUSTOMER_PROFILE_VERSION, dismissedAt: now, updatedAt: now };
  writeLocalCustomerProfile(uid, cleared);
  try {
    await setDoc(doc(db, 'users', uid, 'data', CUSTOMER_PROFILE_DOC_ID), { ...cleared, userId: uid });
  } catch (e) {
    console.warn('[customerProfile] cloud clear notice:', e);
  }
  return cleared;
}

/** Used on account deletion. */
export async function deleteCustomerProfile(uid: string): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(localKey(uid));
      localStorage.removeItem(newSignupKey(uid));
    } catch {}
  }
  try {
    await deleteDoc(doc(db, 'users', uid, 'data', CUSTOMER_PROFILE_DOC_ID));
  } catch (e) {
    console.warn('[customerProfile] cloud delete notice:', e);
  }
}

/** Called right after a brand-new account is created, so the step opens immediately for that user only. */
export function markNewSignup(uid: string) {
  if (typeof window === 'undefined' || !uid) return;
  try {
    localStorage.setItem(newSignupKey(uid), new Date().toISOString());
  } catch {}
}

export function isNewSignup(uid: string): boolean {
  if (typeof window === 'undefined' || !uid) return false;
  try {
    return Boolean(localStorage.getItem(newSignupKey(uid)));
  } catch {
    return false;
  }
}

export function clearNewSignup(uid: string) {
  if (typeof window === 'undefined' || !uid) return;
  try {
    localStorage.removeItem(newSignupKey(uid));
  } catch {}
}

/** Opens the "get to know you" sheet from anywhere (e.g. the profile modal). */
export function openCustomerProfileSheet() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_CUSTOMER_PROFILE_EVENT));
}

function labelOf<T extends string>(options: ChoiceOption<T>[], value?: T): string | undefined {
  return value ? options.find((o) => o.value === value)?.label : undefined;
}

/**
 * Anonymized Hebrew summary for the AI advisor system prompt.
 * Returns '' unless the user gave consent. Contains no name, contact details or exact age.
 */
export function buildCustomerProfileSummaryForAI(profile: CustomerProfile | null | undefined): string {
  if (!profile || !profile.consentInsights || !hasAnyAnswer(profile)) return '';
  const lines: string[] = [];
  const add = (title: string, val?: string) => {
    if (val) lines.push(`- ${title}: ${val}`);
  };
  add('טווח גילאים', labelOf(AGE_OPTIONS, profile.ageRange));
  add('מצב משפחתי', labelOf(FAMILY_OPTIONS, profile.familyStatus));
  add('מספר ילדים', labelOf(CHILDREN_OPTIONS, profile.childrenCount));
  add('אזור מגורים', labelOf(REGION_OPTIONS, profile.region));
  add('תעסוקה', labelOf(OCCUPATION_OPTIONS, profile.occupation));
  add('תחום עיסוק', profile.occupationField);
  add('מגורים', labelOf(HOUSING_OPTIONS, profile.housing));
  if (profile.incomeRange !== 'prefer_not') {
    add('הכנסה חודשית נטו של משק הבית', labelOf(INCOME_OPTIONS, profile.incomeRange));
  }
  add('יעד פיננסי מרכזי', labelOf(GOAL_OPTIONS, profile.mainGoal));
  return lines.length ? `פרופיל אישי כללי של המשתמש (נמסר מרצונו):\n${lines.join('\n')}` : '';
}

export const CUSTOMER_PROFILE_LABELS = {
  AGE_OPTIONS, FAMILY_OPTIONS, CHILDREN_OPTIONS, REGION_OPTIONS,
  OCCUPATION_OPTIONS, HOUSING_OPTIONS, INCOME_OPTIONS, GOAL_OPTIONS,
};
