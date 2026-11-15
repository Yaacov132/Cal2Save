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
  Car,
  Check,
  Clock,
  CreditCard,
  Flame,
  GripVertical,
  Home,
  LayoutGrid,
  Lightbulb,
  List,
  Maximize2,
  Minimize2,
  Pencil,
  PieChart,
  Plane,
  Plus,
  RotateCcw,
  Scale,
  Search,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Store,
  Target,
  Trash2,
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
        if (visibleCount <= 1) {
          return prev;
        }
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
 * Top Preset & Layout Toolbar
 * ============================================================================ */
export function WidgetPresetBar({ layout }: { layout: WidgetLayoutController }) {
  const {
    presets,
    activePresetId,
    applyPreset,
    isEditMode,
    setIsEditMode,
    setIsAddModalOpen,
    resetLayout,
    visibleWidgets,
  } = layout;

  return (
    <div className="space-y-2.5">
      <div className="bg-white/95 border border-slate-200/80 rounded-2xl p-2 sm:px-3.5 sm:py-2.5 shadow-[var(--c2s-shadow-xs)] flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        {/* Preset Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar py-0.5">
          <span className="text-[11px] font-black text-slate-400 shrink-0 ml-1 flex items-center gap-1">
            <LayoutGrid size={13} className="text-blue-500" />
            תצוגה:
          </span>

          {presets.map((preset) => {
            const isActive = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                title={preset.subtitle}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all shrink-0 inline-flex items-center gap-1.5 cursor-pointer c2s-btn-tap ${
                  isActive
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/70'
                }`}
              >
                <span>{preset.iconEmoji}</span>
                <span>{preset.name}</span>
              </button>
            );
          })}

          {activePresetId === 'custom' && (
            <span className="min-h-[32px] px-2.5 py-1 rounded-xl text-[11px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200/80 whitespace-nowrap shrink-0 inline-flex items-center gap-1">
              <Sparkles size={11} />
              מותאם אישית
            </span>
          )}
        </div>

        {/* Layout Edit & Add Widget Actions */}
        <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 border-t lg:border-t-0 border-slate-100 pt-2 lg:pt-0">
          <span className="text-[11px] font-bold text-slate-400 lg:hidden tabular-nums">
            {visibleWidgets.length} ווידג׳טים פעילים
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsEditMode((v) => !v)}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer c2s-btn-tap ${
                isEditMode
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                  : 'bg-slate-100 hover:bg-slate-200/80 text-slate-700'
              }`}
            >
              {isEditMode ? (
                <>
                  <Check size={14} />
                  <span>סיום עריכה</span>
                </>
              ) : (
                <>
                  <Pencil size={13} />
                  <span>עריכת מיקום</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsAddModalOpen(true)}
              className="min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/80 inline-flex items-center gap-1.5 transition-all cursor-pointer c2s-btn-tap"
            >
              <Plus size={14} className="stroke-[2.5]" />
              <span>הוסף ווידג׳ט</span>
            </button>
          </div>
        </div>
      </div>

      {/* Edit Mode Banner */}
      {isEditMode && (
        <div className="bg-gradient-to-l from-blue-50 via-indigo-50/70 to-blue-50 border border-blue-200/90 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-2 text-blue-900 font-bold">
            <GripVertical size={16} className="text-blue-600 shrink-0" />
            <span>
              מצב עריכת מיקום פעיל — בחר מיקום מדויק לכל ווידג׳ט, הזז למעלה/למטה או גרור כרטיסים לסידור מחדש.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={resetLayout}
              className="min-h-[34px] px-3 py-1 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <RotateCcw size={12} />
              <span>אפס לברירת מחדל</span>
            </button>
            <button
              type="button"
              onClick={() => setIsEditMode(false)}
              className="min-h-[34px] px-3.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Check size={13} />
              <span>שמור וסגור עריכה</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * Widget Item Grid Shell + Interactive Position Controls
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

  const handleDragStart = (e: React.DragEvent<HTMLDivElement>) => {
    if (!isEditMode) return;
    setDraggedWidgetId(config.id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', config.id);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!isEditMode || !draggedWidgetId || draggedWidgetId === config.id) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = () => {
    if (isDragOver) setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!isEditMode) return;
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
      className={`${colClass} transition-all duration-200 ${
        isEditMode
          ? `rounded-3xl p-2 sm:p-2.5 border-2 border-dashed ${
              isDragOver
                ? 'border-blue-600 bg-blue-50/40 scale-[0.99]'
                : draggedWidgetId === config.id
                ? 'border-indigo-400 opacity-60 bg-slate-50'
                : 'border-blue-300/90 bg-blue-50/20'
            }`
          : ''
      }`}
      draggable={isEditMode}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onDragEnd={handleDragEnd}
    >
      {isEditMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2 px-2 py-1.5 bg-white/95 border border-blue-200/80 rounded-2xl shadow-xs">
          {/* Drag handle + Name */}
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="p-1.5 rounded-lg bg-blue-50 text-blue-600 cursor-grab active:cursor-grabbing shrink-0"
              title="גרור לשינוי מיקום"
            >
              <GripVertical size={15} />
            </span>
            <span className="text-[11px] font-black bg-slate-900 text-white px-2 py-0.5 rounded-lg tabular-nums shrink-0">
              #{index + 1}
            </span>
            <span className="text-xs font-black text-slate-800 truncate">
              {meta?.title || config.id}
            </span>
          </div>

          {/* Position & Size Controls */}
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <select
              value={index}
              onChange={(e) => moveWidgetToIndex(config.id, Number(e.target.value))}
              aria-label={`בחר מיקום עבור ${meta?.title || config.id}`}
              className="min-h-[34px] text-[11px] font-bold bg-slate-50 border border-slate-200 text-slate-700 rounded-xl px-2 py-1 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            >
              {visibleWidgets.map((_, posIdx) => (
                <option key={posIdx} value={posIdx}>
                  {posIdx === 0
                    ? `מיקום #1 (ראש המסך)`
                    : posIdx === totalVisible - 1
                    ? `מיקום #${posIdx + 1} (סוף המסך)`
                    : `מיקום #${posIdx + 1}`}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => moveWidgetUp(config.id)}
              disabled={index === 0}
              className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
              title="הזז למעלה"
              aria-label="הזז למעלה"
            >
              <ArrowUp size={14} />
            </button>

            <button
              type="button"
              onClick={() => moveWidgetDown(config.id)}
              disabled={index === totalVisible - 1}
              className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
              title="הזז למטה"
              aria-label="הזז למטה"
            >
              <ArrowDown size={14} />
            </button>

            <button
              type="button"
              onClick={() => toggleWidgetSize(config.id)}
              className="min-h-[34px] px-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[11px] hidden md:inline-flex items-center gap-1 transition-colors cursor-pointer"
              title="שנה רוחב תצוגה במחשב"
            >
              {config.size === 'full' ? (
                <>
                  <Minimize2 size={12} />
                  <span>חצי רוחב</span>
                </>
              ) : (
                <>
                  <Maximize2 size={12} />
                  <span>רוחב מלא</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => removeWidget(config.id)}
              disabled={totalVisible <= 1}
              className="min-w-[34px] min-h-[34px] px-2 inline-flex items-center justify-center gap-1 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 disabled:opacity-35 disabled:pointer-events-none font-bold text-[11px] transition-colors cursor-pointer"
              title="הסר ווידג׳ט מהמסך"
            >
              <Trash2 size={13} />
              <span className="hidden sm:inline">הסר</span>
            </button>
          </div>
        </div>
      )}

      {children}
    </div>
  );
}

/* ============================================================================
 * Widget Catalog, Placement & Presets Modal (Triggered from Top-Left "+" or Toolbar)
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
    allWidgets,
    visibleWidgets,
    activePresetId,
    isAddModalOpen,
    setIsAddModalOpen,
    applyPreset,
    addWidgetAtPosition,
    removeWidget,
    moveWidgetUp,
    moveWidgetDown,
    moveWidgetToIndex,
    setIsEditMode,
    getMeta,
  } = layout;

  const [mounted, setMounted] = useState(false);
  const [activeTab, setActiveTab] = useState<'catalog' | 'presets'>('catalog');
  const [selectedCategory, setSelectedCategory] = useState<'הכל' | WidgetCategory>('הכל');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPlacement, setSelectedPlacement] = useState<WidgetPlacement>('top');
  const [selectedSize, setSelectedSize] = useState<'auto' | WidgetSize>('auto');
  const [recentlyPlacedId, setRecentlyPlacedId] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!isAddModalOpen || !mounted) return null;

  const visibleIndexMap = new Map(visibleWidgets.map((w, idx) => [w.id, idx]));

  const filteredCatalog = catalog.filter((item) => {
    const matchCategory = selectedCategory === 'הכל' || item.category === selectedCategory;
    const q = searchQuery.trim().toLowerCase();
    const matchSearch =
      !q || item.title.toLowerCase().includes(q) || item.description.toLowerCase().includes(q);
    return matchCategory && matchSearch;
  });

  const handlePlaceWidget = (item: WidgetCatalogItem) => {
    const chosenSize: WidgetSize = selectedSize === 'auto' ? item.defaultSize : selectedSize;
    addWidgetAtPosition(item.id, selectedPlacement, chosenSize);
    setRecentlyPlacedId(item.id);
    setTimeout(() => setRecentlyPlacedId(null), 1800);
  };

  const categories: ('הכל' | WidgetCategory)[] = [
    'הכל',
    'ליבה',
    'ניתוח ותובנות',
    'נכסים והתחייבויות',
    'מעקב יומי וכלים',
  ];

  const screenLabel = screen === 'dashboard' ? 'הדאשבורד' : 'מסך הניתוח';

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-2 sm:p-4 md:p-6 bg-slate-900/65 backdrop-blur-sm animate-in fade-in"
      role="dialog"
      aria-modal="true"
      data-modal="true"
      onClick={() => setIsAddModalOpen(false)}
    >
      <div
        className="bg-white rounded-3xl shadow-2xl border border-slate-200/90 w-full max-w-3xl flex flex-col max-h-[92vh] overflow-hidden animate-in zoom-in-95 duration-200"
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/90 shrink-0 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-2xl bg-blue-600 text-white shadow-sm shrink-0">
              <LayoutGrid size={20} />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-black text-slate-900 truncate">
                סטודיו ווידג׳טים ופריסות — {screenLabel}
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-500 font-medium">
                הוסף ווידג׳טים של מידע, בחר איפה למקם אותם או החלף פריסט תצוגה בלחיצה
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsAddModalOpen(false)}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label="סגור"
          >
            <X size={18} />
          </button>
        </div>

        {/* Navigation Tabs inside Studio */}
        <div className="px-4 sm:px-6 pt-3 pb-2 border-b border-slate-100 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex bg-slate-100 p-1 rounded-2xl">
            <button
              type="button"
              onClick={() => setActiveTab('catalog')}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                activeTab === 'catalog'
                  ? 'bg-white text-blue-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              + הוספת ווידג׳ט ומיקום
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('presets')}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                activeTab === 'presets'
                  ? 'bg-white text-blue-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              פריסטים מובנים וסדר ({visibleWidgets.length})
            </button>
          </div>

          <div className="flex items-center gap-2">
            {onQuickAddTransaction && (
              <button
                type="button"
                onClick={() => {
                  setIsAddModalOpen(false);
                  onQuickAddTransaction();
                }}
                className="min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Plus size={13} />
                <span>הוסף תנועה</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setIsAddModalOpen(false);
                setIsEditMode(true);
              }}
              className="min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Pencil size={12} />
              <span>ערוך ישירות על המסך</span>
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {activeTab === 'catalog' ? (
            <>
              {/* Target Placement & Size Selector */}
              <div className="bg-gradient-to-l from-blue-50/80 to-indigo-50/50 border border-blue-200/80 rounded-2xl p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-black text-blue-950">
                    1. איפה תרצה למקם את הווידג׳ט החדש במסך?
                  </span>
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
                    <span>גודל:</span>
                    {(['auto', 'full', 'half'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setSelectedSize(sz)}
                        className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                          selectedSize === sz
                            ? 'bg-blue-600 text-white'
                            : 'bg-white text-slate-700 border border-slate-200'
                        }`}
                      >
                        {sz === 'auto' ? 'אוטומטי' : sz === 'full' ? 'רוחב מלא' : 'חצי רוחב'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quick Placement Pills + Specific Widget Anchor Dropdown */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { id: 'top' as WidgetPlacement, label: 'בראש המסך (#1)' },
                    { id: 'after_hero' as WidgetPlacement, label: 'מתחת לווידג׳ט הראשון (#2)' },
                    { id: 'middle' as WidgetPlacement, label: 'במרכז המסך' },
                    { id: 'bottom' as WidgetPlacement, label: 'בסוף המסך' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSelectedPlacement(opt.id)}
                      className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        selectedPlacement === opt.id
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-200'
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
                    className={`min-h-[34px] px-2.5 py-1 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      selectedPlacement.startsWith('after:')
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    <option value="">או בחר אחרי ווידג׳ט ספציפי...</option>
                    {visibleWidgets.map((vw, idx) => (
                      <option key={vw.id} value={`after:${vw.id}`}>
                        אחרי #{idx + 1}: {getMeta(vw.id)?.title || vw.id}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Search & Category Filters */}
              <div className="space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-black text-slate-800">
                    2. בחר ווידג׳ט להוספה או שינוי מיקום:
                  </span>
                  <div className="relative sm:w-56">
                    <Search
                      size={14}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="חפש ווידג׳ט..."
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-8 pl-3 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar pb-1">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`min-h-[32px] px-3 py-1 rounded-xl text-xs font-bold whitespace-nowrap transition-all shrink-0 cursor-pointer ${
                        selectedCategory === cat
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Catalog Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredCatalog.map((item) => {
                  const visIdx = visibleIndexMap.get(item.id);
                  const isVisible = visIdx !== undefined;
                  const wasJustPlaced = recentlyPlacedId === item.id;

                  return (
                    <div
                      key={item.id}
                      className={`p-3.5 rounded-2xl border transition-all flex flex-col justify-between gap-3 ${
                        isVisible
                          ? 'bg-blue-50/30 border-blue-200/80'
                          : 'bg-white border-slate-200/90 hover:border-blue-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div
                            className={`p-2 rounded-xl shrink-0 ${
                              isVisible
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {renderWidgetIcon(item.iconName, 17)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h4 className="text-xs sm:text-sm font-black text-slate-900">
                                {item.title}
                              </h4>
                              {item.badge && (
                                <span className="text-[10px] font-black bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-md">
                                  {item.badge}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                              {item.description}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                        <span className="text-[10px] font-bold text-slate-400">
                          {isVisible ? `פעיל במיקום #${visIdx + 1}` : item.category}
                        </span>

                        <div className="flex items-center gap-1.5">
                          {isVisible && visibleWidgets.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeWidget(item.id)}
                              className="min-h-[32px] px-2.5 py-1 rounded-xl text-[11px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-600 transition-colors cursor-pointer"
                            >
                              הסתר
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handlePlaceWidget(item)}
                            className={`min-h-[32px] px-3 py-1 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 transition-all cursor-pointer ${
                              wasJustPlaced
                                ? 'bg-emerald-600 text-white'
                                : isVisible
                                ? 'bg-slate-900 hover:bg-slate-800 text-white'
                                : 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs'
                            }`}
                          >
                            {wasJustPlaced ? (
                              <>
                                <Check size={13} />
                                <span>עודכן!</span>
                              </>
                            ) : isVisible ? (
                              <span>העבר לכאן</span>
                            ) : (
                              <>
                                <Plus size={13} />
                                <span>הוסף למסך</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            /* Presets & Active Ordering Tab */
            <div className="space-y-6">
              {/* Built-in Presets */}
              <div className="space-y-3">
                <h4 className="text-xs font-black text-slate-700">
                  בחר תבנית פריסה מובנית (Presets):
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {presets.map((preset) => {
                    const isActive = activePresetId === preset.id;
                    const count = preset.widgets.filter((w) => w.visible).length;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset.id)}
                        className={`text-right p-4 rounded-2xl border transition-all flex items-start justify-between gap-3 cursor-pointer ${
                          isActive
                            ? 'bg-slate-900 text-white border-slate-900 shadow-md'
                            : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-800'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-base">{preset.iconEmoji}</span>
                            <span className="text-sm font-black">{preset.name}</span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                isActive
                                  ? 'bg-white/20 text-white'
                                  : 'bg-slate-100 text-slate-500'
                              }`}
                            >
                              {count} ווידג׳טים
                            </span>
                          </div>
                          <p
                            className={`text-xs ${
                              isActive ? 'text-slate-300' : 'text-slate-500'
                            }`}
                          >
                            {preset.subtitle}
                          </p>
                        </div>

                        {isActive && (
                          <span className="p-1.5 rounded-full bg-emerald-500 text-white shrink-0">
                            <Check size={14} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active Order Management List */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-slate-700">
                    סדר הווידג׳טים הפעילים כרגע ({visibleWidgets.length}):
                  </h4>
                  <span className="text-[11px] font-medium text-slate-400">
                    ניתן גם לערוך ישירות על המסך
                  </span>
                </div>

                <div className="space-y-2">
                  {visibleWidgets.map((vw, idx) => {
                    const meta = getMeta(vw.id);
                    return (
                      <div
                        key={vw.id}
                        className="flex items-center justify-between gap-2 p-2.5 sm:px-3.5 bg-slate-50 border border-slate-200/80 rounded-2xl"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-slate-900 text-white text-[11px] font-black flex items-center justify-center shrink-0 tabular-nums">
                            {idx + 1}
                          </span>
                          <div className="p-1.5 rounded-lg bg-white border border-slate-200/70 text-slate-700 shrink-0">
                            {renderWidgetIcon(meta?.iconName || 'LayoutGrid', 14)}
                          </div>
                          <span className="text-xs font-bold text-slate-800 truncate">
                            {meta?.title || vw.id}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <select
                            value={idx}
                            onChange={(e) => moveWidgetToIndex(vw.id, Number(e.target.value))}
                            className="min-h-[30px] text-[11px] font-bold bg-white border border-slate-200 rounded-lg px-1.5 text-slate-700 cursor-pointer"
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
                            className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded-lg bg-white border border-slate-200 hover:bg-blue-50 text-slate-700 disabled:opacity-35 cursor-pointer"
                            title="העלה למעלה"
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveWidgetDown(vw.id)}
                            disabled={idx === visibleWidgets.length - 1}
                            className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded-lg bg-white border border-slate-200 hover:bg-blue-50 text-slate-700 disabled:opacity-35 cursor-pointer"
                            title="הורד למטה"
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeWidget(vw.id)}
                            disabled={visibleWidgets.length <= 1}
                            className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 disabled:opacity-35 cursor-pointer"
                            title="הסר מהמסך"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-100 bg-slate-50/90 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] font-medium text-slate-500">
            מציג {visibleWidgets.length} מתוך {allWidgets.length} ווידג׳טים • נשמר אוטומטית לחשבון
          </span>
          <button
            type="button"
            onClick={() => setIsAddModalOpen(false)}
            className="min-h-[38px] px-5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            סיום וצפייה במסך
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
