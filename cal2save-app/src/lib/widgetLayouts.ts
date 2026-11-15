export type WidgetScreen = 'dashboard' | 'analytics';
export type WidgetSize = 'full' | 'half';
export type WidgetPlacement = 'top' | 'after_hero' | 'middle' | 'bottom' | `after:${string}`;
export type WidgetCategory = 'ליבה' | 'ניתוח ותובנות' | 'נכסים והתחייבויות' | 'מעקב יומי וכלים';

export interface WidgetCatalogItem {
  id: string;
  screen: WidgetScreen;
  title: string;
  description: string;
  category: WidgetCategory;
  defaultSize: WidgetSize;
  badge?: string;
  iconName: string;
}

export interface WidgetInstanceConfig {
  id: string;
  visible: boolean;
  size: WidgetSize;
}

export interface LayoutPreset {
  id: string;
  name: string;
  subtitle: string;
  iconEmoji: string;
  widgets: WidgetInstanceConfig[];
}

export interface PersistedLayoutState {
  activePresetId: string;
  widgets: WidgetInstanceConfig[];
  updatedAt: string;
}

export const DASHBOARD_WIDGET_CATALOG: WidgetCatalogItem[] = [
  {
    id: 'hero_banner',
    screen: 'dashboard',
    title: 'סיכום מאקרו חודשי',
    description: 'סך הכנסות, הוצאות וחיסכון חודשי נטו במבט אחד',
    category: 'ליבה',
    defaultSize: 'full',
    iconName: 'Wallet',
  },
  {
    id: 'quick_actions',
    screen: 'dashboard',
    title: 'סרגל פעולות מהירות',
    description: 'ייבוא דוח בנק, הוספת תנועה, תקציבים ויעדי חיסכון',
    category: 'ליבה',
    defaultSize: 'full',
    iconName: 'Zap',
  },
  {
    id: 'weekly_pulse',
    screen: 'dashboard',
    title: 'דופק שבועי',
    description: 'כמה הוצאת השבוע לעומת שבועות קודמים ומגמה שבועית',
    category: 'ניתוח ותובנות',
    defaultSize: 'full',
    iconName: 'Activity',
  },
  {
    id: 'burn_rate_widget',
    screen: 'dashboard',
    title: 'קצב הוצאה יומי וחיזוי חודשי',
    description: 'ממוצע הוצאה ליום, יתרה מומלצת ליום ותחזית לסוף החודש',
    category: 'מעקב יומי וכלים',
    defaultSize: 'half',
    badge: 'חדש',
    iconName: 'Flame',
  },
  {
    id: 'net_worth_widget',
    screen: 'dashboard',
    title: 'תמונת שווי נקי ונכסים',
    description: 'סיכום נכסים, תיק השקעות, חסכונות והתחייבויות',
    category: 'נכסים והתחייבויות',
    defaultSize: 'half',
    badge: 'חדש',
    iconName: 'TrendingUp',
  },
  {
    id: 'analytics_preview',
    screen: 'dashboard',
    title: 'חלון לניתוח הפיננסי',
    description: 'תצוגה מהירה של קטגוריות מובילות, רכב, בית ומנויים',
    category: 'ניתוח ותובנות',
    defaultSize: 'full',
    iconName: 'PieChart',
  },
  {
    id: 'recent_transactions',
    screen: 'dashboard',
    title: 'תנועות אחרונות',
    description: 'רשימת 5 התנועות האחרונות עם חיפוש מהיר ועריכה',
    category: 'ליבה',
    defaultSize: 'half',
    iconName: 'ArrowRightLeft',
  },
  {
    id: 'savings_goals',
    screen: 'dashboard',
    title: 'יעדי חיסכון והתקדמות',
    description: 'מעקב אחוזי השלמה וצבירה בכל יעדי החיסכון שלך',
    category: 'נכסים והתחייבויות',
    defaultSize: 'half',
    iconName: 'Target',
  },
  {
    id: 'budget_status',
    screen: 'dashboard',
    title: 'סטטוס תקציב (רמזור)',
    description: 'בקרת עמידה בתקרות התקציב שהוגדרו לפי קטגוריה',
    category: 'ליבה',
    defaultSize: 'half',
    iconName: 'ShieldCheck',
  },
  {
    id: 'ai_insights',
    screen: 'dashboard',
    title: 'תובנות חכמות AI',
    description: 'זיהוי אוטומטי של אפשרויות חיסכון במסעדות, רכב ומנויים',
    category: 'ניתוח ותובנות',
    defaultSize: 'half',
    badge: 'AI',
    iconName: 'Sparkles',
  },
  {
    id: 'loans_widget',
    screen: 'dashboard',
    title: 'מעקב הלוואות ומשכנתא',
    description: 'יתרה לסילוק, החזר חודשי וריבית ממוצעת משוקללת',
    category: 'נכסים והתחייבויות',
    defaultSize: 'half',
    badge: 'חדש',
    iconName: 'Building',
  },
  {
    id: 'hourly_widget',
    screen: 'dashboard',
    title: 'סיכום שעות עבודה ושכר שעתי',
    description: 'כמות משמרות, שעות עבודה והכנסה צפויה החודש',
    category: 'מעקב יומי וכלים',
    defaultSize: 'half',
    badge: 'חדש',
    iconName: 'Clock',
  },
  {
    id: 'wishlist_widget',
    screen: 'dashboard',
    title: 'חוק 72 השעות ורשימת המתנה',
    description: 'רכישות בהמתנה לחשיבה מחדש וסכום שנחסך מאימפולס',
    category: 'מעקב יומי וכלים',
    defaultSize: 'half',
    badge: 'חדש',
    iconName: 'ShoppingBag',
  },
  {
    id: 'payday_countdown',
    screen: 'dashboard',
    title: 'תזכורת וספירה למשכורת',
    description: 'ספירה לאחור של הימים עד המשכורת הבאה ותכנון המחזור החודשי',
    category: 'מעקב יומי וכלים',
    defaultSize: 'half',
    badge: 'חדש',
    iconName: 'Calendar',
  },
  {
    id: 'travel_budget',
    screen: 'dashboard',
    title: 'תקציב חופשה וחו״ל',
    description: 'מעקב הוצאות טיסה, לינה ובזבוזים לטיול הפעיל שלך',
    category: 'מעקב יומי וכלים',
    defaultSize: 'full',
    iconName: 'Plane',
  },
  {
    id: 'apple_pay_banner',
    screen: 'dashboard',
    title: 'חיבור לארנק דיגיטלי (Apple Pay)',
    description: 'גישה מהירה להגדרה וסנכרון אוטומטי של תשלומי ארנק',
    category: 'מעקב יומי וכלים',
    defaultSize: 'full',
    iconName: 'Smartphone',
  },
];

export const ANALYTICS_WIDGET_CATALOG: WidgetCatalogItem[] = [
  {
    id: 'donut_categories',
    screen: 'analytics',
    title: 'עוגת הוצאות והכנסות חודשית',
    description: 'תרשים טבעת אינטראקטיבי עם פירוט ופיצול עסקאות לפי קטגוריה',
    category: 'ליבה',
    defaultSize: 'full',
    iconName: 'PieChart',
  },
  {
    id: 'category_trend_comparison',
    screen: 'analytics',
    title: 'השוואת מגמת קטגוריה (3 חודשים / שנה)',
    description: 'מעקב שינויים בקטגוריה נבחרת עם סימון שיא ושפל',
    category: 'ניתוח ותובנות',
    defaultSize: 'full',
    iconName: 'BarChart3',
  },
  {
    id: 'daily_burn_analytic',
    screen: 'analytics',
    title: 'קצב הוצאה יומי ומדדי פעילות',
    description: 'ימים ללא הוצאה, יום השיא בחודש וממוצע לעסקה',
    category: 'מעקב יומי וכלים',
    defaultSize: 'half',
    badge: 'חדש',
    iconName: 'Flame',
  },
  {
    id: 'top_merchants_analytic',
    screen: 'analytics',
    title: 'בתי העסק המובילים החודש',
    description: 'דירוג 5 המקומות שבהם הוצאת הכי הרבה כסף החודש',
    category: 'ניתוח ותובנות',
    defaultSize: 'half',
    badge: 'חדש',
    iconName: 'Store',
  },
  {
    id: 'fixed_vs_variable_analytic',
    screen: 'analytics',
    title: 'הוצאות קבועות מול משתנות',
    description: 'פילוח בין התחייבויות קבועות להוצאות צריכה גמישות',
    category: 'ניתוח ותובנות',
    defaultSize: 'full',
    badge: 'חדש',
    iconName: 'Scale',
  },
  {
    id: 'car_management',
    screen: 'analytics',
    title: 'ניהול והחזקת רכב',
    description: 'דלק, טיפולים, ביטוח ותזכורות לטסט וביטוח',
    category: 'מעקב יומי וכלים',
    defaultSize: 'full',
    iconName: 'Car',
  },
  {
    id: 'home_management',
    screen: 'analytics',
    title: 'ניהול הבית והוצאות מגורים',
    description: 'שכר דירה, משכנתא, ארנונה, חשמל, מים ותחזוקה',
    category: 'מעקב יומי וכלים',
    defaultSize: 'full',
    iconName: 'Home',
  },
  {
    id: 'digital_subscriptions',
    screen: 'analytics',
    title: 'מנויים דיגיטליים וסטרימינג',
    description: 'זיהוי אוטומטי של מנויי Netflix, Spotify, AI וענן',
    category: 'מעקב יומי וכלים',
    defaultSize: 'full',
    iconName: 'Tv',
  },
  {
    id: 'smart_insights_trio',
    screen: 'analytics',
    title: 'תובנות החודש, חריגות ותשלומים חוזרים',
    description: 'השוואה לחודש קודם, זיהוי קפיצות ותבניות חיוב מחזוריות',
    category: 'ניתוח ותובנות',
    defaultSize: 'full',
    badge: 'AI',
    iconName: 'Lightbulb',
  },
  {
    id: 'lifestyle_comparisons',
    screen: 'analytics',
    title: 'השוואות צרכנות (רכב מול תחב״צ / מסעדות מול סופר)',
    description: 'מדדי יעילות וחיסכון בניידות ובצריכת המזון החודשית',
    category: 'ניתוח ותובנות',
    defaultSize: 'full',
    iconName: 'Utensils',
  },
  {
    id: 'payment_methods_table',
    screen: 'analytics',
    title: 'ניתוח לפי אמצעי תשלום וכרטיסים',
    description: 'טבלת התפלגות הוצאות לפי כרטיס אשראי ואמצעי תשלום',
    category: 'ליבה',
    defaultSize: 'full',
    iconName: 'CreditCard',
  },
  {
    id: 'monthly_transactions_list',
    screen: 'analytics',
    title: 'פירוט כלל עסקאות החודש',
    description: 'רשימה מלאה של עסקאות החודש עם עריכה ומחיקה ישירה',
    category: 'ליבה',
    defaultSize: 'full',
    iconName: 'List',
  },
];

function buildPresetWidgets(
  catalog: WidgetCatalogItem[],
  visibleIds: { id: string; size?: WidgetSize }[]
): WidgetInstanceConfig[] {
  const visibleMap = new Map(visibleIds.map((v) => [v.id, v.size]));
  const ordered: WidgetInstanceConfig[] = [];

  for (const item of visibleIds) {
    const meta = catalog.find((c) => c.id === item.id);
    if (!meta) continue;
    ordered.push({
      id: item.id,
      visible: true,
      size: item.size || meta.defaultSize,
    });
  }

  for (const meta of catalog) {
    if (!visibleMap.has(meta.id)) {
      ordered.push({
        id: meta.id,
        visible: false,
        size: meta.defaultSize,
      });
    }
  }

  return ordered;
}

export const DASHBOARD_PRESETS: LayoutPreset[] = [
  {
    id: 'clean',
    name: 'נקי',
    subtitle: 'מינימליסטי ושקט — רק מה שחשוב באמת',
    iconEmoji: '✨',
    widgets: buildPresetWidgets(DASHBOARD_WIDGET_CATALOG, [
      { id: 'hero_banner', size: 'full' },
      { id: 'quick_actions', size: 'full' },
      { id: 'recent_transactions', size: 'half' },
      { id: 'budget_status', size: 'half' },
    ]),
  },
  {
    id: 'standard',
    name: 'סטנדרטי',
    subtitle: 'הפריסה המאוזנת והמוכרת של Cal2Save',
    iconEmoji: '🏠',
    widgets: buildPresetWidgets(DASHBOARD_WIDGET_CATALOG, [
      { id: 'hero_banner', size: 'full' },
      { id: 'quick_actions', size: 'full' },
      { id: 'apple_pay_banner', size: 'full' },
      { id: 'analytics_preview', size: 'full' },
      { id: 'weekly_pulse', size: 'full' },
      { id: 'travel_budget', size: 'full' },
      { id: 'recent_transactions', size: 'half' },
      { id: 'savings_goals', size: 'half' },
      { id: 'budget_status', size: 'half' },
      { id: 'ai_insights', size: 'half' },
    ]),
  },
  {
    id: 'daily',
    name: 'ממוקד יומי',
    subtitle: 'בקרת קצב הוצאה יומי, דופק שבועי ותנועות',
    iconEmoji: '⚡',
    widgets: buildPresetWidgets(DASHBOARD_WIDGET_CATALOG, [
      { id: 'hero_banner', size: 'full' },
      { id: 'burn_rate_widget', size: 'half' },
      { id: 'weekly_pulse', size: 'half' },
      { id: 'recent_transactions', size: 'half' },
      { id: 'budget_status', size: 'half' },
      { id: 'wishlist_widget', size: 'half' },
      { id: 'hourly_widget', size: 'half' },
      { id: 'quick_actions', size: 'full' },
    ]),
  },
  {
    id: 'wealth',
    name: 'חיסכון וצמיחה',
    subtitle: 'ממוקד בשווי נקי, יעדי חיסכון, הלוואות ותובנות',
    iconEmoji: '💎',
    widgets: buildPresetWidgets(DASHBOARD_WIDGET_CATALOG, [
      { id: 'hero_banner', size: 'full' },
      { id: 'net_worth_widget', size: 'half' },
      { id: 'savings_goals', size: 'half' },
      { id: 'loans_widget', size: 'half' },
      { id: 'wishlist_widget', size: 'half' },
      { id: 'budget_status', size: 'half' },
      { id: 'ai_insights', size: 'half' },
    ]),
  },
  {
    id: 'full',
    name: 'מלא',
    subtitle: 'כל כרטיסי המידע והווידג׳טים פעילים על המסך',
    iconEmoji: '🧩',
    widgets: buildPresetWidgets(
      DASHBOARD_WIDGET_CATALOG,
      DASHBOARD_WIDGET_CATALOG.map((w) => ({ id: w.id, size: w.defaultSize }))
    ),
  },
];

export const ANALYTICS_PRESETS: LayoutPreset[] = [
  {
    id: 'clean',
    name: 'נקי',
    subtitle: 'עוגת הקטגוריות, תובנות מרכזיות ופירוט עסקאות',
    iconEmoji: '✨',
    widgets: buildPresetWidgets(ANALYTICS_WIDGET_CATALOG, [
      { id: 'donut_categories', size: 'full' },
      { id: 'smart_insights_trio', size: 'full' },
      { id: 'monthly_transactions_list', size: 'full' },
    ]),
  },
  {
    id: 'standard',
    name: 'סטנדרטי',
    subtitle: 'כל דוחות הקטגוריות, ניהול בית, רכב ואמצעי תשלום',
    iconEmoji: '📊',
    widgets: buildPresetWidgets(ANALYTICS_WIDGET_CATALOG, [
      { id: 'donut_categories', size: 'full' },
      { id: 'category_trend_comparison', size: 'full' },
      { id: 'car_management', size: 'full' },
      { id: 'home_management', size: 'full' },
      { id: 'digital_subscriptions', size: 'full' },
      { id: 'smart_insights_trio', size: 'full' },
      { id: 'lifestyle_comparisons', size: 'full' },
      { id: 'payment_methods_table', size: 'full' },
      { id: 'monthly_transactions_list', size: 'full' },
    ]),
  },
  {
    id: 'executive',
    name: 'תובנות ומגמות',
    subtitle: 'מנהלים: קצב יומי, בתי עסק מובילים וקבועות מול משתנות',
    iconEmoji: '📈',
    widgets: buildPresetWidgets(ANALYTICS_WIDGET_CATALOG, [
      { id: 'donut_categories', size: 'full' },
      { id: 'daily_burn_analytic', size: 'half' },
      { id: 'top_merchants_analytic', size: 'half' },
      { id: 'fixed_vs_variable_analytic', size: 'full' },
      { id: 'smart_insights_trio', size: 'full' },
      { id: 'category_trend_comparison', size: 'full' },
      { id: 'payment_methods_table', size: 'full' },
    ]),
  },
  {
    id: 'household',
    name: 'בית, רכב ומנויים',
    subtitle: 'ממוקד בהוצאות משק הבית, אחזקת רכב ומנויים',
    iconEmoji: '🏡',
    widgets: buildPresetWidgets(ANALYTICS_WIDGET_CATALOG, [
      { id: 'donut_categories', size: 'full' },
      { id: 'home_management', size: 'full' },
      { id: 'car_management', size: 'full' },
      { id: 'digital_subscriptions', size: 'full' },
      { id: 'lifestyle_comparisons', size: 'full' },
    ]),
  },
  {
    id: 'full',
    name: 'מלא',
    subtitle: 'כל 12 דוחות ווידג׳טי הניתוח פעילים במסך',
    iconEmoji: '🧩',
    widgets: buildPresetWidgets(
      ANALYTICS_WIDGET_CATALOG,
      ANALYTICS_WIDGET_CATALOG.map((w) => ({ id: w.id, size: w.defaultSize }))
    ),
  },
];

export function getCatalogForScreen(screen: WidgetScreen): WidgetCatalogItem[] {
  return screen === 'dashboard' ? DASHBOARD_WIDGET_CATALOG : ANALYTICS_WIDGET_CATALOG;
}

export function getPresetsForScreen(screen: WidgetScreen): LayoutPreset[] {
  return screen === 'dashboard' ? DASHBOARD_PRESETS : ANALYTICS_PRESETS;
}

export function getDefaultLayoutState(screen: WidgetScreen): PersistedLayoutState {
  const presets = getPresetsForScreen(screen);
  const standard = presets.find((p) => p.id === 'standard') || presets[0];
  return {
    activePresetId: standard.id,
    widgets: standard.widgets.map((w) => ({ ...w })),
    updatedAt: new Date().toISOString(),
  };
}

export function getLayoutStorageKey(screen: WidgetScreen, uid?: string | null): string {
  return uid ? `c2s_user_${uid}_layout_v1_${screen}` : `c2s_guest_layout_v1_${screen}`;
}

export function reconcileWidgetsWithCatalog(
  screen: WidgetScreen,
  rawWidgets: WidgetInstanceConfig[]
): WidgetInstanceConfig[] {
  const catalog = getCatalogForScreen(screen);
  const catalogMap = new Map(catalog.map((c) => [c.id, c]));
  const seen = new Set<string>();
  const cleaned: WidgetInstanceConfig[] = [];

  for (const w of rawWidgets) {
    const meta = catalogMap.get(w.id);
    if (!meta || seen.has(w.id)) continue;
    seen.add(w.id);
    cleaned.push({
      id: w.id,
      visible: Boolean(w.visible),
      size: w.size === 'half' || w.size === 'full' ? w.size : meta.defaultSize,
    });
  }

  for (const meta of catalog) {
    if (!seen.has(meta.id)) {
      cleaned.push({
        id: meta.id,
        visible: false,
        size: meta.defaultSize,
      });
    }
  }

  return cleaned;
}

export function loadLayoutState(screen: WidgetScreen, uid?: string | null): PersistedLayoutState {
  if (typeof window === 'undefined') {
    return getDefaultLayoutState(screen);
  }
  const key = getLayoutStorageKey(screen, uid);
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return getDefaultLayoutState(screen);
    const parsed = JSON.parse(raw) as Partial<PersistedLayoutState>;
    if (!Array.isArray(parsed.widgets) || parsed.widgets.length === 0) {
      return getDefaultLayoutState(screen);
    }
    return {
      activePresetId: parsed.activePresetId || 'custom',
      widgets: reconcileWidgetsWithCatalog(screen, parsed.widgets),
      updatedAt: parsed.updatedAt || new Date().toISOString(),
    };
  } catch {
    return getDefaultLayoutState(screen);
  }
}

export function saveLayoutState(
  screen: WidgetScreen,
  state: PersistedLayoutState,
  uid?: string | null
): void {
  if (typeof window === 'undefined') return;
  try {
    const key = getLayoutStorageKey(screen, uid);
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export function insertWidgetAtPlacement(
  currentWidgets: WidgetInstanceConfig[],
  widgetId: string,
  placement: WidgetPlacement,
  size?: WidgetSize
): WidgetInstanceConfig[] {
  const existing = currentWidgets.find((w) => w.id === widgetId);
  const targetSize: WidgetSize = size || existing?.size || 'full';
  const withoutTarget = currentWidgets.filter((w) => w.id !== widgetId);

  const visibleList = withoutTarget.filter((w) => w.visible);
  const hiddenList = withoutTarget.filter((w) => !w.visible);

  let insertIndex = visibleList.length;

  if (placement === 'top') {
    insertIndex = 0;
  } else if (placement === 'after_hero') {
    insertIndex = visibleList.length > 0 ? 1 : 0;
  } else if (placement === 'middle') {
    insertIndex = Math.ceil(visibleList.length / 2);
  } else if (placement === 'bottom') {
    insertIndex = visibleList.length;
  } else if (placement.startsWith('after:')) {
    const anchorId = placement.slice('after:'.length);
    const anchorIdx = visibleList.findIndex((w) => w.id === anchorId);
    insertIndex = anchorIdx >= 0 ? anchorIdx + 1 : visibleList.length;
  }

  const nextVisible = [...visibleList];
  nextVisible.splice(insertIndex, 0, {
    id: widgetId,
    visible: true,
    size: targetSize,
  });

  return [...nextVisible, ...hiddenList];
}

export function moveVisibleWidgetToIndex(
  currentWidgets: WidgetInstanceConfig[],
  widgetId: string,
  targetVisibleIndex: number
): WidgetInstanceConfig[] {
  const visibleList = currentWidgets.filter((w) => w.visible);
  const hiddenList = currentWidgets.filter((w) => !w.visible);
  const fromIdx = visibleList.findIndex((w) => w.id === widgetId);
  if (fromIdx < 0) return currentWidgets;

  const clampedTarget = Math.max(0, Math.min(targetVisibleIndex, visibleList.length - 1));
  if (fromIdx === clampedTarget) return currentWidgets;

  const nextVisible = [...visibleList];
  const [moved] = nextVisible.splice(fromIdx, 1);
  nextVisible.splice(clampedTarget, 0, moved);
  return [...nextVisible, ...hiddenList];
}
