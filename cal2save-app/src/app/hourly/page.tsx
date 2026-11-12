'use client';

import React, { useState } from 'react';
import { Menu, Clock, Plus, Download, X, Briefcase, Share2, MessageCircle, Trash2 } from 'lucide-react';
import { useApp } from '@/context/TransactionContext';
import { useSidebar } from '@/context/SidebarContext';
import Logo from '@/components/Logo';
import UnifiedHeader from '@/components/UnifiedHeader';
import HourlyExportModal from '@/components/HourlyExportModal';

export default function HourlyPage() {
  const { shifts, addShift, deleteShift } = useApp();
  const { toggle } = useSidebar();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [hours, setHours] = useState('');
  const [rate, setRate] = useState('120');
  const [desc, setDesc] = useState('');

  const totalEarned = shifts.reduce((sum, s) => sum + s.total, 0);
  const totalHours = shifts.reduce((sum, s) => sum + s.hours, 0);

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
    setHours('');
    setDesc(jobName);
    setRate(jobRate.toString());
    setIsModalOpen(true);
  };

  const handleSave = () => {
    if (!hours || !rate || !desc) return;
    addShift({
      date,
      hours: parseFloat(hours),
      rate: parseFloat(rate),
      description: desc
    });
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
                      {s.description}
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
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-3.5 sm:p-4 overflow-y-auto animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          data-modal="true"
        >
          <div className="bg-white rounded-3xl w-full max-w-sm overflow-y-auto max-h-[92dvh] my-auto shrink-0 shadow-2xl border border-slate-200">
            <div className="flex justify-between items-center p-4 border-b border-slate-100 bg-slate-50">
              <h2 className="font-bold text-slate-800">הוספת שעות</h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="c2s-btn-tap active:scale-[0.98] w-11 h-11 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-700 hover:bg-slate-200/60 transition-all cursor-pointer"
                aria-label="סגור"
              >
                <X size={20}/>
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">שם העבודה (קטגוריה)</label>
                <input type="text" value={desc} onChange={e=>setDesc(e.target.value)} placeholder="לדוגמה: שיעורים פרטיים" className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none transition-shadow min-h-[46px]" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1">תאריך</label>
                  <input type="date" value={date} onChange={e=>setDate(e.target.value)} dir="ltr" className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 font-medium tabular-nums focus:ring-2 focus:ring-blue-500 outline-none transition-shadow min-h-[46px]" />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1">תעריף שעתי (₪)</label>
                  <input type="number" value={rate} onChange={e=>setRate(e.target.value)} dir="ltr" className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 font-bold tabular-nums focus:ring-2 focus:ring-blue-500 outline-none transition-shadow min-h-[46px]" />
                </div>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">כמות שעות</label>
                <input type="number" step="0.5" value={hours} onChange={e=>setHours(e.target.value)} placeholder="0.0" dir="ltr" className="w-full bg-white border border-blue-200 rounded-xl p-3 text-xl font-black text-blue-600 tabular-nums focus:ring-2 focus:ring-blue-500 outline-none transition-shadow min-h-[48px]" />
              </div>
              
              <button 
                onClick={handleSave} 
                disabled={!desc || !hours || !rate}
                className="c2s-btn-tap active:scale-[0.98] w-full bg-blue-600 text-white rounded-xl py-3.5 font-bold hover:bg-blue-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed mt-2 min-h-[48px] cursor-pointer shadow-sm"
              >
                שמור שעות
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
    </div>
  );
}
