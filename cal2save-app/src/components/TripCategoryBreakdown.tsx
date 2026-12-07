'use client';

import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Edit2, Trash2, Paperclip, PieChart, Plus } from 'lucide-react';
import { buildTripCategoryBreakdown, TripExpenseView, TravelExpenseCategoryId } from '@/lib/tripExpenses';
import type { DocumentViewerItem } from '@/components/DocumentViewerModal';

/**
 * Category split of one trip's expenses, in the same visual language as the
 * "חלוקת הוצאות" donut on the Analytics tab: white rounded card, donut chart,
 * colored dots, fill bars and expandable rows with the transactions of each category.
 *
 * Data comes only from the trip's expenses (transactions tagged with the trip id).
 * Percentages are of the recorded trip expenses, not of the trip budget.
 */
interface TripCategoryBreakdownProps {
  expenses: TripExpenseView[];
  onAdd: () => void;
  onEdit: (expense: TripExpenseView) => void;
  onDelete: (expenseId: string) => void;
  getDocument: (expense: TripExpenseView) => DocumentViewerItem | null;
  onViewDocument: (doc: DocumentViewerItem) => void;
}

const VISIBLE_BY_DEFAULT = 5;

function coordsForPercent(percent: number): [number, number] {
  return [Math.cos(2 * Math.PI * percent), Math.sin(2 * Math.PI * percent)];
}

function formatIls(n: number): string {
  return `₪${(Math.round(n * 100) / 100).toLocaleString('he-IL')}`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('he-IL');
}

export default function TripCategoryBreakdown({
  expenses,
  onAdd,
  onEdit,
  onDelete,
  getDocument,
  onViewDocument,
}: TripCategoryBreakdownProps) {
  const slices = useMemo(() => buildTripCategoryBreakdown(expenses), [expenses]);
  const total = useMemo(() => slices.reduce((s, c) => s + c.amount, 0), [slices]);

  const [hovered, setHovered] = useState<TravelExpenseCategoryId | null>(null);
  const [selected, setSelected] = useState<TravelExpenseCategoryId | null>(null);
  const [expanded, setExpanded] = useState<TravelExpenseCategoryId | null>(null);
  const [showAll, setShowAll] = useState(false);

  // A category that no longer has expenses can't stay selected / open
  const selectedId = selected && slices.some((s) => s.id === selected) ? selected : null;
  const expandedId = expanded && slices.some((s) => s.id === expanded) ? expanded : null;
  const highlightId = hovered ?? selectedId;
  const highlighted = slices.find((s) => s.id === highlightId) || null;
  const displayed = showAll ? slices : slices.slice(0, VISIBLE_BY_DEFAULT);

  const toggleRow = (id: TravelExpenseCategoryId) => {
    if (expandedId === id) {
      setExpanded(null);
      setSelected(null);
    } else {
      setExpanded(id);
      setSelected(id);
    }
  };

  const renderSlices = () => {
    if (total <= 0) return null;
    let cumulative = 0;
    return slices.map((cat) => {
      const start = cumulative;
      const share = cat.amount / total;
      cumulative += share;
      const isDim = highlightId !== null && highlightId !== cat.id;
      const isActive = highlightId === cat.id;
      const common = {
        fill: cat.color,
        className: 'transition-all duration-300 cursor-pointer',
        style: {
          opacity: isDim ? 0.35 : 1,
          transformBox: 'view-box' as const,
          transformOrigin: '0px 0px',
          transform: isActive ? 'scale(1.05)' : 'scale(1)',
          filter: isActive ? 'drop-shadow(0 2px 6px rgba(0,0,0,0.15))' : 'none',
        },
        onMouseEnter: () => setHovered(cat.id),
        onMouseLeave: () => setHovered(null),
        onClick: () => setSelected((prev) => (prev === cat.id ? null : cat.id)),
      };
      if (share >= 0.9999) {
        return <circle key={cat.id} cx="0" cy="0" r="1" {...common} />;
      }
      const [sx, sy] = coordsForPercent(start);
      const [ex, ey] = coordsForPercent(cumulative);
      const largeArc = share > 0.5 ? 1 : 0;
      const d = `M ${sx} ${sy} A 1 1 0 ${largeArc} 1 ${ex} ${ey} L 0 0 Z`;
      return <path key={cat.id} d={d} {...common} />;
    });
  };

  return (
    <div className="bg-white border border-slate-200/80 p-4 sm:p-6 rounded-3xl shadow-[var(--c2s-shadow-sm)] flex flex-col items-center">
      <div className="flex flex-row items-center justify-between w-full mb-6 sm:mb-8 gap-3">
        <h2 className="text-base sm:text-xl font-black text-slate-800 tracking-tight flex items-center min-w-0">
          <PieChart className="ml-2 text-blue-600 shrink-0" />
          <span className="truncate">חלוקת הוצאות הטיול</span>
        </h2>
        <span className="text-xs font-bold text-slate-600 bg-slate-50 border border-slate-200 px-2.5 py-0.5 rounded-full tabular-nums shrink-0">
          {expenses.length} הוצאות
        </span>
      </div>

      {slices.length === 0 ? (
        <div className="w-full text-center py-8 px-4 text-slate-500 text-xs sm:text-sm flex flex-col items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100">
            <PieChart size={20} />
          </div>
          <p className="font-bold text-slate-700">עדיין לא נרשמו הוצאות בטיול הזה</p>
          <p className="text-[11px] text-slate-500">כל הוצאה שתוסיף תופיע כאן לפי קטגוריה ותרד מהתקציב</p>
          <button
            type="button"
            onClick={onAdd}
            className="c2s-btn-tap min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs transition-all active:scale-[0.98] cursor-pointer inline-flex items-center gap-1.5"
          >
            <Plus size={15} />
            הוסף הוצאת טיול ראשונה
          </button>
        </div>
      ) : (
        <div className="flex flex-col md:flex-row items-center justify-center gap-8 md:gap-12 w-full">
          {/* Donut chart */}
          <div className="w-56 h-56 sm:w-60 sm:h-60 relative animate-in zoom-in duration-700 shrink-0">
            <svg
              viewBox="-1.15 -1.15 2.3 2.3"
              className="w-full h-full transform -rotate-90 overflow-visible"
              style={{ overflow: 'visible' }}
              role="img"
              aria-label="גרף חלוקת הוצאות הטיול לפי קטגוריה"
            >
              {renderSlices()}
            </svg>
            <div className="absolute inset-0 m-auto w-32 h-32 bg-white rounded-full flex flex-col items-center justify-center shadow-sm pointer-events-none transition-all">
              <span className="text-[11px] font-bold text-slate-500 text-center px-2 leading-tight line-clamp-2 max-w-[110px]">
                {highlighted ? highlighted.name : 'סה״כ הוצאות הטיול'}
              </span>
              <span className="text-lg sm:text-xl font-black mt-0.5 tabular-nums text-slate-800" dir="ltr">
                {formatIls(highlighted ? highlighted.amount : total)}
              </span>
            </div>
          </div>

          {/* Category rows */}
          <div className="flex-1 space-y-4 w-full min-w-0">
            {displayed.map((cat) => {
              const isOpen = expandedId === cat.id;
              return (
                <div
                  key={cat.id}
                  className="group"
                  onMouseEnter={() => setHovered(cat.id)}
                  onMouseLeave={() => setHovered(null)}
                >
                  <button
                    type="button"
                    className="w-full flex items-center justify-between gap-2 mb-1 cursor-pointer hover:bg-slate-50 px-1.5 py-2 min-h-[44px] rounded-xl transition-colors text-right"
                    onClick={() => toggleRow(cat.id)}
                    aria-expanded={isOpen}
                  >
                    <span className="flex items-center min-w-0">
                      <span className="w-3 h-3 rounded-full ml-2 shrink-0" style={{ backgroundColor: cat.color }} aria-hidden="true" />
                      <span className={`text-sm font-bold transition-colors flex items-center min-w-0 ${highlightId === cat.id ? 'text-blue-600' : 'text-slate-700'}`}>
                        <span className="truncate">{cat.name}</span>
                        {isOpen ? <ChevronUp size={14} className="ml-1 mr-1 text-slate-400 shrink-0" /> : <ChevronDown size={14} className="ml-1 mr-1 text-slate-400 shrink-0" />}
                      </span>
                    </span>
                    <span className="text-left shrink-0 tabular-nums" dir="ltr">
                      <span className="text-sm font-bold text-slate-800 ml-1">{formatIls(cat.amount)}</span>
                      <span className="text-xs font-medium text-slate-400"> ({cat.percentage.toFixed(0)}%)</span>
                    </span>
                  </button>

                  {/* Share of trip expenses (not a budget gauge) */}
                  <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden mb-2" aria-hidden="true">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${Math.min(100, Math.max(0, cat.percentage))}%`, backgroundColor: cat.color }}
                    />
                  </div>

                  {isOpen && (
                    <div className="mt-2 pr-3 border-r-2 border-slate-200 space-y-1.5 mb-4">
                      {cat.expenses.map((exp) => {
                        const doc = getDocument(exp);
                        return (
                          <div key={exp.id} className="flex justify-between items-center gap-2 text-xs p-2.5 bg-slate-50 hover:bg-slate-100/80 rounded-xl transition-colors">
                            <div className="flex-1 min-w-0 pr-1">
                              <p className="font-bold text-slate-800 truncate text-xs">
                                {exp.description || cat.name}
                              </p>
                              <p className="text-[10px] text-slate-400 mt-0.5 truncate tabular-nums">
                                {formatDate(exp.date)}
                                {exp.departureDate ? ` • 🛫 ${exp.departureDate}` : ''}
                                {exp.checkInDate ? ` • 🏨 ${exp.checkInDate}` : ''}
                                {exp.notes ? ` • ${exp.notes}` : ''}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="font-bold text-xs tabular-nums text-rose-600" dir="ltr">
                                {formatIls(exp.amount)}
                              </span>
                              <div className="flex items-center gap-0.5 border-r border-slate-200 pr-1">
                                {doc && (
                                  <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); onViewDocument(doc); }}
                                    className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center text-blue-600 hover:bg-blue-50 rounded-xl transition-colors c2s-btn-tap cursor-pointer"
                                    title="צפה במסמך המצורף"
                                    aria-label="צפה במסמך המצורף"
                                  >
                                    <Paperclip size={13} />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); onEdit(exp); }}
                                  className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-colors c2s-btn-tap cursor-pointer"
                                  title="ערוך הוצאה / שנה קטגוריה"
                                  aria-label={`ערוך הוצאה ${exp.description || cat.name}`}
                                >
                                  <Edit2 size={13} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); onDelete(exp.id); }}
                                  className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors c2s-btn-tap cursor-pointer"
                                  title="מחק הוצאה"
                                  aria-label={`מחק הוצאה ${exp.description || cat.name}`}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}

            {slices.length > VISIBLE_BY_DEFAULT && (
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="w-full min-h-[44px] py-2 mt-4 text-sm font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-xl transition-colors flex items-center justify-center c2s-btn-tap cursor-pointer"
              >
                {showAll ? 'הצג פחות' : 'הצג את כל הקטגוריות'}
                {showAll ? <ChevronUp size={16} className="mr-1" /> : <ChevronDown size={16} className="mr-1" />}
              </button>
            )}

            <div className="flex justify-between items-center pt-3 mt-2 border-t border-slate-100 text-xs sm:text-sm font-bold text-slate-700 tabular-nums">
              <span>סך כל ההוצאות בטיול</span>
              <span className="font-black text-slate-900 text-sm sm:text-base" dir="ltr">{formatIls(total)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
