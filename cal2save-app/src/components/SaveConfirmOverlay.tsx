'use client';

import React from 'react';
import { createPortal } from 'react-dom';
import { CloudOff } from 'lucide-react';

export type SaveConfirmState = 'saving' | 'confirmed' | 'unconfirmed';

interface SaveConfirmOverlayProps {
  state: SaveConfirmState;
  /** Title shown once the server confirmed the write, e.g. "התנועה נוספה!" */
  title: string;
  summary?: string;
  /** Text for the "kept on the device" state (default talks about a transaction). */
  unconfirmedMessage?: string;
  onClose: () => void;
}

/**
 * Save feedback that only celebrates after Firestore's server acknowledged the write.
 *  - saving: spinner while waiting for the server
 *  - confirmed: animated checkmark (same animation as before)
 *  - unconfirmed: no success animation; the data is kept on the device and syncs later
 */
export default function SaveConfirmOverlay({ state, title, summary, unconfirmedMessage, onClose }: SaveConfirmOverlayProps) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-live="polite"
      data-modal="true"
      className="c2s-modal-overlay fixed inset-0 z-[99999] flex items-center justify-center bg-slate-900/65 backdrop-blur-md p-4 w-full h-full overflow-hidden select-none animate-in fade-in duration-200"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="c2s-modal-card bg-white rounded-[2.5rem] p-8 sm:p-10 shadow-2xl border border-slate-100 max-w-xs sm:max-w-sm w-full flex flex-col items-center justify-center text-center animate-in zoom-in-90 duration-300 relative"
        onClick={(e) => e.stopPropagation()}
      >
        {state === 'saving' && (
          <>
            <div className="my-4 w-20 h-20 sm:w-24 sm:h-24 rounded-full border-[6px] border-slate-100 border-t-blue-600 animate-spin" aria-hidden="true" />
            <div className="mt-4 space-y-2">
              <h3 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight">שומר בענן…</h3>
              <p className="text-xs sm:text-sm font-bold text-slate-500">ממתין לאישור מהשרת</p>
            </div>
          </>
        )}

        {state === 'confirmed' && (
          <>
            {/* Animated Checkmark Circle */}
            <div className="relative flex items-center justify-center my-4">
              <div className="absolute w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-emerald-400/20 c2s-checkmark-pulse pointer-events-none" />
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-gradient-to-tr from-emerald-600 via-emerald-500 to-teal-400 flex items-center justify-center shadow-xl shadow-emerald-500/30 c2s-checkmark-circle">
                <svg
                  className="w-10 h-10 sm:w-12 sm:h-12 text-white"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path className="c2s-checkmark-check" d="M4 12.5l5 5L20 6" />
                </svg>
              </div>
            </div>
            <div className="mt-4 space-y-2 c2s-success-text">
              <h3 className="text-2xl sm:text-3xl font-black text-slate-800 tracking-tight">{title}</h3>
              {summary && <p className="text-sm sm:text-base font-bold text-slate-500 tabular-nums">{summary}</p>}
              <p className="text-[11px] font-bold text-emerald-600">נשמר בענן ✓</p>
            </div>
          </>
        )}

        {state === 'unconfirmed' && (
          <>
            <div className="my-4 w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center">
              <CloudOff className="text-amber-600" size={36} />
            </div>
            <div className="mt-4 space-y-2">
              <h3 className="text-lg sm:text-xl font-black text-slate-800 tracking-tight">נשמר במכשיר</h3>
              <p className="text-xs sm:text-sm font-bold text-slate-500 leading-relaxed">
                {unconfirmedMessage || 'עדיין אין אישור מהענן. התנועה לא תאבד ותסונכרן אוטומטית כשיהיה חיבור.'}
              </p>
              {summary && <p className="text-xs font-bold text-slate-400 tabular-nums">{summary}</p>}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
