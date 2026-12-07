'use client';

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  ArrowDown,
  ArrowDownToLine,
  ArrowRightLeft,
  ArrowUp,
  ArrowUpToLine,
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
  MoreHorizontal,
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

export type StudioTab = 'catalog' | 'presets';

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

function cloneLayoutState(s: PersistedLayoutState): PersistedLayoutState {
  return {
    activePresetId: s.activePresetId,
    widgets: s.widgets.map((w) => ({ ...w })),
    updatedAt: s.updatedAt,
  };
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
  enterEditMode: () => void;
  finishEditMode: () => void;
  cancelEditMode: () => void;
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
  captureDragSnapshot: () => PersistedLayoutState;
  restoreLayoutSnapshot: (snapshot: PersistedLayoutState) => void;
  captureFlipPositions: (containerEl: HTMLElement | null) => void;
  consumeFlipRect: (widgetId: string) => DOMRect | undefined;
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

  const stateRef = useRef<PersistedLayoutState>(state);
  const isHydratedRef = useRef(isHydrated);
  const isEditModeRef = useRef(isEditMode);
  const editSnapshotRef = useRef<PersistedLayoutState | null>(null);
  const flipSnapshotRef = useRef<Map<string, DOMRect>>(new Map());

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    isHydratedRef.current = isHydrated;
  }, [isHydrated]);

  useEffect(() => {
    isEditModeRef.current = isEditMode;
  }, [isEditMode]);

  useEffect(() => {
    const loaded = loadLayoutState(screen, uid);
    stateRef.current = loaded;
    setState(loaded);
    isHydratedRef.current = true;
    setIsHydrated(true);
    editSnapshotRef.current = null;
  }, [screen, uid]);

  const commitState = useCallback(
    (updater: (prev: PersistedLayoutState) => PersistedLayoutState, forcePersist = false) => {
      const next = updater(stateRef.current);
      if (next === stateRef.current) return;
      stateRef.current = next;
      setState(next);
      if (isHydratedRef.current && (!isEditModeRef.current || forcePersist)) {
        saveLayoutState(screen, next, uid);
      }
    },
    [screen, uid]
  );

  const enterEditMode = useCallback(() => {
    if (!isEditModeRef.current) {
      editSnapshotRef.current = cloneLayoutState(stateRef.current);
      isEditModeRef.current = true;
      setIsEditMode(true);
    }
  }, []);

  const finishEditMode = useCallback(() => {
    const finalState = {
      ...stateRef.current,
      updatedAt: new Date().toISOString(),
    };
    stateRef.current = finalState;
    setState(finalState);
    if (isHydratedRef.current) {
      saveLayoutState(screen, finalState, uid);
    }
    editSnapshotRef.current = null;
    isEditModeRef.current = false;
    setIsEditMode(false);
    setDraggedWidgetId(null);
  }, [screen, uid]);

  const cancelEditMode = useCallback(() => {
    const snapshot = editSnapshotRef.current;
    if (snapshot) {
      stateRef.current = snapshot;
      setState(snapshot);
      if (isHydratedRef.current) {
        saveLayoutState(screen, snapshot, uid);
      }
    }
    editSnapshotRef.current = null;
    isEditModeRef.current = false;
    setIsEditMode(false);
    setDraggedWidgetId(null);
  }, [screen, uid]);

  const captureDragSnapshot = useCallback(() => cloneLayoutState(stateRef.current), []);

  const restoreLayoutSnapshot = useCallback((snapshot: PersistedLayoutState) => {
    const cloned = cloneLayoutState(snapshot);
    stateRef.current = cloned;
    setState(cloned);
  }, []);

  const captureFlipPositions = useCallback((containerEl: HTMLElement | null) => {
    if (!containerEl) return;
    const map = new Map<string, DOMRect>();
    const items = containerEl.querySelectorAll<HTMLElement>('[data-widget-slot-id]');
    items.forEach((el) => {
      const id = el.getAttribute('data-widget-slot-id');
      if (id) {
        map.set(id, el.getBoundingClientRect());
      }
    });
    flipSnapshotRef.current = map;
  }, []);

  const consumeFlipRect = useCallback((widgetId: string) => {
    const rect = flipSnapshotRef.current.get(widgetId);
    if (rect) {
      flipSnapshotRef.current.delete(widgetId);
    }
    return rect;
  }, []);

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
      commitState(
        () => ({
          activePresetId: targetPreset.id,
          widgets: targetPreset.widgets.map((w) => ({ ...w })),
          updatedAt: new Date().toISOString(),
        }),
        true
      );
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
        const nextWidgets = moveVisibleWidgetToIndex(prev.widgets, widgetId, idx - 1);
        if (nextWidgets === prev.widgets) return prev;
        return {
          activePresetId: 'custom',
          widgets: nextWidgets,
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
        const nextWidgets = moveVisibleWidgetToIndex(prev.widgets, widgetId, idx + 1);
        if (nextWidgets === prev.widgets) return prev;
        return {
          activePresetId: 'custom',
          widgets: nextWidgets,
          updatedAt: new Date().toISOString(),
        };
      });
    },
    [commitState]
  );

  const moveWidgetToIndex = useCallback(
    (widgetId: string, targetIndex: number) => {
      commitState((prev) => {
        const nextWidgets = moveVisibleWidgetToIndex(prev.widgets, widgetId, targetIndex);
        if (nextWidgets === prev.widgets) return prev;
        return {
          activePresetId: 'custom',
          widgets: nextWidgets,
          updatedAt: new Date().toISOString(),
        };
      });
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
        const nextWidgets = moveVisibleWidgetToIndex(prev.widgets, sourceId, targetIdx);
        if (nextWidgets === prev.widgets) return prev;
        return {
          activePresetId: 'custom',
          widgets: nextWidgets,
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
    commitState(() => def, true);
    editSnapshotRef.current = null;
    isEditModeRef.current = false;
    setIsEditMode(false);
    setDraggedWidgetId(null);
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
    enterEditMode,
    finishEditMode,
    cancelEditMode,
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
    captureDragSnapshot,
    restoreLayoutSnapshot,
    captureFlipPositions,
    consumeFlipRect,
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
    enterEditMode,
    finishEditMode,
    cancelEditMode,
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
      <div className="flex items-center justify-between gap-2.5 flex-wrap">
        {/* Subtle Active Layout Status Chip (Opens Presets inside Studio) */}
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

        {/* Right/End Contextual Trigger (Hidden duplicate save in edit mode — Done lives in dock) */}
        {isEditMode ? (
          <div
            role="status"
            className="min-h-[38px] px-3.5 py-1.5 rounded-2xl bg-blue-50/90 text-blue-800 border border-blue-200/80 text-xs font-bold inline-flex items-center gap-2 shrink-0"
          >
            <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
            <span>מצב סידור · גרור כרטיסים או לחץ ⋯</span>
          </div>
        ) : (
          <button
            type="button"
            onClick={enterEditMode}
            title="סידור ווידג׳טים (ניתן גם בלחיצה ארוכה על כל כרטיס)"
            className="min-h-[38px] px-3.5 py-1.5 rounded-2xl text-xs font-bold inline-flex items-center gap-2 transition-all duration-150 shrink-0 cursor-pointer active:scale-[0.98] border bg-white hover:bg-slate-50 text-slate-700 border-slate-200/90 shadow-[var(--c2s-shadow-xs)]"
          >
            <SlidersHorizontal size={14} className="text-slate-500" />
            <span>סידור ווידג׳טים</span>
          </button>
        )}
      </div>

      {/* Floating Bottom Dock in Thumb-Zone when Edit Mode is Active */}
      {isEditMode &&
        mounted &&
        createPortal(
          <div
            dir="rtl"
            role="toolbar"
            aria-label="בקרת סידור ווידג׳טים"
            className="fixed c2s-above-nav md:bottom-6 inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-auto sm:min-w-[390px] z-[9990] bg-slate-900/92 backdrop-blur-xl text-white px-2.5 py-2 rounded-2xl shadow-2xl border border-white/15 flex items-center justify-between gap-2 animate-in fade-in slide-in-from-bottom-4 duration-200"
          >
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => openStudio('catalog')}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer"
              >
                <Plus size={15} className="stroke-[2.5]" />
                <span>הוסף</span>
              </button>

              <button
                type="button"
                onClick={resetLayout}
                title="איפוס לפריסת ברירת מחדל"
                aria-label="איפוס לפריסת ברירת מחדל"
                className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 hover:text-white inline-flex items-center justify-center transition-all active:scale-[0.98] cursor-pointer"
              >
                <RotateCcw size={14} />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={cancelEditMode}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/18 text-slate-100 text-xs font-bold inline-flex items-center justify-center transition-all active:scale-[0.98] cursor-pointer"
              >
                <span>ביטול</span>
              </button>

              <button
                type="button"
                onClick={finishEditMode}
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer shrink-0 shadow-sm"
              >
                <Check size={15} className="stroke-[2.5]" />
                <span>סיום</span>
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

/* ============================================================================
 * 2. iPhone-Style Long-Press & Drag Widget Shell
 * ============================================================================ */
const LONG_PRESS_ACTIVATE_MS = 480;
const LONG_PRESS_MOUSE_CUE_MS = 140;
const EDIT_TOUCH_HOLD_MS = 180;
const MOVE_CANCEL_PX = 9;
const DRAG_IMMEDIATE_PX = 5;
const HANDLE_DRAG_PX = 3;

function isInteractiveDescendant(target: EventTarget | null, boundary: HTMLElement | null): boolean {
  let node = target instanceof Element ? target : null;
  while (node && node !== boundary) {
    if (node.getAttribute('data-widget-drag-handle') === 'true') {
      return false;
    }
    if (
      node.matches(
        'button, a[href], input, select, textarea, label, summary, [role="button"], [role="link"], [role="menuitem"], [role="tab"], [contenteditable="true"], [data-no-widget-drag="true"]'
      )
    ) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

function findScrollContainer(el: HTMLElement | null): HTMLElement {
  let curr = el?.parentElement || null;
  while (curr && curr !== document.body && curr !== document.documentElement) {
    const style = window.getComputedStyle(curr);
    if (
      (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
      curr.scrollHeight > curr.clientHeight + 2
    ) {
      return curr;
    }
    curr = curr.parentElement;
  }
  return (document.scrollingElement as HTMLElement) || document.documentElement;
}

function getEffectivePointerRects(slots: HTMLElement[]) {
  return slots.map((el) => ({
    el,
    id: el.getAttribute('data-widget-slot-id') || '',
    rect: el.getBoundingClientRect(),
  }));
}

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
    enterEditMode,
    visibleWidgets,
    moveWidgetUp,
    moveWidgetDown,
    moveWidgetToIndex,
    toggleWidgetSize,
    removeWidget,
    draggedWidgetId,
    setDraggedWidgetId,
    getMeta,
    captureDragSnapshot,
    restoreLayoutSnapshot,
    captureFlipPositions,
    consumeFlipRect,
  } = layout;

  const [isHolding, setIsHolding] = useState(false);
  const [dragBox, setDragBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const floatRef = useRef<HTMLDivElement | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const suppressNextClickRef = useRef(false);

  const isEditModeRef = useRef(isEditMode);
  const indexRef = useRef(index);
  const draggedWidgetIdRef = useRef(draggedWidgetId);
  const lastPointerTypeRef = useRef<string>('mouse');

  const gestureRef = useRef<{
    active: boolean;
    dragging: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    anchorX: number;
    anchorY: number;
    startedFromHandle: boolean;
    cueTimer: number | null;
    activateTimer: number | null;
    rafScrollId: number | null;
    dragSnapshot: PersistedLayoutState | null;
    lastSwap: { id: string; px: number; py: number; time: number } | null;
    cleanupWindow: (() => void) | null;
    cleanupPreScroll: (() => void) | null;
    cleanupTouchLock: (() => void) | null;
  }>({
    active: false,
    dragging: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    anchorX: 0,
    anchorY: 0,
    startedFromHandle: false,
    cueTimer: null,
    activateTimer: null,
    rafScrollId: null,
    dragSnapshot: null,
    lastSwap: null,
    cleanupWindow: null,
    cleanupPreScroll: null,
    cleanupTouchLock: null,
  });

  useEffect(() => {
    isEditModeRef.current = isEditMode;
  }, [isEditMode]);

  useEffect(() => {
    indexRef.current = index;
  }, [index]);

  useEffect(() => {
    draggedWidgetIdRef.current = draggedWidgetId;
  }, [draggedWidgetId]);

  const meta = getMeta(config.id);
  const title = meta?.title || config.id;
  const totalVisible = visibleWidgets.length;
  const colClass = config.size === 'half' ? 'col-span-12 md:col-span-6' : 'col-span-12';
  const isThisDragged = draggedWidgetId === config.id && dragBox !== null;

  // FLIP animation when visibleWidgets index or column size changes (skipped for reduced motion & active dragged item)
  useLayoutEffect(() => {
    const el = shellRef.current;
    if (!el) return;
    const oldRect = consumeFlipRect(config.id);
    if (!oldRect || isThisDragged) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const prevTransition = el.style.transition;
    const prevTransform = el.style.transform;
    el.style.transition = 'none';
    el.style.transform = '';
    const newRect = el.getBoundingClientRect();
    const dx = oldRect.left - newRect.left;
    const dy = oldRect.top - newRect.top;

    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) {
      el.style.transition = prevTransition;
      el.style.transform = prevTransform;
      return;
    }

    el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    void el.offsetWidth;

    el.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
    el.style.transform = 'translate3d(0, 0, 0)';

    let cleared = false;
    const clearFlip = () => {
      if (cleared) return;
      cleared = true;
      el.style.transition = '';
      el.style.transform = '';
      el.removeEventListener('transitionend', clearFlip);
    };

    el.addEventListener('transitionend', clearFlip);
    const timeoutId = window.setTimeout(clearFlip, 260);
    return () => {
      window.clearTimeout(timeoutId);
      el.removeEventListener('transitionend', clearFlip);
    };
  }, [config.id, config.size, consumeFlipRect, index, isThisDragged]);

  // Compensate for any transformed/filtered ancestor when floating card mounts fixed
  useLayoutEffect(() => {
    if (!isThisDragged || !dragBox || !floatRef.current) return;
    const floatEl = floatRef.current;
    const actual = floatEl.getBoundingClientRect();
    const fixX = dragBox.left - actual.left;
    const fixY = dragBox.top - actual.top;
    if (Math.abs(fixX) > 1) {
      floatEl.style.left = `${dragBox.left + fixX}px`;
    }
    if (Math.abs(fixY) > 1) {
      floatEl.style.top = `${dragBox.top + fixY}px`;
    }
    const g = gestureRef.current;
    const dx = g.lastX - g.anchorX;
    const dy = g.lastY - g.anchorY;
    floatEl.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.02)`;
  }, [dragBox, isThisDragged]);

  const clearGestureTimersAndListeners = useCallback(() => {
    const g = gestureRef.current;
    if (g.cueTimer !== null) {
      window.clearTimeout(g.cueTimer);
      g.cueTimer = null;
    }
    if (g.activateTimer !== null) {
      window.clearTimeout(g.activateTimer);
      g.activateTimer = null;
    }
    if (g.rafScrollId !== null) {
      window.cancelAnimationFrame(g.rafScrollId);
      g.rafScrollId = null;
    }
    g.cleanupWindow?.();
    g.cleanupWindow = null;
    g.cleanupPreScroll?.();
    g.cleanupPreScroll = null;
    g.cleanupTouchLock?.();
    g.cleanupTouchLock = null;
    g.active = false;
    g.dragging = false;
    g.pointerId = -1;
    g.dragSnapshot = null;
    g.lastSwap = null;
  }, []);

  useEffect(() => {
    return () => {
      clearGestureTimersAndListeners();
    };
  }, [clearGestureTimersAndListeners]);

  // Close actions menu on outside pointerdown or Escape
  useEffect(() => {
    if (!isMenuOpen) return;
    const handleOutside = (e: PointerEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener('pointerdown', handleOutside, true);
    window.addEventListener('keydown', handleKey, true);
    return () => {
      window.removeEventListener('pointerdown', handleOutside, true);
      window.removeEventListener('keydown', handleKey, true);
    };
  }, [isMenuOpen]);

  const evaluateDropTarget = useCallback(
    (px: number, py: number) => {
      const shellEl = shellRef.current;
      const gridEl = shellEl?.parentElement;
      if (!shellEl || !gridEl) return;

      const slots = Array.from(gridEl.querySelectorAll<HTMLElement>('[data-widget-slot-id]'));
      if (slots.length <= 1) return;

      const measured = getEffectivePointerRects(slots);
      const myEntryIndex = measured.findIndex((m) => m.id === config.id);
      if (myEntryIndex < 0) return;
      const myRect = measured[myEntryIndex].rect;

      // Edge clamping: moving above first or below last card
      const first = measured[0];
      const last = measured[measured.length - 1];
      let desiredTargetIndex: number | null = null;
      let targetSwapId: string | null = null;

      if (py < first.rect.top - 4 && myEntryIndex > 0) {
        desiredTargetIndex = 0;
        targetSwapId = first.id;
      } else if (py > last.rect.bottom + 4 && myEntryIndex < measured.length - 1) {
        desiredTargetIndex = measured.length - 1;
        targetSwapId = last.id;
      } else {
        for (let i = 0; i < measured.length; i++) {
          const item = measured[i];
          if (item.id === config.id) continue;
          const r = item.rect;
          if (px < r.left - 4 || px > r.right + 4 || py < r.top - 4 || py > r.bottom + 4) {
            continue;
          }

          const sameRow = Math.abs(r.top - myRect.top) < 28 && Math.abs(r.bottom - myRect.bottom) < 60;
          if (sameRow) {
            const thresholdX = Math.min(r.width * 0.42, 84);
            // Moving forward (larger index) vs backward (smaller index) across X in LTR or RTL
            const candidateIsRight = r.left > myRect.left;
            const crossedX = candidateIsRight
              ? px >= r.left + thresholdX
              : px <= r.right - thresholdX;
            if (crossedX) {
              desiredTargetIndex = i;
              targetSwapId = item.id;
              break;
            }
          } else {
            const thresholdY = Math.min(r.height * 0.42, 72);
            const crossedY =
              i > myEntryIndex
                ? py >= r.top + thresholdY
                : py <= r.bottom - thresholdY;
            if (crossedY) {
              desiredTargetIndex = i;
              targetSwapId = item.id;
              break;
            }
          }
        }
      }

      if (desiredTargetIndex === null || !targetSwapId || desiredTargetIndex === myEntryIndex) {
        return;
      }

      // Hysteresis check against the widget we most recently swapped past
      const g = gestureRef.current;
      if (g.lastSwap && g.lastSwap.id === targetSwapId) {
        const elapsed = performance.now() - g.lastSwap.time;
        const moveDist = Math.hypot(px - g.lastSwap.px, py - g.lastSwap.py);
        if (elapsed < 180 || moveDist < 22) {
          return;
        }
      }

      g.lastSwap = { id: targetSwapId, px, py, time: performance.now() };
      captureFlipPositions(gridEl);
      moveWidgetToIndex(config.id, desiredTargetIndex);
    },
    [captureFlipPositions, config.id, moveWidgetToIndex]
  );

  const finishDragSession = useCallback(
    (canceled: boolean) => {
      const g = gestureRef.current;
      const snapshot = g.dragSnapshot;
      const gridEl = shellRef.current?.parentElement || null;

      clearGestureTimersAndListeners();
      setIsHolding(false);
      setDraggedWidgetId(null);
      setDragBox(null);

      if (floatRef.current) {
        floatRef.current.style.left = '';
        floatRef.current.style.top = '';
        floatRef.current.style.transform = '';
      }

      if (canceled && snapshot) {
        if (gridEl) captureFlipPositions(gridEl);
        restoreLayoutSnapshot(snapshot);
      }

      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 60);
    },
    [captureFlipPositions, clearGestureTimersAndListeners, restoreLayoutSnapshot, setDraggedWidgetId]
  );

  const activateDragGesture = useCallback(
    (px: number, py: number) => {
      const g = gestureRef.current;
      const shellEl = shellRef.current;
      if (!g.active || g.dragging || !shellEl) return;

      if (g.cueTimer !== null) {
        window.clearTimeout(g.cueTimer);
        g.cueTimer = null;
      }
      if (g.activateTimer !== null) {
        window.clearTimeout(g.activateTimer);
        g.activateTimer = null;
      }
      g.cleanupPreScroll?.();
      g.cleanupPreScroll = null;

      const rect = shellEl.getBoundingClientRect();
      g.dragging = true;
      g.anchorX = px;
      g.anchorY = py;
      g.lastX = px;
      g.lastY = py;
      g.dragSnapshot = captureDragSnapshot();
      g.lastSwap = null;

      suppressNextClickRef.current = true;
      setIsHolding(false);
      setIsMenuOpen(false);
      enterEditMode();
      setDraggedWidgetId(config.id);
      setDragBox({
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      });

      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(12);
        } catch {
          // ignore vibration unsupported errors
        }
      }

      // Controlled edge auto-scroll loop + continuous slot evaluation
      const scrollEl = findScrollContainer(shellEl);
      let lastTick = performance.now();
      const autoScrollTick = (now: number) => {
        const cur = gestureRef.current;
        if (!cur.dragging) return;
        const dt = Math.min((now - lastTick) / 16.67, 2.5);
        lastTick = now;

        const isDocRoot =
          scrollEl === document.documentElement || scrollEl === document.scrollingElement;
        const boundsTop = isDocRoot ? 0 : scrollEl.getBoundingClientRect().top;
        const boundsBottom = isDocRoot
          ? window.innerHeight
          : Math.min(window.innerHeight, scrollEl.getBoundingClientRect().bottom);

        const topZone = boundsTop + 84;
        const bottomZone = boundsBottom - (window.innerWidth < 768 ? 132 : 96);

        let deltaY = 0;
        if (cur.lastY < topZone) {
          const intensity = Math.min(1, (topZone - cur.lastY) / 84);
          deltaY = -Math.max(2, intensity * 14) * dt;
        } else if (cur.lastY > bottomZone) {
          const intensity = Math.min(1, (cur.lastY - bottomZone) / 96);
          deltaY = Math.max(2, intensity * 14) * dt;
        }

        if (deltaY !== 0) {
          const prevScrollTop = scrollEl.scrollTop;
          scrollEl.scrollTop += deltaY;
          if (Math.abs(scrollEl.scrollTop - prevScrollTop) > 0.2) {
            evaluateDropTarget(cur.lastX, cur.lastY);
          }
        }

        cur.rafScrollId = window.requestAnimationFrame(autoScrollTick);
      };

      g.rafScrollId = window.requestAnimationFrame(autoScrollTick);
    },
    [captureDragSnapshot, config.id, enterEditMode, evaluateDropTarget, setDraggedWidgetId]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || draggedWidgetIdRef.current !== null || gestureRef.current.active) {
      return;
    }

    const shellEl = shellRef.current;
    if (!shellEl) return;

    const targetEl = e.target instanceof Element ? e.target : null;
    const fromHandle = Boolean(targetEl?.closest('[data-widget-drag-handle="true"]'));

    if (!fromHandle && isInteractiveDescendant(e.target, shellEl)) {
      return;
    }

    lastPointerTypeRef.current = e.pointerType || 'mouse';
    const g = gestureRef.current;
    g.active = true;
    g.dragging = false;
    g.pointerId = e.pointerId;
    g.startX = e.clientX;
    g.startY = e.clientY;
    g.lastX = e.clientX;
    g.lastY = e.clientY;
    g.startedFromHandle = fromHandle;

    if (e.pointerType !== 'mouse') {
      // Register non-passive touchmove at pointerdown so iOS WebKit honors preventDefault() once long-press enters drag
      const handleTouchMoveLock = (ev: TouchEvent) => {
        if (gestureRef.current.dragging && ev.cancelable) {
          ev.preventDefault();
        }
      };
      document.addEventListener('touchmove', handleTouchMoveLock, { passive: false });
      g.cleanupTouchLock = () => {
        document.removeEventListener('touchmove', handleTouchMoveLock);
      };
      setIsHolding(true);
    } else {
      g.cueTimer = window.setTimeout(() => {
        if (gestureRef.current.active && !gestureRef.current.dragging) {
          setIsHolding(true);
        }
      }, LONG_PRESS_MOUSE_CUE_MS);
    }

    // Cancel pending hold if container scrolls naturally before activation
    const scrollEl = findScrollContainer(shellEl);
    const scrollListenerTarget: HTMLElement | Window =
      scrollEl === document.documentElement || scrollEl === document.scrollingElement
        ? window
        : scrollEl;
    const handlePreScroll = () => {
      if (gestureRef.current.active && !gestureRef.current.dragging) {
        clearGestureTimersAndListeners();
        setIsHolding(false);
      }
    };
    scrollListenerTarget.addEventListener('scroll', handlePreScroll, { passive: true });
    g.cleanupPreScroll = () => {
      scrollListenerTarget.removeEventListener('scroll', handlePreScroll);
    };

    const handleWindowPointerMove = (ev: PointerEvent) => {
      const cur = gestureRef.current;
      if (!cur.active || ev.pointerId !== cur.pointerId) return;
      cur.lastX = ev.clientX;
      cur.lastY = ev.clientY;

      if (!cur.dragging) {
        const dist = Math.hypot(ev.clientX - cur.startX, ev.clientY - cur.startY);
        if (cur.startedFromHandle && dist >= HANDLE_DRAG_PX) {
          activateDragGesture(ev.clientX, ev.clientY);
          return;
        }
        if (isEditModeRef.current && e.pointerType === 'mouse' && dist >= DRAG_IMMEDIATE_PX) {
          activateDragGesture(ev.clientX, ev.clientY);
          return;
        }
        if (dist > MOVE_CANCEL_PX) {
          clearGestureTimersAndListeners();
          setIsHolding(false);
        }
        return;
      }

      if (floatRef.current) {
        const dx = ev.clientX - cur.anchorX;
        const dy = ev.clientY - cur.anchorY;
        floatRef.current.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.02)`;
      }
      evaluateDropTarget(ev.clientX, ev.clientY);
    };

    const handleWindowPointerUp = (ev: PointerEvent) => {
      const cur = gestureRef.current;
      if (!cur.active || ev.pointerId !== cur.pointerId) return;
      if (cur.dragging) {
        finishDragSession(false);
      } else {
        clearGestureTimersAndListeners();
        setIsHolding(false);
      }
    };

    const handleWindowPointerCancel = (ev: PointerEvent) => {
      const cur = gestureRef.current;
      if (!cur.active || ev.pointerId !== cur.pointerId) return;
      if (cur.dragging) {
        finishDragSession(true);
      } else {
        clearGestureTimersAndListeners();
        setIsHolding(false);
      }
    };

    const handleWindowKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && gestureRef.current.active) {
        ev.preventDefault();
        if (gestureRef.current.dragging) {
          finishDragSession(true);
        } else {
          clearGestureTimersAndListeners();
          setIsHolding(false);
        }
      }
    };

    const handleWindowBlur = () => {
      if (!gestureRef.current.active) return;
      if (gestureRef.current.dragging) {
        finishDragSession(true);
      } else {
        clearGestureTimersAndListeners();
        setIsHolding(false);
      }
    };

    window.addEventListener('pointermove', handleWindowPointerMove, { passive: true });
    window.addEventListener('pointerup', handleWindowPointerUp, true);
    window.addEventListener('pointercancel', handleWindowPointerCancel, true);
    window.addEventListener('keydown', handleWindowKeyDown, true);
    window.addEventListener('blur', handleWindowBlur);

    g.cleanupWindow = () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUp, true);
      window.removeEventListener('pointercancel', handleWindowPointerCancel, true);
      window.removeEventListener('keydown', handleWindowKeyDown, true);
      window.removeEventListener('blur', handleWindowBlur);
    };

    if (!fromHandle) {
      const delayMs = isEditModeRef.current ? EDIT_TOUCH_HOLD_MS : LONG_PRESS_ACTIVATE_MS;
      g.activateTimer = window.setTimeout(() => {
        if (gestureRef.current.active && !gestureRef.current.dragging) {
          activateDragGesture(gestureRef.current.lastX, gestureRef.current.lastY);
        }
      }, delayMs);
    }
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressNextClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      suppressNextClickRef.current = false;
    }
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    const shellEl = shellRef.current;
    if (isInteractiveDescendant(e.target, shellEl)) {
      const targetEl = e.target instanceof Element ? e.target : null;
      if (targetEl?.matches('input, textarea, [contenteditable="true"]')) {
        return;
      }
    }
    if (
      gestureRef.current.dragging ||
      (lastPointerTypeRef.current !== 'mouse' && (gestureRef.current.active || isEditMode))
    ) {
      e.preventDefault();
    }
  };

  const focusMenuItemAt = (nextIdx: number) => {
    const items = menuContainerRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)');
    if (!items || items.length === 0) return;
    const bounded = ((nextIdx % items.length) + items.length) % items.length;
    items[bounded]?.focus();
  };

  const openActionsMenu = () => {
    setIsMenuOpen((prev) => {
      const next = !prev;
      if (next) {
        window.requestAnimationFrame(() => focusMenuItemAt(0));
      }
      return next;
    });
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuContainerRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') || []
    );
    if (items.length === 0) return;
    const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusMenuItemAt(currentIdx + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusMenuItemAt(currentIdx <= 0 ? items.length - 1 : currentIdx - 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      focusMenuItemAt(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      focusMenuItemAt(items.length - 1);
    }
  };

  const runMenuAction = (fn: () => void) => {
    const gridEl = shellRef.current?.parentElement || null;
    if (gridEl) captureFlipPositions(gridEl);
    fn();
    setIsMenuOpen(false);
    window.requestAnimationFrame(() => {
      menuButtonRef.current?.focus();
    });
  };

  return (
    <div
      ref={shellRef}
      data-widget-slot-id={config.id}
      data-widget-edit={isEditMode ? 'true' : 'false'}
      data-widget-holding={isHolding ? 'true' : 'false'}
      data-widget-dragging={isThisDragged ? 'true' : 'false'}
      onPointerDown={handlePointerDown}
      onClickCapture={handleClickCapture}
      onContextMenu={handleContextMenu}
      style={isThisDragged && dragBox ? { height: `${dragBox.height}px` } : undefined}
      className={`${colClass} c2s-widget-surface relative rounded-3xl ${
        isHolding && !isThisDragged ? 'c2s-widget-hold-feedback' : ''
      } ${
        isEditMode && !isThisDragged
          ? 'c2s-widget-edit-idle ring-1 ring-blue-500/35 transition-shadow duration-200 cursor-grab'
          : ''
      }`}
    >
      {/* Target Slot Placeholder Shown While Dragging */}
      {isThisDragged && (
        <div
          aria-hidden="true"
          className="w-full h-full rounded-3xl border-2 border-dashed border-blue-500/55 bg-blue-500/[0.06] flex items-center justify-center transition-colors"
        >
          <span className="px-3 py-1 rounded-full bg-white/80 dark:bg-slate-900/80 text-[11px] font-bold text-blue-700 dark:text-blue-300 border border-blue-200/80 shadow-xs">
            מקום הנחה
          </span>
        </div>
      )}

      {/* Content Wrapper: Always Mounted in Place, Lifted via Fixed Positioning During Drag */}
      <div
        ref={floatRef}
        style={
          isThisDragged && dragBox
            ? {
                position: 'fixed',
                left: `${dragBox.left}px`,
                top: `${dragBox.top}px`,
                width: `${dragBox.width}px`,
                height: `${dragBox.height}px`,
                zIndex: 9995,
                transformOrigin: 'center center',
              }
            : undefined
        }
        className={`relative rounded-3xl ${
          isThisDragged
            ? 'pointer-events-none shadow-[0_24px_54px_-12px_rgba(15,23,42,0.28)] ring-2 ring-blue-500/60 opacity-[0.97]'
            : ''
        }`}
      >
        {/* Subtle Corner Control Pill in Edit Mode (Zero Layout Shift) */}
        {isEditMode && !isThisDragged && (
          <div
            ref={menuContainerRef}
            data-no-widget-drag="true"
            className="absolute top-2.5 left-2.5 z-20 pointer-events-auto flex items-center gap-0.5 rounded-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/90 dark:border-slate-700/80 shadow-md px-1 py-0.5"
          >
            <button
              type="button"
              data-widget-drag-handle="true"
              tabIndex={-1}
              aria-hidden="true"
              title="גרור להזזת ווידג׳ט"
              className="w-7 h-7 inline-flex items-center justify-center rounded-full text-slate-500 hover:text-blue-600 hover:bg-blue-50 cursor-grab active:cursor-grabbing touch-none transition-colors"
            >
              <GripVertical size={14} />
            </button>

            <button
              ref={menuButtonRef}
              type="button"
              onClick={openActionsMenu}
              aria-haspopup="menu"
              aria-expanded={isMenuOpen}
              aria-label={`פעולות סידור עבור ${title}`}
              title={`אפשרויות סידור (${title})`}
              className="w-7 h-7 inline-flex items-center justify-center rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <MoreHorizontal size={14} />
            </button>

            <button
              type="button"
              onClick={() => runMenuAction(() => removeWidget(config.id))}
              disabled={totalVisible <= 1}
              aria-label={`הסר את ${title} מהתצוגה`}
              title="הסר מהתצוגה"
              className="w-7 h-7 inline-flex items-center justify-center rounded-full text-rose-500 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              <X size={14} />
            </button>

            {/* Accessible Keyboard Actions Menu */}
            {isMenuOpen && (
              <div
                role="menu"
                aria-label={`תפריט פעולות עבור ${title}`}
                onKeyDown={handleMenuKeyDown}
                className="absolute top-full left-0 mt-1.5 w-48 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-1.5 z-30 flex flex-col gap-0.5 text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                <div className="px-2.5 py-1 text-[10px] font-black text-slate-400 truncate border-b border-slate-100 dark:border-slate-800 mb-0.5">
                  {title}
                </div>

                <button
                  type="button"
                  role="menuitem"
                  disabled={index === 0}
                  onClick={() => runMenuAction(() => moveWidgetUp(config.id))}
                  className="w-full min-h-[34px] px-2.5 py-1.5 rounded-xl flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none text-right transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-blue-50 focus-visible:text-blue-700"
                >
                  <ArrowUp size={13} className="shrink-0 text-slate-500" />
                  <span>הזז למעלה</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  disabled={index >= totalVisible - 1}
                  onClick={() => runMenuAction(() => moveWidgetDown(config.id))}
                  className="w-full min-h-[34px] px-2.5 py-1.5 rounded-xl flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none text-right transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-blue-50 focus-visible:text-blue-700"
                >
                  <ArrowDown size={13} className="shrink-0 text-slate-500" />
                  <span>הזז למטה</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  disabled={index === 0}
                  onClick={() => runMenuAction(() => moveWidgetToIndex(config.id, 0))}
                  className="w-full min-h-[34px] px-2.5 py-1.5 rounded-xl flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none text-right transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-blue-50 focus-visible:text-blue-700"
                >
                  <ArrowUpToLine size={13} className="shrink-0 text-slate-500" />
                  <span>העבר לראש המסך</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  disabled={index >= totalVisible - 1}
                  onClick={() => runMenuAction(() => moveWidgetToIndex(config.id, totalVisible - 1))}
                  className="w-full min-h-[34px] px-2.5 py-1.5 rounded-xl flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none text-right transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-blue-50 focus-visible:text-blue-700"
                >
                  <ArrowDownToLine size={13} className="shrink-0 text-slate-500" />
                  <span>העבר לסוף המסך</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runMenuAction(() => toggleWidgetSize(config.id))}
                  className="w-full min-h-[34px] px-2.5 py-1.5 rounded-xl hidden md:flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-right transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-blue-50 focus-visible:text-blue-700"
                >
                  {config.size === 'full' ? (
                    <Columns2 size={13} className="shrink-0 text-slate-500" />
                  ) : (
                    <Maximize2 size={13} className="shrink-0 text-slate-500" />
                  )}
                  <span>{config.size === 'full' ? 'כווץ לחצי רוחב' : 'הרחב לרוחב מלא'}</span>
                </button>

                <div className="my-0.5 border-t border-slate-100 dark:border-slate-800" />

                <button
                  type="button"
                  role="menuitem"
                  disabled={totalVisible <= 1}
                  onClick={() => runMenuAction(() => removeWidget(config.id))}
                  className="w-full min-h-[34px] px-2.5 py-1.5 rounded-xl flex items-center gap-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-35 disabled:pointer-events-none text-right transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-rose-50"
                >
                  <X size={13} className="shrink-0" />
                  <span>הסר מהתצוגה</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Widget Content: Interactive Normally, Inert During Edit/Drag */}
        <div className={isEditMode ? 'pointer-events-none select-none' : undefined}>
          {children}
        </div>
      </div>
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

  const handlePlaceWidget = (item: WidgetCatalogItem) => {
    addWidgetAtPosition(item.id, 'top', item.defaultSize);
    showToast(`"${item.title}" נוסף למסך`);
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
      className="c2s-modal-overlay c2s-modal-sheet fixed inset-0 z-[9999] flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/55 backdrop-blur-xs animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      data-modal="true"
      onClick={() => setIsAddModalOpen(false)}
    >
      <div
        className="c2s-modal-panel bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200/90 w-full max-w-2xl flex flex-col max-h-[90vh] sm:max-h-[86vh] overflow-hidden animate-in slide-in-from-bottom-6 sm:zoom-in-95 duration-200"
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
              בחר ווידג׳טים להוספה או החלף פריסה בלחיצה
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
              {/* Filter & Search Row */}
              <div className="space-y-3">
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

                <div className="flex flex-wrap items-center gap-2">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`min-h-[42px] px-4 py-2 rounded-2xl text-sm font-bold whitespace-nowrap transition-all shrink-0 cursor-pointer active:scale-[0.98] ${
                        selectedCategory === cat
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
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
