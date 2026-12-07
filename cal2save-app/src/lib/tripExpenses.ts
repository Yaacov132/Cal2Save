/**
 * Travel budget ("תקציב חו״ל") data helpers.
 *
 * Source of truth: a trip expense is a regular Transaction (type 'expense') that carries
 * `tripId` + `travelCategoryId`. It therefore:
 *   - is saved through the same robust per-transaction sync path as every other transaction,
 *   - shows up in the general expenses (dashboard / analytics) automatically,
 *   - is never duplicated: the trip screen only filters `transactions` by tripId.
 *
 * The trip object itself only keeps metadata (destination, budget, dates, image, documents).
 * Legacy trips that still embed `expenses: [...]` are migrated once, idempotently, with
 * deterministic transaction ids (`trip-{tripId}-{legacyExpenseId}`).
 *
 * Everything in this file is pure (no React / Firebase) so it can be unit tested.
 */

export type TravelExpenseCategoryId =
  | 'flights'
  | 'hotels'
  | 'food'
  | 'transport'
  | 'attractions'
  | 'shopping'
  | 'insurance'
  | 'misc';

export interface TravelCategoryInfo {
  id: TravelExpenseCategoryId;
  name: string;
  emoji: string;
  /** Fixed per category so a category keeps its color whatever the sort order is. */
  color: string;
}

export const TRAVEL_CATEGORIES: readonly TravelCategoryInfo[] = [
  { id: 'flights', name: 'טיסות', emoji: '✈️', color: '#3b82f6' },
  { id: 'hotels', name: 'מלונות', emoji: '🏨', color: '#8b5cf6' },
  { id: 'food', name: 'אוכל ומסעדות', emoji: '🍽️', color: '#f59e0b' },
  { id: 'transport', name: 'תחבורה ורכב', emoji: '🚗', color: '#14b8a6' },
  { id: 'attractions', name: 'בילויים ואטרקציות', emoji: '🎟️', color: '#ec4899' },
  { id: 'shopping', name: 'קניות ושופינג', emoji: '🛍️', color: '#10b981' },
  { id: 'insurance', name: 'ביטוח נסיעות', emoji: '🛡️', color: '#6366f1' },
  { id: 'misc', name: 'שונות / לא צפוי', emoji: '🧭', color: '#94a3b8' },
];

export function resolveTravelCategory(idOrName?: string | null): TravelCategoryInfo {
  const fallback = TRAVEL_CATEGORIES[TRAVEL_CATEGORIES.length - 1];
  if (!idOrName) return fallback;
  return TRAVEL_CATEGORIES.find((c) => c.id === idOrName || c.name === idOrName) || fallback;
}

export interface TripExpenseMeta {
  notes?: string;
  departureDate?: string;
  arrivalDate?: string;
  checkInDate?: string;
  checkOutDate?: string;
  documentId?: string;
  legacyExpenseId?: number;
}

/** Minimal transaction shape this module needs (structurally compatible with Transaction). */
export interface TripTxLike {
  id: string;
  amount: number;
  type: 'income' | 'expense';
  isFixed: boolean;
  category: string;
  date: string;
  paymentMethod: string;
  merchant?: string;
  note?: string;
  eventId?: string;
  capturedAt?: string;
  source?: string;
  updatedAt?: string;
  tripId?: number;
  travelCategoryId?: string;
  tripMeta?: TripExpenseMeta;
}

export interface TripExpenseInput {
  amount: number;
  categoryId: TravelExpenseCategoryId | string;
  description?: string;
  notes?: string;
  /** ISO date or yyyy-mm-dd. Defaults to now. */
  date?: string;
  departureDate?: string;
  arrivalDate?: string;
  checkInDate?: string;
  checkOutDate?: string;
  documentId?: string;
  paymentMethod?: string;
}

/** View model used by the travel screen / widget. Derived, never stored. */
export interface TripExpenseView {
  id: string;
  tripId: number;
  amount: number;
  category: string;
  categoryId: TravelExpenseCategoryId;
  description: string;
  notes?: string;
  date: string;
  departureDate?: string;
  arrivalDate?: string;
  checkInDate?: string;
  checkOutDate?: string;
  documentId?: string;
  hasAttachment: boolean;
}

export const DEFAULT_TRIP_PAYMENT_METHOD = 'אשראי';

export function tripExpenseTxId(tripId: number, legacyExpenseId: number | string): string {
  return `trip-${tripId}-${legacyExpenseId}`;
}

function toIsoDate(value: string | undefined, fallbackIso: string): string {
  if (!value) return fallbackIso;
  // yyyy-mm-dd from <input type="date"> -> noon local time avoids timezone day shifts
  const v = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value;
  const d = new Date(v);
  return isNaN(d.getTime()) ? fallbackIso : d.toISOString();
}

function cleanMeta(meta: TripExpenseMeta): TripExpenseMeta | undefined {
  const out: TripExpenseMeta = {};
  (Object.keys(meta) as (keyof TripExpenseMeta)[]).forEach((k) => {
    const v = meta[k];
    if (v !== undefined && v !== null && v !== '') (out as Record<string, unknown>)[k] = v;
  });
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Builds the fields of a trip-expense transaction (without id/eventId). */
export function buildTripExpenseFields(
  tripId: number,
  input: TripExpenseInput,
  nowIso: string
): Omit<TripTxLike, 'id'> {
  const cat = resolveTravelCategory(input.categoryId);
  const description = (input.description || '').trim();
  const isFlight = cat.id === 'flights';
  const isHotel = cat.id === 'hotels';
  const fields: Omit<TripTxLike, 'id'> = {
    amount: Math.round(Number(input.amount) * 100) / 100,
    type: 'expense',
    isFixed: false,
    category: cat.name,
    date: toIsoDate(input.date, nowIso),
    paymentMethod: input.paymentMethod || DEFAULT_TRIP_PAYMENT_METHOD,
    source: 'manual',
    tripId,
    travelCategoryId: cat.id,
    updatedAt: nowIso,
  };
  if (description) {
    fields.note = description;
    fields.merchant = description;
  }
  const meta = cleanMeta({
    notes: (input.notes || '').trim() || undefined,
    departureDate: isFlight ? input.departureDate : undefined,
    arrivalDate: isFlight ? input.arrivalDate : undefined,
    checkInDate: isHotel ? input.checkInDate : undefined,
    checkOutDate: isHotel ? input.checkOutDate : undefined,
    documentId: input.documentId,
  });
  if (meta) fields.tripMeta = meta;
  return fields;
}

export function isTripExpense(tx: Partial<TripTxLike> | null | undefined, tripId?: number): boolean {
  if (!tx || tx.type !== 'expense' || tx.tripId === undefined || tx.tripId === null) return false;
  return tripId === undefined ? true : Number(tx.tripId) === Number(tripId);
}

export function transactionToTripExpense(tx: TripTxLike): TripExpenseView {
  const cat = resolveTravelCategory(tx.travelCategoryId || tx.category);
  const meta = tx.tripMeta || {};
  return {
    id: tx.id,
    tripId: Number(tx.tripId),
    amount: Number(tx.amount) || 0,
    category: cat.name,
    categoryId: cat.id,
    description: tx.note || tx.merchant || '',
    notes: meta.notes,
    date: tx.date,
    departureDate: meta.departureDate,
    arrivalDate: meta.arrivalDate,
    checkInDate: meta.checkInDate,
    checkOutDate: meta.checkOutDate,
    documentId: meta.documentId,
    hasAttachment: Boolean(meta.documentId),
  };
}

/** All expenses of one trip, newest first. */
export function deriveTripExpenses(transactions: readonly TripTxLike[], tripId: number): TripExpenseView[] {
  return (transactions || [])
    .filter((t) => isTripExpense(t, tripId))
    .map(transactionToTripExpense)
    .sort((a, b) => {
      const diff = new Date(b.date).getTime() - new Date(a.date).getTime();
      return diff !== 0 ? diff : b.id.localeCompare(a.id);
    });
}

export function summarizeTrip(budget: number, expenses: readonly TripExpenseView[]) {
  const totalSpent = Math.round(expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0) * 100) / 100;
  const safeBudget = Number(budget) || 0;
  return {
    totalSpent,
    remaining: Math.round((safeBudget - totalSpent) * 100) / 100,
    count: expenses.length,
  };
}

export interface TripCategorySlice {
  id: TravelExpenseCategoryId;
  name: string;
  emoji: string;
  color: string;
  amount: number;
  count: number;
  /** Share of the trip's recorded expenses (not of the budget). 0..100 */
  percentage: number;
  expenses: TripExpenseView[];
}

/** Category split of the recorded trip expenses, highest amount first. */
export function buildTripCategoryBreakdown(expenses: readonly TripExpenseView[]): TripCategorySlice[] {
  const total = expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const order = new Map(TRAVEL_CATEGORIES.map((c, i) => [c.id, i] as const));
  const groups = new Map<TravelExpenseCategoryId, TripCategorySlice>();
  expenses.forEach((e) => {
    const amt = Number(e.amount) || 0;
    if (amt <= 0) return;
    const cat = resolveTravelCategory(e.categoryId);
    let g = groups.get(cat.id);
    if (!g) {
      g = { id: cat.id, name: cat.name, emoji: cat.emoji, color: cat.color, amount: 0, count: 0, percentage: 0, expenses: [] };
      groups.set(cat.id, g);
    }
    g.amount += amt;
    g.count += 1;
    g.expenses.push(e);
  });
  const slices = Array.from(groups.values()).map((g) => ({
    ...g,
    amount: Math.round(g.amount * 100) / 100,
    percentage: total > 0 ? (g.amount / total) * 100 : 0,
  }));
  slices.sort((a, b) => (b.amount - a.amount) || ((order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)));
  return slices;
}

// ---------------------------------------------------------------------------
// Legacy migration: trip.expenses[] -> transactions
// ---------------------------------------------------------------------------

export interface LegacyMigrationResult {
  trips: any[];
  newTransactions: TripTxLike[];
  changed: boolean;
}

function legacyExpenseDate(exp: any, trip: any, nowIso: string): string {
  if (exp?.date) return toIsoDate(String(exp.date), nowIso);
  const n = Number(exp?.id);
  // Legacy ids were Date.now() values
  if (Number.isFinite(n) && n > 1_500_000_000_000 && n < 4_000_000_000_000) return new Date(n).toISOString();
  return toIsoDate(trip?.startDate, nowIso);
}

export function migrateLegacyTripExpenses(
  trips: readonly any[],
  transactions: readonly TripTxLike[],
  deletedTransactionIds: readonly string[],
  nowIso: string
): LegacyMigrationResult {
  const existingIds = new Set((transactions || []).map((t) => t.id));
  const deleted = new Set(deletedTransactionIds || []);
  const newTransactions: TripTxLike[] = [];
  let changed = false;

  const nextTrips = (trips || []).map((trip) => {
    if (!trip || !Array.isArray(trip.expenses) || trip.expenses.length === 0) {
      if (trip && 'expenses' in trip) {
        changed = true;
        const { expenses: _drop, ...rest } = trip;
        return rest;
      }
      return trip;
    }
    changed = true;
    let documents: any[] = Array.isArray(trip.documents) ? [...trip.documents] : [];
    trip.expenses.forEach((exp: any) => {
      if (!exp || exp.id === undefined || exp.id === null) return;
      const id = tripExpenseTxId(trip.id, exp.id);
      if (existingIds.has(id) || deleted.has(id)) return;

      let documentId: string | undefined = exp.documentId;
      if (!documentId && exp.attachment?.dataUrl) {
        documentId = `doc-mig-${trip.id}-${exp.id}`;
        if (!documents.some((d) => d && d.id === documentId)) {
          documents = [
            {
              id: documentId,
              name: exp.description || exp.category || 'מסמך',
              category: 'other',
              fileType: exp.attachment.fileType || 'image',
              fileName: exp.attachment.fileName || 'document',
              fileSize: exp.attachment.fileSize || 0,
              dataUrl: exp.attachment.dataUrl,
              uploadedAt: nowIso,
              price: Number(exp.amount) || 0,
              linkedExpenseId: id,
            },
            ...documents,
          ];
        }
      }

      const fields = buildTripExpenseFields(
        Number(trip.id),
        {
          amount: Number(exp.amount) || 0,
          categoryId: exp.categoryId || exp.category,
          description: exp.description,
          notes: exp.notes,
          date: legacyExpenseDate(exp, trip, nowIso),
          departureDate: exp.departureDate,
          arrivalDate: exp.arrivalDate,
          checkInDate: exp.checkInDate,
          checkOutDate: exp.checkOutDate,
          documentId,
        },
        nowIso
      );
      const tx: TripTxLike = {
        ...fields,
        id,
        eventId: id,
        capturedAt: nowIso,
        tripMeta: { ...(fields.tripMeta || {}), legacyExpenseId: Number(exp.id) },
      };
      existingIds.add(id);
      newTransactions.push(tx);
    });
    const { expenses: _drop, ...rest } = trip;
    return { ...rest, documents };
  });

  return { trips: nextTrips, newTransactions, changed };
}

// ---------------------------------------------------------------------------
// Cloud payload safety + load-time merge
// ---------------------------------------------------------------------------

const MAX_INLINE_DOC_CHARS = 20000;
const MAX_INLINE_TRIP_IMAGE_CHARS = 150000;

/** Keeps the single finances document under Firestore's 1MB limit. Large blobs stay in local storage. */
export function sanitizeTripsForCloud(rawTrips: readonly any[]): any[] {
  if (!Array.isArray(rawTrips)) return [];
  return rawTrips.map((trip) => {
    if (!trip) return trip;
    let next = trip;
    if (typeof trip.image === 'string' && trip.image.startsWith('data:') && trip.image.length > MAX_INLINE_TRIP_IMAGE_CHARS) {
      next = { ...next, image: '', imageStoredLocally: true };
    }
    if (Array.isArray(trip.documents)) {
      next = {
        ...next,
        documents: trip.documents.map((d: any) =>
          d && typeof d.dataUrl === 'string' && d.dataUrl.startsWith('data:') && d.dataUrl.length > MAX_INLINE_DOC_CHARS
            ? { ...d, dataUrl: '', isStoredLocally: true }
            : d
        ),
      };
    }
    if (Array.isArray(trip.expenses)) {
      next = {
        ...next,
        expenses: trip.expenses.map((e: any) =>
          e?.attachment?.dataUrl && String(e.attachment.dataUrl).length > MAX_INLINE_DOC_CHARS
            ? { ...e, attachment: { ...e.attachment, dataUrl: '' } }
            : e
        ),
      };
    }
    return next;
  });
}

function timeOf(iso?: string | null): number {
  if (!iso) return 0;
  const t = new Date(iso).getTime();
  return isNaN(t) ? 0 : t;
}

/** Re-attach blobs that were stripped from the cloud copy but still exist in the other copy. */
function restoreLocalBlobs(base: any[], other: any[]): any[] {
  const otherById = new Map((other || []).filter(Boolean).map((t: any) => [t.id, t]));
  return base.map((trip) => {
    const o = trip ? otherById.get(trip.id) : undefined;
    if (!trip || !o) return trip;
    let next = trip;
    if ((!trip.image || trip.imageStoredLocally) && typeof o.image === 'string' && o.image) {
      next = { ...next, image: o.image };
    }
    if (Array.isArray(trip.documents) && Array.isArray(o.documents)) {
      const oDocs = new Map(o.documents.filter(Boolean).map((d: any) => [d.id, d]));
      next = {
        ...next,
        documents: trip.documents.map((d: any) => {
          if (d && !d.dataUrl) {
            const od: any = oDocs.get(d.id);
            if (od && od.dataUrl) return { ...d, dataUrl: od.dataUrl };
          }
          return d;
        }),
      };
    }
    return next;
  });
}

/**
 * Chooses the trips list after (re)login.
 * Previously the cloud list always won when it was non-empty, so any trip change that never
 * reached the cloud was silently replaced by the older cloud copy.
 * Now: the newer copy (by document updatedAt) wins, and locally-kept blobs are re-attached.
 */
export function mergeTripsOnLoad(
  cloudTrips: readonly any[] | undefined,
  cloudUpdatedAt: string | undefined,
  localTrips: readonly any[] | undefined,
  localUpdatedAt: string | undefined
): { trips: any[]; localIsNewer: boolean } {
  const cloud = Array.isArray(cloudTrips) ? [...cloudTrips] : [];
  const local = Array.isArray(localTrips) ? [...localTrips] : [];
  const localIsNewer = timeOf(localUpdatedAt) > timeOf(cloudUpdatedAt);
  let base: any[];
  if (localIsNewer) base = local;
  else if (cloud.length > 0) base = cloud;
  else base = localUpdatedAt ? cloud : local; // legacy cache without timestamp: keep local
  return { trips: restoreLocalBlobs(base, base === local ? cloud : local), localIsNewer };
}

// ---------------------------------------------------------------------------
// Sync gate (when may we persist?)
// ---------------------------------------------------------------------------

/**
 * Firestore listener options for the finances document.
 * With the persistent IndexedDB cache, the first snapshot comes from cache. When the server copy is
 * identical, the switch fromCache:true -> false is a metadata-only change, which Firestore does NOT
 * deliver unless includeMetadataChanges is set. Without it the app never learned that the server had
 * answered, so it never saved anything for the whole session (root cause of vanishing trip expenses).
 */
export const FINANCES_LISTENER_OPTIONS = { includeMetadataChanges: true } as const;

export interface SyncGateState {
  /** Local cache was read into memory (state is no longer the empty initial value). */
  localRestored: boolean;
  /** A snapshot confirmed by the server has been merged. */
  serverConfirmed: boolean;
}

export const INITIAL_SYNC_GATE: SyncGateState = { localRestored: false, serverConfirmed: false };

/** Local (device) persistence is allowed as soon as the local cache has been restored. */
export function canPersistLocally(s: SyncGateState): boolean {
  return s.localRestored;
}

/** Cloud writes only after the server copy was merged, so an empty initial state can never overwrite it. */
export function canPersistToCloud(s: SyncGateState): boolean {
  return s.localRestored && s.serverConfirmed;
}
