'use client';

import React, { useState, useMemo } from 'react';
import { Menu, Clock, Plus, Download, X, Briefcase, Share2, MessageCircle, Trash2, Moon, Coffee, Sparkles } from 'lucide-react';
import { useApp } from '@/context/TransactionContext';
import { useSidebar } from '@/context/SidebarContext';
import Logo from '@/components/Logo';
import UnifiedHeader from '@/components/UnifiedHeader';
import HourlyExportModal from '@/components/HourlyExportModal';
import { useSaveConfirmation } from '@/hooks/useSaveConfirmation';

export default function HourlyPage() {
  const { shifts, addShift, deleteShift } = useApp();
  const { confirmSave, saveOverlay } = useSaveConfirmation();
  const { toggle } = useSidebar();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [hours, setHours] = useState('8');
  const [rate, setRate] = useState('120');
  const [desc, setDesc] = useState('');

  // Mode: 'range' (Start to End time) or 'direct' (Direct hours input)
  const [entryMode, setEntryMode] = useState<'range' | 'direct'>('range');
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('16:30');
  const [breakMinutes, setBreakMinutes] = useState('0');

  const totalEarned = shifts.reduce((sum, s) => sum + s.total, 0);
  const totalHours = shifts.reduce((sum, s) => sum + s.hours, 0);

  // Calculate decimal hours from start time, end time, and break minutes
  const calculateShiftHours = (start: string, end: string, breakMinsVal: string | number) => {
    if (!start || !end) return '';
    const [sH, sM] = start.split(':').map(Number);
    const [eH, eM] = end.split(':').map(Number);
    if (isNaN(sH) || isNaN(sM) || isNaN(eH) || isNaN(eM)) return '';

    let startTotal = sH * 60 + sM;
    let endTotal = eH * 60 + eM;

    // Handle overnight shift crossing midnight (e.g. 22:00 to 06:00)
    if (endTotal < startTotal) {
      endTotal += 24 * 60;
    }

    const breakVal = typeof breakMinsVal === 'number' ? breakMinsVal : (parseInt(breakMinsVal, 10) || 0);
    let netMins = endTotal - startTotal - breakVal;
    if (netMins < 0) netMins = 0;

    const h = netMins / 60;
    return (Math.round(h * 100) / 100).toString();
  };

  // Group shifts by description to create "Jobs"
  const jobGroups = shifts.reduce((acc, shift) => {
    if (!acc[shift.description]) {
      acc[shift.description] = {
        name: shift.description,
        totalHours: 0,
        totalEarned: 0,
        latestRate: shift.rate,
      };
    }
    acc[shift.description].totalHours += shift.hours;
    acc[shift.description].totalEarned += shift.total;
    acc[shift.description].latestRate = shift.rate; // Will store the rate of the last processed shift
    return acc;
  }, {} as Record<string, { name: string, totalHours: number, totalEarned: number, latestRate: number }>);
  
  const jobs = Object.values(jobGroups);

  const openModalForJob = (jobName: string, jobRate: number) => {
    setDate(new Date().toISOString().split('T')[0]);
    setEntryMode('range');
    setStartTime('08:00');
    setEndTime('16:30');
    setBreakMinutes('0');
    setHours(calculateShiftHours('08:00', '16:30', 0));
    setDesc(jobName);
    setRate(jobRate.toString());
    setIsModalOpen(true);
  };

  const handleStartTimeChange = (val: string) => {
    setStartTime(val);
    const calculated = calculateShiftHours(val, endTime, breakMinutes);
    setHours(calculated);
  };

  const handleEndTimeChange = (val: string) => {
    setEndTime(val);
    const calculated = calculateShiftHours(startTime, val, breakMinutes);
    setHours(calculated);
  };

  const handleBreakMinutesChange = (val: string) => {
    setBreakMinutes(val);
    const calculated = calculateShiftHours(startTime, endTime, val);
    setHours(calculated);
  };

  const isOvernight = useMemo(() => {
    if (!startTime || !endTime) return false;
    const [sH, sM] = startTime.split(':').map(Number);
    const [eH, eM] = endTime.split(':').map(Number);
    return (eH * 60 + eM) < (sH * 60 + sM);
  }, [startTime, endTime]);

  const humanDuration = useMemo(() => {
    const numHours = parseFloat(hours);
    if (!numHours || isNaN(numHours)) return null;
    const h = Math.floor(numHours);
    const m = Math.round((numHours - h) * 60);
    if (m === 0) return `${h} שעות עבודה`;
    if (h === 0) return `${m} דקות עבודה`;
    return `${h} שעות ו-${m} דקות`;
  }, [hours]);

  const estimatedPay = useMemo(() => {
    const numHours = parseFloat(hours) || 0;
    const numRate = parseFloat(rate) || 0;
    return Math.round(numHours * numRate * 100) / 100;
  }, [hours, rate]);

  const handleSave = () => {
    const numHours = parseFloat(hours);
    const numRate = parseFloat(rate);
    if (!numHours || numHours <= 0 || !numRate || !desc) return;
    
    addShift({
      date,
      hours: numHours,
      rate: numRate,
      description: desc,
      ...(entryMode === 'range' && startTime && endTime ? {
        startTime,
        endTime,
        breakMinutes: parseInt(breakMinutes, 10) || 0
      } : {})
    });
    confirmSave({ title: 'המשמרת נשמרה!', summary: `${numHours} שעות • ₪${(Math.round(numHours * numRate * 100) / 100).toLocaleString('he-IL')}` });
    setHours('');
    setDesc('');
    setIsModalOpen(false);
  };

  const handleExport = () => {
    setIsExportModalOpen(true);
  };

  return (
    <div className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-6 pb-24 md:pb-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <UnifiedHeader
        title="עבודה שעתית ומשמרות"
        subtitle="רישום שעות, תעריפים וחישוב שכר מדויק"
        icon={<Clock className="text-blue-600 shrink-0" size={20} />}
        onAdd={() => openModalForJob('', 120)}
        addLabel="עבודה חדשה"
        addTitle="הוספת עבודה שעתית או משמרת חדשה"
        controls={
          <button 
            onClick={() => setIsExportModalOpen(true)}
            className="c2s-btn-tap active:scale-[0.98] flex items-center justify-center gap-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 px-3 py-2 sm:px-3.5 sm:py-2 rounded-xl font-bold text-xs sm:text-sm transition-all shadow-xs cursor-pointer min-h-[40px]"
            title="ייצוא ושיתוף דוח"
            aria-label="ייצוא ושיתוף דוח לוואטסאפ"
          >
            <MessageCircle size={15} className="text-emerald-600 shrink-0" />
            <span>דוח WhatsApp</span>
          </button>
        }
      />

      <div className="grid grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 p-5 sm:p-6 rounded-3xl shadow-sm text-center">
          <p className="text-xs sm:text-sm text-slate-500 font-bold mb-1">סה״כ שעות</p>
          <p className="text-2xl sm:text-3xl font-black text-slate-800 tabular-nums" dir="ltr">{totalHours}</p>
        </div>
        <div className="bg-white border border-slate-200 p-5 sm:p-6 rounded-3xl shadow-sm text-center">
          <p className="text-xs sm:text-sm text-slate-500 font-bold mb-1">צפי הכנסה</p>
          <p className="text-2xl sm:text-3xl font-black text-emerald-600 tabular-nums" dir="ltr">₪{totalEarned.toLocaleString()}</p>
        </div>
      </div>

      <div>
        <h2 className="text-lg font-black text-slate-800 mb-4 flex items-center gap-2">
          <Briefcase size={20} className="text-blue-600 shrink-0" />
          העבודות שלי
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          {jobs.map(job => (
            <div key={job.name} className="bg-white border border-slate-200 p-5 rounded-2xl shadow-sm flex flex-col justify-between hover:border-blue-200 hover:shadow-md transition-all">
              <div className="mb-4">
                <h3 className="font-bold text-lg text-slate-800 mb-1 truncate" title={job.name}>{job.name}</h3>
                <p className="text-sm text-slate-500 font-medium tabular-nums">
                  <span dir="ltr">{job.totalHours}</span> שעות מצטברות • <span dir="ltr" className="font-bold text-slate-700">₪{job.totalEarned.toLocaleString()}</span>
                </p>
              </div>
              <button 
                onClick={() => openModalForJob(job.name, job.latestRate)}
                className="c2s-btn-tap active:scale-[0.98] w-full py-2.5 bg-blue-50 text-blue-600 rounded-xl font-bold hover:bg-blue-100 transition-all flex items-center justify-center gap-2 min-h-[44px] cursor-pointer"
              >
                <Plus size={18} /> הוסף שעות
              </button>
            </div>
          ))}
          <button 
            onClick={() => openModalForJob('', 120)}
            className="c2s-btn-tap active:scale-[0.98] border-2 border-dashed border-slate-200 rounded-2xl p-5 flex flex-col items-center justify-center text-slate-400 hover:text-blue-600 hover:border-blue-300 hover:bg-blue-50/60 transition-all min-h-[140px] cursor-pointer"
          >
            <div className="bg-white p-3 rounded-full mb-3 shadow-sm border border-slate-100">
              <Plus size={24} />
            </div>
            <span className="font-bold text-slate-600">עבודה חדשה</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-3xl shadow-sm overflow-hidden">
        <div className="p-3.5 sm:p-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center gap-2">
          <h3 className="font-bold text-slate-800 text-sm sm:text-base">היסטוריית שעות</h3>
          <button 
            onClick={handleExport} 
            className="c2s-btn-tap active:scale-[0.98] text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 px-3 py-2 rounded-xl flex items-center text-xs sm:text-sm font-black transition-all min-h-[40px] cursor-pointer"
          >
            <Share2 size={15} className="ml-1.5 text-emerald-600 shrink-0" /> הפקת דוח ל-WhatsApp
          </button>
        </div>
        <div className="p-0 overflow-x-hidden sm:overflow-x-auto">
          <table className="w-full text-right table-fixed">
            <thead className="bg-slate-50 border-b border-slate-100 text-[11px] sm:text-xs font-bold text-slate-500">
              <tr>
                <th className="py-2.5 px-2 sm:px-4 w-[18%] whitespace-nowrap">תאריך</th>
                <th className="py-2.5 px-2 sm:px-4 w-[28%] whitespace-nowrap">תיאור</th>
                <th className="py-2.5 px-1 sm:px-2 w-[14%] text-center whitespace-nowrap">שעות</th>
                <th className="py-2.5 px-1 sm:px-2 w-[14%] text-center whitespace-nowrap">תעריף</th>
                <th className="py-2.5 px-2 sm:px-3 w-[16%] text-left sm:text-right whitespace-nowrap">סה״כ</th>
                <th className="py-2.5 px-1 sm:px-2 w-[10%] text-center whitespace-nowrap">פעולות</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
              {shifts.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-8 sm:p-10 text-center">
                    <div className="flex flex-col items-center justify-center gap-2.5 text-slate-500">
                      <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center">
                        <Clock size={22} />
                      </div>
                      <p className="font-bold text-slate-700 text-sm">אין שעות רשומות כרגע</p>
                      <p className="text-xs text-slate-400">התחל על ידי הוספת עבודה או משמרת חדשה למעלה</p>
                      <button
                        type="button"
                        onClick={() => openModalForJob('', 120)}
                        className="c2s-btn-tap active:scale-[0.98] mt-1 inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all min-h-[40px] cursor-pointer"
                      >
                        <Plus size={15} />
                        <span>הוסף משמרת ראשונה</span>
                      </button>
                    </div>
                  </td>
                </tr>
              )}
              {shifts.slice().reverse().map(s => {
                const dateParts = s.date?.split('-') || [];
                const compactDate = dateParts.length === 3 ? `${dateParts[2]}/${dateParts[1]}` : s.date;
                return (
                  <tr key={s.id} className="hover:bg-slate-50/80 transition-colors group">
                    <td className="py-2.5 px-2 sm:px-4 font-medium text-slate-600 whitespace-nowrap text-xs tabular-nums" dir="ltr">
                      <span className="sm:hidden font-semibold">{compactDate}</span>
                      <span className="hidden sm:inline">{s.date}</span>
                    </td>
                    <td className="py-2.5 px-2 sm:px-4 font-bold text-slate-800 whitespace-nowrap truncate" title={s.description}>
                      <span className="block truncate">{s.description}</span>
                      {s.startTime && s.endTime && (
                        <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] text-blue-600 font-medium tabular-nums mt-0.5" dir="ltr">
                          <Clock size={10} className="shrink-0 text-blue-500" />
                          <span>{s.startTime} - {s.endTime}</span>
                          {s.breakMinutes && s.breakMinutes > 0 ? (
                            <span className="text-slate-400">(-{s.breakMinutes}דק׳)</span>
                          ) : null}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-1 sm:px-2 font-bold text-slate-800 text-center whitespace-nowrap tabular-nums" dir="ltr">
                      {s.hours}
                    </td>
                    <td className="py-2.5 px-1 sm:px-2 text-slate-600 text-center whitespace-nowrap text-xs sm:text-sm tabular-nums" dir="ltr">
                      ₪{s.rate}
                    </td>
                    <td className="py-2.5 px-2 sm:px-3 font-black text-emerald-600 text-left sm:text-right whitespace-nowrap text-xs sm:text-sm tabular-nums" dir="ltr">
                      ₪{s.total.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-1 sm:px-2 text-center whitespace-nowrap">
                      <button
                        onClick={() => {
                          if (window.confirm(`האם למחוק משמרת זו (${s.description} - ₪${s.total.toLocaleString()})?`)) {
                            deleteShift(s.id);
                            confirmSave({ title: 'המשמרת נמחקה', summary: s.description });
                          }
                        }}
                        className="c2s-btn-tap active:scale-[0.98] p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all inline-flex items-center justify-center min-w-[38px] min-h-[38px] cursor-pointer"
                        title="מחק משמרת"
                        aria-label="מחק משמרת"
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Shift Modal */}
      {isModalOpen && (
        <div
          className="c2s-modal-overlay fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-3.5 sm:p-4 overflow-y-auto animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          data-modal="true"
        >
          <div className="c2s-modal-card bg-white rounded-3xl w-full max-w-md overflow-y-auto max-h-[92dvh] my-auto shrink-0 shadow-2xl border border-slate-200">
            {/* Modal Header */}
            <div className="flex justify-between items-center p-4 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                  <Clock size={18} />
                </div>
                <div>
                  <h2 className="font-bold text-slate-800 text-base">הוספת שעות ומשמרת</h2>
                  <p className="text-[11px] text-slate-500 font-medium">חישוב שכר אוטומטי לפי שעות או טווח זמנים</p>
                </div>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="c2s-btn-tap active:scale-[0.98] w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-700 hover:bg-slate-200/60 transition-all cursor-pointer"
                aria-label="סגור"
              >
                <X size={20}/>
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Job / Category */}
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">שם העבודה (קטגוריה)</label>
                <input 
                  type="text" 
                  value={desc} 
                  onChange={e => setDesc(e.target.value)} 
                  placeholder="לדוגמה: שיעורים פרטיים, משמרת בוקר, ייעוץ" 
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none transition-shadow min-h-[46px]" 
                />
              </div>

              {/* Date & Hourly Rate */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1">תאריך</label>
                  <input 
                    type="date" 
                    value={date} 
                    onChange={e => setDate(e.target.value)} 
                    dir="ltr" 
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 font-medium tabular-nums focus:ring-2 focus:ring-blue-500 outline-none transition-shadow min-h-[46px]" 
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1">תעריף שעתי (₪)</label>
                  <div className="relative">
                    <input 
                      type="number" 
                      value={rate} 
                      onChange={e => setRate(e.target.value)} 
                      dir="ltr" 
                      placeholder="120"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 pl-8 font-bold tabular-nums focus:ring-2 focus:ring-blue-500 outline-none transition-shadow min-h-[46px]" 
                    />
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm pointer-events-none">₪</span>
                  </div>
                </div>
              </div>

              {/* Entry Mode Selector */}
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1.5">אופן הזנת השעות</label>
                <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-2xl border border-slate-200/80">
                  <button
                    type="button"
                    onClick={() => {
                      setEntryMode('range');
                      if (startTime && endTime) {
                        setHours(calculateShiftHours(startTime, endTime, breakMinutes));
                      }
                    }}
                    className={`c2s-btn-tap active:scale-[0.98] min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                      entryMode === 'range' 
                        ? 'bg-blue-600 text-white shadow-xs' 
                        : 'text-slate-600 hover:text-slate-800 hover:bg-slate-200/50'
                    }`}
                  >
                    <Clock size={15} />
                    <span>משעה עד שעה</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntryMode('direct')}
                    className={`c2s-btn-tap active:scale-[0.98] min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                      entryMode === 'direct' 
                        ? 'bg-blue-600 text-white shadow-xs' 
                        : 'text-slate-600 hover:text-slate-800 hover:bg-slate-200/50'
                    }`}
                  >
                    <span>הזנת שעות ישירה</span>
                  </button>
                </div>
              </div>

              {/* Mode 1: Range Input (From Hour X to Hour Y) */}
              {entryMode === 'range' && (
                <div className="space-y-3.5 bg-blue-50/50 border border-blue-100 rounded-2xl p-3.5 animate-in fade-in duration-200">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">משעה (כניסה)</label>
                      <input 
                        type="time" 
                        value={startTime} 
                        onChange={e => handleStartTimeChange(e.target.value)} 
                        dir="ltr" 
                        className="w-full bg-white border border-blue-200 rounded-xl p-2.5 font-black text-slate-800 text-center tabular-nums focus:ring-2 focus:ring-blue-500 outline-none transition-shadow min-h-[46px]" 
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">עד שעה (יציאה)</label>
                      <input 
                        type="time" 
                        value={endTime} 
                        onChange={e => handleEndTimeChange(e.target.value)} 
                        dir="ltr" 
                        className="w-full bg-white border border-blue-200 rounded-xl p-2.5 font-black text-slate-800 text-center tabular-nums focus:ring-2 focus:ring-blue-500 outline-none transition-shadow min-h-[46px]" 
                      />
                    </div>
                  </div>

                  {/* Overnight Shift Badge */}
                  {isOvernight && (
                    <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-200 text-amber-800 px-3 py-1.5 rounded-xl text-[11px] font-bold">
                      <Moon size={14} className="text-amber-600 shrink-0" />
                      <span>משמרת לילה חוצה חצות (מסתיים למחרת בבוקר)</span>
                    </div>
                  )}

                  {/* Break Minutes Deduction */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                        <Coffee size={13} className="text-slate-500" />
                        <span>קיזוז הפסקה (דקות)</span>
                      </label>
                      <span className="text-[11px] font-bold text-blue-600 tabular-nums" dir="ltr">
                        {breakMinutes || 0} דקות
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[
                        { label: 'ללא', val: '0' },
                        { label: '30 דק׳', val: '30' },
                        { label: '45 דק׳', val: '45' },
                        { label: '60 דק׳', val: '60' },
                      ].map(preset => (
                        <button
                          key={preset.val}
                          type="button"
                          onClick={() => handleBreakMinutesChange(preset.val)}
                          className={`c2s-btn-tap active:scale-[0.98] py-1.5 px-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                            breakMinutes === preset.val 
                              ? 'bg-blue-600 text-white border-blue-600 shadow-2xs' 
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Live Calculation Badge */}
                  <div className="bg-white border border-blue-200/90 rounded-2xl p-3 flex items-center justify-between shadow-2xs">
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 block uppercase tracking-wider">חישוב שעות נטו</span>
                      <span className="text-lg font-black text-blue-600 tabular-nums">
                        {hours || '0'} שעות
                      </span>
                      {humanDuration && (
                        <span className="block text-[11px] text-slate-500 font-medium">
                          ({humanDuration})
                        </span>
                      )}
                    </div>
                    <div className="text-left">
                      <span className="text-[10px] font-bold text-slate-400 block uppercase tracking-wider">שכר למשמרת</span>
                      <span className="text-lg font-black text-emerald-600 tabular-nums" dir="ltr">
                        ₪{estimatedPay.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Mode 2: Direct Hours Input */}
              {entryMode === 'direct' && (
                <div className="space-y-3 animate-in fade-in duration-200">
                  <div>
                    <label className="text-xs font-bold text-slate-600 block mb-1">כמות שעות עבודה</label>
                    <input 
                      type="number" 
                      step="0.25" 
                      value={hours} 
                      onChange={e => setHours(e.target.value)} 
                      placeholder="0.0" 
                      dir="ltr" 
                      className="w-full bg-white border border-blue-200 rounded-xl p-3 text-xl font-black text-blue-600 tabular-nums focus:ring-2 focus:ring-blue-500 outline-none transition-shadow min-h-[48px]" 
                    />
                  </div>

                  {/* Live Earnings Preview */}
                  {parseFloat(hours) > 0 && (
                    <div className="bg-emerald-50 border border-emerald-200/80 rounded-2xl p-3 flex items-center justify-between text-xs font-bold text-emerald-800">
                      <span>צפי הכנסה למשמרת זו:</span>
                      <span className="text-base font-black text-emerald-700 tabular-nums" dir="ltr">
                        ₪{estimatedPay.toLocaleString()}
                      </span>
                    </div>
                  )}
                </div>
              )}
              
              {/* Submit Button */}
              <button 
                onClick={handleSave} 
                disabled={!desc || !hours || parseFloat(hours) <= 0 || !rate}
                className="c2s-btn-tap active:scale-[0.98] w-full bg-blue-600 text-white rounded-xl py-3.5 font-bold hover:bg-blue-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed mt-2 min-h-[48px] cursor-pointer shadow-sm flex items-center justify-center gap-2"
              >
                <span>שמור שעות</span>
                {parseFloat(hours) > 0 && (
                  <span className="text-blue-100 text-xs font-medium tabular-nums" dir="ltr">
                    ({hours} שע׳ • ₪{estimatedPay.toLocaleString()})
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hourly Export & WhatsApp / Image Report Modal */}
      {isExportModalOpen && (
        <HourlyExportModal
          isOpen={isExportModalOpen}
          onClose={() => setIsExportModalOpen(false)}
          shifts={shifts}
          jobs={jobs}
        />
      )}
      {saveOverlay}
    </div>
  );
}
