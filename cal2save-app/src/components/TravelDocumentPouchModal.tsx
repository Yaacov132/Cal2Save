'use client';

import React, { useState, useRef } from 'react';
import { 
  X, 
  Plus, 
  Search, 
  Download, 
  Trash2, 
  FileText, 
  Plane, 
  Hotel, 
  ShieldCheck, 
  Ticket, 
  Upload, 
  Eye, 
  AlertCircle,
  FileCheck,
  Calendar,
  Layers,
  Sparkles,
  CreditCard
} from 'lucide-react';
import { compressImage, readFileAsDataUrl, formatFileSize, downloadDataUrl } from '@/lib/fileUtils';
import DocumentViewerModal, { DocumentViewerItem } from './DocumentViewerModal';
import { useAuth } from '@/context/AuthContext';
import { storage } from '@/lib/firebase';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';

export interface TripDocumentItem {
  id: string;
  name: string;
  category: 'flight' | 'hotel' | 'passport' | 'insurance' | 'attraction' | 'other';
  fileType: 'pdf' | 'image';
  fileName: string;
  fileSize?: number;
  dataUrl: string;
  uploadedAt: string;
  notes?: string;
  dates?: {
    departure?: string;
    arrival?: string;
    checkIn?: string;
    checkOut?: string;
    date?: string;
  };
  price?: number;
  linkedExpenseId?: number | string;
}

interface TravelDocumentPouchModalProps {
  isOpen: boolean;
  onClose: () => void;
  trip: any;
  onAddDocument: (doc: any) => void;
  onDeleteDocument: (docId: string) => void;
  onAddExpense?: (expense: any) => void;
}

const DOCUMENT_CATEGORIES = [
  { id: 'all', label: 'הכל', icon: '📁' },
  { id: 'flight', label: 'טיסות', icon: '✈️' },
  { id: 'hotel', label: 'מלונות', icon: '🏨' },
  { id: 'passport', label: 'דרכונים וויזות', icon: '🛂' },
  { id: 'insurance', label: 'ביטוח נסיעות', icon: '🛡️' },
  { id: 'attraction', label: 'אטרקציות וקבלות', icon: '🎟️' },
  { id: 'other', label: 'מסמכים נוספים', icon: '📄' }
];

export default function TravelDocumentPouchModal({
  isOpen,
  onClose,
  trip,
  onAddDocument,
  onDeleteDocument,
  onAddExpense
}: TravelDocumentPouchModalProps) {
  const { user } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isAddingNew, setIsAddingNew] = useState(false);
  
  // New Document Form State
  const [docName, setDocName] = useState('');
  const [docCategory, setDocCategory] = useState<'flight' | 'hotel' | 'passport' | 'insurance' | 'attraction' | 'other'>('flight');
  const [docNotes, setDocNotes] = useState('');
  const [docPrice, setDocPrice] = useState('');
  const [deductFromBudget, setDeductFromBudget] = useState(false);
  
  // Specific Dates
  const [flightDep, setFlightDep] = useState('');
  const [flightArr, setFlightArr] = useState('');
  const [hotelCheckIn, setHotelCheckIn] = useState('');
  const [hotelCheckOut, setHotelCheckOut] = useState('');
  const [genericDate, setGenericDate] = useState('');

  // File upload state
  const [rawFile, setRawFile] = useState<File | null>(null);
  const [fileDataUrl, setFileDataUrl] = useState<string>('');
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState<number>(0);
  const [fileType, setFileType] = useState<'pdf' | 'image'>('image');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  // Full Screen Preview Modal State
  const [previewDoc, setPreviewDoc] = useState<DocumentViewerItem | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen || !trip) return null;

  const documents: TripDocumentItem[] = Array.isArray(trip.documents) ? trip.documents : [];

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError('');
    setIsUploading(true);

    try {
      const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      const isImage = file.type.startsWith('image/');

      if (!isPdf && !isImage) {
        setUploadError('אנא בחר קובץ תמונה (JPG, PNG) או מסמך PDF בלבד');
        setIsUploading(false);
        return;
      }

      setFileName(file.name);
      setFileSize(file.size);
      setFileType(isPdf ? 'pdf' : 'image');
      setRawFile(file);

      if (!docName.trim()) {
        // Auto-suggest name from file without extension
        const cleanName = file.name.replace(/\.[^/.]+$/, '');
        setDocName(cleanName);
      }

      if (isPdf) {
        // Read PDF as data url
        const dataUrl = await readFileAsDataUrl(file);
        setFileDataUrl(dataUrl);
      } else {
        // Compress image to crisp web-friendly size (max 1400px, ~120KB)
        const compressed = await compressImage(file, 1400, 0.82);
        setFileDataUrl(compressed);
      }
    } catch (err: any) {
      console.error('File reading error:', err);
      setUploadError('שגיאה בטעינת הקובץ, אנא נסה שוב');
    } finally {
      setIsUploading(false);
    }
  };

  const handleSaveDocument = async () => {
    if (!docName.trim()) {
      setUploadError('אנא הזן שם למסמך');
      return;
    }
    if (!fileDataUrl && !rawFile) {
      setUploadError('אנא בחר קובץ PDF או תמונה לצירוף');
      return;
    }

    setIsUploading(true);
    const docId = `doc-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const priceNum = parseFloat(docPrice);
    const hasPrice = !isNaN(priceNum) && priceNum > 0;

    let linkedExpenseId: number | undefined;

    // Upload to Firebase Cloud Storage if authenticated to avoid monolithic 1MB document limit
    let finalUrl = fileDataUrl;
    if (user?.uid && rawFile) {
      try {
        const safeFileName = `${docId}_${rawFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const storageRef = ref(storage, `users/${user.uid}/trips/${trip.id}/${safeFileName}`);
        await uploadBytes(storageRef, rawFile);
        finalUrl = await getDownloadURL(storageRef);
      } catch (storageErr) {
        console.warn('Firebase Storage upload notice (using compressed fallback):', storageErr);
      }
    }

    // If user asked to deduct from trip budget
    if (deductFromBudget && hasPrice && onAddExpense) {
      linkedExpenseId = Date.now();
      const categoryLabelMap: Record<string, string> = {
        flight: 'טיסות',
        hotel: 'מלונות',
        passport: 'שונות / לא צפוי',
        insurance: 'ביטוח נסיעות',
        attraction: 'בילויים ואטרקציות',
        other: 'שונות / לא צפוי'
      };

      onAddExpense({
        id: linkedExpenseId,
        amount: priceNum,
        category: categoryLabelMap[docCategory] || 'שונות / לא צפוי',
        description: `${docName}${docNotes ? ' - ' + docNotes : ''}`,
        hasAttachment: true,
        documentId: docId
      });
    }

    const newDoc: TripDocumentItem = {
      id: docId,
      name: docName.trim(),
      category: docCategory,
      fileType,
      fileName: fileName || (fileType === 'pdf' ? `${docName}.pdf` : `${docName}.jpg`),
      fileSize,
      dataUrl: finalUrl,
      uploadedAt: new Date().toISOString(),
      notes: docNotes.trim() || undefined,
      price: hasPrice ? priceNum : undefined,
      linkedExpenseId,
      dates: {
        departure: docCategory === 'flight' ? flightDep || undefined : undefined,
        arrival: docCategory === 'flight' ? flightArr || undefined : undefined,
        checkIn: docCategory === 'hotel' ? hotelCheckIn || undefined : undefined,
        checkOut: docCategory === 'hotel' ? hotelCheckOut || undefined : undefined,
        date: genericDate || undefined
      }
    };

    onAddDocument(newDoc);

    // Reset form
    setDocName('');
    setDocCategory('flight');
    setDocNotes('');
    setDocPrice('');
    setDeductFromBudget(false);
    setFlightDep('');
    setFlightArr('');
    setHotelCheckIn('');
    setHotelCheckOut('');
    setGenericDate('');
    setFileDataUrl('');
    setRawFile(null);
    setFileName('');
    setFileSize(0);
    setUploadError('');
    setIsAddingNew(false);
    setIsUploading(false);
  };

  // Filtered documents
  const filteredDocuments = documents.filter((doc) => {
    const matchesCat = selectedCategory === 'all' || doc.category === selectedCategory;
    const matchesSearch = 
      !searchQuery.trim() || 
      doc.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (doc.notes && doc.notes.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (doc.fileName && doc.fileName.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesCat && matchesSearch;
  });

  const getCategoryBadge = (cat: string) => {
    switch (cat) {
      case 'flight':
        return { label: 'טיסה', color: 'bg-blue-50 text-blue-600 border-blue-200', icon: <Plane size={13} /> };
      case 'hotel':
        return { label: 'מלון', color: 'bg-indigo-50 text-indigo-600 border-indigo-200', icon: <Hotel size={13} /> };
      case 'passport':
        return { label: 'דרכון / ויזה', color: 'bg-emerald-50 text-emerald-600 border-emerald-200', icon: <FileCheck size={13} /> };
      case 'insurance':
        return { label: 'ביטוח נסיעות', color: 'bg-amber-50 text-amber-700 border-amber-200', icon: <ShieldCheck size={13} /> };
      case 'attraction':
        return { label: 'אטרקציה / כרטיס', color: 'bg-purple-50 text-purple-600 border-purple-200', icon: <Ticket size={13} /> };
      default:
        return { label: 'מסמך', color: 'bg-slate-100 text-slate-700 border-slate-200', icon: <FileText size={13} /> };
    }
  };

  return (
    <>
      <div
        className="c2s-modal-overlay fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-3 sm:p-5 overflow-y-auto animate-in fade-in duration-200"
        role="dialog"
        aria-modal="true"
        data-modal="true"
      >
        <div 
          className="c2s-modal-panel bg-white rounded-3xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200"
          dir="rtl"
        >
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-slate-100 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-white/10 flex items-center justify-center text-white shrink-0 shadow-inner">
                <span className="text-xl sm:text-2xl">👝</span>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-black text-sm sm:text-lg text-white truncate">
                    פאוץ&apos; מסמכים לחו&quot;ל
                  </h2>
                  <span className="bg-blue-500/30 text-blue-200 border border-blue-400/30 text-[10px] sm:text-xs font-bold px-2 py-0.5 rounded-full">
                    {trip.destination}
                  </span>
                  <span className="bg-emerald-500/20 text-emerald-300 text-[10px] sm:text-xs font-bold px-2 py-0.5 rounded-full tabular-nums">
                    {documents.length} מסמכים שמורים
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-slate-300 truncate mt-0.5">
                  כל כרטיסי הטיסה, אישורי המלונות, הדרכונים, פוליסות הביטוח והקבלות במקום אחד
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setIsAddingNew(!isAddingNew)}
                className="min-h-[40px] bg-blue-600 hover:bg-blue-500 text-white px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 shadow-md active:scale-[0.98] c2s-btn-tap cursor-pointer"
              >
                <Plus size={16} />
                <span className="hidden sm:inline">הוסף מסמך חדש</span>
                <span className="sm:hidden">הוסף</span>
              </button>
              <button
                onClick={onClose}
                aria-label="סגור"
                className="w-10 h-10 flex items-center justify-center text-slate-300 hover:text-white rounded-xl hover:bg-white/10 transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          {/* New Document Drawer / Form */}
          {isAddingNew && (
            <div className="p-4 sm:p-5 bg-blue-50/70 border-b border-blue-100 animate-in slide-in-from-top-4 duration-200 overflow-y-auto max-h-[60vh] shrink-0">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="text-lg">📎</span>
                  <h3 className="font-bold text-slate-900 text-sm sm:text-base">הוספת מסמך חדש לפאוץ&apos;</h3>
                </div>
                <button 
                  onClick={() => setIsAddingNew(false)}
                  aria-label="סגור טופס"
                  className="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 rounded-lg hover:bg-white/60 transition-colors"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* 1. Category */}
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">סוג המסמך</label>
                  <select
                    value={docCategory}
                    onChange={(e: any) => setDocCategory(e.target.value)}
                    className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl p-2.5 text-xs sm:text-sm font-medium focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="flight">✈️ כרטיס טיסה / כרטיס עלייה למטוס</option>
                    <option value="hotel">🏨 אישור הזמנת מלון / וואוצ&apos;ר</option>
                    <option value="passport">🛂 צילום דרכון / ויזה</option>
                    <option value="insurance">🛡️ פוליסת ביטוח נסיעות</option>
                    <option value="attraction">🎟️ כרטיס אטרקציה / רכבת</option>
                    <option value="other">📄 מסמך / קבלה כללית</option>
                  </select>
                </div>

                {/* 2. Document Title */}
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">שם המסמך / תיאור קצר</label>
                  <input
                    type="text"
                    value={docName}
                    onChange={(e) => setDocName(e.target.value)}
                    placeholder={
                      docCategory === 'flight' ? 'לדוגמה: כרטיס טיסה הלוך אל על LY001' :
                      docCategory === 'hotel' ? 'לדוגמה: אישור מלון הילטון טוקיו' :
                      docCategory === 'passport' ? 'לדוגמה: דרכון - יוסי' :
                      docCategory === 'insurance' ? 'לדוגמה: פוליסת ביטוח הראל' :
                      'לדוגמה: כרטיסים לדיסנילנד'
                    }
                    className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl p-2.5 text-xs sm:text-sm font-medium focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Conditional Fields: Flight Dates */}
                {docCategory === 'flight' && (
                  <div className="p-3 bg-blue-50/70 border border-blue-200/80 rounded-2xl space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                      <div className="min-w-0">
                        <label className="text-xs font-bold text-blue-900 flex items-center gap-1.5 mb-1">
                          <span>🛫</span>
                          <span>תאריך ושעת המראה</span>
                        </label>
                        <input
                          type="datetime-local"
                          value={flightDep}
                          onChange={(e) => setFlightDep(e.target.value)}
                          dir="ltr"
                          className="w-full min-h-[40px] bg-white border border-blue-200/90 rounded-xl px-2.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-500 min-w-0 max-w-full tabular-nums"
                        />
                      </div>
                      <div className="min-w-0">
                        <label className="text-xs font-bold text-blue-900 flex items-center gap-1.5 mb-1">
                          <span>🛬</span>
                          <span>תאריך ושעת נחיתה</span>
                        </label>
                        <input
                          type="datetime-local"
                          value={flightArr}
                          onChange={(e) => setFlightArr(e.target.value)}
                          dir="ltr"
                          className="w-full min-h-[40px] bg-white border border-blue-200/90 rounded-xl px-2.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-500 min-w-0 max-w-full tabular-nums"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Conditional Fields: Hotel Dates */}
                {docCategory === 'hotel' && (
                  <>
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">תאריך צ&apos;ק-אין</label>
                      <input
                        type="date"
                        value={hotelCheckIn}
                        onChange={(e) => setHotelCheckIn(e.target.value)}
                        dir="ltr"
                        className="w-full min-h-[40px] bg-white border border-slate-300 rounded-xl p-2 text-xs font-medium tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">תאריך צ&apos;ק-אאוט</label>
                      <input
                        type="date"
                        value={hotelCheckOut}
                        onChange={(e) => setHotelCheckOut(e.target.value)}
                        dir="ltr"
                        className="w-full min-h-[40px] bg-white border border-slate-300 rounded-xl p-2 text-xs font-medium tabular-nums"
                      />
                    </div>
                  </>
                )}

                {/* Optional Price */}
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">מחיר / עלות (אופציונלי ב-₪)</label>
                  <input
                    type="number"
                    value={docPrice}
                    onChange={(e) => setDocPrice(e.target.value)}
                    placeholder="1200"
                    dir="ltr"
                    className="w-full min-h-[40px] bg-white border border-slate-300 rounded-xl p-2 text-xs sm:text-sm font-medium tabular-nums text-left"
                  />
                  {docPrice && parseFloat(docPrice) > 0 && (
                    <label className="flex items-center gap-2 mt-1.5 cursor-pointer text-[11px] font-bold text-blue-700">
                      <input
                        type="checkbox"
                        checked={deductFromBudget}
                        onChange={(e) => setDeductFromBudget(e.target.checked)}
                        className="rounded text-blue-600 focus:ring-blue-500 w-3.5 h-3.5"
                      />
                      <span>הורד סכום זה גם מתקציב הטיול (יצור הוצאה תואמת)</span>
                    </label>
                  )}
                </div>

                {/* Notes */}
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">הערות נוספות (מושב, טרמינל, מספר הזמנה)</label>
                  <input
                    type="text"
                    value={docNotes}
                    onChange={(e) => setDocNotes(e.target.value)}
                    placeholder="לדוגמה: מושבים 14A, 14B • טרמינל 3"
                    className="w-full min-h-[40px] bg-white border border-slate-300 rounded-xl p-2 text-xs sm:text-sm font-medium"
                  />
                </div>
              </div>

              {/* File Upload Box */}
              <div className="mt-3.5 bg-white border-2 border-dashed border-blue-300 rounded-2xl p-4 text-center">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={handleFileUpload}
                  className="hidden"
                />

                {fileDataUrl ? (
                  <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 p-3 rounded-xl text-right">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        {fileType === 'pdf' ? <FileText size={20} /> : <FileCheck size={20} />}
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-xs sm:text-sm text-slate-900 truncate">{fileName}</p>
                        <p className="text-[11px] text-slate-500 tabular-nums">{fileType === 'pdf' ? 'קובץ PDF' : 'קובץ תמונה'} • <span dir="ltr">{formatFileSize(fileSize)}</span></p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="min-h-[32px] text-xs font-bold text-blue-600 hover:text-blue-700 px-2.5 py-1 rounded-lg hover:bg-blue-50 transition-colors c2s-btn-tap"
                      >
                        החלף
                      </button>
                      <button
                        type="button"
                        aria-label="הסר קובץ"
                        onClick={() => {
                          setFileDataUrl('');
                          setFileName('');
                          setFileSize(0);
                        }}
                        className="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="cursor-pointer py-2 flex flex-col items-center justify-center gap-1.5"
                  >
                    <div className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center">
                      <Upload size={20} />
                    </div>
                    <div>
                      <p className="font-bold text-xs sm:text-sm text-slate-800">
                        {isUploading ? 'מעבד ומכווץ את הקובץ...' : 'לחץ להעלאת כרטיס, וואוצ׳ר או צילום (PDF או תמונה)'}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        תומך ב־PDF, JPG, PNG מהמכשיר או צילום ישיר במצלמה
                      </p>
                    </div>
                  </div>
                )}

                {uploadError && (
                  <p className="text-xs text-rose-600 font-bold mt-2 flex items-center justify-center gap-1">
                    <AlertCircle size={14} />
                    <span>{uploadError}</span>
                  </p>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2 mt-4">
                <button
                  type="button"
                  onClick={() => setIsAddingNew(false)}
                  className="min-h-[40px] px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200/60 rounded-xl transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
                >
                  ביטול
                </button>
                <button
                  type="button"
                  onClick={handleSaveDocument}
                  disabled={!docName.trim() || !fileDataUrl || isUploading}
                  className="min-h-[40px] bg-blue-600 hover:bg-blue-500 disabled:bg-blue-300 text-white px-5 py-2 rounded-xl text-xs sm:text-sm font-bold shadow-md transition-all active:scale-[0.98] c2s-btn-tap cursor-pointer"
                >
                  שמור מסמך בפאוץ&apos;
                </button>
              </div>
            </div>
          )}

          {/* Search & Category Filter Bar */}
          <div className="p-3 sm:p-4 border-b border-slate-100 bg-slate-50/70 space-y-2.5 shrink-0">
            {/* Search Input */}
            <div className="relative">
              <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="חפש במסמכים לפי שם, חברת תעופה, מלון או הערה..."
                className="w-full min-h-[40px] bg-white border border-slate-200 rounded-xl pr-9 pl-8 py-2 text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  aria-label="נקה חיפוש"
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Category Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar text-xs">
              {DOCUMENT_CATEGORIES.map((cat) => {
                const isSelected = selectedCategory === cat.id;
                const count = cat.id === 'all' 
                  ? documents.length 
                  : documents.filter(d => d.category === cat.id).length;

                return (
                  <button
                    key={cat.id}
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`min-h-[34px] flex items-center gap-1.5 px-3 py-1.5 rounded-full font-bold whitespace-nowrap transition-all border cursor-pointer c2s-btn-tap active:scale-[0.98] ${
                      isSelected
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span>{cat.icon}</span>
                    <span>{cat.label}</span>
                    {count > 0 && (
                      <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold tabular-nums ${
                        isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                      }`}>
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Document Cards Grid */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5">
            {filteredDocuments.length === 0 ? (
              <div className="text-center py-12 px-4 flex flex-col items-center justify-center">
                <div className="w-16 h-16 rounded-3xl bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
                  <span className="text-3xl">👝</span>
                </div>
                <h3 className="font-bold text-slate-800 text-sm sm:text-base mb-1">
                  {documents.length === 0 ? 'הפאוץ\' שלכם ריק כרגע' : 'לא נמצאו מסמכים התואמים לחיפוש'}
                </h3>
                <p className="text-xs text-slate-500 max-w-sm mb-4 leading-relaxed">
                  {documents.length === 0 
                    ? 'שמרו כאן כרטיסי טיסה, אישורי הזמנה למלון, דרכונים, ביטוחי נסיעות וקבלות לאטרקציות, שיהיו נגישים תמיד בלחיצת כפתור אחת.'
                    : 'נסו לבחור קטגוריה אחרת או לנקות את מילות החיפוש.'}
                </p>
                <button
                  onClick={() => setIsAddingNew(true)}
                  className="min-h-[40px] bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm c2s-btn-tap active:scale-[0.98]"
                >
                  <Plus size={14} />
                  <span>הוסף מסמך ראשון לפאוץ&apos;</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {filteredDocuments.map((doc) => {
                  const badge = getCategoryBadge(doc.category);
                  const isPdf = doc.fileType === 'pdf' || doc.fileName.toLowerCase().endsWith('.pdf');

                  return (
                    <div
                      key={doc.id}
                      className="bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 shadow-xs hover:border-blue-300 hover:shadow-md transition-all flex flex-col justify-between group"
                    >
                      {/* Top Row: Category & Action icons */}
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md border ${badge.color}`}>
                            {badge.icon}
                            <span>{badge.label}</span>
                          </span>

                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => setPreviewDoc(doc)}
                              className="w-8 h-8 flex items-center justify-center text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer c2s-btn-tap"
                              title="צפה במסמך"
                              aria-label="צפה במסמך"
                            >
                              <Eye size={15} />
                            </button>
                            <button
                              onClick={() => downloadDataUrl(doc.dataUrl, doc.fileName || doc.name)}
                              className="w-8 h-8 flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer c2s-btn-tap"
                              title="הורד קובץ"
                              aria-label="הורד קובץ"
                            >
                              <Download size={15} />
                            </button>
                            <button
                              onClick={() => {
                                if (window.confirm(`האם אתה בטוח שברצונך למחוק את המסמך "${doc.name}" מהפאוץ'?`)) {
                                  onDeleteDocument(doc.id);
                                }
                              }}
                              className="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer c2s-btn-tap"
                              title="מחק מסמך"
                              aria-label="מחק מסמך"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>

                        {/* Title & File details */}
                        <div 
                          onClick={() => setPreviewDoc(doc)}
                          className="cursor-pointer group-hover:text-blue-600 transition-colors"
                        >
                          <h4 className="font-black text-slate-900 text-sm leading-snug truncate">
                            {doc.name}
                          </h4>
                          <p className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5 truncate tabular-nums">
                            <span>{isPdf ? '📄 מסמך PDF' : '🖼️ תמונה'}</span>
                            {doc.fileSize && <span dir="ltr">• {formatFileSize(doc.fileSize)}</span>}
                          </p>
                        </div>

                        {/* Dates info if available */}
                        {doc.dates && (doc.dates.departure || doc.dates.checkIn || doc.dates.date) && (
                          <div className="mt-2 bg-slate-50 p-2 rounded-xl text-[11px] text-slate-600 space-y-0.5 tabular-nums">
                            {doc.dates.departure && (
                              <p className="flex items-center gap-1 truncate">
                                <span>🛫 המראה:</span>
                                <strong dir="ltr">{doc.dates.departure}</strong>
                              </p>
                            )}
                            {doc.dates.arrival && (
                              <p className="flex items-center gap-1 truncate text-slate-500">
                                <span>🛬 נחיתה:</span>
                                <strong dir="ltr">{doc.dates.arrival}</strong>
                              </p>
                            )}
                            {doc.dates.checkIn && (
                              <p className="flex items-center gap-1 truncate">
                                <span>🏨 צ&apos;ק-אין:</span>
                                <strong dir="ltr">{doc.dates.checkIn}</strong>
                              </p>
                            )}
                            {doc.dates.checkOut && (
                              <p className="flex items-center gap-1 truncate text-slate-500">
                                <span>🚪 צ&apos;ק-אאוט:</span>
                                <strong dir="ltr">{doc.dates.checkOut}</strong>
                              </p>
                            )}
                          </div>
                        )}

                        {/* Notes if any */}
                        {doc.notes && (
                          <p className="text-[11px] text-slate-500 mt-2 line-clamp-2 leading-relaxed">
                            {doc.notes}
                          </p>
                        )}
                      </div>

                      {/* Bottom row: Thumbnail / Open Button */}
                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between">
                        {doc.price ? (
                          <span className="text-xs font-bold text-slate-700 tabular-nums" dir="ltr">
                            ₪{doc.price.toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400 tabular-nums">
                            נוסף <span dir="ltr">{new Date(doc.uploadedAt).toLocaleDateString('he-IL')}</span>
                          </span>
                        )}

                        <button
                          onClick={() => setPreviewDoc(doc)}
                          className="min-h-[34px] text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-xl transition-colors flex items-center gap-1 cursor-pointer c2s-btn-tap active:scale-[0.98]"
                        >
                          <Eye size={13} />
                          <span>צפה במסמך</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="p-3 sm:p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between shrink-0 text-xs text-slate-500">
            <span>טיפ: כל המסמכים נשמרים ומסונכרנים בענן לחשבונך.</span>
            <button
              onClick={onClose}
              className="min-h-[38px] px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl font-bold cursor-pointer transition-colors c2s-btn-tap active:scale-[0.98]"
            >
              סגור
            </button>
          </div>
        </div>
      </div>

      {/* Full-Screen Document Viewer */}
      <DocumentViewerModal
        isOpen={previewDoc !== null}
        document={previewDoc}
        onClose={() => setPreviewDoc(null)}
      />
    </>
  );
}
