'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  FileSpreadsheet,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  X,
  FileCheck,
  Building2,
  Lock,
  Mail,
  Phone,
  Loader2,
  Sparkles
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  findAdvisorByCode,
  registerAdvisorTemplateFile,
  saveCustomAdvisorProfile,
  AdvisorProfile
} from '@/services/advisorExcelService';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  advisorCode: string;
  onTemplateSaved?: () => void;
}

export default function AdvisorConnectExcelModal({
  isOpen,
  onClose,
  advisorCode,
  onTemplateSaved
}: Props) {
  const { user, updateAdvisorProfile } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [advisorName, setAdvisorName] = useState('');
  const [advisorEmail, setAdvisorEmail] = useState('');
  const [advisorPhone, setAdvisorPhone] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [activeTemplateName, setActiveTemplateName] = useState<string>('תבנית ברירת המחדל (CalToSave V3 Master)');
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Initialize form from current advisor profile
  useEffect(() => {
    if (isOpen) {
      const code = advisorCode || user?.advisorCode || '';
      const existing = findAdvisorByCode(code);

      setAdvisorName(existing?.name || user?.advisorFirm || user?.displayName || 'יועץ פיננסי');
      setAdvisorEmail(existing?.email || user?.email || '');
      setAdvisorPhone(existing?.phone || user?.advisorPhone || '');

      if (existing?.templateFileName) {
        setActiveTemplateName(existing.templateFileName);
      } else {
        setActiveTemplateName('תבנית ברירת המחדל (CalToSave V3 Master)');
      }

      setSelectedFile(null);
      setFeedback(null);
    }
  }, [isOpen, advisorCode, user]);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (!file.name.toLowerCase().endsWith('.xlsx')) {
        setFeedback({
          type: 'error',
          message: 'סוג הקובץ אינו נתמך. נדרש קובץ Excel בפורמט .xlsx בלבד.'
        });
        setSelectedFile(null);
        return;
      }
      setSelectedFile(file);
      setFeedback(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!advisorName.trim()) {
      setFeedback({ type: 'error', message: 'נא למלא שם יועץ או ארגון.' });
      return;
    }

    try {
      setIsSaving(true);
      setFeedback(null);

      // If a new file is uploaded, validate & register it
      if (selectedFile) {
        const registered = await registerAdvisorTemplateFile(
          selectedFile,
          advisorName.trim(),
          advisorCode,
          {
            email: advisorEmail.trim() || undefined,
            phone: advisorPhone.trim() || undefined,
            description: `תבנית ייעוץ מותאמת אישית: ${selectedFile.name}`
          }
        );
        setActiveTemplateName(registered.templateFileName || selectedFile.name);
      } else {
        // Save advisor metadata updates without changing the template file
        saveCustomAdvisorProfile({
          id: 'custom_' + advisorCode.toLowerCase(),
          advisorCode: advisorCode.trim().toUpperCase(),
          name: advisorName.trim(),
          firmName: advisorName.trim(),
          email: advisorEmail.trim() || undefined,
          phone: advisorPhone.trim() || undefined,
          description: `פרופיל יועץ: ${advisorName.trim()}`,
          templateType: 'custom_sheetjs',
          templateFileName: activeTemplateName,
          isCustomUploaded: true
        });
      }

      // Update current user's profile with latest details
      await updateAdvisorProfile({
        isAdvisor: true,
        advisorFirm: advisorName.trim(),
        advisorCode: advisorCode,
        advisorPhone: advisorPhone.trim() || undefined
      });

      setFeedback({
        type: 'success',
        message: `תבנית האקסל עודכנה ונשמרה בהצלחה! מעתה דוחות הלקוחות יופקו לפי תבנית זו.`
      });

      setSelectedFile(null);
      if (onTemplateSaved) onTemplateSaved();
    } catch (err: any) {
      console.error('Failed to save advisor template:', err);
      setFeedback({
        type: 'error',
        message: err.message || 'בדיקת קובץ ה-Excel נכשלה. התבנית הקודמת נותרה פעילה ללא שינוי.'
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="c2s-modal-overlay fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-sm animate-in fade-in"
      role="dialog"
      aria-modal="true"
      data-modal="true"
      dir="rtl"
    >
      <div className="c2s-modal-panel bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-blue-50/80 via-indigo-50/60 to-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <FileSpreadsheet size={20} />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">חיבור אקסל יועץ</h3>
              <p className="text-xs text-slate-500">העלאת תבנית אקסל ייעודית עבור כלל לקוחותיך</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="סגור"
            className="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-600 rounded-xl hover:bg-white transition-colors c2s-btn-tap active:scale-[0.98]"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 flex-1 text-right text-xs">
          
          {/* Active Template Status Card */}
          <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-2xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <FileCheck size={18} className="text-emerald-700 shrink-0" />
              <div>
                <span className="text-[10px] text-emerald-800 font-bold block">תבנית פעילה כעת:</span>
                <p className="text-xs font-black text-emerald-950 truncate max-w-xs">{activeTemplateName}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[34px] text-[11px] font-black text-emerald-700 bg-white border border-emerald-200 hover:bg-emerald-100 px-3 py-1.5 rounded-xl transition-colors shrink-0 cursor-pointer shadow-2xs c2s-btn-tap active:scale-[0.98]"
            >
              החלף קובץ
            </button>
          </div>

          {/* Feedback Banner */}
          {feedback && (
            <div
              className={`p-3.5 rounded-2xl text-xs font-bold flex items-start gap-2.5 animate-in fade-in ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle size={16} className="text-rose-600 shrink-0 mt-0.5" />
              )}
              <p className="leading-relaxed">{feedback.message}</p>
            </div>
          )}

          {/* 1. Advisor Name / Firm */}
          <div className="space-y-1">
            <label className="text-slate-700 font-bold flex items-center gap-1.5">
              <Building2 size={13} className="text-blue-600" />
              <span>שם היועץ / הארגון *</span>
            </label>
            <input
              type="text"
              required
              value={advisorName}
              onChange={(e) => setAdvisorName(e.target.value)}
              placeholder="לדוגמה: איתיאל מחלב - ייעוץ כלכלי"
              className="w-full min-h-[42px] bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs text-slate-800 font-bold focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* 2. Advisor Code (Read-Only) */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-slate-700 font-bold flex items-center gap-1.5">
                <Lock size={13} className="text-slate-500" />
                <span>קוד היועץ (לקריאה בלבד) *</span>
              </label>
              <span className="text-[10px] text-slate-400">קוד אישי קבוע</span>
            </div>
            <input
              type="text"
              readOnly
              value={advisorCode}
              dir="ltr"
              className="w-full min-h-[42px] bg-slate-100 border border-slate-200 rounded-xl px-3 py-2.5 text-xs text-slate-600 font-mono font-black tracking-wider cursor-not-allowed select-all text-left"
            />
            <p className="text-[10px] text-slate-400">קוד זה קבוע עבורך ומשמש את לקוחותיך להצטרפות בלשונית ‘השתייכות ליועץ’.</p>
          </div>

          {/* 3. Advisor Email */}
          <div className="space-y-1">
            <label className="text-slate-700 font-bold flex items-center gap-1.5">
              <Mail size={13} className="text-blue-600" />
              <span>מייל היועץ (לקבלת עדכונים ודוחות)</span>
            </label>
            <input
              type="email"
              dir="ltr"
              value={advisorEmail}
              onChange={(e) => setAdvisorEmail(e.target.value)}
              placeholder="advisor@example.com"
              className="w-full min-h-[42px] bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs text-slate-800 text-left focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* 4. Advisor Phone */}
          <div className="space-y-1">
            <label className="text-slate-700 font-bold flex items-center gap-1.5">
              <Phone size={13} className="text-blue-600" />
              <span>טלפון / וואטסאפ היועץ</span>
            </label>
            <input
              type="tel"
              dir="ltr"
              value={advisorPhone}
              onChange={(e) => setAdvisorPhone(e.target.value)}
              placeholder="050-1234567"
              className="w-full min-h-[42px] bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs text-slate-800 text-left focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 tabular-nums"
            />
          </div>

          {/* 5. Excel Template Upload (.xlsx) */}
          <div className="space-y-1.5 pt-1">
            <label className="text-slate-700 font-bold flex items-center gap-1.5">
              <UploadCloud size={13} className="text-blue-600" />
              <span>העלאת קובץ Excel בפורמט .xlsx</span>
            </label>
            
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={handleFileChange}
              className="hidden"
            />

            <div
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-4 text-center cursor-pointer transition-all ${
                selectedFile
                  ? 'border-blue-500 bg-blue-50/50'
                  : 'border-slate-200 hover:border-blue-400 bg-slate-50/50 hover:bg-slate-50'
              }`}
            >
              <div className="flex flex-col items-center justify-center gap-1.5">
                <FileSpreadsheet size={26} className={selectedFile ? 'text-blue-600' : 'text-slate-400'} />
                {selectedFile ? (
                  <div>
                    <p className="font-black text-slate-900 text-xs">{selectedFile.name}</p>
                    <span className="text-[10px] text-blue-600 font-bold tabular-nums">קובץ חדש נבחר (<span dir="ltr">{(selectedFile.size / 1024).toFixed(0)} KB</span>)</span>
                  </div>
                ) : (
                  <div>
                    <p className="font-bold text-slate-700 text-xs">לחץ כאן לבחירת קובץ Excel (.xlsx)</p>
                    <span className="text-[10px] text-slate-400">תבנית זו תשמש להפקת דוחות נפרדים ומבודדים לכלל לקוחותיך</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2.5 text-xs font-bold text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
            >
              סגור
            </button>

            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[42px] px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-black rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-60 c2s-btn-tap active:scale-[0.98]"
            >
              {isSaving ? (
                <>
                  <Loader2 size={14} className="animate-spin text-white" />
                  <span>שומר ומאמת תבנית...</span>
                </>
              ) : (
                <>
                  <Sparkles size={14} />
                  <span>שמור תבנית</span>
                </>
              )}
            </button>
          </div>

        </form>

      </div>
    </div>
  );
}
