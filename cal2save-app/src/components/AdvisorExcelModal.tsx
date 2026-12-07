'use client';

import React, { useState, useEffect } from 'react';
import {
  FileSpreadsheet,
  UserCheck,
  Building2,
  Download,
  Share2,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  X,
  Plus,
  Trash2,
  Sparkles,
  ExternalLink,
  MessageCircle,
  Settings2,
  RefreshCw
} from 'lucide-react';
import { useApp } from '@/context/TransactionContext';
import { useAuth } from '@/context/AuthContext';
import {
  AdvisorProfile,
  PRESET_ADVISOR_PROFILES,
  getAllAdvisorProfiles,
  findAdvisorByCode,
  getActiveAdvisorCode,
  setActiveAdvisorCode,
  saveCustomAdvisorProfile,
  deleteCustomAdvisorProfile,
  registerAdvisorTemplateFile,
  exportAdvisorExcel,
  buildAdvisorWhatsAppShareLink
} from '@/services/advisorExcelService';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export default function AdvisorExcelModal({ isOpen, onClose }: Props) {
  const { user } = useAuth();
  const { 
    transactions, 
    allTransactions, 
    sharedBudgets, 
    goals, 
    shifts, 
    customCategories, 
    currentMonth,
    totalIncome,
    totalExpenses,
    netSavings
  } = useApp();

  const [activeTab, setActiveTab] = useState<'export' | 'select' | 'upload'>('export');
  const [profiles, setProfiles] = useState<AdvisorProfile[]>([]);
  const [activeCode, setActiveCode] = useState<string>('DEFAULT');
  const [advisorInputCode, setAdvisorInputCode] = useState<string>('');
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  // Upload custom advisor state
  const [uploadName, setUploadName] = useState('');
  const [uploadCode, setUploadCode] = useState('');
  const [uploadEmail, setUploadEmail] = useState('');
  const [uploadPhone, setUploadPhone] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [isSavingCustom, setIsSavingCustom] = useState(false);

  // Refresh data on open
  useEffect(() => {
    if (isOpen) {
      const all = getAllAdvisorProfiles();
      setProfiles(all);
      const code = getActiveAdvisorCode();
      setActiveCode(code);
      setAdvisorInputCode(code === 'DEFAULT' ? '' : code);
      setFeedback(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const activeAdvisor = findAdvisorByCode(activeCode) || PRESET_ADVISOR_PROFILES[0];
  const clientDisplayName = user?.displayName || user?.username || 'לקוח Cal2Save';

  const curYear = currentMonth.getFullYear();
  const curMonthIdx = currentMonth.getMonth();
  const monthNamesHe = [
    'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
    'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'
  ];
  const monthName = monthNamesHe[curMonthIdx] || `${curMonthIdx + 1}`;

  // Handle switching / connecting advisor via code
  const handleApplyAdvisorCode = (codeToApply?: string) => {
    const target = (codeToApply || advisorInputCode).trim().toUpperCase();
    if (!target) {
      setActiveAdvisorCode('DEFAULT');
      setActiveCode('DEFAULT');
      setFeedback({ type: 'info', message: 'החיבור ליועץ הוסר. תבנית ברירת המחדל מופעלת.' });
      return;
    }

    const found = findAdvisorByCode(target);
    if (found) {
      setActiveAdvisorCode(found.advisorCode);
      setActiveCode(found.advisorCode);
      setProfiles(getAllAdvisorProfiles());
      setFeedback({
        type: 'success',
        message: `חובק בהצלחה ליועץ: ${found.name} (${found.advisorCode})! דוח האקסל יותאם לפורמט שלו.`
      });
    } else {
      setFeedback({
        type: 'error',
        message: `קוד היועץ "${target}" לא נמצא. בדוק את האיות או בחר מרשימת היועצים הזמינים.`
      });
    }
  };

  // Trigger Excel generation
  const handleExport = async () => {
    try {
      setIsExporting(true);
      setFeedback(null);

      const txsToExport = allTransactions && allTransactions.length > 0 ? allTransactions : transactions;

      const res = await exportAdvisorExcel(
        txsToExport,
        sharedBudgets,
        goals,
        shifts,
        currentMonth,
        customCategories,
        {
          advisorCode: activeAdvisor.advisorCode,
          clientName: clientDisplayName,
          clientEmail: user?.email
        }
      );

      setFeedback({
        type: 'success',
        message: `קובץ האקסל "${res.fileName}" הופק והורד בהצלחה לפי תבנית "${res.advisorName}"!`
      });
    } catch (err: any) {
      console.error('Advisor export error:', err);
      setFeedback({
        type: 'error',
        message: 'שגיאה ביצירת קובץ ה-Excel ליועץ: ' + (err?.message || 'אנא נסה שנית')
      });
    } finally {
      setIsExporting(false);
    }
  };

  // Upload custom advisor template
  const handleCustomTemplateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadName.trim() || !uploadCode.trim()) {
      setFeedback({ type: 'error', message: 'נא למלא שם יועץ וקוד יועץ ייחודי' });
      return;
    }

    try {
      setIsSavingCustom(true);
      setFeedback(null);

      if (uploadFile) {
        await registerAdvisorTemplateFile(uploadFile, uploadName, uploadCode, {
          email: uploadEmail,
          phone: uploadPhone,
          description: `תבנית אישית עבור ${uploadName} (.xlsx)`
        });
      } else {
        // Save structured custom profile without uploaded file
        saveCustomAdvisorProfile({
          id: 'custom_' + uploadCode.trim().toLowerCase(),
          advisorCode: uploadCode.trim().toUpperCase(),
          name: uploadName.trim(),
          firmName: uploadName.trim(),
          email: uploadEmail.trim() || undefined,
          phone: uploadPhone.trim() || undefined,
          description: `פרופיל יועץ מותאם אישית: ${uploadName}`,
          templateType: 'classic_budget',
          dataSheetName: 'פירוט תנועות',
          summarySheetName: 'ריכוז תקציב חודשי',
          isCustomUploaded: true
        });
      }

      const refreshed = getAllAdvisorProfiles();
      setProfiles(refreshed);
      setActiveAdvisorCode(uploadCode.trim().toUpperCase());
      setActiveCode(uploadCode.trim().toUpperCase());
      setActiveTab('export');

      setFeedback({
        type: 'success',
        message: `התבנית של "${uploadName}" (קוד: ${uploadCode.trim().toUpperCase()}) נשמרה והופעלה בהצלחה!`
      });

      // Reset form
      setUploadName('');
      setUploadCode('');
      setUploadEmail('');
      setUploadPhone('');
      setUploadFile(null);
    } catch (err: any) {
      setFeedback({ type: 'error', message: 'שגיאה בשמירת תבנית היועץ: ' + err.message });
    } finally {
      setIsSavingCustom(false);
    }
  };

  const handleWhatsAppShare = () => {
    if (!activeAdvisor.phone) {
      alert('ליועץ זה טרם הוגדר מספר טלפון. תוכל להעביר את קובץ האקסל שהורדת ישירות בוואטסאפ או במייל.');
      return;
    }
    const link = buildAdvisorWhatsAppShareLink(
      activeAdvisor.phone,
      clientDisplayName,
      monthName,
      curYear,
      totalIncome,
      totalExpenses,
      netSavings
    );
    window.open(link, '_blank');
  };

  return (
    <div
      className="c2s-modal-overlay fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-sm animate-in fade-in"
      role="dialog"
      aria-modal="true"
      data-modal="true"
      dir="rtl"
    >
      <div className="c2s-modal-panel bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-blue-50/70 via-indigo-50/40 to-slate-50/70 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-600 text-white rounded-2xl shadow-sm">
              <FileSpreadsheet size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-black text-slate-900">
                  חיבור ליועץ פיננסי ואקסל מותאם
                </h3>
                <span className="bg-blue-100 text-blue-800 text-[10px] font-black px-2 py-0.5 rounded-full">
                  Advisor Excel Suite
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                הפקת דוחות אקסל חודשיים בפורמט המדויק שהיועץ שלך רגיל לעבוד איתו
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-10 h-10 flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
            aria-label="סגור"
          >
            <X size={20} />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-100 bg-slate-50/50 px-4 pt-2 gap-2 text-xs font-bold" role="tablist">
          <button
            role="tab"
            aria-selected={activeTab === 'export'}
            onClick={() => setActiveTab('export')}
            className={`min-h-[38px] pb-2.5 px-3 transition-colors border-b-2 cursor-pointer flex items-center gap-1.5 c2s-btn-tap ${
              activeTab === 'export'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Download size={14} />
            <span>הורדת דוח חודשי</span>
          </button>

          <button
            role="tab"
            aria-selected={activeTab === 'select'}
            onClick={() => setActiveTab('select')}
            className={`min-h-[38px] pb-2.5 px-3 transition-colors border-b-2 cursor-pointer flex items-center gap-1.5 c2s-btn-tap ${
              activeTab === 'select'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Building2 size={14} />
            <span className="tabular-nums">יועצים ותבניות ({profiles.length})</span>
          </button>

          <button
            role="tab"
            aria-selected={activeTab === 'upload'}
            onClick={() => setActiveTab('upload')}
            className={`min-h-[38px] pb-2.5 px-3 transition-colors border-b-2 cursor-pointer flex items-center gap-1.5 c2s-btn-tap ${
              activeTab === 'upload'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <UploadCloud size={14} />
            <span>אזור יועץ / העלאת קובץ</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1 text-right text-slate-800">
          
          {/* Feedback Banner */}
          {feedback && (
            <div
              className={`p-3.5 rounded-2xl flex items-center justify-between gap-3 text-xs sm:text-sm font-bold shadow-xs animate-in fade-in ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : feedback.type === 'error'
                  ? 'bg-rose-50 text-rose-800 border border-rose-200'
                  : 'bg-blue-50 text-blue-800 border border-blue-200'
              }`}
            >
              <div className="flex items-center gap-2">
                {feedback.type === 'success' ? (
                  <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle size={18} className="shrink-0 text-rose-600" />
                )}
                <span>{feedback.message}</span>
              </div>
              <button
                onClick={() => setFeedback(null)}
                aria-label="סגור התראה"
                className="p-1 hover:bg-black/5 rounded-lg transition-colors"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {/* TAB 1: EXPORT VIEW */}
          {activeTab === 'export' && (
            <div className="space-y-4">
              
              {/* Active Advisor Card */}
              <div className="bg-gradient-to-br from-blue-50/90 via-indigo-50/40 to-slate-50 border border-blue-200/80 rounded-2xl p-4.5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-bold text-blue-600 uppercase tracking-wider block mb-0.5">
                      היועץ המחובר שלך:
                    </span>
                    <h4 className="text-base font-black text-slate-900 flex items-center gap-2">
                      <span>{activeAdvisor.name}</span>
                      {activeAdvisor.isCustomUploaded && (
                        <span className="bg-purple-100 text-purple-700 text-[10px] font-extrabold px-2 py-0.5 rounded-full">
                          תבנית מותאמת
                        </span>
                      )}
                    </h4>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      {activeAdvisor.description}
                    </p>
                  </div>
                  <div className="bg-white border border-blue-200 text-blue-700 px-3 py-1.5 rounded-xl font-mono font-black text-xs shrink-0 shadow-2xs">
                    קוד: <span dir="ltr">{activeAdvisor.advisorCode}</span>
                  </div>
                </div>

                {/* Quick Info Bar */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-blue-200/60 text-xs">
                  <div className="bg-white/80 p-2 rounded-xl">
                    <span className="text-slate-400 text-[10px] block">תקופת הדוח:</span>
                    <strong className="text-slate-800 tabular-nums">{monthName} {curYear}</strong>
                  </div>
                  <div className="bg-white/80 p-2 rounded-xl">
                    <span className="text-slate-400 text-[10px] block">תנועות חודשיות:</span>
                    <strong className="text-slate-800 tabular-nums">{transactions.length} עסקאות</strong>
                  </div>
                  <div className="bg-white/80 p-2 rounded-xl col-span-2 sm:col-span-1">
                    <span className="text-slate-400 text-[10px] block">סוג תבנית:</span>
                    <strong className="text-blue-700">
                      {activeAdvisor.templateType === 'master_openxml' ? 'Master V3 OpenXML' : 'פורמט יועץ מותאם'}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Enter Advisor Code Bar */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <UserCheck size={16} className="text-blue-600" />
                    <span>קיבלת קוד יועץ? הזן אותו כאן:</span>
                  </label>
                  <button
                    onClick={() => setActiveTab('select')}
                    className="text-[11px] text-blue-600 hover:text-blue-800 font-bold"
                  >
                    או בחר מרשימת היועצים ←
                  </button>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={advisorInputCode}
                    onChange={(e) => setAdvisorInputCode(e.target.value)}
                    placeholder="לדוגמה: PAAMONIM, MESILA, COACH או קוד פרטי"
                    dir="ltr"
                    className="flex-1 min-h-[42px] px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-mono font-bold focus:border-blue-500 outline-none uppercase placeholder:font-sans placeholder:font-normal text-left"
                  />
                  <button
                    onClick={() => handleApplyAdvisorCode()}
                    className="min-h-[42px] px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer shrink-0 c2s-btn-tap active:scale-[0.98]"
                  >
                    עדכן יועץ
                  </button>
                </div>
              </div>

              {/* Primary Action Buttons */}
              <div className="space-y-2 pt-2">
                <button
                  onClick={handleExport}
                  disabled={isExporting}
                  className="w-full min-h-[48px] flex items-center justify-center gap-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] c2s-btn-tap text-white font-black text-sm py-3.5 px-5 rounded-2xl shadow-md transition-all cursor-pointer disabled:opacity-50"
                >
                  {isExporting ? (
                    <RefreshCw size={18} className="animate-spin" />
                  ) : (
                    <FileSpreadsheet size={18} />
                  )}
                  <span>
                    {isExporting
                      ? 'מייצר דוח מותאם ליועץ...'
                      : `הורד קובץ Excel מותאם ליועץ (${monthName} ${curYear})`}
                  </span>
                </button>

                {activeAdvisor.phone && (
                  <button
                    onClick={handleWhatsAppShare}
                    className="w-full min-h-[42px] flex items-center justify-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs py-2.5 px-4 rounded-xl transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
                  >
                    <MessageCircle size={15} className="text-emerald-600" />
                    <span>שלח עדכון חודשי ישירות ליועץ בוואטסאפ</span>
                  </button>
                )}
              </div>

              {/* Explanatory note */}
              <p className="text-[11px] text-slate-400 text-center leading-relaxed">
                💡 הקובץ מופק ישירות בפורמט שהיועץ שלך ביקש, עם שמות הקטגוריות והגיליונות שלו. לאחר ההורדה ניתן לשלוח את הקובץ ליועץ במייל או בוואטסאפ.
              </p>
            </div>
          )}

          {/* TAB 2: SELECT PRESET ADVISOR */}
          {activeTab === 'select' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-500">
                בחר את המודל או הארגון שמלווה אותך. כל תבנית כוללת סדר קטגוריות, סיכום ומבנה ייעודי:
              </p>

              <div className="grid grid-cols-1 gap-2.5">
                {profiles.map(p => {
                  const isSelected = activeCode === p.advisorCode;
                  return (
                    <div
                      key={p.advisorCode}
                      onClick={() => handleApplyAdvisorCode(p.advisorCode)}
                      className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                        isSelected
                          ? 'bg-blue-50/80 border-blue-400 shadow-xs ring-2 ring-blue-500/20'
                          : 'bg-white hover:bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-black text-sm text-slate-900">{p.name}</h4>
                          <span className="font-mono text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md font-bold">
                            קוד: <span dir="ltr">{p.advisorCode}</span>
                          </span>
                          {p.isCustomUploaded && (
                            <span className="bg-purple-100 text-purple-700 text-[10px] font-bold px-2 py-0.5 rounded-full">
                              קובץ אישי
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 line-clamp-2">{p.description}</p>
                      </div>

                      <div className="shrink-0 flex items-center gap-2">
                        {isSelected ? (
                          <span className="flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-xl">
                            <CheckCircle2 size={13} />
                            <span>נבחר</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="min-h-[34px] text-xs font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-xl transition-colors c2s-btn-tap"
                          >
                            בחר
                          </button>
                        )}

                        {p.isCustomUploaded && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (confirm(`האם למחוק את תבנית היועץ "${p.name}"?`)) {
                                deleteCustomAdvisorProfile(p.advisorCode);
                                setProfiles(getAllAdvisorProfiles());
                              }
                            }}
                            className="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors c2s-btn-tap"
                            title="מחק תבנית"
                            aria-label="מחק תבנית"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: ADVISOR STUDIO / UPLOAD CUSTOM TEMPLATE */}
          {activeTab === 'upload' && (
            <div className="space-y-4">
              <div className="bg-purple-50/70 border border-purple-200 rounded-2xl p-4 text-xs text-purple-900 space-y-1.5">
                <h4 className="font-black text-sm flex items-center gap-2 text-purple-950">
                  <Sparkles size={16} className="text-purple-600" />
                  <span>איך מחברים אקסל של יועץ פיננסי למערכת?</span>
                </h4>
                <p className="leading-relaxed text-purple-900/90">
                  היועץ נותן לכם את קובץ האקסל שלו או את קוד הזיהוי שלו. כאן ניתן להעלות את קובץ האקסל (.xlsx) של היועץ, להגדיר לו קוד ייחודי, ומאותו רגע כל הלקוחות של אותו יועץ יקבלו את האקסל שלו בדיוק, מלא בנתונים שלהם!
                </p>
              </div>

              <form onSubmit={handleCustomTemplateSubmit} className="space-y-3 bg-white border border-slate-200 rounded-2xl p-4">
                <h4 className="font-black text-xs text-slate-800">הגדרת יועץ ותבנית אקסל חדשה:</h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">
                      שם היועץ / הארגון *
                    </label>
                    <input
                      type="text"
                      required
                      value={uploadName}
                      onChange={(e) => setUploadName(e.target.value)}
                      placeholder="לדוגמה: דוד כהן - ייעוץ משפחתי"
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:border-blue-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">
                      קוד יועץ (שהלקוחות יזינו) *
                    </label>
                    <input
                      type="text"
                      required
                      value={uploadCode}
                      onChange={(e) => setUploadCode(e.target.value.toUpperCase())}
                      placeholder="לדוגמה: DAVID2026 או COACH-VIP"
                      dir="ltr"
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold uppercase focus:bg-white focus:border-blue-500 outline-none text-left"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">
                      מייל היועץ (אופציונלי למשלוח)
                    </label>
                    <input
                      type="email"
                      value={uploadEmail}
                      onChange={(e) => setUploadEmail(e.target.value)}
                      placeholder="advisor@example.com"
                      dir="ltr"
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:border-blue-500 outline-none text-left"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">
                      טלפון / וואטסאפ לקבלת דוחות
                    </label>
                    <input
                      type="tel"
                      value={uploadPhone}
                      onChange={(e) => setUploadPhone(e.target.value)}
                      placeholder="050-1234567"
                      dir="ltr"
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:border-blue-500 outline-none text-left tabular-nums"
                    />
                  </div>
                </div>

                {/* File Upload Box */}
                <div className="pt-2">
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">
                    קובץ תבנית אקסל של היועץ (.xlsx) - אופציונלי:
                  </label>
                  <div className="border-2 border-dashed border-slate-200 hover:border-blue-400 rounded-2xl p-4 text-center bg-slate-50/50 hover:bg-blue-50/30 transition-all cursor-pointer relative">
                    <input
                      type="file"
                      accept=".xlsx,.xls"
                      onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                    <div className="flex flex-col items-center justify-center gap-1.5 pointer-events-none">
                      <FileSpreadsheet size={24} className="text-blue-500" />
                      {uploadFile ? (
                        <span className="font-bold text-xs text-blue-700 tabular-nums">
                          קובץ נבחר: {uploadFile.name} (<span dir="ltr">{(uploadFile.size / 1024).toFixed(1)} KB</span>)
                        </span>
                      ) : (
                        <>
                          <span className="font-bold text-xs text-slate-700">
                            לחץ לבחירת קובץ אקסל או גרור לכאן
                          </span>
                          <span className="text-[10px] text-slate-400">
                            אם לא יועלה קובץ, נייצר עבור היועץ תבנית תקציב חודשית מובנית אוטומטית
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="submit"
                    disabled={isSavingCustom}
                    className="min-h-[42px] px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-black text-xs rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50 c2s-btn-tap active:scale-[0.98]"
                  >
                    {isSavingCustom ? 'שומר תבנית...' : 'שמור והפעל תבנית יועץ'}
                  </button>
                </div>
              </form>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between shrink-0">
          <div className="text-[11px] text-slate-500">
            תבנית פעילה: <strong className="text-slate-700">{activeAdvisor.name}</strong>
          </div>
          <button
            onClick={onClose}
            className="min-h-[38px] px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
          >
            סגור
          </button>
        </div>

      </div>
    </div>
  );
}
