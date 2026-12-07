'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  X, 
  MessageCircle, 
  Copy, 
  Check, 
  Download, 
  Share2, 
  Image as ImageIcon, 
  FileText, 
  Calendar, 
  Briefcase, 
  Clock, 
  ExternalLink,
  Sparkles
} from 'lucide-react';

export interface ShiftItem {
  id: string;
  date: string;
  hours: number;
  rate: number;
  total: number;
  description: string;
  startTime?: string;
  endTime?: string;
  breakMinutes?: number;
}

export interface JobItem {
  name: string;
  totalHours: number;
  totalEarned: number;
  latestRate: number;
}

interface HourlyExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  shifts: ShiftItem[];
  jobs: JobItem[];
}

const HEBREW_MONTHS = [
  'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
  'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'
];

export default function HourlyExportModal({
  isOpen,
  onClose,
  shifts,
  jobs
}: HourlyExportModalProps) {
  const [activeTab, setActiveTab] = useState<'whatsapp' | 'image'>('whatsapp');
  const [selectedJob, setSelectedJob] = useState<string>('all');
  const [selectedPeriod, setSelectedPeriod] = useState<string>('current-month');
  const [isCopied, setIsCopied] = useState(false);
  const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(null);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Available distinct months in data
  const availableMonths = useMemo(() => {
    const monthSet = new Set<string>();
    shifts.forEach(s => {
      if (s.date && s.date.includes('-')) {
        const parts = s.date.split('-');
        if (parts.length >= 2) {
          monthSet.add(`${parts[0]}-${parts[1]}`);
        }
      }
    });
    // Ensure current month is always present
    const now = new Date();
    const currentKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    monthSet.add(currentKey);

    return Array.from(monthSet).sort().reverse();
  }, [shifts]);

  // Current month key
  const now = new Date();
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  
  // Previous month key
  const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonthKey = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, '0')}`;

  // Filtered shifts
  const filteredShifts = useMemo(() => {
    return shifts.filter(s => {
      // Filter by job
      if (selectedJob !== 'all' && s.description !== selectedJob) {
        return false;
      }
      // Filter by period
      if (selectedPeriod === 'all') return true;
      if (selectedPeriod === 'current-month') {
        return s.date && s.date.startsWith(currentMonthKey);
      }
      if (selectedPeriod === 'prev-month') {
        return s.date && s.date.startsWith(prevMonthKey);
      }
      return s.date && s.date.startsWith(selectedPeriod);
    }).sort((a, b) => a.date.localeCompare(b.date));
  }, [shifts, selectedJob, selectedPeriod, currentMonthKey, prevMonthKey]);

  // Aggregated totals
  const totalHours = useMemo(() => {
    return filteredShifts.reduce((sum, s) => sum + s.hours, 0);
  }, [filteredShifts]);

  const totalEarned = useMemo(() => {
    return filteredShifts.reduce((sum, s) => sum + s.total, 0);
  }, [filteredShifts]);

  // Period display label in Hebrew
  const periodLabel = useMemo(() => {
    if (selectedPeriod === 'all') return 'כל הזמנים';
    
    let key = selectedPeriod;
    if (selectedPeriod === 'current-month') key = currentMonthKey;
    if (selectedPeriod === 'prev-month') key = prevMonthKey;

    const [year, month] = key.split('-');
    const mIndex = parseInt(month, 10) - 1;
    const monthName = HEBREW_MONTHS[mIndex] || month;
    return `${monthName} ${year}`;
  }, [selectedPeriod, currentMonthKey, prevMonthKey]);

  // Formatted WhatsApp message
  const whatsappText = useMemo(() => {
    const lines: string[] = [];
    lines.push(`🗓️ *דוח שעות עבודה - Cal2Save*`);
    lines.push(`━━━━━━━━━━━━━━━━━━━━`);
    if (selectedJob !== 'all') {
      lines.push(`💼 *עבודה:* ${selectedJob}`);
    } else {
      lines.push(`💼 *עבודה:* כל העבודות`);
    }
    lines.push(`📅 *תקופה:* ${periodLabel}`);
    lines.push(`━━━━━━━━━━━━━━━━━━━━`);

    if (filteredShifts.length === 0) {
      lines.push(`אין משמרות שנרשמו לתקופה זו.`);
    } else {
      lines.push(`📋 *פירוט משמרות (${filteredShifts.length}):*`);
      filteredShifts.forEach(s => {
        const parts = s.date.split('-');
        const formattedDate = parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : s.date;
        const jobTag = selectedJob === 'all' && s.description ? ` (${s.description})` : '';
        const timeTag = s.startTime && s.endTime ? ` [${s.startTime}-${s.endTime}]` : '';
        lines.push(`• ${formattedDate}${timeTag}: ${s.hours} שע׳ × ₪${s.rate} = *₪${s.total.toLocaleString()}*${jobTag}`);
      });
    }

    lines.push(`━━━━━━━━━━━━━━━━━━━━`);
    lines.push(`⏱️ *סה״כ שעות:* *${totalHours}* שעות`);
    lines.push(`💰 *סה״כ לתשלום:* *₪${totalEarned.toLocaleString()}*`);
    lines.push(`━━━━━━━━━━━━━━━━━━━━`);
    lines.push(`_הופק באפליקציית Cal2Save_ ✨`);

    return lines.join('\n');
  }, [selectedJob, periodLabel, filteredShifts, totalHours, totalEarned]);

  // Handle WhatsApp direct open
  const handleOpenWhatsApp = () => {
    const encoded = encodeURIComponent(whatsappText);
    const whatsappUrl = `https://api.whatsapp.com/send?text=${encoded}`;
    window.open(whatsappUrl, '_blank');
  };

  // Handle copy text
  const handleCopyText = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(whatsappText);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = whatsappText;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2500);
    } catch (err) {
      console.error('Failed to copy text', err);
    }
  };

  // Handle native Web Share API
  const handleShareNative = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `דוח שעות עבודה - ${periodLabel}`,
          text: whatsappText
        });
      } catch {
        // User cancelled or share failed, fallback
      }
    } else {
      handleOpenWhatsApp();
    }
  };

  // Render High-DPI Canvas Image of the report
  const generateCanvasImage = () => {
    setIsGeneratingImage(true);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setIsGeneratingImage(false);
      return;
    }

    const width = 900;
    const padding = 40;
    const rowHeight = 44;
    const baseHeaderHeight = 240;
    const footerHeight = 210;
    const tableHeaderHeight = 50;
    const rowsCount = Math.max(filteredShifts.length, 1);
    const totalHeight = baseHeaderHeight + tableHeaderHeight + (rowsCount * rowHeight) + footerHeight;

    canvas.width = width;
    canvas.height = totalHeight;

    // Background
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, width, totalHeight);

    // Main Card background with rounded look
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(padding, padding, width - (padding * 2), totalHeight - (padding * 2), 24);
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Top Header Banner
    const cardX = padding;
    const cardY = padding;
    const cardW = width - (padding * 2);

    // Gradient banner
    const grad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + 120);
    grad.addColorStop(0, '#1e293b');
    grad.addColorStop(1, '#0f172a');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, 110, [24, 24, 0, 0]);
    ctx.fill();

    // App Title & Badge
    ctx.fillStyle = '#60a5fa';
    ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.direction = 'rtl';
    ctx.fillText('Cal2Save • ניהול פיננסי חכם', cardX + cardW - 30, cardY + 45);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 32px system-ui, -apple-system, sans-serif';
    ctx.fillText('דוח שעות עבודה לתשלום', cardX + cardW - 30, cardY + 85);

    // Date / Subtitle on left
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 16px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.direction = 'ltr';
    ctx.fillText(new Date().toLocaleDateString('he-IL'), cardX + 30, cardY + 50);

    // Meta details bar
    const metaY = cardY + 130;
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';

    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 16px system-ui, -apple-system, sans-serif';
    ctx.fillText('עבודה / מעסיק:', cardX + cardW - 30, metaY + 25);
    ctx.fillStyle = '#0f172a';
    ctx.font = '900 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(selectedJob === 'all' ? 'כל העבודות' : selectedJob, cardX + cardW - 145, metaY + 25);

    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 16px system-ui, -apple-system, sans-serif';
    ctx.fillText('תקופת הדוח:', cardX + cardW - 30, metaY + 60);
    ctx.fillStyle = '#2563eb';
    ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(periodLabel, cardX + cardW - 130, metaY + 60);

    // Table Header
    const tableY = cardY + 225;
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.roundRect(cardX + 20, tableY, cardW - 40, 44, 10);
    ctx.fill();

    ctx.fillStyle = '#475569';
    ctx.font = 'bold 16px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.direction = 'rtl';

    // Columns: תאריך (Right) | תיאור / עבודה | שעות | תעריף | סה״כ (Left)
    ctx.fillText('תאריך', cardX + cardW - 45, tableY + 28);
    ctx.fillText('תיאור / עבודה', cardX + cardW - 190, tableY + 28);
    ctx.fillText('שעות', cardX + cardW - 460, tableY + 28);
    ctx.fillText('תעריף שעתי', cardX + cardW - 570, tableY + 28);
    ctx.fillText('סה״כ', cardX + cardW - 710, tableY + 28);

    // Table Rows
    let currentY = tableY + 50;

    if (filteredShifts.length === 0) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'italic 18px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('לא נרשמו משמרות בתקופה שנבחרה', cardX + (cardW / 2), currentY + 30);
      currentY += rowHeight;
    } else {
      filteredShifts.forEach((s, idx) => {
        if (idx % 2 === 1) {
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(cardX + 20, currentY, cardW - 40, rowHeight);
        }

        ctx.strokeStyle = '#f1f5f9';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cardX + 20, currentY + rowHeight);
        ctx.lineTo(cardX + cardW - 20, currentY + rowHeight);
        ctx.stroke();

        const parts = s.date.split('-');
        const formattedDate = parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : s.date;

        ctx.textAlign = 'right';
        ctx.direction = 'rtl';

        // Date
        ctx.fillStyle = '#334155';
        ctx.font = '500 15px system-ui, -apple-system, sans-serif';
        ctx.fillText(formattedDate, cardX + cardW - 45, currentY + 27);

        // Desc
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 15px system-ui, -apple-system, sans-serif';
        const displayDesc = s.description.length > 28 ? s.description.slice(0, 26) + '...' : s.description;
        ctx.fillText(displayDesc, cardX + cardW - 190, currentY + 27);

        // Hours
        ctx.fillStyle = '#0f172a';
        ctx.font = '900 16px system-ui, -apple-system, sans-serif';
        ctx.fillText(String(s.hours), cardX + cardW - 450, currentY + 27);

        // Rate
        ctx.fillStyle = '#475569';
        ctx.font = '500 15px system-ui, -apple-system, sans-serif';
        ctx.fillText(`₪${s.rate}`, cardX + cardW - 560, currentY + 27);

        // Total
        ctx.fillStyle = '#16a34a';
        ctx.font = '900 16px system-ui, -apple-system, sans-serif';
        ctx.fillText(`₪${s.total.toLocaleString()}`, cardX + cardW - 710, currentY + 27);

        currentY += rowHeight;
      });
    }

    // Totals Banner Box
    const summaryY = currentY + 25;
    ctx.fillStyle = '#f0fdf4';
    ctx.beginPath();
    ctx.roundRect(cardX + 20, summaryY, cardW - 40, 95, 16);
    ctx.fill();
    ctx.strokeStyle = '#bbf7d0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Total hours badge
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.direction = 'rtl';
    ctx.fillText('סה״כ שעות עבודה:', cardX + cardW - 50, summaryY + 40);

    ctx.fillStyle = '#2563eb';
    ctx.font = '900 28px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${totalHours} שעות`, cardX + cardW - 50, summaryY + 75);

    // Total amount badge
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
    ctx.fillText('סה״כ לתשלום:', cardX + cardW - 460, summaryY + 40);

    ctx.fillStyle = '#15803d';
    ctx.font = '900 32px system-ui, -apple-system, sans-serif';
    ctx.fillText(`₪${totalEarned.toLocaleString()}`, cardX + cardW - 460, summaryY + 76);

    // Footer copyright
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('דוח זה הופק באופן אוטומטי ומאובטח באמצעות Cal2Save | cal2save.web.app', cardX + (cardW / 2), summaryY + 130);

    // Export to data URL
    const url = canvas.toDataURL('image/png');
    setGeneratedImageUrl(url);
    setIsGeneratingImage(false);
  };

  // Generate canvas when switching to 'image' tab or when filters change
  useEffect(() => {
    if (isOpen && activeTab === 'image') {
      generateCanvasImage();
    }
  }, [isOpen, activeTab, selectedJob, selectedPeriod, filteredShifts, totalHours, totalEarned]);

  // Handle image download
  const handleDownloadImage = () => {
    if (!generatedImageUrl) return;
    const a = document.createElement('a');
    a.href = generatedImageUrl;
    const safeJob = selectedJob === 'all' ? 'כל_העבודות' : selectedJob.replace(/\s+/g, '_');
    a.download = `דוח_שעות_${safeJob}_${periodLabel.replace(/\s+/g, '_')}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  // Handle share image (if supported by browser/device)
  const handleShareImage = async () => {
    if (!generatedImageUrl) return;
    try {
      const res = await fetch(generatedImageUrl);
      const blob = await res.blob();
      const file = new File([blob], `דוח_שעות_${periodLabel}.png`, { type: 'image/png' });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `דוח שעות עבודה - ${periodLabel}`,
          text: `מצורף דוח שעות עבודה לתקופת ${periodLabel}`
        });
      } else {
        // Fallback to download
        handleDownloadImage();
      }
    } catch {
      handleDownloadImage();
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-modal="true"
      className="c2s-modal-overlay fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
    >
      <div 
        className="c2s-modal-panel bg-white rounded-3xl w-full max-w-2xl overflow-hidden shadow-2xl border border-slate-200 flex flex-col max-h-[92dvh] my-auto animate-in fade-in zoom-in-95 duration-200"
        dir="rtl"
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-100 bg-slate-50 flex justify-between items-center shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center font-black shadow-sm">
              <Share2 size={20} />
            </div>
            <div>
              <h2 className="font-black text-slate-800 text-base sm:text-lg">ייצוא ושיתוף דוח שעות</h2>
              <p className="text-xs text-slate-500 font-medium">שליחה מיידית ב-WhatsApp או שמירה כתמונה ברורה</p>
            </div>
          </div>
          <button 
            type="button"
            onClick={onClose} 
            className="w-10 h-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
            aria-label="סגור"
          >
            <X size={20} />
          </button>
        </div>

        {/* Filters section */}
        <div className="p-4 bg-slate-50/70 border-b border-slate-200/80 space-y-3 shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Job Filter */}
            <div>
              <label className="text-xs font-bold text-slate-600 flex items-center gap-1.5 mb-1">
                <Briefcase size={14} className="text-blue-600" />
                סינון לפי עבודה:
              </label>
              <select
                value={selectedJob}
                onChange={e => setSelectedJob(e.target.value)}
                className="w-full min-h-[42px] bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none shadow-sm cursor-pointer"
              >
                <option value="all">כל העבודות ({jobs.length})</option>
                {jobs.map(j => (
                  <option key={j.name} value={j.name}>
                    {j.name} ({j.totalHours} שע׳)
                  </option>
                ))}
              </select>
            </div>

            {/* Period Filter */}
            <div>
              <label className="text-xs font-bold text-slate-600 flex items-center gap-1.5 mb-1">
                <Calendar size={14} className="text-blue-600" />
                תקופת הדוח:
              </label>
              <select
                value={selectedPeriod}
                onChange={e => setSelectedPeriod(e.target.value)}
                className="w-full min-h-[42px] bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none shadow-sm cursor-pointer"
              >
                <option value="current-month">החודש הנוכחי ({periodLabel})</option>
                <option value="prev-month">חודש שעבר</option>
                <option value="all">כל הזמנים (כל המשמרות)</option>
                {availableMonths
                  .filter(m => m !== currentMonthKey && m !== prevMonthKey)
                  .map(m => {
                    const [y, mon] = m.split('-');
                    const mName = HEBREW_MONTHS[parseInt(mon, 10) - 1] || mon;
                    return (
                      <option key={m} value={m}>
                        {mName} {y}
                      </option>
                    );
                  })}
              </select>
            </div>
          </div>

          {/* Quick summary stats pills */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
            <div className="flex items-center gap-2">
              <span className="bg-blue-50 text-blue-700 font-bold px-2.5 py-1 rounded-lg border border-blue-100 flex items-center gap-1 tabular-nums">
                <Clock size={12} />
                {totalHours} שעות
              </span>
              <span className="bg-emerald-50 text-emerald-700 font-black px-2.5 py-1 rounded-lg border border-emerald-100 tabular-nums">
                סה״כ: <span dir="ltr">₪{totalEarned.toLocaleString()}</span>
              </span>
            </div>
            <span className="text-slate-500 font-medium tabular-nums">
              {filteredShifts.length} משמרות נמצאו
            </span>
          </div>
        </div>

        {/* Tab switchers */}
        <div role="tablist" className="flex border-b border-slate-200 bg-white shrink-0">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'whatsapp'}
            onClick={() => setActiveTab('whatsapp')}
            className={`flex-1 min-h-[46px] py-3 px-4 font-black text-sm flex items-center justify-center gap-2 border-b-2 transition-all cursor-pointer ${
              activeTab === 'whatsapp'
                ? 'border-emerald-600 text-emerald-600 bg-emerald-50/40'
                : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50'
            }`}
          >
            <MessageCircle size={18} className={activeTab === 'whatsapp' ? 'text-emerald-600' : 'text-slate-400'} />
            דוח ל-WhatsApp
            <span className="text-[11px] bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded-full font-bold">מומלץ</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'image'}
            onClick={() => setActiveTab('image')}
            className={`flex-1 min-h-[46px] py-3 px-4 font-black text-sm flex items-center justify-center gap-2 border-b-2 transition-all cursor-pointer ${
              activeTab === 'image'
                ? 'border-blue-600 text-blue-600 bg-blue-50/40'
                : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50'
            }`}
          >
            <ImageIcon size={18} className={activeTab === 'image' ? 'text-blue-600' : 'text-slate-400'} />
            תמונה מעוצבת
          </button>
        </div>

        {/* Body content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4">
          {activeTab === 'whatsapp' ? (
            <div className="space-y-4">
              <div className="bg-emerald-950/5 border border-emerald-200/60 rounded-2xl p-4">
                <div className="flex items-center justify-between mb-2 pb-2 border-b border-emerald-200/50">
                  <div className="flex items-center gap-2 text-emerald-800 font-bold text-xs">
                    <MessageCircle size={15} className="text-emerald-600" />
                    תצוגה מקדימה של ההודעה ל-WhatsApp
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyText}
                    className="min-h-[32px] flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-emerald-700 bg-white px-2.5 py-1 rounded-lg border border-slate-200 shadow-xs active:scale-[0.98] c2s-btn-tap transition-all cursor-pointer"
                  >
                    {isCopied ? (
                      <>
                        <Check size={14} className="text-emerald-600" />
                        <span className="text-emerald-700">הועתק!</span>
                      </>
                    ) : (
                      <>
                        <Copy size={14} />
                        <span>העתק</span>
                      </>
                    )}
                  </button>
                </div>

                <div 
                  className="bg-white p-3.5 rounded-xl border border-slate-200/80 text-xs sm:text-sm font-mono whitespace-pre-wrap leading-relaxed text-slate-800 select-all max-h-56 overflow-y-auto shadow-inner"
                  dir="rtl"
                >
                  {whatsappText}
                </div>
              </div>

              {/* Action buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleOpenWhatsApp}
                  className="w-full min-h-[46px] bg-emerald-600 hover:bg-emerald-700 text-white font-black py-3 px-4 rounded-xl shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 text-sm sm:text-base active:scale-[0.98] c2s-btn-tap transition-all cursor-pointer"
                >
                  <MessageCircle size={20} />
                  פתח ושלח ב-WhatsApp
                </button>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleCopyText}
                    className="flex-1 min-h-[46px] bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold py-3 px-3 rounded-xl border border-slate-200 flex items-center justify-center gap-2 text-xs sm:text-sm active:scale-[0.98] c2s-btn-tap transition-all cursor-pointer"
                  >
                    {isCopied ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
                    {isCopied ? 'הועתק בהצלחה!' : 'העתק טקסט'}
                  </button>

                  <button
                    type="button"
                    onClick={handleShareNative}
                    className="min-h-[46px] bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold py-3 px-4 rounded-xl border border-slate-200 flex items-center justify-center gap-1.5 text-xs sm:text-sm active:scale-[0.98] c2s-btn-tap transition-all cursor-pointer"
                    title="שיתוף מהיר במכשיר"
                  >
                    <Share2 size={16} />
                    <span>שתף</span>
                  </button>
                </div>
              </div>

              <p className="text-[11px] text-slate-400 text-center font-medium">
                בלחיצה על "פתח ושלח ב-WhatsApp", תועבר ישירות לאפליקציית WhatsApp עם הדוח מוכן לשליחה לכל איש קשר או מעסיק.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Image Preview */}
              <div className="bg-slate-100 border border-slate-200 rounded-2xl p-3 flex flex-col items-center justify-center">
                {isGeneratingImage ? (
                  <div className="py-12 flex flex-col items-center gap-3 text-slate-500 font-bold text-sm">
                    <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
                    יוצר תמונה מעוצבת...
                  </div>
                ) : generatedImageUrl ? (
                  <div className="w-full flex flex-col items-center space-y-2">
                    <img 
                      src={generatedImageUrl} 
                      alt="דוח שעות מעוצב" 
                      className="w-full max-h-[380px] object-contain rounded-xl shadow-md border border-slate-200 bg-white"
                    />
                    <span className="text-[11px] text-slate-500 font-medium">
                      💡 ניתן ללחוץ לחיצה ארוכה על התמונה כדי לשמור אותה ישירות לגלריה בנייד
                    </span>
                  </div>
                ) : (
                  <div className="py-8 text-center text-slate-400 text-sm">
                    לא הצלחנו לייצר תמונה כרגע
                  </div>
                )}
              </div>

              {/* Action buttons for Image */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleDownloadImage}
                  disabled={!generatedImageUrl || isGeneratingImage}
                  className="w-full min-h-[46px] bg-blue-600 hover:bg-blue-700 text-white font-black py-3 px-4 rounded-xl shadow-lg shadow-blue-600/25 flex items-center justify-center gap-2 text-sm sm:text-base active:scale-[0.98] c2s-btn-tap transition-all disabled:opacity-50 cursor-pointer"
                >
                  <Download size={20} />
                  הורד תמונה (PNG)
                </button>

                <button
                  type="button"
                  onClick={handleShareImage}
                  disabled={!generatedImageUrl || isGeneratingImage}
                  className="w-full min-h-[46px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 px-4 rounded-xl shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2 text-sm sm:text-base active:scale-[0.98] c2s-btn-tap transition-all disabled:opacity-50 cursor-pointer"
                >
                  <Share2 size={18} />
                  שתף תמונה למעסיק
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3 bg-slate-50 border-t border-slate-100 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-5 py-2 rounded-xl text-slate-600 hover:bg-slate-200/80 font-bold text-xs sm:text-sm transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
          >
            סגור
          </button>
        </div>
      </div>
    </div>
  );
}
