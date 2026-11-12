'use client';

import React, { useState, useRef } from 'react';
import { 
  Menu, 
  Plane, 
  MapPin, 
  Plus, 
  X, 
  Wallet, 
  Utensils, 
  Hotel, 
  Car, 
  ShieldCheck, 
  Ticket, 
  Edit2, 
  Trash2, 
  Calendar, 
  Coins, 
  ArrowRight,
  ShoppingBag,
  Sparkles,
  Check,
  Upload, 
  Image as ImageIcon,
  FileText,
  Eye,
  Paperclip,
  Download,
  AlertCircle,
  FileCheck,
  ChevronLeft,
  Clock
} from 'lucide-react';
import { useApp } from '@/context/TransactionContext';
import { useSidebar } from '@/context/SidebarContext';
import Logo from '@/components/Logo';
import UnifiedHeader from '@/components/UnifiedHeader';
import TravelDocumentPouchModal, { TripDocumentItem } from '@/components/TravelDocumentPouchModal';
import DocumentViewerModal, { DocumentViewerItem } from '@/components/DocumentViewerModal';
import { compressImage, readFileAsDataUrl, formatFileSize, downloadDataUrl } from '@/lib/fileUtils';

const PRESET_TRIP_IMAGES = [
  {
    id: 'beach',
    label: 'חופים ואיים',
    icon: '🌴',
    url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'plane',
    label: 'טיסה בשמיים',
    icon: '✈️',
    url: 'https://images.unsplash.com/photo-1436491865332-7a61a109cc05?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'japan',
    label: 'יפן ואסיה',
    icon: '⛩️',
    url: 'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'europe',
    label: 'אירופה קלאסית',
    icon: '🗼',
    url: 'https://images.unsplash.com/photo-1502602898657-3e907600bb8e?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'usa',
    label: 'ניו יורק ועיר',
    icon: '🗽',
    url: 'https://images.unsplash.com/photo-1496442226666-8d4d0e62e6e9?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'mountains',
    label: 'הרים וטבע',
    icon: '🏔️',
    url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'greece',
    label: 'יוון והאיים',
    icon: '🏛️',
    url: 'https://images.unsplash.com/photo-1533105079780-92b9be482077?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'safari',
    label: 'ספארי ומדבר',
    icon: '🦁',
    url: 'https://images.unsplash.com/photo-1516426122078-c23e76319801?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'roadtrip',
    label: 'רוד טריפ',
    icon: '🚗',
    url: 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'london',
    label: 'לונדון ובריטניה',
    icon: '💂',
    url: 'https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?auto=format&fit=crop&w=800&q=80'
  }
];

export default function TravelPage() {
  const { 
    trips, 
    addTrip, 
    updateTrip, 
    deleteTrip, 
    addTripExpense, 
    updateTripExpense, 
    deleteTripExpense,
    addTripDocument,
    deleteTripDocument
  } = useApp();
  const { toggle } = useSidebar();
  
  // New Trip State
  const [isNewTripOpen, setIsNewTripOpen] = useState(false);
  const [newTripDest, setNewTripDest] = useState('');
  const [newTripBudget, setNewTripBudget] = useState('');
  const [newTripStartDate, setNewTripStartDate] = useState('');
  const [newTripEndDate, setNewTripEndDate] = useState('');
  const [newTripImage, setNewTripImage] = useState<string>(PRESET_TRIP_IMAGES[0].url);

  // Active Trip State
  const [activeTripId, setActiveTripId] = useState<number | null>(null);

  // Edit Trip (Budget & Details) State
  const [editingTripId, setEditingTripId] = useState<number | null>(null);
  const [isEditTripOpen, setIsEditTripOpen] = useState(false);
  const [editTripDest, setEditTripDest] = useState('');
  const [editTripBudget, setEditTripBudget] = useState('');
  const [editTripStartDate, setEditTripStartDate] = useState('');
  const [editTripEndDate, setEditTripEndDate] = useState('');
  const [editTripImage, setEditTripImage] = useState<string>('');

  // Add Expense State
  const [isExpenseOpen, setIsExpenseOpen] = useState(false);
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseCategory, setExpenseCategory] = useState('טיסות');
  const [expenseDesc, setExpenseDesc] = useState('');
  const [expenseNotes, setExpenseNotes] = useState('');
  
  // Specialized Flight & Hotel Fields
  const [flightDep, setFlightDep] = useState('');
  const [flightArr, setFlightArr] = useState('');
  const [hotelCheckIn, setHotelCheckIn] = useState('');
  const [hotelCheckOut, setHotelCheckOut] = useState('');

  // Attached File State (for Add Expense)
  const [attachmentDataUrl, setAttachmentDataUrl] = useState('');
  const [attachmentFileName, setAttachmentFileName] = useState('');
  const [attachmentFileType, setAttachmentFileType] = useState<'pdf' | 'image'>('image');
  const [attachmentFileSize, setAttachmentFileSize] = useState(0);
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const [attachmentError, setAttachmentError] = useState('');

  // Edit Expense State
  const [editingExpenseId, setEditingExpenseId] = useState<number | null>(null);
  const [editExpenseAmount, setEditExpenseAmount] = useState('');
  const [editExpenseCategory, setEditExpenseCategory] = useState('');
  const [editExpenseDesc, setEditExpenseDesc] = useState('');
  const [editExpenseNotes, setEditExpenseNotes] = useState('');
  const [editFlightDep, setEditFlightDep] = useState('');
  const [editFlightArr, setEditFlightArr] = useState('');
  const [editHotelCheckIn, setEditHotelCheckIn] = useState('');
  const [editHotelCheckOut, setEditHotelCheckOut] = useState('');
  const [editAttachmentDataUrl, setEditAttachmentDataUrl] = useState('');
  const [editAttachmentFileName, setEditAttachmentFileName] = useState('');
  const [editAttachmentFileType, setEditAttachmentFileType] = useState<'pdf' | 'image'>('image');
  const [editAttachmentFileSize, setEditAttachmentFileSize] = useState(0);
  const [isEditUploadingAttachment, setIsEditUploadingAttachment] = useState(false);

  // Document Pouch State
  const [isPouchOpen, setIsPouchOpen] = useState(false);
  
  // Document Full Screen Viewer State
  const [viewerDoc, setViewerDoc] = useState<DocumentViewerItem | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const editFileInputRef = useRef<HTMLInputElement>(null);

  const expenseCategories = [
    { name: 'טיסות', icon: <Plane size={15} /> },
    { name: 'מלונות', icon: <Hotel size={15} /> },
    { name: 'אוכל ומסעדות', icon: <Utensils size={15} /> },
    { name: 'תחבורה ורכב', icon: <Car size={15} /> },
    { name: 'בילויים ואטרקציות', icon: <Ticket size={15} /> },
    { name: 'קניות ושופינג', icon: <ShoppingBag size={15} /> },
    { name: 'ביטוח נסיעות', icon: <ShieldCheck size={15} /> },
    { name: 'שונות / לא צפוי', icon: <MapPin size={15} /> }
  ];

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>, isEdit: boolean = false) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        const base64 = reader.result as string;
        if (isEdit) {
          setEditTripImage(base64);
        } else {
          setNewTripImage(base64);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleFileUploadForExpense = async (e: React.ChangeEvent<HTMLInputElement>, isEdit: boolean = false) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const isImage = file.type.startsWith('image/');

    if (!isPdf && !isImage) {
      if (isEdit) {
        alert('אנא בחר קובץ תמונה (JPG, PNG) או מסמך PDF');
      } else {
        setAttachmentError('אנא בחר קובץ תמונה או מסמך PDF');
      }
      return;
    }

    if (isEdit) {
      setIsEditUploadingAttachment(true);
      try {
        setEditAttachmentFileName(file.name);
        setEditAttachmentFileSize(file.size);
        setEditAttachmentFileType(isPdf ? 'pdf' : 'image');

        if (isPdf) {
          const dataUrl = await readFileAsDataUrl(file);
          setEditAttachmentDataUrl(dataUrl);
        } else {
          const compressed = await compressImage(file, 1400, 0.82);
          setEditAttachmentDataUrl(compressed);
        }
      } catch (err) {
        console.error(err);
        alert('שגיאה בקריאת הקובץ');
      } finally {
        setIsEditUploadingAttachment(false);
      }
    } else {
      setIsUploadingAttachment(true);
      setAttachmentError('');
      try {
        setAttachmentFileName(file.name);
        setAttachmentFileSize(file.size);
        setAttachmentFileType(isPdf ? 'pdf' : 'image');

        if (isPdf) {
          const dataUrl = await readFileAsDataUrl(file);
          setAttachmentDataUrl(dataUrl);
        } else {
          const compressed = await compressImage(file, 1400, 0.82);
          setAttachmentDataUrl(compressed);
        }
      } catch (err) {
        console.error(err);
        setAttachmentError('שגיאה בקריאת הקובץ');
      } finally {
        setIsUploadingAttachment(false);
      }
    }
  };

  const handleCreateTrip = () => {
    if (!newTripDest.trim() || !newTripBudget || !newTripStartDate || !newTripEndDate) return;
    
    addTrip({ 
      destination: newTripDest.trim(), 
      budget: parseFloat(newTripBudget),
      startDate: newTripStartDate,
      endDate: newTripEndDate,
      image: newTripImage || PRESET_TRIP_IMAGES[0].url,
      documents: []
    });

    setNewTripDest('');
    setNewTripBudget('');
    setNewTripStartDate('');
    setNewTripEndDate('');
    setNewTripImage(PRESET_TRIP_IMAGES[0].url);
    setIsNewTripOpen(false);
  };

  const handleOpenEditTrip = (trip: any, e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
    }
    setEditingTripId(trip.id);
    setEditTripDest(trip.destination || '');
    setEditTripBudget(trip.budget ? String(trip.budget) : '');
    setEditTripStartDate(trip.startDate || '');
    setEditTripEndDate(trip.endDate || '');
    setEditTripImage(trip.image || PRESET_TRIP_IMAGES[0].url);
    setIsEditTripOpen(true);
  };

  const handleSaveEditTrip = () => {
    const targetId = editingTripId ?? activeTripId;
    if (!targetId || !editTripBudget) return;
    const current = trips.find((t: any) => t.id === targetId);
    updateTrip(targetId, {
      destination: editTripDest.trim() || current?.destination,
      budget: parseFloat(editTripBudget) || current?.budget || 0,
      startDate: editTripStartDate || current?.startDate,
      endDate: editTripEndDate || current?.endDate,
      image: editTripImage || current?.image
    });
    setIsEditTripOpen(false);
    setEditingTripId(null);
  };

  const handleDeleteTrip = (tripId: number, destinationName: string, e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
    }
    if (window.confirm(`האם אתה בטוח שברצונך למחוק את תקציב הטיול ל"${destinationName}"?`)) {
      deleteTrip(tripId);
      if (activeTripId === tripId) {
        setActiveTripId(null);
      }
      if (editingTripId === tripId) {
        setEditingTripId(null);
      }
      setIsEditTripOpen(false);
    }
  };

  const handleDeleteActiveTrip = () => {
    const targetId = editingTripId ?? activeTripId;
    if (!targetId) return;
    const current = trips.find((t: any) => t.id === targetId);
    handleDeleteTrip(targetId, current?.destination || '');
  };



  const handleAddExpense = () => {
    if (!expenseAmount || !expenseCategory || !activeTripId) return;

    const expenseId = Date.now();
    const priceNum = parseFloat(expenseAmount);
    let docId: string | undefined = undefined;

    // If an attachment was provided, automatically save it into the Travel Document Pouch!
    if (attachmentDataUrl) {
      docId = `doc-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      
      const categoryDocMap: Record<string, 'flight' | 'hotel' | 'passport' | 'insurance' | 'attraction' | 'other'> = {
        'טיסות': 'flight',
        'מלונות': 'hotel',
        'ביטוח נסיעות': 'insurance',
        'בילויים ואטרקציות': 'attraction'
      };

      const docCategory = categoryDocMap[expenseCategory] || 'other';
      const docName = expenseDesc.trim() || (
        expenseCategory === 'טיסות' ? `כרטיס טיסה - ${activeTrip?.destination || ''}` :
        expenseCategory === 'מלונות' ? `אישור מלון - ${activeTrip?.destination || ''}` :
        `קבלה - ${expenseCategory}`
      );

      const newDoc: TripDocumentItem = {
        id: docId,
        name: docName,
        category: docCategory,
        fileType: attachmentFileType,
        fileName: attachmentFileName || (attachmentFileType === 'pdf' ? `${docName}.pdf` : `${docName}.jpg`),
        fileSize: attachmentFileSize,
        dataUrl: attachmentDataUrl,
        uploadedAt: new Date().toISOString(),
        notes: expenseNotes.trim() || undefined,
        price: priceNum,
        linkedExpenseId: expenseId,
        dates: {
          departure: expenseCategory === 'טיסות' ? flightDep || undefined : undefined,
          arrival: expenseCategory === 'טיסות' ? flightArr || undefined : undefined,
          checkIn: expenseCategory === 'מלונות' ? hotelCheckIn || undefined : undefined,
          checkOut: expenseCategory === 'מלונות' ? hotelCheckOut || undefined : undefined
        }
      };

      addTripDocument(activeTripId, newDoc);
    }

    addTripExpense(activeTripId, {
      id: expenseId,
      amount: priceNum,
      category: expenseCategory,
      description: expenseDesc.trim(),
      notes: expenseNotes.trim() || undefined,
      departureDate: expenseCategory === 'טיסות' ? flightDep || undefined : undefined,
      arrivalDate: expenseCategory === 'טיסות' ? flightArr || undefined : undefined,
      checkInDate: expenseCategory === 'מלונות' ? hotelCheckIn || undefined : undefined,
      checkOutDate: expenseCategory === 'מלונות' ? hotelCheckOut || undefined : undefined,
      hasAttachment: !!attachmentDataUrl,
      documentId: docId,
      attachment: attachmentDataUrl ? {
        fileName: attachmentFileName,
        fileType: attachmentFileType,
        fileSize: attachmentFileSize,
        dataUrl: attachmentDataUrl
      } : undefined
    });

    // Reset Form
    setExpenseAmount('');
    setExpenseCategory('טיסות');
    setExpenseDesc('');
    setExpenseNotes('');
    setFlightDep('');
    setFlightArr('');
    setHotelCheckIn('');
    setHotelCheckOut('');
    setAttachmentDataUrl('');
    setAttachmentFileName('');
    setAttachmentFileSize(0);
    setAttachmentError('');
    setIsExpenseOpen(false);
  };

  const handleOpenEditExpense = (expense: any) => {
    setEditingExpenseId(expense.id);
    setEditExpenseAmount(String(expense.amount));
    setEditExpenseCategory(expense.category || '');
    setEditExpenseDesc(expense.description || '');
    setEditExpenseNotes(expense.notes || '');
    setEditFlightDep(expense.departureDate || '');
    setEditFlightArr(expense.arrivalDate || '');
    setEditHotelCheckIn(expense.checkInDate || '');
    setEditHotelCheckOut(expense.checkOutDate || '');

    if (expense.attachment) {
      setEditAttachmentDataUrl(expense.attachment.dataUrl || '');
      setEditAttachmentFileName(expense.attachment.fileName || '');
      setEditAttachmentFileType(expense.attachment.fileType || 'image');
      setEditAttachmentFileSize(expense.attachment.fileSize || 0);
    } else {
      setEditAttachmentDataUrl('');
      setEditAttachmentFileName('');
      setEditAttachmentFileType('image');
      setEditAttachmentFileSize(0);
    }
  };

  const handleSaveEditExpense = () => {
    if (!activeTripId || !editingExpenseId || !editExpenseAmount || !editExpenseCategory) return;
    
    updateTripExpense(activeTripId, editingExpenseId, {
      amount: parseFloat(editExpenseAmount),
      category: editExpenseCategory,
      description: editExpenseDesc.trim(),
      notes: editExpenseNotes.trim() || undefined,
      departureDate: editExpenseCategory === 'טיסות' ? editFlightDep || undefined : undefined,
      arrivalDate: editExpenseCategory === 'טיסות' ? editFlightArr || undefined : undefined,
      checkInDate: editExpenseCategory === 'מלונות' ? editHotelCheckIn || undefined : undefined,
      checkOutDate: editExpenseCategory === 'מלונות' ? editHotelCheckOut || undefined : undefined,
      hasAttachment: !!editAttachmentDataUrl,
      attachment: editAttachmentDataUrl ? {
        fileName: editAttachmentFileName,
        fileType: editAttachmentFileType,
        fileSize: editAttachmentFileSize,
        dataUrl: editAttachmentDataUrl
      } : undefined
    });
    setEditingExpenseId(null);
  };

  const handleDeleteExpense = (expenseId: number) => {
    if (!activeTripId) return;
    if (window.confirm('האם למחוק הוצאה זו?')) {
      deleteTripExpense(activeTripId, expenseId);
    }
  };

  // Find linked document for an expense
  const getExpenseDocument = (exp: any): DocumentViewerItem | null => {
    if (exp.attachment && exp.attachment.dataUrl) {
      return {
        name: exp.description || exp.category,
        category: exp.category,
        fileType: exp.attachment.fileType || 'image',
        fileName: exp.attachment.fileName || 'document',
        dataUrl: exp.attachment.dataUrl,
        notes: exp.notes,
        dates: {
          departure: exp.departureDate,
          arrival: exp.arrivalDate,
          checkIn: exp.checkInDate,
          checkOut: exp.checkOutDate
        }
      };
    }
    if (exp.documentId && activeTrip?.documents) {
      const found = activeTrip.documents.find((d: any) => d.id === exp.documentId);
      if (found) {
        return {
          name: found.name,
          category: found.category,
          fileType: found.fileType,
          fileName: found.fileName,
          dataUrl: found.dataUrl,
          notes: found.notes,
          dates: found.dates
        };
      }
    }
    return null;
  };

  const activeTrip = trips.find(t => t.id === activeTripId);
  
  let daysLength = 1;
  let remainingBudget = 0;
  let dailyBudget = 0;
  let totalSpent = 0;
  const tripDocuments: TripDocumentItem[] = activeTrip && Array.isArray(activeTrip.documents) ? activeTrip.documents : [];
  
  if (activeTrip) {
    const start = new Date(activeTrip.startDate);
    const end = new Date(activeTrip.endDate);
    const diffTime = Math.abs(end.getTime() - start.getTime());
    daysLength = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
    if (isNaN(daysLength) || daysLength <= 0) daysLength = 1;
    
    const curExpenses = Array.isArray(activeTrip.expenses) ? activeTrip.expenses : [];
    totalSpent = curExpenses.reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0);
    remainingBudget = activeTrip.budget - totalSpent;
    dailyBudget = remainingBudget / daysLength;
  }

  return (
    <div className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-4 md:space-y-6 pb-24 md:pb-8">
      
      {/* Unified Header */}
      {!activeTrip ? (
        <UnifiedHeader
          title="תקציב טיולים וחו״ל"
          subtitle="תכנון ומעקב הוצאות לחופשות ויעדים בעולם"
          icon={<Plane className="text-blue-600 shrink-0" size={20} />}
          onAdd={() => setIsNewTripOpen(true)}
          addLabel="יעד חדש"
          addTitle="הוספת יעד טיול חדש"
        />
      ) : (
        <UnifiedHeader
          title={activeTrip.destination}
          subtitle={`${daysLength} ימים`}
          icon={<Plane className="text-blue-600 shrink-0" size={20} />}
          onBack={() => setActiveTripId(null)}
          action={
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button 
                type="button"
                onClick={() => setIsPouchOpen(true)}
                className="c2s-btn-tap min-h-[40px] sm:min-h-[42px] bg-gradient-to-r from-slate-900 to-slate-800 text-white border border-slate-700 px-3 py-2 rounded-xl hover:bg-slate-700 font-bold text-xs transition-all flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500/40"
                title="פאוץ' מסמכים לחו״ל"
                aria-label="פאוץ' מסמכים לחו״ל"
              >
                <span>👝</span>
                <span className="hidden sm:inline">פאוץ&apos; מסמכים</span>
                <span className="bg-blue-500/30 text-blue-300 text-[10px] px-1.5 py-0.5 rounded-full font-bold tabular-nums">
                  {tripDocuments.length}
                </span>
              </button>
              <button 
                type="button"
                onClick={(e) => handleOpenEditTrip(activeTrip, e)}
                className="c2s-btn-tap min-h-[40px] sm:min-h-[42px] min-w-[40px] text-slate-700 bg-white border border-slate-200/90 px-3 py-2 rounded-xl hover:bg-slate-50 font-bold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30"
                title="ערוך תקציב ויעד"
                aria-label="ערוך תקציב ויעד"
              >
                <Edit2 size={14} />
                <span className="hidden sm:inline">עריכה</span>
              </button>
              <button 
                type="button"
                onClick={(e) => handleDeleteTrip(activeTrip.id, activeTrip.destination, e)}
                className="c2s-btn-tap min-h-[40px] sm:min-h-[42px] min-w-[40px] text-rose-600 border border-rose-200 bg-rose-50/70 px-3 py-2 rounded-xl hover:bg-rose-100 font-bold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/30"
                title="מחק יעד"
                aria-label="מחק יעד"
              >
                <Trash2 size={14} />
                <span className="hidden sm:inline">מחיקה</span>
              </button>
              <button 
                type="button"
                onClick={() => setActiveTripId(null)}
                className="c2s-btn-tap min-h-[40px] sm:min-h-[42px] min-w-[40px] text-blue-600 border border-blue-200 bg-blue-50/70 px-3 py-2 rounded-xl hover:bg-blue-100 font-bold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30"
                aria-label="חזור ליעדים"
              >
                <ArrowRight size={14} />
                <span className="hidden sm:inline">חזור ליעדים</span>
              </button>
            </div>
          }
        />
      )}

      {/* Content */}
      {!activeTrip ? (
        trips.length === 0 ? (
          <div className="bg-white border border-slate-200/80 p-8 sm:p-12 rounded-3xl shadow-xs text-center flex flex-col items-center justify-center">
            <div className="bg-blue-50 p-5 rounded-2xl mb-4 border border-blue-100">
              <MapPin size={40} className="text-blue-500" />
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-slate-900 mb-2">אין נסיעות מתוכננות כרגע</h2>
            <p className="text-slate-500 text-xs sm:text-sm max-w-md mb-6 leading-relaxed">
              הגדר יעד טיול, תאריכים ותקציב כולל. המערכת תחשב לך את התקציב היומי, תעקוב אחרי כל הוצאה, ותאחסן את כל כרטיסי הטיסה והמלונות בפאוץ&apos; הדיגיטלי שלך.
            </p>
            <button 
              type="button"
              onClick={() => setIsNewTripOpen(true)}
              className="c2s-btn-tap min-h-[48px] bg-blue-600 text-white px-6 py-3 rounded-2xl hover:bg-blue-700 font-black text-sm shadow-sm transition-all flex items-center gap-2 cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
            >
              <Plus size={18} />
              <span>פתח תקציב טיול ראשון</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
            {trips.map(trip => {
              const curExpenses = Array.isArray(trip.expenses) ? trip.expenses : [];
              const spent = curExpenses.reduce((sum: number, e: any) => sum + (Number(e.amount) || 0), 0);
              const percentage = Math.min((spent / (trip.budget || 1)) * 100, 100);
              const left = (trip.budget || 0) - spent;
              const docCount = Array.isArray(trip.documents) ? trip.documents.length : 0;

              return (
                <div 
                  key={trip.id} 
                  onClick={() => setActiveTripId(trip.id)}
                  className="bg-white border border-slate-200/80 rounded-3xl overflow-hidden shadow-xs cursor-pointer hover:border-blue-300 hover:shadow-md transition-all group flex flex-col relative"
                >
                  <div 
                    className="h-40 sm:h-44 bg-cover bg-center relative"
                    style={{ backgroundImage: `url(${trip.image || PRESET_TRIP_IMAGES[0].url})` }}
                  >
                    {/* Destination Action Buttons: Edit & Delete */}
                    <div className="absolute top-3 left-3 z-20 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => handleOpenEditTrip(trip, e)}
                        className="c2s-btn-tap min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900/75 hover:bg-slate-900 text-white backdrop-blur-md border border-white/20 transition-all flex items-center gap-1.5 text-xs font-bold shadow-xs cursor-pointer active:scale-95"
                        title="ערוך יעד"
                        aria-label={`ערוך יעד ${trip.destination}`}
                      >
                        <Edit2 size={13} />
                        <span>עריכה</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteTrip(trip.id, trip.destination, e)}
                        className="c2s-btn-tap min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-950/75 hover:bg-rose-600 text-white backdrop-blur-md border border-white/20 transition-all flex items-center gap-1.5 text-xs font-bold shadow-xs cursor-pointer active:scale-95"
                        title="מחק יעד"
                        aria-label={`מחק יעד ${trip.destination}`}
                      >
                        <Trash2 size={13} />
                        <span>מחיקה</span>
                      </button>
                    </div>

                    <div className="absolute inset-0 bg-gradient-to-t from-slate-900/85 via-slate-900/30 to-transparent flex items-end p-4 sm:p-5">
                      <div className="w-full flex items-center justify-between gap-2">
                        <h3 className="text-lg sm:text-xl font-black text-white flex items-center gap-1.5 drop-shadow-xs truncate">
                          <MapPin className="text-blue-400 shrink-0" size={18} /> 
                          <span className="truncate">{trip.destination}</span>
                        </h3>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {docCount > 0 && (
                            <span className="text-[10px] font-bold text-white bg-slate-800/80 border border-slate-600/80 px-2 py-0.5 rounded-full backdrop-blur-xs flex items-center gap-1 tabular-nums">
                              <span>👝</span>
                              <span>{docCount} מסמכים</span>
                            </span>
                          )}
                          {trip.startDate && trip.endDate && (
                            <span className="text-[11px] font-bold text-white/95 bg-black/45 px-2.5 py-1 rounded-full backdrop-blur-xs tabular-nums" dir="ltr">
                              {trip.startDate.slice(5)} - {trip.endDate.slice(5)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                  
                  <div className="p-4 sm:p-5 space-y-3.5 flex-1 flex flex-col justify-between tabular-nums">
                    <div className="flex justify-between items-center text-xs sm:text-sm">
                      <span className="font-bold text-slate-500">תקציב כולל:</span>
                      <span className="font-black text-slate-900 text-base sm:text-lg" dir="ltr">
                        ₪{(trip.budget || 0).toLocaleString()}
                      </span>
                    </div>

                    <div className="space-y-2">
                      <div className="flex justify-between text-xs sm:text-sm font-bold">
                        <span className="text-rose-600">
                          בוזבז: <span dir="ltr">₪{spent.toLocaleString()}</span>
                        </span>
                        <span className={left >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                          {left >= 0 ? (
                            <>נותר: <span dir="ltr">₪{left.toLocaleString()}</span></>
                          ) : (
                            <>חריגה: <span dir="ltr">₪{Math.abs(left).toLocaleString()}</span></>
                          )}
                        </span>
                      </div>
                      <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div 
                          className={`h-full transition-all duration-700 ease-out rounded-full ${percentage > 90 ? 'bg-rose-500' : percentage > 70 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                          style={{ width: `${percentage}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* Active Trip Detail View */
        <div className="space-y-4 sm:space-y-6">
          
          {/* Top KPI Cards */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            
            {/* 1. Remaining Budget Card */}
            <div className="bg-white border border-slate-200/80 p-4 sm:p-5 md:p-6 rounded-2xl sm:rounded-3xl shadow-xs text-center flex flex-col justify-between min-w-0 relative group tabular-nums">
              <button
                type="button"
                onClick={() => handleOpenEditTrip(activeTrip)}
                className="c2s-btn-tap absolute top-2.5 left-2.5 min-w-[38px] min-h-[38px] sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center text-slate-400 hover:text-blue-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                title="ערוך תקציב"
                aria-label="ערוך תקציב"
              >
                <Edit2 size={15} />
              </button>

              <div>
                <p className="text-[11px] sm:text-xs text-slate-500 font-bold mb-0.5">
                  תקציב נותר
                </p>
                <p 
                  className={`text-xl sm:text-2xl md:text-4xl font-black tracking-tight truncate my-1 ${
                    remainingBudget >= 0 ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                  dir="ltr"
                  title={`₪${Math.max(0, remainingBudget).toLocaleString()}`}
                >
                  ₪{Math.max(0, remainingBudget).toLocaleString()}
                </p>
                <div className="text-[10px] sm:text-xs text-slate-500 font-medium mb-2">
                  מתוך <span dir="ltr">₪{(activeTrip.budget || 0).toLocaleString()}</span>
                </div>
              </div>

              <div className="inline-block bg-emerald-50 text-emerald-700 text-[10px] sm:text-xs font-bold px-2.5 sm:px-3 py-1 rounded-full truncate border border-emerald-200/60 max-w-full">
                <span dir="ltr">₪{Math.round(Math.max(0, dailyBudget)).toLocaleString()}</span> ליום ({daysLength} ימים)
              </div>
            </div>

            {/* 2. Add Expense Button Card */}
            <button
              type="button"
              onClick={() => setIsExpenseOpen(true)}
              className="c2s-btn-tap bg-blue-600 hover:bg-blue-700 text-white p-4 sm:p-5 md:p-6 rounded-2xl sm:rounded-3xl shadow-xs text-center flex flex-col items-center justify-center cursor-pointer transition-all group select-none min-w-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
            >
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-white/15 flex items-center justify-center mb-2 group-hover:scale-110 transition-transform">
                <Plus size={24} className="text-white" />
              </div>
              <p className="font-black text-xs sm:text-base">הוסף הוצאת טיול</p>
              <p className="text-[10px] sm:text-xs text-blue-100 font-medium mt-0.5 hidden sm:block">
                ירד אוטומטית מתקציב הנסיעה
              </p>
            </button>
          </div>

          {/* Expenses Breakdown Card */}
          <div className="bg-white border border-slate-200/80 rounded-2xl sm:rounded-3xl shadow-xs overflow-hidden">
            <div className="p-3.5 sm:p-4 border-b border-slate-100 bg-slate-50/80 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Wallet size={18} className="text-blue-600 shrink-0" />
                <h3 className="font-black text-slate-900 text-xs sm:text-base truncate">
                  פירוט הוצאות ({activeTrip.destination})
                </h3>
              </div>
              <span className="text-xs font-bold text-slate-600 bg-white border border-slate-200 px-2.5 py-0.5 rounded-full tabular-nums shrink-0">
                {activeTrip.expenses?.length || 0} הוצאות
              </span>
            </div>

            <div className="p-0">
              {(!activeTrip.expenses || activeTrip.expenses.length === 0) ? (
                <div className="text-center py-12 px-4 text-slate-500 text-xs sm:text-sm flex flex-col items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100">
                    <Wallet size={20} />
                  </div>
                  <p className="font-bold text-slate-700">אין הוצאות רשומות ביעד זה עדיין</p>
                  <button
                    type="button"
                    onClick={() => setIsExpenseOpen(true)}
                    className="c2s-btn-tap min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs transition-all active:scale-[0.98] cursor-pointer"
                  >
                    + הוסף הוצאת טיול ראשונה
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {activeTrip.expenses.slice().reverse().map((exp: any) => {
                    const linkedDoc = getExpenseDocument(exp);

                    return (
                      <div 
                        key={exp.id} 
                        className="flex justify-between items-center p-3.5 sm:p-4 hover:bg-slate-50/80 transition-colors group gap-2"
                      >
                        <div className="min-w-0 flex-1 pr-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-bold text-xs sm:text-sm text-slate-900 truncate">
                              {exp.category}
                            </p>
                            {exp.description && (
                              <span className="text-xs text-slate-600 font-medium truncate">
                                • {exp.description}
                              </span>
                            )}
                            {/* Clickable Attachment Badge */}
                            {linkedDoc && (
                              <button
                                type="button"
                                onClick={() => setViewerDoc(linkedDoc)}
                                className="c2s-btn-tap min-h-[30px] inline-flex items-center gap-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] sm:text-[11px] font-bold px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                                title="לחץ לצפייה בכרטיס / שובר המצורף"
                              >
                                <Paperclip size={11} className="text-blue-600" />
                                <span>{exp.category === 'טיסות' ? 'כרטיס טיסה' : exp.category === 'מלונות' ? 'שובר מלון' : 'מסמך מצורף'}</span>
                              </button>
                            )}
                          </div>

                          {/* Extra Flight / Hotel Dates */}
                          {(exp.departureDate || exp.checkInDate) && (
                            <p className="text-[11px] text-slate-500 truncate mt-1 flex items-center gap-2 flex-wrap tabular-nums">
                              {exp.departureDate && <span>🛫 המראה: <span dir="ltr">{exp.departureDate}</span></span>}
                              {exp.arrivalDate && <span>🛬 נחיתה: <span dir="ltr">{exp.arrivalDate}</span></span>}
                              {exp.checkInDate && <span>🏨 צ׳ק-אין: <span dir="ltr">{exp.checkInDate}</span></span>}
                              {exp.checkOutDate && <span>🚪 צ׳ק-אאוט: <span dir="ltr">{exp.checkOutDate}</span></span>}
                            </p>
                          )}

                          {exp.notes && (
                            <p className="text-[11px] text-slate-500 truncate mt-0.5">
                              הערה: {exp.notes}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                          <span className="font-black text-xs sm:text-base text-rose-600 tabular-nums" dir="ltr">
                            -₪{(Number(exp.amount) || 0).toLocaleString()}
                          </span>

                          {/* Action Buttons: View, Edit & Delete */}
                          <div className="flex items-center gap-1 border-r border-slate-200 pr-1.5 sm:pr-2">
                            {linkedDoc && (
                              <button
                                type="button"
                                onClick={() => setViewerDoc(linkedDoc)}
                                className="c2s-btn-tap min-w-[38px] min-h-[38px] sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center text-blue-600 hover:bg-blue-50 rounded-xl transition-colors cursor-pointer"
                                title="צפה במסמך המצורף"
                                aria-label="צפה במסמך המצורף"
                              >
                                <Eye size={15} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenEditExpense(exp)}
                              className="c2s-btn-tap min-w-[38px] min-h-[38px] sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-colors cursor-pointer"
                              title="ערוך הוצאה"
                              aria-label={`ערוך הוצאה ${exp.description || exp.category}`}
                            >
                              <Edit2 size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteExpense(exp.id)}
                              className="c2s-btn-tap min-w-[38px] min-h-[38px] sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                              title="מחק הוצאה"
                              aria-label={`מחק הוצאה ${exp.description || exp.category}`}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Total Spent Footer */}
            {activeTrip.expenses && activeTrip.expenses.length > 0 && (
              <div className="p-3.5 sm:p-4 bg-slate-50/80 border-t border-slate-100 flex justify-between items-center text-xs sm:text-sm font-bold text-slate-700 tabular-nums">
                <span>סך כל ההוצאות בטיול:</span>
                <span className="font-black text-slate-900 text-sm sm:text-base" dir="ltr">
                  ₪{totalSpent.toLocaleString()}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* New Trip Modal */}
      {isNewTripOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-3.5 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          data-modal="true"
        >
          <div className="bg-white rounded-3xl w-full max-w-sm sm:max-w-md overflow-y-auto max-h-[92dvh] my-auto shrink-0 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex justify-between items-center p-4 border-b border-slate-100 bg-slate-50/80">
              <h2 className="font-black text-slate-900 text-sm sm:text-base">יעד טיול חדש</h2>
              <button
                type="button"
                onClick={() => setIsNewTripOpen(false)}
                className="c2s-btn-tap min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
                aria-label="סגור"
              >
                <X size={18}/>
              </button>
            </div>
            <div className="p-4 sm:p-5 space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">יעד / מדינה</label>
                <input 
                  type="text" 
                  value={newTripDest} 
                  onChange={e => setNewTripDest(e.target.value)} 
                  placeholder="לדוגמה: יפן, אפריל 2027" 
                  className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" 
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">תקציב כולל לטיול (₪)</label>
                <input 
                  type="number" 
                  value={newTripBudget} 
                  onChange={e => setNewTripBudget(e.target.value)} 
                  placeholder="50000"
                  className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-black text-slate-900 tabular-nums focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" 
                  dir="ltr"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5">המראה / התחלה</label>
                  <input 
                    type="date" 
                    value={newTripStartDate} 
                    onChange={e => setNewTripStartDate(e.target.value)} 
                    className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 tabular-nums focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" 
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5">נחיתה / סיום</label>
                  <input 
                    type="date" 
                    value={newTripEndDate} 
                    onChange={e => setNewTripEndDate(e.target.value)} 
                    className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 tabular-nums focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" 
                    dir="ltr"
                  />
                </div>
              </div>

              {/* Image Picker for New Trip */}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <ImageIcon size={14} className="text-blue-600" />
                    <span>תמונת רקע ליעד</span>
                  </span>
                  <span className="text-[11px] text-slate-500 font-normal">בחר או העלה מהגלריה</span>
                </label>

                {/* Upload Button & Preview */}
                <div className="flex items-center gap-3 mb-2.5 p-2.5 bg-slate-50 border border-slate-200/80 rounded-2xl">
                  <div 
                    className="w-14 h-14 rounded-xl bg-cover bg-center border border-slate-200 shrink-0 relative overflow-hidden shadow-2xs"
                    style={{ backgroundImage: `url(${newTripImage})` }}
                  >
                    <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
                      <Check size={16} className="text-white drop-shadow-xs" />
                    </div>
                  </div>
                  
                  <div className="flex-1 min-w-0">
                    <label className="c2s-btn-tap min-h-[42px] flex items-center justify-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-xl text-xs font-bold cursor-pointer transition-colors shadow-2xs">
                      <Upload size={14} className="text-blue-600" />
                      <span>העלה תמונה מהגלריה</span>
                      <input 
                        type="file" 
                        accept="image/*" 
                        onChange={(e) => handleImageUpload(e, false)} 
                        className="sr-only" 
                      />
                    </label>
                    <span className="text-[10px] text-slate-500 block mt-1 text-center">
                      תומך בכל קובץ תמונה מהמכשיר
                    </span>
                  </div>
                </div>

                {/* Preset Thumbnails */}
                <div>
                  <span className="text-[10px] font-bold text-slate-500 block mb-1.5">
                    תמונות יעדים פופולריות:
                  </span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {PRESET_TRIP_IMAGES.map((preset) => {
                      const isSelected = newTripImage === preset.url;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setNewTripImage(preset.url)}
                          className={`group relative rounded-xl overflow-hidden aspect-square border-2 transition-all cursor-pointer ${
                            isSelected 
                              ? 'border-blue-600 ring-2 ring-blue-500/30 scale-95' 
                              : 'border-slate-200 hover:border-slate-300'
                          }`}
                          title={preset.label}
                          aria-label={preset.label}
                        >
                          <div 
                            className="w-full h-full bg-cover bg-center"
                            style={{ backgroundImage: `url(${preset.url})` }}
                          />
                          <span className="absolute bottom-0.5 right-1 text-[9px] drop-shadow-xs">
                            {preset.icon}
                          </span>
                          {isSelected && (
                            <div className="absolute inset-0 bg-blue-600/35 flex items-center justify-center">
                              <div className="bg-blue-600 text-white p-0.5 rounded-full shadow-xs">
                                <Check size={11} strokeWidth={3} />
                              </div>
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <button 
                type="button"
                onClick={handleCreateTrip} 
                disabled={!newTripDest.trim() || !newTripBudget}
                className="c2s-btn-tap w-full min-h-[48px] bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white rounded-2xl py-3 font-black text-sm transition-all shadow-sm cursor-pointer active:scale-[0.98]"
              >
                פתיחת ארנק טיול
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Trip Modal */}
      {isEditTripOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-3.5 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          data-modal="true"
        >
          <div className="bg-white rounded-3xl w-full max-w-sm sm:max-w-md overflow-y-auto max-h-[92dvh] my-auto shrink-0 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex justify-between items-center p-4 border-b border-slate-100 bg-slate-50/80">
              <h2 className="font-black text-slate-900 text-sm sm:text-base">עריכת תקציב ויעד</h2>
              <button
                type="button"
                onClick={() => setIsEditTripOpen(false)}
                className="c2s-btn-tap min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
                aria-label="סגור"
              >
                <X size={18}/>
              </button>
            </div>
            <div className="p-4 sm:p-5 space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">יעד</label>
                <input 
                  type="text" 
                  value={editTripDest} 
                  onChange={e => setEditTripDest(e.target.value)} 
                  className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" 
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">תקציב כולל (₪)</label>
                <input 
                  type="number" 
                  value={editTripBudget} 
                  onChange={e => setEditTripBudget(e.target.value)} 
                  className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-black text-slate-900 tabular-nums focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" 
                  dir="ltr"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5">המראה</label>
                  <input 
                    type="date" 
                    value={editTripStartDate} 
                    onChange={e => setEditTripStartDate(e.target.value)} 
                    className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 tabular-nums focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" 
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5">נחיתה</label>
                  <input 
                    type="date" 
                    value={editTripEndDate} 
                    onChange={e => setEditTripEndDate(e.target.value)} 
                    className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 tabular-nums focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" 
                    dir="ltr"
                  />
                </div>
              </div>

              {/* Image Picker for Edit Trip */}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <ImageIcon size={14} className="text-blue-600" />
                    <span>תמונת רקע ליעד</span>
                  </span>
                  <span className="text-[11px] text-slate-500 font-normal">בחר או העלה מהגלריה</span>
                </label>

                {/* Upload Button & Preview */}
                <div className="flex items-center gap-3 mb-2.5 p-2.5 bg-slate-50 border border-slate-200/80 rounded-2xl">
                  <div 
                    className="w-14 h-14 rounded-xl bg-cover bg-center border border-slate-200 shrink-0 relative overflow-hidden shadow-2xs"
                    style={{ backgroundImage: `url(${editTripImage})` }}
                  >
                    <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
                      <Check size={16} className="text-white drop-shadow-xs" />
                    </div>
                  </div>
                  
                  <div className="flex-1 min-w-0">
                    <label className="c2s-btn-tap min-h-[42px] flex items-center justify-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-xl text-xs font-bold cursor-pointer transition-colors shadow-2xs">
                      <Upload size={14} className="text-blue-600" />
                      <span>העלה תמונה מהגלריה</span>
                      <input 
                        type="file" 
                        accept="image/*" 
                        onChange={(e) => handleImageUpload(e, true)} 
                        className="sr-only" 
                      />
                    </label>
                  </div>
                </div>

                {/* Preset Thumbnails */}
                <div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {PRESET_TRIP_IMAGES.map((preset) => {
                      const isSelected = editTripImage === preset.url;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setEditTripImage(preset.url)}
                          className={`group relative rounded-xl overflow-hidden aspect-square border-2 transition-all cursor-pointer ${
                            isSelected 
                              ? 'border-blue-600 ring-2 ring-blue-500/30 scale-95' 
                              : 'border-slate-200 hover:border-slate-300'
                          }`}
                          title={preset.label}
                          aria-label={preset.label}
                        >
                          <div 
                            className="w-full h-full bg-cover bg-center"
                            style={{ backgroundImage: `url(${preset.url})` }}
                          />
                          <span className="absolute bottom-0.5 right-1 text-[9px] drop-shadow-xs">
                            {preset.icon}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="pt-2 flex flex-col gap-2.5">
                <button 
                  type="button"
                  onClick={handleSaveEditTrip} 
                  disabled={!editTripBudget}
                  className="c2s-btn-tap w-full min-h-[48px] bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white rounded-2xl py-3 font-black text-sm transition-all shadow-sm cursor-pointer active:scale-[0.98]"
                >
                  שמור שינויים
                </button>
                <button 
                  type="button"
                  onClick={handleDeleteActiveTrip}
                  className="c2s-btn-tap w-full min-h-[44px] text-rose-600 hover:bg-rose-50 rounded-xl py-2.5 font-bold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 size={14} />
                  <span>מחק תקציב טיול זה</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Expense Modal with Flight & Hotel Dedicated Inputs & File Attachment */}
      {isExpenseOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-3.5 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          data-modal="true"
        >
          <div className="bg-white rounded-3xl w-full max-w-sm sm:max-w-md overflow-y-auto max-h-[92dvh] my-auto shrink-0 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex justify-between items-center p-4 border-b border-slate-100 bg-slate-50/80">
              <div className="flex items-center gap-2">
                {expenseCategory === 'טיסות' ? <Plane className="text-blue-600" size={18} /> :
                 expenseCategory === 'מלונות' ? <Hotel className="text-indigo-600" size={18} /> :
                 <Wallet className="text-blue-600" size={18} />}
                <h2 className="font-black text-slate-900 text-sm sm:text-base">
                  {expenseCategory === 'טיסות' ? 'הוספת טיסה וכרטיס' :
                   expenseCategory === 'מלונות' ? 'הוספת מלון ואישור הזמנה' :
                   'הוספת הוצאה בחו"ל'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsExpenseOpen(false)}
                className="c2s-btn-tap min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
                aria-label="סגור"
              >
                <X size={18}/>
              </button>
            </div>
            
            <div className="p-4 sm:p-5 space-y-4">
              {/* Category Selector */}
              <div>
                <label className="text-xs font-bold text-slate-700 mb-1.5 block">קטגוריה</label>
                <div className="flex flex-wrap gap-1.5">
                  {expenseCategories.map(cat => (
                    <button 
                      type="button"
                      key={cat.name} 
                      onClick={() => setExpenseCategory(cat.name)}
                      className={`c2s-btn-tap min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer active:scale-[0.97] ${
                        expenseCategory === cat.name ? 'bg-blue-600 text-white border-blue-600 shadow-xs' : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {cat.icon} {cat.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* Price / Amount */}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">
                  {expenseCategory === 'טיסות' ? 'מחיר הטיסה (₪)' :
                   expenseCategory === 'מלונות' ? 'מחיר ההזמנה במלון (₪)' :
                   'סכום (₪)'}
                </label>
                <input 
                  type="number" 
                  value={expenseAmount} 
                  onChange={e => setExpenseAmount(e.target.value)} 
                  placeholder="250"
                  autoFocus
                  className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-base font-black text-slate-900 tabular-nums focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" 
                  dir="ltr"
                />
              </div>

              {/* Title / Description */}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">
                  {expenseCategory === 'טיסות' ? 'חברת תעופה / פרטי טיסה' :
                   expenseCategory === 'מלונות' ? 'שם המלון' :
                   'תיאור (אופציונלי)'}
                </label>
                <input 
                  type="text" 
                  value={expenseDesc} 
                  onChange={e => setExpenseDesc(e.target.value)} 
                  placeholder={
                    expenseCategory === 'טיסות' ? 'לדוגמה: אל על LY001' :
                    expenseCategory === 'מלונות' ? 'לדוגמה: מלון הילטון טוקיו' :
                    'לדוגמה: כרטיסי רכבת לקיוטו'
                  }
                  className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" 
                />
              </div>

              {/* Flight Specific Fields: Departure & Arrival */}
              {expenseCategory === 'טיסות' && (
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
                        onChange={e => setFlightDep(e.target.value)} 
                        className="w-full min-h-[44px] bg-white border border-blue-200/90 rounded-xl px-2.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 tabular-nums shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-500 min-w-0 max-w-full" 
                        dir="ltr"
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
                        onChange={e => setFlightArr(e.target.value)} 
                        className="w-full min-h-[44px] bg-white border border-blue-200/90 rounded-xl px-2.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 tabular-nums shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-500 min-w-0 max-w-full" 
                        dir="ltr"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Hotel Specific Fields: Check-in & Check-out */}
              {expenseCategory === 'מלונות' && (
                <div className="p-3 bg-indigo-50/70 border border-indigo-200/80 rounded-2xl space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                    <div className="min-w-0">
                      <label className="text-xs font-bold text-indigo-900 flex items-center gap-1.5 mb-1">
                        <span>🏨</span>
                        <span>תאריך צ׳ק-אין</span>
                      </label>
                      <input 
                        type="date" 
                        value={hotelCheckIn} 
                        onChange={e => setHotelCheckIn(e.target.value)} 
                        className="w-full min-h-[44px] bg-white border border-indigo-200/90 rounded-xl px-2.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 tabular-nums shadow-2xs focus:outline-none focus:ring-2 focus:ring-indigo-500 min-w-0 max-w-full" 
                        dir="ltr"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="text-xs font-bold text-indigo-900 flex items-center gap-1.5 mb-1">
                        <span>🚪</span>
                        <span>תאריך צ׳ק-אאוט</span>
                      </label>
                      <input 
                        type="date" 
                        value={hotelCheckOut} 
                        onChange={e => setHotelCheckOut(e.target.value)} 
                        className="w-full min-h-[44px] bg-white border border-indigo-200/90 rounded-xl px-2.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 tabular-nums shadow-2xs focus:outline-none focus:ring-2 focus:ring-indigo-500 min-w-0 max-w-full" 
                        dir="ltr"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Notes Field */}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">הערה / פרטים נוספים</label>
                <input 
                  type="text" 
                  value={expenseNotes} 
                  onChange={e => setExpenseNotes(e.target.value)} 
                  placeholder={
                    expenseCategory === 'טיסות' ? 'טרמינל 3, מושב 15A, כבודה 23 ק"ג' :
                    expenseCategory === 'מלונות' ? 'מספר הזמנה Booking, כולל ארוחת בוקר' :
                    'הערה כללית'
                  }
                  className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" 
                />
              </div>

              {/* PDF or Image Attachment Box */}
              <div>
                <label className="text-xs font-bold text-slate-700 flex items-center justify-between mb-1.5">
                  <span className="flex items-center gap-1.5">
                    <Paperclip size={14} className="text-blue-600" />
                    <span>
                      {expenseCategory === 'טיסות' ? 'צרף כרטיס טיסה / כרטיס עלייה למטוס' :
                       expenseCategory === 'מלונות' ? 'צרף אישור הזמנה (Reservation) / שובר' :
                       'צרף קבלה או מסמך (אופציונלי)'}
                    </span>
                  </span>
                  <span className="text-[11px] text-slate-500">PDF או תמונה</span>
                </label>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => handleFileUploadForExpense(e, false)}
                  className="hidden"
                />

                {attachmentDataUrl ? (
                  <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 p-2.5 rounded-xl gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        {attachmentFileType === 'pdf' ? <FileText size={16} /> : <FileCheck size={16} />}
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-xs text-slate-900 truncate">{attachmentFileName}</p>
                        <p className="text-[10px] text-slate-500 tabular-nums">{attachmentFileType === 'pdf' ? 'מסמך PDF' : 'תמונה'} • {formatFileSize(attachmentFileSize)}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="min-h-[36px] text-xs font-bold text-blue-600 hover:bg-blue-50 px-2.5 py-1 rounded-lg cursor-pointer"
                      >
                        החלף
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAttachmentDataUrl('');
                          setAttachmentFileName('');
                          setAttachmentFileSize(0);
                        }}
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                        aria-label="הסר קובץ מצורף"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="c2s-btn-tap w-full min-h-[52px] border-2 border-dashed border-slate-300 hover:border-blue-400 bg-slate-50 hover:bg-blue-50/40 rounded-2xl p-3.5 text-center transition-colors flex items-center justify-center gap-2 cursor-pointer text-slate-600"
                  >
                    <Upload size={16} className="text-blue-600" />
                    <span className="text-xs font-bold">
                      {isUploadingAttachment ? 'מעלה ומעבד קובץ...' : 'לחץ להעלאת קובץ PDF או תמונה'}
                    </span>
                  </button>
                )}

                {attachmentError && (
                  <p className="text-xs text-rose-600 font-bold mt-1.5 flex items-center gap-1">
                    <AlertCircle size={13} />
                    <span>{attachmentError}</span>
                  </p>
                )}
                
                {attachmentDataUrl && (
                  <p className="text-[11px] text-blue-600 mt-1.5 flex items-center gap-1">
                    <span>💡</span>
                    <span>הקובץ יישמר אוטומטית גם בתוך פאוץ׳ המסמכים של הטיול!</span>
                  </p>
                )}
              </div>

              <button 
                type="button"
                onClick={handleAddExpense} 
                disabled={!expenseAmount || !expenseCategory || isUploadingAttachment} 
                className="c2s-btn-tap w-full min-h-[48px] bg-blue-600 hover:bg-blue-700 text-white rounded-2xl py-3 font-black text-sm transition-all disabled:opacity-50 shadow-sm cursor-pointer active:scale-[0.98]"
              >
                שמור והורד מהתקציב
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Expense Modal */}
      {editingExpenseId !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-3.5 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          data-modal="true"
        >
          <div className="bg-white rounded-3xl w-full max-w-sm sm:max-w-md overflow-y-auto max-h-[92dvh] my-auto shrink-0 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex justify-between items-center p-4 border-b border-slate-100 bg-slate-50/80">
              <h2 className="font-black text-slate-900 text-sm sm:text-base">עריכת הוצאה</h2>
              <button
                type="button"
                onClick={() => setEditingExpenseId(null)}
                className="c2s-btn-tap min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
                aria-label="סגור"
              >
                <X size={18}/>
              </button>
            </div>
            <div className="p-4 sm:p-5 space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">סכום (₪)</label>
                <input 
                  type="number" 
                  value={editExpenseAmount} 
                  onChange={e => setEditExpenseAmount(e.target.value)} 
                  className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-base font-black text-slate-900 tabular-nums focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" 
                  dir="ltr"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">תיאור / ספק</label>
                <input 
                  type="text" 
                  value={editExpenseDesc} 
                  onChange={e => setEditExpenseDesc(e.target.value)} 
                  className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" 
                />
              </div>

              {/* Flight Specific Dates */}
              {editExpenseCategory === 'טיסות' && (
                <div className="p-3 bg-blue-50/70 border border-blue-200/80 rounded-2xl space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                    <div className="min-w-0">
                      <label className="text-xs font-bold text-blue-900 flex items-center gap-1.5 mb-1">
                        <span>🛫</span>
                        <span>תאריך ושעת המראה</span>
                      </label>
                      <input 
                        type="datetime-local" 
                        value={editFlightDep} 
                        onChange={e => setEditFlightDep(e.target.value)} 
                        className="w-full min-h-[44px] bg-white border border-blue-200/90 rounded-xl px-2.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 tabular-nums shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-500 min-w-0 max-w-full" 
                        dir="ltr"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="text-xs font-bold text-blue-900 flex items-center gap-1.5 mb-1">
                        <span>🛬</span>
                        <span>תאריך ושעת נחיתה</span>
                      </label>
                      <input 
                        type="datetime-local" 
                        value={editFlightArr} 
                        onChange={e => setEditFlightArr(e.target.value)} 
                        className="w-full min-h-[44px] bg-white border border-blue-200/90 rounded-xl px-2.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 tabular-nums shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-500 min-w-0 max-w-full" 
                        dir="ltr"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Hotel Specific Dates */}
              {editExpenseCategory === 'מלונות' && (
                <div className="p-3 bg-indigo-50/70 border border-indigo-200/80 rounded-2xl space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                    <div className="min-w-0">
                      <label className="text-xs font-bold text-indigo-900 flex items-center gap-1.5 mb-1">
                        <span>🏨</span>
                        <span>תאריך צ׳ק-אין</span>
                      </label>
                      <input 
                        type="date" 
                        value={editHotelCheckIn} 
                        onChange={e => setEditHotelCheckIn(e.target.value)} 
                        className="w-full min-h-[44px] bg-white border border-indigo-200/90 rounded-xl px-2.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 tabular-nums shadow-2xs focus:outline-none focus:ring-2 focus:ring-indigo-500 min-w-0 max-w-full" 
                        dir="ltr"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="text-xs font-bold text-indigo-900 flex items-center gap-1.5 mb-1">
                        <span>🚪</span>
                        <span>תאריך צ׳ק-אאוט</span>
                      </label>
                      <input 
                        type="date" 
                        value={editHotelCheckOut} 
                        onChange={e => setEditHotelCheckOut(e.target.value)} 
                        className="w-full min-h-[44px] bg-white border border-indigo-200/90 rounded-xl px-2.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 tabular-nums shadow-2xs focus:outline-none focus:ring-2 focus:ring-indigo-500 min-w-0 max-w-full" 
                        dir="ltr"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">הערות</label>
                <input 
                  type="text" 
                  value={editExpenseNotes} 
                  onChange={e => setEditExpenseNotes(e.target.value)} 
                  className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" 
                />
              </div>

              {/* Attachment in Edit */}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">מסמך מצורף</label>
                <input
                  ref={editFileInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => handleFileUploadForExpense(e, true)}
                  className="hidden"
                />

                {editAttachmentDataUrl ? (
                  <div className="flex items-center justify-between bg-slate-50 border border-slate-200 p-2.5 rounded-xl gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
                        {editAttachmentFileType === 'pdf' ? <FileText size={16} /> : <FileCheck size={16} />}
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-xs text-slate-900 truncate">{editAttachmentFileName}</p>
                        <p className="text-[10px] text-slate-500">{editAttachmentFileType === 'pdf' ? 'PDF' : 'תמונה'}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => editFileInputRef.current?.click()}
                        className="min-h-[36px] text-xs font-bold text-blue-600 hover:bg-blue-50 px-2.5 py-1 rounded-lg cursor-pointer"
                      >
                        החלף
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditAttachmentDataUrl('');
                          setEditAttachmentFileName('');
                          setEditAttachmentFileSize(0);
                        }}
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                        aria-label="הסר קובץ מצורף"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => editFileInputRef.current?.click()}
                    className="c2s-btn-tap w-full min-h-[48px] border-2 border-dashed border-slate-300 hover:border-blue-400 bg-slate-50 rounded-2xl p-3 text-center flex items-center justify-center gap-1.5 text-xs font-bold text-slate-600 cursor-pointer"
                  >
                    <Upload size={15} className="text-blue-600" />
                    <span>{isEditUploadingAttachment ? 'מעלה...' : 'צרף קובץ PDF או תמונה'}</span>
                  </button>
                )}
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 mb-1.5 block">קטגוריה</label>
                <div className="flex flex-wrap gap-1.5">
                  {expenseCategories.map(cat => (
                    <button 
                      type="button"
                      key={cat.name} 
                      onClick={() => setEditExpenseCategory(cat.name)}
                      className={`c2s-btn-tap min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer active:scale-[0.97] ${
                        editExpenseCategory === cat.name ? 'bg-blue-600 text-white border-blue-600 shadow-xs' : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {cat.icon} {cat.name}
                    </button>
                  ))}
                </div>
              </div>

              <button 
                type="button"
                onClick={handleSaveEditExpense} 
                disabled={!editExpenseAmount || !editExpenseCategory} 
                className="c2s-btn-tap w-full min-h-[48px] bg-blue-600 text-white rounded-2xl py-3 font-black text-sm hover:bg-blue-700 transition-all disabled:opacity-50 shadow-sm cursor-pointer active:scale-[0.98]"
              >
                שמור שינויים
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Travel Document Pouch Modal */}
      {activeTrip && isPouchOpen && (
        <TravelDocumentPouchModal
          isOpen={isPouchOpen}
          onClose={() => setIsPouchOpen(false)}
          trip={activeTrip}
          onAddDocument={(doc) => {
            if (activeTripId) {
              addTripDocument(activeTripId, doc);
            }
          }}
          onDeleteDocument={(docId) => {
            if (activeTripId) {
              deleteTripDocument(activeTripId, docId);
            }
          }}
          onAddExpense={(exp) => {
            if (activeTripId) {
              addTripExpense(activeTripId, exp);
            }
          }}
        />
      )}

      {/* Full-Screen Document Viewer */}
      {viewerDoc !== null && (
        <DocumentViewerModal
          isOpen={viewerDoc !== null}
          document={viewerDoc}
          onClose={() => setViewerDoc(null)}
        />
      )}

    </div>
  );
}
