'use client';

import React, { useState, useEffect, useRef } from 'react';
import UnifiedHeader from '@/components/UnifiedHeader';
import { 
  Building, 
  Upload, 
  Sparkles, 
  CheckCircle2, 
  RotateCw, 
  AlertCircle, 
  Percent, 
  Calendar, 
  Coins, 
  ShieldCheck,
  Layers,
  Plus,
  X,
  FileText,
  Eye
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { useApp } from '@/context/TransactionContext';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase';
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { analyzeFinancialDocumentSecure } from '@/lib/aiDocumentClient';
import { useSaveConfirmation } from '@/hooks/useSaveConfirmation';

export interface MortgageTrack {
  name: string;
  balance?: number;
  monthlyPayment?: number;
  interestRate?: string;
  endDate?: string;
}

export interface LoanData {
  loanTitle: string;
  lender: string;
  totalRemainingBalance: number;
  monthlyPayment: number;
  yearsLeft: number;
  paymentsLeft: number;
  weightedInterestRate: string;
  nextPaymentDate: string;
  paymentDay: string;
  loanOriginalAmount?: number | null;
  tracks?: MortgageTrack[];
  insights?: string;
  updatedAt?: string;
  isDemo?: boolean;
}

const SAMPLE_DEMO_LOAN: LoanData = {
  loanTitle: 'משכנתא לדוגמה (להמחשה)',
  lender: 'מזרחי טפחות',
  totalRemainingBalance: 1240000,
  monthlyPayment: 6500,
  yearsLeft: 22,
  paymentsLeft: 264,
  weightedInterestRate: '4.2%',
  nextPaymentDate: '10/11/2026',
  paymentDay: '10',
  loanOriginalAmount: 1500000,
  tracks: [
    { name: 'פריים (P-0.6%)', balance: 410000, monthlyPayment: 2150, interestRate: '5.4%', endDate: '2048' },
    { name: 'קבועה לא צמודה (קל"צ)', balance: 520000, monthlyPayment: 2750, interestRate: '4.1%', endDate: '2044' },
    { name: 'משתנה כל 5 שנים צמודה', balance: 310000, monthlyPayment: 1600, interestRate: '3.6%', endDate: '2046' }
  ],
  insights: 'תמהיל משכנתא מאוזן עם חשיפה מבוקרת לריבית הפריים ומסלול קל"צ יציב.',
  isDemo: true
};

  // AI analysis runs exclusively on secure Cloud Function (no client API keys)

export default function LoansPage() {
  const { addTransaction } = useApp();
  const { confirmSave, saveOverlay } = useSaveConfirmation();
  const { user } = useAuth();
  const activeUid = user?.uid;

  // Start with clean slate (null) by default for every user
  const [loanData, setLoanData] = useState<LoanData | null>(null);
  const [hasCustomData, setHasCustomData] = useState<boolean>(false);
  const [isParsing, setIsParsing] = useState<boolean>(false);
  const [parsingStatus, setParsingStatus] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showSyncSuccess, setShowSyncSuccess] = useState<boolean>(false);

  // Manual Entry Modal State
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [manualTitle, setManualTitle] = useState('משכנתא - דירת מגורים');
  const [manualLender, setManualLender] = useState('');
  const [manualBalance, setManualBalance] = useState('');
  const [manualMonthly, setManualMonthly] = useState('');
  const [manualYears, setManualYears] = useState('');
  const [manualRate, setManualRate] = useState('');
  const [manualPaymentDay, setManualPaymentDay] = useState('10');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const storageKey = activeUid ? `c2s_user_${activeUid}_mortgage` : 'c2s_guest_mortgage';

  // Load user-scoped saved mortgage data from localStorage and Firestore
  useEffect(() => {
    // 1. Remove legacy global mock keys that polluted all accounts
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('c2s_mortgage_data');
        localStorage.removeItem('cal2save_mortgage_data');
      } catch {}
    }

    // 2. Read from user-scoped localStorage
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && typeof parsed === 'object' && !parsed.isDemo && parsed.totalRemainingBalance) {
            setLoanData(parsed);
            setHasCustomData(true);
          } else {
            setLoanData(null);
            setHasCustomData(false);
          }
        } else {
          setLoanData(null);
          setHasCustomData(false);
        }
      } catch (e) {
        setLoanData(null);
        setHasCustomData(false);
      }
    }

    // 3. Sync from Firestore if authenticated
    if (activeUid) {
      const mortDocRef = doc(db, 'users', activeUid, 'data', 'mortgage');
      getDoc(mortDocRef)
        .then(snap => {
          if (snap.exists()) {
            const data = snap.data() as LoanData;
            let localCopy: any = null;
            try {
              const raw = typeof window !== 'undefined' ? localStorage.getItem(storageKey) : null;
              localCopy = raw ? JSON.parse(raw) : null;
            } catch {}
            const timeOf = (v: any) => (typeof v === 'string' ? Date.parse(v) || 0 : 0);
            if (localCopy && localCopy.totalRemainingBalance && !localCopy.isDemo
              && timeOf(localCopy.updatedAt) > timeOf((data as any)?.updatedAt)) {
              // The device holds a newer edit that never reached the cloud: keep it and push it
              setDoc(mortDocRef, { ...localCopy, userId: activeUid }, { merge: true })
                .catch(err => console.warn('Mortgage Firestore re-sync error:', err));
              return;
            }
            if (data && data.totalRemainingBalance && !data.isDemo) {
              setLoanData(data);
              setHasCustomData(true);
              if (typeof window !== 'undefined') {
                localStorage.setItem(storageKey, JSON.stringify(data));
              }
            }
          }
        })
        .catch(err => {
          console.warn('Mortgage Firestore load error:', err);
        });
    }
  }, [activeUid, storageKey]);

  // Save to localStorage & Firestore whenever custom data is set
  // Returns the Firestore write (resolves once the server acknowledged it), or undefined for guests
  const saveMortgageData = (input: LoanData): Promise<void> | undefined => {
    const data: LoanData = { ...input, updatedAt: new Date().toISOString() };
    setLoanData(data);
    setHasCustomData(true);
    setErrorMessage(null);

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(storageKey, JSON.stringify(data));
      } catch (e) {
        console.warn('Failed to save mortgage data to localStorage:', e);
      }
    }

    if (activeUid) {
      const mortDocRef = doc(db, 'users', activeUid, 'data', 'mortgage');
      const write = setDoc(mortDocRef, { ...data, userId: activeUid }, { merge: true });
      write.catch(err => console.warn('Mortgage Firestore save error:', err));
      return write;
    }
    return undefined;
  };

  // Guests have no cloud copy: show the honest "saved on this device" state
  const cloudWriteOrDeviceOnly = (write: Promise<unknown> | undefined) =>
    write || Promise.reject(new Error('no cloud account'));

  // Convert File to ArrayBuffer
  const readFileAsArrayBuffer = (file: File): Promise<ArrayBuffer> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(new Error('שגיאה בקריאת הקובץ'));
      reader.readAsArrayBuffer(file);
    });
  };

  // Convert File to Base64
  const readFileAsBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = reader.result as string;
        const base64 = res.includes(',') ? res.split(',')[1] : res;
        resolve(base64);
      };
      reader.onerror = () => reject(new Error('שגיאה בהמרת הקובץ ל-Base64'));
      reader.readAsDataURL(file);
    });
  };

  // Convert File to Text
  const readFileAsText = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error('שגיאה בקריאת טקסט'));
      reader.readAsText(file);
    });
  };

  // Analyze file contents securely via Free-Tier Backend (Zero Retention, API key isolated server-side)
  const analyzeWithGemini = async (payload: {
    base64Data?: string;
    mimeType?: string;
    textContent?: string;
  }): Promise<LoanData> => {
    if (!activeUid) {
      throw new Error('ניתוח לוח סילוקין באמצעות AI דורש התחברות לחשבון.');
    }

    const aiRes = await analyzeFinancialDocumentSecure({
      base64Data: payload.base64Data,
      mimeType: payload.mimeType,
      textContent: payload.textContent,
      documentType: 'mortgage'
    });

    const parsed = aiRes?.data;
    if (!aiRes?.success || !parsed || typeof parsed !== 'object') {
      throw new Error('לא הצלחנו לפענח את לוח הסילוקין בעזרת AI. ודא שהקובץ תקין וקריא.');
    }

    return {
      ...parsed,
      updatedAt: new Date().toISOString(),
      isDemo: false
    };
  };

  // Handle file selection (Excel, CSV, PDF, Image)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsParsing(true);
    setErrorMessage(null);
    setParsingStatus('טוען קובץ ומכין לפענוח AI...');

    try {
      const fileName = file.name.toLowerCase();
      let payload: { base64Data?: string; mimeType?: string; textContent?: string } = {};

      if (file.type.startsWith('image/')) {
        setParsingStatus('ה-AI סורק את צילום המסך...');
        const base64 = await readFileAsBase64(file);
        payload = {
          base64Data: base64,
          mimeType: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'].includes(file.type)
            ? file.type
            : 'image/jpeg'
        };
      } else if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls')) {
        setParsingStatus('קורא נתוני גיליון אקסל...');
        const buffer = await readFileAsArrayBuffer(file);
        const workbook = XLSX.read(buffer, { type: 'array' });

        let fullCsv = '';
        workbook.SheetNames.slice(0, 3).forEach(sheetName => {
          const sheet = workbook.Sheets[sheetName];
          if (sheet) {
            fullCsv += `\n--- גיליון: ${sheetName} ---\n`;
            fullCsv += XLSX.utils.sheet_to_csv(sheet);
          }
        });

        payload = {
          textContent: `טבלת נתוני אקסל מחולצת:\n${fullCsv.slice(0, 30000)}`
        };
      } else if (fileName.endsWith('.csv')) {
        setParsingStatus('קורא קובץ CSV...');
        const text = await readFileAsText(file);
        payload = {
          textContent: `נתוני CSV מחולצים:\n${text.slice(0, 30000)}`
        };
      } else if (file.type === 'application/pdf' || fileName.endsWith('.pdf')) {
        setParsingStatus('ה-AI מנתח את מסמך ה-PDF...');
        const base64 = await readFileAsBase64(file);
        payload = {
          base64Data: base64,
          mimeType: 'application/pdf'
        };
      } else {
        setParsingStatus('מעבד קובץ...');
        const text = await readFileAsText(file);
        payload = {
          textContent: `תוכן הקובץ:\n${text.slice(0, 30000)}`
        };
      }

      setParsingStatus('ה-AI מזהה מסלולים, יתרות והחזרים...');
      const extracted = await analyzeWithGemini(payload);
      confirmSave({ title: 'לוח הסילוקין נשמר!', write: cloudWriteOrDeviceOnly(saveMortgageData(extracted)) });
      setParsingStatus('');

    } catch (err: any) {
      console.error('Amortization schedule parse error:', err);
      setErrorMessage(err.message || 'שגיאה בפענוח לוח הסילוקין. אנא ודא שהקובץ תקין ונסה שוב.');
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // Sync monthly payment to active expenses
  const handleSyncToExpenses = () => {
    if (!loanData || !loanData.monthlyPayment || loanData.monthlyPayment <= 0) return;

    addTransaction({
      date: new Date().toISOString(),
      amount: loanData.monthlyPayment,
      type: 'expense',
      isFixed: true,
      category: 'משכנתא / שכירות',
      merchant: loanData.lender || 'משכנתא',
      note: `${loanData.loanTitle} - החזר חודשי שוטף`,
      paymentMethod: 'הוראת קבע'
    });

    confirmSave({ title: 'ההחזר נוסף להוצאות!', summary: `₪${loanData.monthlyPayment.toLocaleString('he-IL')}` }).then(ok => {
      if (!ok) return;
      setShowSyncSuccess(true);
      setTimeout(() => setShowSyncSuccess(false), 4000);
    });
  };

  // Reset to clean empty slate
  const handleResetData = () => {
    if (window.confirm('האם לאפס ולמחוק את נתוני המשכנתא? החשבון יחזור למצב נקי ללא נתונים.')) {
      if (typeof window !== 'undefined') {
        localStorage.removeItem(storageKey);
        localStorage.removeItem('c2s_mortgage_data');
      }
      if (activeUid) {
        const write = deleteDoc(doc(db, 'users', activeUid, 'data', 'mortgage'));
        write.catch(() => {});
        confirmSave({ title: 'נתוני המשכנתא נמחקו', write });
      }
      setLoanData(null);
      setHasCustomData(false);
      setErrorMessage(null);
    }
  };

  // Handle Manual Save
  const handleSaveManual = (e: React.FormEvent) => {
    e.preventDefault();
    const balance = parseFloat(manualBalance);
    const monthly = parseFloat(manualMonthly);
    const years = parseFloat(manualYears) || 20;
    if (isNaN(balance) || balance <= 0 || isNaN(monthly) || monthly <= 0) {
      alert('נא להזין יתרה לסילוק והחזר חודשי תקינים.');
      return;
    }

    const newLoan: LoanData = {
      loanTitle: manualTitle.trim() || 'משכנתא - דירת מגורים',
      lender: manualLender.trim() || 'בנק למשכנתאות',
      totalRemainingBalance: balance,
      monthlyPayment: monthly,
      yearsLeft: years,
      paymentsLeft: Math.round(years * 12),
      weightedInterestRate: manualRate ? `${manualRate.replace('%', '')}%` : 'לא צוין',
      nextPaymentDate: `${manualPaymentDay}/החודש הבא`,
      paymentDay: manualPaymentDay || '10',
      insights: 'הנתונים הוזנו ידנית. מומלץ להעלות לוח סילוקין עדכני לפירוט מדויק של המסלולים והריביות.',
      updatedAt: new Date().toISOString(),
      isDemo: false
    };

    confirmSave({ title: 'פרטי ההלוואה נשמרו!', summary: newLoan.loanTitle, write: cloudWriteOrDeviceOnly(saveMortgageData(newLoan)) });
    setIsManualModalOpen(false);
  };

  return (
    <div className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-4 md:space-y-6 pb-24 md:pb-8">
      <UnifiedHeader
        title="משכנתא והלוואות"
        subtitle="מחשבון שפיצר, מעקב יתרות ולוחות סילוקין"
        icon={<Building className="text-blue-600 shrink-0" size={20} />}
        onAdd={() => setIsManualModalOpen(true)}
        addLabel="הזנה ידנית"
        addTitle="הזנת פרטי הלוואה או משכנתא באופן ידני"
      />

      {/* Main Mortgage Card */}
      <div className="bg-white border border-slate-200/80 p-4 sm:p-6 md:p-8 rounded-2xl md:rounded-3xl shadow-xs">
        
        {/* Header: Title & Lender Badge */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-blue-50 text-blue-600 border border-blue-100/80 shrink-0">
              <Building size={24} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg sm:text-xl font-black text-slate-900">
                  {loanData ? loanData.loanTitle : 'ניהול ומעקב משכנתא'}
                </h2>
                {loanData?.lender && (
                  <span className="text-xs font-bold px-2.5 py-0.5 bg-slate-100 text-slate-600 rounded-full border border-slate-200">
                    {loanData.lender}
                  </span>
                )}
                {loanData?.isDemo && (
                  <span className="text-[11px] font-bold px-2 py-0.5 bg-amber-50 text-amber-700 rounded-full border border-amber-200 flex items-center gap-1">
                    <Eye size={11} /> תצוגת דוגמה להמחשה
                  </span>
                )}
                {hasCustomData && !loanData?.isDemo && (
                  <span className="text-[11px] font-bold px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded-full border border-emerald-200 flex items-center gap-1">
                    <Sparkles size={11} /> עודכן מלוח סילוקין
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                מעקב יתרות, החזרים חודשיים, מסלולי ריבית ולוחות סילוקין
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
            {loanData && (
              <button
                type="button"
                onClick={handleResetData}
                className="c2s-btn-tap min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-rose-50 text-xs text-slate-500 hover:text-rose-600 border border-slate-200/80 hover:border-rose-200 font-bold transition-colors cursor-pointer active:scale-[0.98]"
              >
                {loanData.isDemo ? 'סגור דוגמה' : 'איפוס ומחיקת נתונים'}
              </button>
            )}
          </div>
        </div>

        {/* Error Notification */}
        {errorMessage && (
          <div className="mb-4 bg-rose-50 border border-rose-200 text-rose-700 p-3.5 rounded-xl text-xs font-medium flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Sync Success Alert */}
        {showSyncSuccess && loanData && (
          <div className="mb-4 bg-emerald-50 border border-emerald-200 text-emerald-700 p-3.5 rounded-xl text-xs font-bold flex items-center justify-between tabular-nums">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={16} className="shrink-0 text-emerald-600" />
              <span>ההחזר החודשי (<span dir="ltr">₪{loanData.monthlyPayment.toLocaleString()}</span>) נוסף בהצלחה לרשימת ההוצאות!</span>
            </div>
          </div>
        )}

        {/* CASE 1: No Loan Data (Clean Slate for New Users) */}
        {!loanData && (
          <div className="space-y-6">
            <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-6 sm:p-8 text-center space-y-3">
              <div className="w-16 h-16 rounded-3xl bg-blue-100 text-blue-600 flex items-center justify-center mx-auto mb-2">
                <Building size={32} />
              </div>
              <h3 className="text-lg font-black text-slate-900">טרם הוגדרה משכנתא בחשבונך</h3>
              <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
                העלה את לוח הסילוקין שהורדת מאתר הבנק שלך (אקסל, PDF, CSV או צילום מסך), וה-AI יפענח אוטומטית את יתרת הקרן, ההחזר החודשי, מסלולי הריבית ושנות הסיום.
              </p>
            </div>

            {/* Upload Zone */}
            <div className="border-2 border-dashed border-blue-200 bg-blue-50/40 rounded-2xl p-6 sm:p-8 text-center hover:bg-blue-50/70 transition-all relative group cursor-pointer">
              <input 
                ref={fileInputRef}
                type="file" 
                accept=".xlsx, .xls, .csv, .pdf, image/*" 
                onChange={handleFileUpload}
                disabled={isParsing}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
              />
              
              {isParsing ? (
                <div className="flex flex-col items-center justify-center gap-3 py-3">
                  <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                  <p className="text-sm font-bold text-blue-800">{parsingStatus || 'ה-AI מנתח את לוח הסילוקין...'}</p>
                  <p className="text-xs text-blue-500">פענוח מסלולים, ריביות, תאריכי תשלום ויתרות</p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <div className="w-14 h-14 rounded-2xl bg-white shadow-xs border border-blue-100 text-blue-600 flex items-center justify-center group-hover:scale-105 transition-transform">
                    <Upload size={24} />
                  </div>
                  <div>
                    <p className="font-bold text-sm sm:text-base text-blue-900 mb-0.5">
                      לחץ להעלאת לוח סילוקין (Excel / CSV / PDF / צילום מסך)
                    </p>
                    <p className="text-xs text-blue-600/90 font-medium">
                      תומך בכל הבנקים: מזרחי טפחות, לאומי, הפועלים, דיסקונט, הבינלאומי וירושלים
                    </p>
                  </div>
                  <span className="mt-2 inline-flex items-center min-h-[38px] text-xs font-bold text-blue-600 bg-white border border-blue-200 px-4 py-1.5 rounded-xl shadow-xs">
                    בחר קובץ מהמכשיר
                  </span>
                </div>
              )}
            </div>

            {/* Action Bar: Manual Entry + Sample Preview */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsManualModalOpen(true)}
                className="c2s-btn-tap min-h-[46px] w-full sm:w-auto px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer border border-slate-200 active:scale-[0.98]"
              >
                <Plus size={15} />
                <span>הזן פרטי משכנתא ידנית</span>
              </button>

              <button
                type="button"
                onClick={() => setLoanData(SAMPLE_DEMO_LOAN)}
                className="c2s-btn-tap min-h-[46px] w-full sm:w-auto px-5 py-2.5 text-blue-600 hover:bg-blue-50 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]"
              >
                <Eye size={15} />
                <span>טען תצוגה לדוגמה (להמחשה)</span>
              </button>
            </div>
          </div>
        )}

        {/* CASE 2: Active Loan Data (Loaded by user or demo) */}
        {loanData && (
          <div>
            {/* 3 Summary KPIs */}
            <div className="grid grid-cols-3 gap-2 sm:gap-4 mb-6 tabular-nums">
              {/* 1. יתרה לסילוק */}
              <div className="bg-slate-50 p-3 sm:p-4 rounded-xl sm:rounded-2xl text-center min-w-0 border border-slate-200/70 flex flex-col justify-center">
                <p className="text-[11px] sm:text-xs md:text-sm font-bold text-slate-500 truncate mb-1">
                  יתרה לסילוק
                </p>
                <p 
                  className="text-xs sm:text-base md:text-2xl font-black text-slate-900 tracking-tight truncate" 
                  dir="ltr"
                  title={`₪${(loanData.totalRemainingBalance || 0).toLocaleString()}`}
                >
                  ₪{(loanData.totalRemainingBalance || 0).toLocaleString()}
                </p>
              </div>

              {/* 2. החזר חודשי */}
              <div className="bg-rose-50 p-3 sm:p-4 rounded-xl sm:rounded-2xl text-center min-w-0 border border-rose-200/70 flex flex-col justify-center">
                <p className="text-[11px] sm:text-xs md:text-sm font-bold text-rose-600 truncate mb-1">
                  החזר חודשי
                </p>
                <p 
                  className="text-xs sm:text-base md:text-2xl font-black text-rose-700 tracking-tight truncate" 
                  dir="ltr"
                  title={`₪${(loanData.monthlyPayment || 0).toLocaleString()}`}
                >
                  ₪{(loanData.monthlyPayment || 0).toLocaleString()}
                </p>
              </div>

              {/* 3. שנים נותרו */}
              <div className="bg-slate-50 p-3 sm:p-4 rounded-xl sm:rounded-2xl text-center min-w-0 border border-slate-200/70 flex flex-col justify-center">
                <p className="text-[11px] sm:text-xs md:text-sm font-bold text-slate-500 truncate mb-1">
                  שנים נותרו
                </p>
                <p 
                  className="text-xs sm:text-base md:text-2xl font-black text-slate-800 tracking-tight truncate" 
                  dir="ltr"
                >
                  {loanData.yearsLeft || 0}
                </p>
              </div>
            </div>

            {/* Upload Zone (For Updating Schedule) */}
            <div className="border-2 border-dashed border-blue-200 bg-blue-50/30 rounded-2xl p-4 sm:p-5 text-center hover:bg-blue-50/60 transition-all relative group cursor-pointer mb-6">
              <input 
                ref={fileInputRef}
                type="file" 
                accept=".xlsx, .xls, .csv, .pdf, image/*" 
                onChange={handleFileUpload}
                disabled={isParsing}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
              />
              
              {isParsing ? (
                <div className="flex flex-col items-center justify-center gap-2 py-2">
                  <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                  <p className="text-xs font-bold text-blue-800">{parsingStatus || 'מעדכן נתונים מלוח הסילוקין...'}</p>
                </div>
              ) : (
                <div className="flex items-center justify-center gap-3 min-h-[28px]">
                  <Upload size={18} className="text-blue-600 shrink-0" />
                  <span className="text-xs font-bold text-blue-900">
                    עדכון נתונים: העלה לוח סילוקין חדש (Excel / PDF / תמונה)
                  </span>
                </div>
              )}
            </div>

            {/* Detailed Parsed Data Section */}
            <div className="bg-slate-50/70 border border-slate-200/80 rounded-2xl p-4 sm:p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
                <h3 className="font-black text-slate-900 text-sm sm:text-base flex items-center gap-2">
                  <span className="bg-blue-600 text-white px-2 py-0.5 rounded-md text-[10px] font-bold">פירוט</span>
                  נתוני לוח הסילוקין
                </h3>
                {loanData.updatedAt && (
                  <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                    עודכן: <span dir="ltr">{new Date(loanData.updatedAt).toLocaleDateString('he-IL')}</span>
                  </span>
                )}
              </div>

              {/* 4-KPIs Grid */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 tabular-nums">
                <div className="bg-white p-3.5 rounded-xl border border-slate-200/80">
                  <p className="text-xs text-slate-500 font-bold mb-1 flex items-center gap-1">
                    <Coins size={13} className="text-blue-500" />
                    החזר חודשי שוטף
                  </p>
                  <p className="text-base sm:text-lg font-black text-slate-900" dir="ltr">
                    ₪{(loanData.monthlyPayment || 0).toLocaleString()}
                  </p>
                </div>

                <div className="bg-white p-3.5 rounded-xl border border-slate-200/80">
                  <p className="text-xs text-slate-500 font-bold mb-1 flex items-center gap-1">
                    <Percent size={13} className="text-emerald-500" />
                    ריבית משוקללת
                  </p>
                  <p className="text-base sm:text-lg font-black text-slate-900" dir="ltr">
                    {loanData.weightedInterestRate || 'לא צוין'}
                  </p>
                </div>

                <div className="bg-white p-3.5 rounded-xl border border-slate-200/80">
                  <p className="text-xs text-slate-500 font-bold mb-1 flex items-center gap-1">
                    <RotateCw size={13} className="text-amber-500" />
                    תשלומים נותרים
                  </p>
                  <p className="text-base sm:text-lg font-black text-slate-900">
                    {loanData.paymentsLeft ? `${loanData.paymentsLeft} חודשים` : `${(loanData.yearsLeft || 0) * 12} חודשים`}
                  </p>
                </div>

                <div className="bg-white p-3.5 rounded-xl border border-slate-200/80">
                  <p className="text-xs text-slate-500 font-bold mb-1 flex items-center gap-1">
                    <Calendar size={13} className="text-purple-500" />
                    מועד חיוב קרוב
                  </p>
                  <p className="text-base sm:text-lg font-black text-slate-900">
                    <span dir="ltr">{loanData.nextPaymentDate || '10 בחודש'}</span>
                  </p>
                  {loanData.paymentDay && (
                    <p className="text-[10px] text-slate-500 mt-0.5">{loanData.paymentDay} בכל חודש</p>
                  )}
                </div>
              </div>

              {/* Mortgage Tracks Table */}
              {loanData.tracks && loanData.tracks.length > 0 && (
                <div className="space-y-2 pt-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 tabular-nums">
                    <Layers size={14} className="text-blue-600" />
                    <span>מסלולי המשכנתא ({loanData.tracks.length}):</span>
                  </div>
                  <div className="bg-white border border-slate-200/80 rounded-xl overflow-x-auto">
                    <table className="w-full text-right text-xs tabular-nums">
                      <thead className="bg-slate-50 border-b border-slate-200/80 text-slate-500 font-bold">
                        <tr>
                          <th className="p-3">מסלול</th>
                          <th className="p-3">יתרה לסילוק</th>
                          <th className="p-3">ריבית</th>
                          <th className="p-3">החזר חודשי</th>
                          <th className="p-3">סיום משוער</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium">
                        {loanData.tracks.map((tr, idx) => (
                          <tr key={idx} className="hover:bg-slate-50/70 transition-colors">
                            <td className="p-3 font-bold text-slate-800">{tr.name}</td>
                            <td className="p-3 font-bold text-slate-800" dir="ltr">
                              {tr.balance ? `₪${tr.balance.toLocaleString()}` : '-'}
                            </td>
                            <td className="p-3 text-slate-600 font-semibold" dir="ltr">{tr.interestRate || '-'}</td>
                            <td className="p-3 text-rose-600 font-bold" dir="ltr">
                              {tr.monthlyPayment ? `₪${tr.monthlyPayment.toLocaleString()}` : '-'}
                            </td>
                            <td className="p-3 text-slate-500" dir="ltr">{tr.endDate || '-'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* AI Insights Note */}
              {loanData.insights && (
                <div className="bg-blue-50/80 border border-blue-100 p-3.5 rounded-xl text-xs text-blue-900 flex items-start gap-2.5">
                  <Sparkles size={16} className="text-blue-600 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <strong className="block mb-0.5 font-bold">תובנה:</strong>
                    <p className="text-blue-800 leading-relaxed">{loanData.insights}</p>
                  </div>
                </div>
              )}

              {/* Action Row */}
              <div className="flex flex-col sm:flex-row justify-between items-center gap-3 pt-2">
                <p className="text-xs text-slate-500 font-medium text-center sm:text-right">
                  רוצה לכלול את ההחזר בתקציב החודשי השוטף?
                </p>
                <button 
                  type="button"
                  onClick={handleSyncToExpenses}
                  className="c2s-btn-tap min-h-[44px] w-full sm:w-auto px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]"
                >
                  <ShieldCheck size={15} />
                  <span>הוסף הוצאת משכנתא לתקציב החודש</span>
                </button>
              </div>

            </div>
          </div>
        )}

      </div>

      {/* MODAL: Manual Mortgage Entry */}
      {isManualModalOpen && (
        <div 
          className="c2s-modal-overlay fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          data-modal="true"
        >
          <div className="c2s-modal-card bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200">
            <div className="flex justify-between items-center p-4 border-b border-slate-100 bg-slate-50/80">
              <button 
                type="button"
                onClick={() => setIsManualModalOpen(false)}
                className="c2s-btn-tap min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
                aria-label="סגור"
              >
                <X size={20} />
              </button>
              <h2 className="font-black text-slate-900 text-base sm:text-lg">הזנת נתוני משכנתא ידנית</h2>
              <div className="w-11" />
            </div>

            <form onSubmit={handleSaveManual} className="p-5 space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">כינוי המשכנתא</label>
                <input
                  type="text"
                  value={manualTitle}
                  onChange={e => setManualTitle(e.target.value)}
                  placeholder="משכנתא - דירת מגורים"
                  className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">הבנק המלווה</label>
                <input
                  type="text"
                  value={manualLender}
                  onChange={e => setManualLender(e.target.value)}
                  placeholder="למשל: מזרחי טפחות, לאומי, הפועלים..."
                  className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5">יתרה לסילוק (₪)</label>
                  <input
                    type="number"
                    value={manualBalance}
                    onChange={e => setManualBalance(e.target.value)}
                    placeholder="למשל: 950000"
                    required
                    className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-black text-slate-900 tabular-nums focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5">החזר חודשי (₪)</label>
                  <input
                    type="number"
                    value={manualMonthly}
                    onChange={e => setManualMonthly(e.target.value)}
                    placeholder="למשל: 5200"
                    required
                    className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-black text-rose-700 tabular-nums focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                    dir="ltr"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1.5">שנים נותרות</label>
                  <input
                    type="number"
                    value={manualYears}
                    onChange={e => setManualYears(e.target.value)}
                    placeholder="20"
                    className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 tabular-nums focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1.5">ריבית משוקללת</label>
                  <input
                    type="text"
                    value={manualRate}
                    onChange={e => setManualRate(e.target.value)}
                    placeholder="4.5%"
                    className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 tabular-nums focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1.5">יום חיוב</label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={manualPaymentDay}
                    onChange={e => setManualPaymentDay(e.target.value)}
                    placeholder="10"
                    className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 tabular-nums focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                    dir="ltr"
                  />
                </div>
              </div>

              <div className="pt-2 flex gap-2.5">
                <button
                  type="submit"
                  className="c2s-btn-tap min-h-[48px] flex-1 bg-blue-600 hover:bg-blue-700 text-white font-black py-3 rounded-2xl text-xs sm:text-sm transition-all cursor-pointer shadow-sm active:scale-[0.98]"
                >
                  שמור נתוני משכנתא
                </button>
                <button
                  type="button"
                  onClick={() => setIsManualModalOpen(false)}
                  className="c2s-btn-tap min-h-[48px] px-5 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-2xl text-xs sm:text-sm transition-all cursor-pointer active:scale-[0.98]"
                >
                  ביטול
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {saveOverlay}
    </div>
  );
}
