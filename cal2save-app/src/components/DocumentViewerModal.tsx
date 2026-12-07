'use client';

import React from 'react';
import { X, Download, ExternalLink, FileText, Image as ImageIcon } from 'lucide-react';
import { downloadDataUrl } from '@/lib/fileUtils';

export interface DocumentViewerItem {
  id?: string;
  name: string;
  category?: string;
  fileType: 'pdf' | 'image';
  fileName: string;
  dataUrl: string;
  notes?: string;
  dates?: {
    departure?: string;
    arrival?: string;
    checkIn?: string;
    checkOut?: string;
  };
}

interface DocumentViewerModalProps {
  document: DocumentViewerItem | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function DocumentViewerModal({
  document,
  isOpen,
  onClose
}: DocumentViewerModalProps) {
  if (!isOpen || !document) return null;

  const isSafeMediaDataUrl = (url: string): boolean => {
    if (!url || typeof url !== 'string') return false;
    // Allow strictly raster images or PDF data URLs (blocks SVG/HTML/JS injection)
    return /^data:(?:application\/pdf|image\/(?:png|jpeg|jpg|webp|gif|heic|heif));base64,[A-Za-z0-9+/=\r\n]+$/i.test(url.trim());
  };

  const safeDataUrl = isSafeMediaDataUrl(document.dataUrl) ? document.dataUrl.trim() : '';
  const isPdf = document.fileType === 'pdf' || document.fileName.toLowerCase().endsWith('.pdf') || safeDataUrl.startsWith('data:application/pdf');

  const createBlobUrlFromDataUrl = (dataUrl: string): string | null => {
    try {
      const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/i);
      if (!match) return null;
      const mimeType = match[1];
      const byteString = atob(match[2].replace(/\s/g, ''));
      const bytes = new Uint8Array(byteString.length);
      for (let i = 0; i < byteString.length; i++) {
        bytes[i] = byteString.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: mimeType });
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  };

  const handleDownload = () => {
    if (!safeDataUrl) return;
    downloadDataUrl(safeDataUrl, document.fileName || `${document.name}.${isPdf ? 'pdf' : 'jpg'}`);
  };

  const handleOpenExternal = () => {
    if (!safeDataUrl) return;
    const blobUrl = createBlobUrlFromDataUrl(safeDataUrl);
    if (blobUrl) {
      window.open(blobUrl, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    }
  };

  return (
    <div
      className="c2s-modal-overlay fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-2 sm:p-4 animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      data-modal="true"
    >
      <div 
        className="c2s-modal-panel bg-slate-900 border border-slate-800 text-slate-100 rounded-3xl w-full max-w-4xl max-h-[94vh] flex flex-col overflow-hidden shadow-2xl"
        dir="rtl"
      >
        {/* Header */}
        <div className="p-3.5 sm:p-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/90 gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className={`p-2 rounded-xl shrink-0 ${isPdf ? 'bg-rose-500/20 text-rose-400' : 'bg-blue-500/20 text-blue-400'}`}>
              {isPdf ? <FileText size={20} /> : <ImageIcon size={20} />}
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-sm sm:text-base text-white truncate">
                {document.name}
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                {document.fileName}
                {document.category && ` • ${document.category}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={handleOpenExternal}
              className="min-h-[38px] p-2 sm:px-3 sm:py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer c2s-btn-tap active:scale-[0.98]"
              title="פתח בחלון מלא"
              aria-label="פתח בחלון מלא"
            >
              <ExternalLink size={14} />
              <span className="hidden sm:inline">חלון מלא</span>
            </button>
            <button
              onClick={handleDownload}
              className="min-h-[38px] p-2 sm:px-3 sm:py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer shadow-sm c2s-btn-tap active:scale-[0.98]"
              title="הורד קובץ"
              aria-label="הורד קובץ"
            >
              <Download size={14} />
              <span className="hidden sm:inline">הורדה</span>
            </button>
            <button
              onClick={onClose}
              className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
              title="סגור"
              aria-label="סגור"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Content Preview */}
        <div className="flex-1 overflow-auto bg-slate-950 flex flex-col items-center justify-center p-2 sm:p-4 min-h-[300px] relative">
          {!safeDataUrl ? (
            <div className="text-center text-rose-400 text-xs p-6">
              פורמט קובץ אינו נתמך או שאינו מאובטח לתצוגה מקדימה.
            </div>
          ) : isPdf ? (
            <div className="w-full h-full flex flex-col items-center justify-center">
              {/* Embedded PDF iframe */}
              <iframe
                src={safeDataUrl}
                title={document.name}
                sandbox="allow-scripts allow-same-origin"
                className="w-full h-[65vh] rounded-xl border border-slate-800 bg-white"
              />
              <div className="mt-2 text-center text-xs text-slate-400 flex items-center gap-2">
                <span>מסמך PDF מוצג.</span>
                <button 
                  onClick={handleOpenExternal} 
                  className="text-blue-400 hover:text-blue-300 underline font-bold"
                >
                  לפתיחה במסך מלא לחץ כאן
                </button>
              </div>
            </div>
          ) : (
            <div className="w-full h-full flex items-center justify-center overflow-auto max-h-[72vh]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={safeDataUrl}
                alt={document.name}
                className="max-w-full max-h-[70vh] object-contain rounded-xl shadow-lg border border-slate-800/80"
              />
            </div>
          )}
        </div>

        {/* Footer Notes if any */}
        {(document.notes || document.dates) && (
          <div className="p-3 sm:p-4 bg-slate-900/90 border-t border-slate-800 text-xs text-slate-300 space-y-1 shrink-0">
            {document.dates && (
              <div className="flex flex-wrap gap-3 text-[11px] font-medium text-blue-300 tabular-nums">
                {document.dates.departure && (
                  <span>🛫 המראה: <strong dir="ltr">{document.dates.departure}</strong></span>
                )}
                {document.dates.arrival && (
                  <span>🛬 נחיתה: <strong dir="ltr">{document.dates.arrival}</strong></span>
                )}
                {document.dates.checkIn && (
                  <span>🏨 צ&apos;ק-אין: <strong dir="ltr">{document.dates.checkIn}</strong></span>
                )}
                {document.dates.checkOut && (
                  <span>🚪 צ&apos;ק-אאוט: <strong dir="ltr">{document.dates.checkOut}</strong></span>
                )}
              </div>
            )}
            {document.notes && (
              <p className="text-slate-400 text-[11px] leading-relaxed">
                <strong>הערות:</strong> {document.notes}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
