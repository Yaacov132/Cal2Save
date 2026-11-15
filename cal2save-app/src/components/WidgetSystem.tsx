'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  BarChart3,
  Building,
  Calendar,
  Car,
  Check,
  Clock,
  Columns2,
  CreditCard,
  Flame,
  GripVertical,
  Home,
  LayoutGrid,
  Lightbulb,
  List,
  Maximize2,
  Pencil,
  PieChart,
  Plane,
  Plus,
  RotateCcw,
  Scale,
  Search,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Store,
  Target,
  TrendingUp,
  Tv,
  Utensils,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  LayoutPreset,
  PersistedLayoutState,
  WidgetCatalogItem,
  WidgetCategory,
  WidgetInstanceConfig,
  WidgetPlacement,
  WidgetScreen,
  WidgetSize,
  getCatalogForScreen,
  getDefaultLayoutState,
  getPresetsForScreen,
  insertWidgetAtPlacement,
  loadLayoutState,
  moveVisibleWidgetToIndex,
  saveLayoutState,
} from '@/lib/widgetLayouts';

export type StudioTab = 'catalog' | 'order' | 'presets';

const WIDGET_ICON_MAP: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  Wallet,
  Zap,
  Activity,
  Flame,
  TrendingUp,
  PieChart,
  ArrowRightLeft,
  Target,
  ShieldCheck,
  Sparkles,
  Building,
  Calendar,
  Clock,
  ShoppingBag,
  Plane,
  Smartphone,
  BarChart3,
  Store,
  Scale,
  Car,
  Home,
  Tv,
  Lightbulb,
  Utensils,
  CreditCard,
  List,
};

function renderWidgetIcon(iconName: string, size = 16, className = '') {
  const IconComp = WIDGET_ICON_MAP[iconName] || LayoutGrid;
  return <IconComp size={size} className={className} />;
}

export interface WidgetLayoutController {
  screen: WidgetScreen;
  catalog: WidgetCatalogItem[];
  presets: LayoutPreset[];
  allWidgets: WidgetInstanceConfig[];
  visibleWidgets: WidgetInstanceConfig[];
  activePresetId: string;
  isEditMode: boolean;
  setIsEditMode: React.Dispatch<React.SetStateAction<boolean>>;
  isAddModalOpen: boolean;
  setIsAddModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  studioTab: StudioTab;
  setStudioTab: React.Dispatch<React.SetStateAction<StudioTab>>;
  openStudio: (tab?: StudioTab) => void;
  draggedWidgetId: string | null;
  setDraggedWidgetId: React.Dispatch<React.SetStateAction<string | null>>;
  applyPreset: (presetId: string) => void;
  addWidgetAtPosition: (widgetId: string, placement: WidgetPlacement, size?: WidgetSize) => void;
  removeWidget: (widgetId: string) => void;
  moveWidgetUp: (widgetId: string) => void;
  moveWidgetDown: (widgetId: string) => void;
  moveWidgetToIndex: (widgetId: string, targetIndex: number) => void;
  reorderWidgetBefore: (sourceId: string, targetId: string) => void;
  toggleWidgetSize: (widgetId: string) => void;
  resetLayout: () => void;
  getMeta: (widgetId: string) => WidgetCatalogItem | undefined;
}

export function useWidgetLayout(screen: WidgetScreen): WidgetLayoutController {
  const { user } = useAuth();
  const uid = user?.uid ?? null;

  const catalog = useMemo(() => getCatalogForScreen(screen), [screen]);
  const presets = useMemo(() => getPresetsForScreen(screen), [screen]);

  const [state, setState] = useState<PersistedLayoutState>(() => getDefaultLayoutState(screen));
  const [isHydrated, setIsHydrated] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [studioTab, setStudioTab] = useState<StudioTab>('catalog');
  const [draggedWidgetId, setDraggedWidgetId] = useState<string | null>(null);

  useEffect(() => {
    const loaded = loadLayoutState(screen, uid);
    setState(loaded);
    setIsHydrated(true);
  }, [screen, uid]);

  const commitState = useCallback(
    (updater: (prev: PersistedLayoutState) => PersistedLayoutState) => {
      setState((prev) => {
        const next = updater(prev);
        if (isHydrated) {
          saveLayoutState(screen, next, uid);
        }
        return next;
      });
    },
    [isHydrated, screen, uid]
  );

  const openStudio = useCallback((tab: StudioTab = 'catalog') => {
    setStudioTab(tab);
    setIsAddModalOpen(true);
  }, []);

  const visibleWidgets = useMemo(
    () => state.widgets.filter((w) => w.visible),
    [state.widgets]
  );

  const applyPreset = useCallback(
    (presetId: string) => {
      const targetPreset = presets.find((p) => p.id === presetId);
      if (!targetPreset) return;
      commitState(() => ({
        activePresetId: targetPreset.id,
        widgets: targetPreset.widgets.map((w) => ({ ...w })),
        updatedAt: new Date().toISOString(),
      }));
    },
    [commitState, presets]
  );

  const addWidgetAtPosition = useCallback(
    (widgetId: string, placement: WidgetPlacement, size?: WidgetSize) => {
      commitState((prev) => ({
        activePresetId: 'custom',
        widgets: insertWidgetAtPlacement(prev.widgets, widgetId, placement, size),
        updatedAt: new Date().toISOString(),
      }));
    },
    [commitState]
  );

  const removeWidget = useCallback(
    (widgetId: string) => {
      commitState((prev) => {
        const visibleCount = prev.widgets.filter((w) => w.visible).length;
        if (visibleCount <= 1) return prev;
        return {
          activePresetId: 'custom',
          widgets: prev.widgets.map((w) => (w.id === widgetId ? { ...w, visible: false } : w)),
          updatedAt: new Date().toISOString(),
        };
      });
    },
    [commitState]
  );

  const moveWidgetUp = useCallback(
    (widgetId: string) => {
      commitState((prev) => {
        const visibleIds = prev.widgets.filter((w) => w.visible).map((w) => w.id);
        const idx = visibleIds.indexOf(widgetId);
        if (idx <= 0) return prev;
        return {
          activePresetId: 'custom',
          widgets: moveVisibleWidgetToIndex(prev.widgets, widgetId, idx - 1),
          updatedAt: new Date().toISOString(),
        };
      });
    },
    [commitState]
  );

  const moveWidgetDown = useCallback(
    (widgetId: string) => {
      commitState((prev) => {
        const visibleIds = prev.widgets.filter((w) => w.visible).map((w) => w.id);
        const idx = visibleIds.indexOf(widgetId);
        if (idx < 0 || idx >= visibleIds.length - 1) return prev;
        return {
          activePresetId: 'custom',
          widgets: moveVisibleWidgetToIndex(prev.widgets, widgetId, idx + 1),
          updatedAt: new Date().toISOString(),
        };
      });
    },
    [commitState]
  );

  const moveWidgetToIndex = useCallback(
    (widgetId: string, targetIndex: number) => {
      commitState((prev) => ({
        activePresetId: 'custom',
        widgets: moveVisibleWidgetToIndex(prev.widgets, widgetId, targetIndex),
        updatedAt: new Date().toISOString(),
      }));
    },
    [commitState]
  );

  const reorderWidgetBefore = useCallback(
    (sourceId: string, targetId: string) => {
      if (sourceId === targetId) return;
      commitState((prev) => {
        const visible = prev.widgets.filter((w) => w.visible);
        const targetIdx = visible.findIndex((w) => w.id === targetId);
        if (targetIdx < 0) return prev;
        return {
          activePresetId: 'custom',
          widgets: moveVisibleWidgetToIndex(prev.widgets, sourceId, targetIdx),
          updatedAt: new Date().toISOString(),
        };
      });
    },
    [commitState]
  );

  const toggleWidgetSize = useCallback(
    (widgetId: string) => {
      commitState((prev) => ({
        activePresetId: 'custom',
        widgets: prev.widgets.map((w) =>
          w.id === widgetId ? { ...w, size: w.size === 'full' ? 'half' : 'full' } : w
        ),
        updatedAt: new Date().toISOString(),
      }));
    },
    [commitState]
  );

  const resetLayout = useCallback(() => {
    const def = getDefaultLayoutState(screen);
    commitState(() => def);
    setIsEditMode(false);
  }, [commitState, screen]);

  const getMeta = useCallback(
    (widgetId: string) => catalog.find((c) => c.id === widgetId),
    [catalog]
  );

  return {
    screen,
    catalog,
    presets,
    allWidgets: state.widgets,
    visibleWidgets,
    activePresetId: state.activePresetId,
    isEditMode,
    setIsEditMode,
    isAddModalOpen,
    setIsAddModalOpen,
    studioTab,
    setStudioTab,
    openStudio,
    draggedWidgetId,
    setDraggedWidgetId,
    applyPreset,
    addWidgetAtPosition,
    removeWidget,
    moveWidgetUp,
    moveWidgetDown,
    moveWidgetToIndex,
    reorderWidgetBefore,
    toggleWidgetSize,
    resetLayout,
    getMeta,
  };
}

/* ============================================================================
 * 1. Sleek Single-Line Segmented Preset Strip + Floating Edit Dock
 * ============================================================================ */
export function WidgetPresetBar({ layout }: { layout: WidgetLayoutController }) {
  const {
    presets,
    activePresetId,
    visibleWidgets,
    isEditMode,
    setIsEditMode,
    openStudio,
    resetLayout,
  } = layout;

  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const activePresetName =
    activePresetId === 'custom'
      ? 'מותאם אישית'
      : presets.find((p) => p.id === activePresetId)?.name || 'סטנדרטי';

  return (
    <>
      <div className="flex items-center justify-between gap-2.5">
        {/* Subtle Active Layout Status Chip (Opens Presets inside Top "+" Studio) */}
        <button
          type="button"
          onClick={() => openStudio('presets')}
          className="min-h-[38px] px-3 py-1.5 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200/80 shadow-[var(--c2s-shadow-xs)] inline-flex items-center gap-2 text-xs transition-all cursor-pointer active:scale-[0.98]"
          title="לחץ להחלפת תבנית תצוגה (Preset)"
        >
          <LayoutGrid size={13} className="text-blue-600 shrink-0" />
          <span className="text-slate-500 font-medium">תצוגה:</span>
          <span className="font-black text-slate-900">{activePresetName}</span>
          <span className="text-[10px] font-bold text-slate-400 tabular-nums hidden sm:inline">
            ({visibleWidgets.length} כרטיסים)
          </span>
        </button>

        {/* Edit Position Toggle Button (Kept cleanly in place) */}
        <button
          type="button"
          onClick={() => setIsEditMode((v) => !v)}
          className={`min-h-[38px] px-3.5 py-1.5 rounded-2xl text-xs font-bold inline-flex items-center gap-2 transition-all duration-150 shrink-0 cursor-pointer active:scale-[0.98] border ${
            isEditMode
              ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-500 shadow-sm'
              : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200/90 shadow-[var(--c2s-shadow-xs)]'
          }`}
        >
          {isEditMode ? (
            <>
              <Check size={15} className="stroke-[2.5]" />
              <span>שמור סידור</span>
            </>
          ) : (
            <>
              <SlidersHorizontal size={14} className="text-slate-500" />
              <span>עריכת מיקום</span>
            </>
          )}
        </button>
      </div>

      {/* Floating Bottom Dock in Thumb-Zone when Edit Mode is Active */}
      {isEditMode &&
        mounted &&
        createPortal(
          <div
            dir="rtl"
            className="fixed bottom-24 md:bottom-6 inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-auto sm:min-w-[430px] z-[9990] bg-slate-900/95 backdrop-blur-xl text-white px-3 py-2 rounded-2xl shadow-2xl border border-white/15 flex items-center justify-between gap-2 animate-in fade-in slide-in-from-bottom-4 duration-200"
          >
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => openStudio('catalog')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer"
              >
                <Plus size={15} className="stroke-[2.5]" />
                <span>הוסף</span>
              </button>

              <button
                type="button"
                onClick={() => openStudio('order')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer"
              >
                <List size={14} />
                <span>רשימת סידור</span>
              </button>

              <button
                type="button"
                onClick={resetLayout}
                title="איפוס לפריסת ברירת מחדל"
                aria-label="איפוס לפריסת ברירת מחדל"
                className="min-w-[38px] min-h-[38px] rounded-xl bg-white/10 hover:bg-white/15 text-slate-300 hover:text-white inline-flex items-center justify-center transition-all active:scale-[0.98] cursor-pointer"
              >
                <RotateCcw size={14} />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsEditMode(false)}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer shrink-0"
            >
              <Check size={15} className="stroke-[2.5]" />
              <span>סיום</span>
            </button>
          </div>,
          document.body
        )}
    </>
  );
}

/* ============================================================================
 * 2. Clean Widget Grid Item Shell (Zero Overhead Normally, Sleek Bar in Edit Mode)
 * ============================================================================ */
export function WidgetItemShell({
  layout,
  config,
  index,
  children,
}: {
  layout: WidgetLayoutController;
  config: WidgetInstanceConfig;
  index: number;
  children: React.ReactNode;
}) {
  const {
    isEditMode,
    visibleWidgets,
    moveWidgetUp,
    moveWidgetDown,
    moveWidgetToIndex,
    toggleWidgetSize,
    removeWidget,
    draggedWidgetId,
    setDraggedWidgetId,
    reorderWidgetBefore,
    getMeta,
  } = layout;

  const [isDragOver, setIsDragOver] = useState(false);
  const meta = getMeta(config.id);
  const totalVisible = visibleWidgets.length;
  const colClass = config.size === 'half' ? 'col-span-12 md:col-span-6' : 'col-span-12';

  if (!isEditMode) {
    return <div className={colClass}>{children}</div>;
  }

  const handleDragStart = (e: React.DragEvent<HTMLDivElement>) => {
    setDraggedWidgetId(config.id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', config.id);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!draggedWidgetId || draggedWidgetId === config.id) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = () => {
    if (isDragOver) setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const src = draggedWidgetId || e.dataTransfer.getData('text/plain');
    if (src && src !== config.id) {
      reorderWidgetBefore(src, config.id);
    }
    setDraggedWidgetId(null);
  };

  const handleDragEnd = () => {
    setDraggedWidgetId(null);
    setIsDragOver(false);
  };

  return (
    <div
      className={`${colClass} rounded-3xl overflow-hidden transition-all duration-150 ring-2 ${
        isDragOver
          ? 'ring-blue-600 scale-[0.985] shadow-lg'
          : draggedWidgetId === config.id
          ? 'ring-slate-400 opacity-60'
          : 'ring-slate-900/80 shadow-md'
      }`}
      draggable={true}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onDragEnd={handleDragEnd}
    >
      {/* Compact Single-Line Handle Strip */}
      <div className="bg-slate-900 text-white px-3 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="text-slate-400 hover:text-white cursor-grab active:cursor-grabbing shrink-0"
            title="גרור לשינוי מיקום"
          >
            <GripVertical size={16} />
          </span>
          <span className="w-5 h-5 rounded-md bg-white/15 text-[11px] font-black flex items-center justify-center tabular-nums shrink-0">
            {index + 1}
          </span>
          <span className="text-xs font-bold truncate">{meta?.title || config.id}</span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <select
            value={index}
            onChange={(e) => moveWidgetToIndex(config.id, Number(e.target.value))}
            aria-label={`בחר מיקום עבור ${meta?.title || config.id}`}
            className="h-7 text-[11px] font-bold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 rounded-lg px-1.5 cursor-pointer focus:outline-none"
          >
            {visibleWidgets.map((_, posIdx) => (
              <option key={posIdx} value={posIdx}>
                #{posIdx + 1}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => moveWidgetUp(config.id)}
            disabled={index === 0}
            className="w-7 h-7 inline-flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
            title="הזז למעלה"
            aria-label="הזז למעלה"
          >
            <ArrowUp size={13} />
          </button>

          <button
            type="button"
            onClick={() => moveWidgetDown(config.id)}
            disabled={index === totalVisible - 1}
            className="w-7 h-7 inline-flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
            title="הזז למטה"
            aria-label="הזז למטה"
          >
            <ArrowDown size={13} />
          </button>

          <button
            type="button"
            onClick={() => toggleWidgetSize(config.id)}
            className="h-7 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold hidden md:inline-flex items-center gap-1 transition-colors cursor-pointer"
            title={config.size === 'full' ? 'כווץ לחצי רוחב' : 'הרחב לרוחב מלא'}
          >
            {config.size === 'full' ? <Columns2 size={12} /> : <Maximize2 size={12} />}
            <span>{config.size === 'full' ? 'חצי' : 'מלא'}</span>
          </button>

          <button
            type="button"
            onClick={() => removeWidget(config.id)}
            disabled={totalVisible <= 1}
            className="w-7 h-7 inline-flex items-center justify-center rounded-lg bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
            title="הסר מהמסך"
            aria-label="הסר מהמסך"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Inert Preview Body so Clicking Cards While Reordering Never Navigates */}
      <div className="pointer-events-none select-none opacity-95 bg-slate-50/40">{children}</div>
    </div>
  );
}

/* ============================================================================
 * 3. Mini Wireframe Preview for Preset Cards
 * ============================================================================ */
function PresetWireframe({ preset }: { preset: LayoutPreset }) {
  const visible = preset.widgets.filter((w) => w.visible).slice(0, 6);
  return (
    <div className="w-16 h-12 rounded-xl bg-slate-100 border border-slate-200/80 p-1.5 grid grid-cols-12 gap-1 shrink-0 content-start overflow-hidden">
      {visible.map((w) => (
        <div
          key={w.id}
          className={`h-2 rounded-sm ${
            w.size === 'half' ? 'col-span-6 bg-blue-500/75' : 'col-span-12 bg-slate-400/75'
          }`}
        />
      ))}
    </div>
  );
}

/* ============================================================================
 * 4. Studio Bottom Sheet Modal (Catalog, Quick Order List, Presets)
 * ============================================================================ */
export function WidgetCatalogModal({
  layout,
  onQuickAddTransaction,
}: {
  layout: WidgetLayoutController;
  onQuickAddTransaction?: () => void;
}) {
  const {
    screen,
    catalog,
    presets,
    visibleWidgets,
    activePresetId,
    isAddModalOpen,
    setIsAddModalOpen,
    studioTab,
    setStudioTab,
    applyPreset,
    addWidgetAtPosition,
    removeWidget,
    moveWidgetUp,
    moveWidgetDown,
    moveWidgetToIndex,
    toggleWidgetSize,
    setIsEditMode,
    resetLayout,
    getMeta,
  } = layout;

  const [mounted, setMounted] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<'הכל' | WidgetCategory>('הכל');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPlacement, setSelectedPlacement] = useState<WidgetPlacement>('top');
  const [selectedSize, setSelectedSize] = useState<'auto' | WidgetSize>('auto');
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!isAddModalOpen || !mounted) return null;

  const showToast = (msg: string) => {
    setFeedbackToast(msg);
    setTimeout(() => setFeedbackToast(null), 2200);
  };

  const visibleIndexMap = new Map(visibleWidgets.map((w, idx) => [w.id, idx]));

  const filteredCatalog = catalog.filter((item) => {
    const matchCategory = selectedCategory === 'הכל' || item.category === selectedCategory;
    const q = searchQuery.trim().toLowerCase();
    const matchSearch =
      !q || item.title.toLowerCase().includes(q) || item.description.toLowerCase().includes(q);
    return matchCategory && matchSearch;
  });

  const availableItems = filteredCatalog.filter((item) => !visibleIndexMap.has(item.id));
  const activeItems = filteredCatalog.filter((item) => visibleIndexMap.has(item.id));

  const placementLabels: Record<string, string> = {
    top: 'בראש המסך',
    after_hero: 'אחרי הסיכום',
    middle: 'במרכז המסך',
    bottom: 'בסוף המסך',
  };

  const handlePlaceWidget = (item: WidgetCatalogItem) => {
    const chosenSize: WidgetSize = selectedSize === 'auto' ? item.defaultSize : selectedSize;
    addWidgetAtPosition(item.id, selectedPlacement, chosenSize);
    const placeLabel =
      placementLabels[selectedPlacement] ||
      `אחרי ${getMeta(selectedPlacement.replace('after:', ''))?.title || ''}`;
    showToast(`"${item.title}" הוצב ${placeLabel}`);
  };

  const categories: ('הכל' | WidgetCategory)[] = [
    'הכל',
    'ליבה',
    'ניתוח ותובנות',
    'נכסים והתחייבויות',
    'מעקב יומי וכלים',
  ];

  const screenLabel = screen === 'dashboard' ? 'דאשבורד' : 'ניתוחים';

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/55 backdrop-blur-xs animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      data-modal="true"
      onClick={() => setIsAddModalOpen(false)}
    >
      <div
        className="bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200/90 w-full max-w-2xl flex flex-col max-h-[90vh] sm:max-h-[86vh] overflow-hidden animate-in slide-in-from-bottom-6 sm:zoom-in-95 duration-200"
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Sheet Drag Handle */}
        <div className="pt-2.5 pb-1 flex justify-center sm:hidden shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-300" />
        </div>

        {/* Clean Header */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
              התאמת מסך {screenLabel}
            </h3>
            <p className="text-xs text-slate-500 font-medium">
              בחר ווידג׳טים, קבע מיקום מדויק או החלף פריסה בלחיצה
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsAddModalOpen(false)}
            className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label="סגור"
          >
            <X size={17} />
          </button>
        </div>

        {/* Segmented Modal Navigation */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1 bg-slate-200/70 p-1 rounded-xl w-full sm:w-auto">
            {(
              [
                { id: 'catalog', label: 'הוספת ווידג׳ט' },
                { id: 'order', label: `סדר ומיקום (${visibleWidgets.length})` },
                { id: 'presets', label: 'פריסטים' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStudioTab(tab.id)}
                className={`flex-1 sm:flex-initial min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  studioTab === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {onQuickAddTransaction && (
            <button
              type="button"
              onClick={() => {
                setIsAddModalOpen(false);
                onQuickAddTransaction();
              }}
              className="hidden sm:inline-flex min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold text-blue-600 hover:bg-blue-50 items-center gap-1 transition-colors cursor-pointer shrink-0"
            >
              <Plus size={14} />
              <span>תנועה חדשה</span>
            </button>
          )}
        </div>

        {/* Built-in Presets Quick Switcher Inside Top "+" Studio */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-slate-100 bg-white flex items-center gap-2 overflow-x-auto hide-scrollbar shrink-0">
          <span className="text-[11px] font-black text-slate-400 whitespace-nowrap shrink-0">
            פריסה מוכנה:
          </span>
          <div className="flex items-center gap-1.5">
            {presets.map((preset) => {
              const isActive = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    applyPreset(preset.id);
                    showToast(`הופעלה תבנית "${preset.name}"`);
                  }}
                  title={preset.subtitle}
                  className={`min-h-[30px] px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap transition-all shrink-0 cursor-pointer active:scale-[0.97] ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {preset.name}
                </button>
              );
            })}
            {activePresetId === 'custom' && (
              <span className="min-h-[30px] px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200/70 whitespace-nowrap shrink-0 inline-flex items-center">
                מותאם אישית
              </span>
            )}
          </div>
        </div>

        {/* Toast Banner inside Modal */}
        {feedbackToast && (
          <div className="mx-4 sm:mx-6 mt-3 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm animate-in fade-in slide-in-from-top-1 shrink-0">
            <Check size={14} className="stroke-[2.5]" />
            <span>{feedbackToast}</span>
          </div>
        )}

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {studioTab === 'catalog' && (
            <>
              {/* Clean Placement Selector */}
              <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700">מיקום יעד להוספה:</span>
                  <div className="hidden sm:flex items-center gap-1 bg-white border border-slate-200 p-0.5 rounded-xl text-[11px] font-bold">
                    {(['auto', 'full', 'half'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setSelectedSize(sz)}
                        className={`px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                          selectedSize === sz
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {sz === 'auto' ? 'רוחב אוטומטי' : sz === 'full' ? 'מלא' : 'חצי'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'top', label: 'בראש המסך' },
                      { id: 'after_hero', label: 'אחרי הסיכום' },
                      { id: 'middle', label: 'במרכז' },
                      { id: 'bottom', label: 'בסוף המסך' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSelectedPlacement(opt.id)}
                      className={`min-h-[32px] px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        selectedPlacement === opt.id
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200/80'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}

                  <select
                    value={selectedPlacement.startsWith('after:') ? selectedPlacement : ''}
                    onChange={(e) => {
                      if (e.target.value) setSelectedPlacement(e.target.value as WidgetPlacement);
                    }}
                    className={`min-h-[32px] px-2.5 py-1 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      selectedPlacement.startsWith('after:')
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-600 border-slate-200/80'
                    }`}
                  >
                    <option value="">אחרי ווידג׳ט...</option>
                    {visibleWidgets.map((vw, idx) => (
                      <option key={vw.id} value={`after:${vw.id}`}>
                        אחרי #{idx + 1}: {getMeta(vw.id)?.title || vw.id}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Filter & Search Row */}
              <div className="space-y-2.5">
                <div className="relative">
                  <Search
                    size={15}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="חפש ווידג׳ט לפי שם או נושא..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl pr-10 pl-4 py-2.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:bg-white transition-all"
                  />
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar pb-0.5">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`min-h-[30px] px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap transition-all shrink-0 cursor-pointer ${
                        selectedCategory === cat
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Section 1: Available Widgets Ready to Add */}
              {availableItems.length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="text-xs font-black text-slate-500">
                    זמינים להוספה ({availableItems.length})
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {availableItems.map((item) => (
                      <div
                        key={item.id}
                        className="p-3.5 rounded-2xl bg-white border border-slate-200/90 hover:border-blue-300 transition-all flex items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="p-2 rounded-xl bg-blue-50 text-blue-600 shrink-0 mt-0.5">
                            {renderWidgetIcon(item.iconName, 16)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-black text-slate-900 truncate">
                                {item.title}
                              </span>
                              {item.badge && (
                                <span className="text-[9px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200/70 px-1.5 py-0.5 rounded-md shrink-0">
                                  {item.badge}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5 leading-snug">
                              {item.description}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handlePlaceWidget(item)}
                          className="min-h-[34px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0 transition-all active:scale-[0.97] cursor-pointer"
                        >
                          <Plus size={14} className="stroke-[2.5]" />
                          <span>הוסף</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Section 2: Already Active Widgets */}
              {activeItems.length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="text-xs font-black text-slate-500">
                    מוצגים כעת במסך ({activeItems.length})
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {activeItems.map((item) => {
                      const pos = visibleIndexMap.get(item.id) ?? 0;
                      return (
                        <div
                          key={item.id}
                          className="p-3 rounded-2xl bg-slate-50/80 border border-slate-200/70 flex items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="p-2 rounded-xl bg-white border border-slate-200/70 text-slate-700 shrink-0">
                              {renderWidgetIcon(item.iconName, 15)}
                            </div>
                            <div className="min-w-0">
                              <span className="text-xs font-bold text-slate-800 block truncate">
                                {item.title}
                              </span>
                              <span className="text-[10px] font-bold text-slate-400 tabular-nums">
                                מיקום #{pos + 1}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handlePlaceWidget(item)}
                              className="min-h-[30px] px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700 transition-colors cursor-pointer"
                            >
                              העבר ליעד
                            </button>
                            {visibleWidgets.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeWidget(item.id)}
                                className="min-h-[30px] px-2 py-1 rounded-lg text-[11px] font-bold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              >
                                הסתר
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          {studioTab === 'order' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-slate-500 font-medium">
                  סדר את הווידג׳טים ברשימה המרוכזת או עבור לעריכה ישירה על המסך:
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddModalOpen(false);
                    setIsEditMode(true);
                  }}
                  className="text-xs font-bold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Pencil size={12} />
                  <span>ערוך על המסך</span>
                </button>
              </div>

              <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-2xl overflow-hidden bg-white">
                {visibleWidgets.map((vw, idx) => {
                  const meta = getMeta(vw.id);
                  return (
                    <div
                      key={vw.id}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5 hover:bg-slate-50/70 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 rounded-lg bg-slate-900 text-white text-[11px] font-black flex items-center justify-center shrink-0 tabular-nums">
                          {idx + 1}
                        </span>
                        <div className="p-1.5 rounded-lg bg-slate-100 text-slate-700 shrink-0">
                          {renderWidgetIcon(meta?.iconName || 'LayoutGrid', 14)}
                        </div>
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-slate-800 block truncate">
                            {meta?.title || vw.id}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <select
                          value={idx}
                          onChange={(e) => moveWidgetToIndex(vw.id, Number(e.target.value))}
                          className="h-8 text-[11px] font-bold bg-slate-50 border border-slate-200 rounded-lg px-1.5 text-slate-700 cursor-pointer"
                        >
                          {visibleWidgets.map((_, pIdx) => (
                            <option key={pIdx} value={pIdx}>
                              #{pIdx + 1}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() => moveWidgetUp(vw.id)}
                          disabled={idx === 0}
                          className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-30 cursor-pointer"
                          title="העלה"
                        >
                          <ArrowUp size={13} />
                        </button>

                        <button
                          type="button"
                          onClick={() => moveWidgetDown(vw.id)}
                          disabled={idx === visibleWidgets.length - 1}
                          className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-30 cursor-pointer"
                          title="הורד"
                        >
                          <ArrowDown size={13} />
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleWidgetSize(vw.id)}
                          className="h-8 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold hidden sm:inline-flex items-center cursor-pointer"
                          title="רוחב תצוגה במחשב"
                        >
                          {vw.size === 'full' ? 'מלא' : 'חצי'}
                        </button>

                        <button
                          type="button"
                          onClick={() => removeWidget(vw.id)}
                          disabled={visibleWidgets.length <= 1}
                          className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-30 cursor-pointer"
                          title="הסר"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {studioTab === 'presets' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-500 font-medium">
                  החלף בלחיצה את מבנה המסך לאחת התבניות המעוצבות:
                </p>
                <button
                  type="button"
                  onClick={() => {
                    resetLayout();
                    showToast('שוחזר לפריסת ברירת המחדל');
                  }}
                  className="text-xs font-bold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw size={12} />
                  <span>אפס לברירת מחדל</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                {presets.map((preset) => {
                  const isActive = activePresetId === preset.id;
                  const count = preset.widgets.filter((w) => w.visible).length;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        applyPreset(preset.id);
                        showToast(`הופעלה תבנית "${preset.name}"`);
                      }}
                      className={`text-right p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3.5 cursor-pointer active:scale-[0.99] ${
                        isActive
                          ? 'bg-slate-900 text-white border-blue-500 ring-2 ring-blue-500/30 shadow-md'
                          : 'bg-white hover:bg-slate-50 border-slate-200/90 text-slate-900'
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <PresetWireframe preset={preset} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-black">{preset.name}</span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                isActive
                                  ? 'bg-white/15 text-slate-200'
                                  : 'bg-slate-100 text-slate-500'
                              }`}
                            >
                              {count} כרטיסים
                            </span>
                          </div>
                          <p
                            className={`text-xs mt-0.5 truncate ${
                              isActive ? 'text-slate-300' : 'text-slate-500'
                            }`}
                          >
                            {preset.subtitle}
                          </p>
                        </div>
                      </div>

                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                          isActive ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-400'
                        }`}
                      >
                        <Check size={14} className="stroke-[2.5]" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Clean Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-100 bg-slate-50/80 flex items-center justify-between gap-3 shrink-0">
          {onQuickAddTransaction ? (
            <button
              type="button"
              onClick={() => {
                setIsAddModalOpen(false);
                onQuickAddTransaction();
              }}
              className="sm:hidden min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-200/80 text-slate-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus size={14} />
              <span>תנועה</span>
            </button>
          ) : (
            <span className="text-[11px] font-medium text-slate-500">נשמר אוטומטית</span>
          )}

          <span className="hidden sm:inline text-[11px] font-medium text-slate-500">
            השינויים נשמרים אוטומטית לחשבון שלך
          </span>

          <button
            type="button"
            onClick={() => setIsAddModalOpen(false)}
            className="min-h-[38px] px-5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer active:scale-[0.98]"
          >
            סיום
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
