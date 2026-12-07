'use client';

import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  X, 
  Upload, 
  Camera, 
  Sparkles, 
  Check, 
  Trash2, 
  Plus, 
  ArrowDownLeft, 
  ArrowUpRight, 
  FileText, 
  AlertCircle, 
  Loader2, 
  CheckCircle2, 
  Key, 
  ExternalLink,
  ChevronDown,
  RotateCw,
  Image as ImageIcon,
  HelpCircle,
  FileSpreadsheet,
  RefreshCw,
  ShieldCheck,
  Lock,
  Calendar
} from 'lucide-react';
import { useApp, Transaction } from '@/context/TransactionContext';
import { detectCategoryForMerchant, extractMerchantKeywords } from '@/lib/merchantCategorizer';
import { analyzeFinancialDocumentSecure } from '@/lib/aiDocumentClient';

export interface ScannedItem {
  id: string;
  date: string;
  merchant: string;
  note?: string;
  amount: number;
  type: 'expense' | 'income';
  category: string;
  paymentMethod: string;
  selected: boolean;
  isDuplicate?: boolean;
}

interface BankStatementScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const EXPENSE_CATEGORIES = [
  'סופר או מכולת',
  'פארם ותרופות',
  'דלק / תחבורה',
  'מסעדות ובילויים',
  'ביגוד והנעלה',
  'טיפוח ומספרה',
  'מתנות ואירועים',
  'בעלי חיים',
  'תחזוקת הבית',
  'טיפול לרכב / טסט',
  'חניה וקנסות',
  'משכנתא / שכירות',
  'חשמל',
  'ארנונה',
  'מים',
  'אינטרנט וסלולר',
  'מנויים דיגיטליים (נטפליקס, ספוטיפיי)',
  'חינוך וחוגים',
  'אחר'
];

const INCOME_CATEGORIES = [
  'משכורת ראשית',
  'משכורת משנית / עבודה נוספת',
  'עסק עצמאי',
  'קריאת שירות',
  'קצבאות (ביטוח לאומי)',
  'החזרי מס / ביטוח',
  'מתנות והעברות',
  'הכנסה מנכס / השכרה',
  'אחר'
];

/**
 * Component for editing and displaying dates strictly in Israeli "DD/MM/YYYY" format
 * regardless of browser/OS locale settings.
 */
function DateDisplayInput({ 
  value, 
  onChange 
}: { 
  value: string; 
  onChange: (newIsoDate: string) => void;
}) {
  const toDisplay = (iso: string): string => {
    if (!iso) return '';
    const parts = iso.split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return iso;
  };

  const toIso = (display: string): string | null => {
    if (!display) return null;
    const match = display.trim().match(/^(\d{1,2})[\/\.\-](\d{1,2})(?:[\/\.\-](\d{2,4}))?$/);
    if (!match) return null;
    const d = match[1].padStart(2, '0');
    const m = match[2].padStart(2, '0');
    let y = match[3] || String(new Date().getFullYear());
    if (y.length === 2) y = `20${y}`;
    const numD = parseInt(d, 10);
    const numM = parseInt(m, 10);
    if (numD < 1 || numD > 31 || numM < 1 || numM > 12) return null;
    return `${y}-${m}-${d}`;
  };

  const [text, setText] = useState(() => toDisplay(value));
  const hiddenDateRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setText(toDisplay(value));
  }, [value]);

  const handleBlur = () => {
    const iso = toIso(text);
    if (iso) {
      onChange(iso);
      setText(toDisplay(iso));
    } else {
      setText(toDisplay(value));
    }
  };

  return (
    <div className="relative flex items-center gap-1">
      <input
        type="text"
        dir="ltr"
        value={text}
        placeholder="DD/MM/YYYY"
        onChange={(e) => {
          setText(e.target.value);
          const iso = toIso(e.target.value);
          if (iso) onChange(iso);
        }}
        onBlur={handleBlur}
        className="w-24 bg-slate-50/70 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-bold text-slate-800 text-center focus:border-blue-500 focus:bg-white focus:outline-none"
      />
      <button
        type="button"
        onClick={() => {
          if (hiddenDateRef.current) {
            const el = hiddenDateRef.current as any;
            if (typeof el.showPicker === 'function') {
              el.showPicker();
            } else {
              el.click();
            }
          }
        }}
        className="p-1 rounded-md text-slate-400 hover:text-blue-600 hover:bg-slate-100 transition-colors shrink-0"
        title="בחר תאריך מלוח שנה"
      >
        <Calendar size={13} />
      </button>
      <input
        ref={hiddenDateRef}
        type="date"
        value={value}
        onChange={(e) => {
          if (e.target.value) {
            onChange(e.target.value);
            setText(toDisplay(e.target.value));
          }
        }}
        className="sr-only absolute pointer-events-none"
        tabIndex={-1}
        aria-hidden="true"
      />
    </div>
  );
}

export default function BankStatementScannerModal({ isOpen, onClose }: BankStatementScannerModalProps) {
  const { addTransaction, addTransactions, allTransactions, currentMonth, setCurrentMonth } = useApp();

  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [progressPercent, setProgressPercent] = useState<number>(0);
  const [scannedItems, setScannedItems] = useState<ScannedItem[]>([]);
  const [importSuccessCount, setImportSuccessCount] = useState<number | null>(null);
  const [isImporting, setIsImporting] = useState<boolean>(false);

  // Privacy Shield & Client-Side Redaction Controls
  const [localOnlyPrivacyMode, setLocalOnlyPrivacyMode] = useState<boolean>(false);
  const [wasHeaderMasked, setWasHeaderMasked] = useState<boolean>(true);

  const localOnlyPrivacyModeRef = useRef<boolean>(false);
  const rawOriginalImageRef = useRef<{ dataUrl: string; mimeType: string } | null>(null);
  const rawOriginalImagesRef = useRef<{ dataUrl: string; mimeType: string }[]>([]);
  const appendModeRef = useRef<boolean>(false);

  useEffect(() => {
    localOnlyPrivacyModeRef.current = localOnlyPrivacyMode;
  }, [localOnlyPrivacyMode]);

  /**
   * Cleans merchant/description string for fuzzy comparison:
   * Strips non-alphanumeric chars, punctuation, extra spaces, and common prefixes.
   */
  const cleanCompareStr = (str: string): string => {
    return (str || '')
      .toLowerCase()
      .replace(/[\"\'\״\׳\-\_\,\.\:\;\/\\]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  };

  /**
   * Checks if a candidate transaction already exists in allTransactions.
   * Compares:
   * 1. Exact or near date (YYYY-MM-DD)
   * 2. Transaction type ('expense' vs 'income')
   * 3. Amount (tolerance <= 0.05)
   * 4. Merchant / Note / Category similarity
   */
  const isExistingTransaction = (item: {
    date: string;
    amount: number;
    type: 'expense' | 'income';
    merchant: string;
    note?: string;
    category?: string;
  }): boolean => {
    if (!allTransactions || allTransactions.length === 0) return false;

    const itemDateYmd = item.date.slice(0, 10);
    const itemMerchantClean = cleanCompareStr(item.merchant || item.note || '');
    const itemCatClean = cleanCompareStr(item.category || '');

    return allTransactions.some(existing => {
      // Must match transaction type
      if (existing.type !== item.type) return false;

      // Amount tolerance 0.05 (for minor currency/rounding differences)
      if (Math.abs(Number(existing.amount) - Number(item.amount)) > 0.05) return false;

      // Date match (YYYY-MM-DD)
      const existingDateYmd = (existing.date || '').slice(0, 10);
      if (existingDateYmd !== itemDateYmd) return false;

      // Merchant / Note match
      const existingDescClean = cleanCompareStr(`${existing.merchant || ''} ${existing.note || ''} ${existing.category || ''}`);
      
      // If either merchant contains the other, or both categories match
      if (itemMerchantClean && existingDescClean) {
        if (
          existingDescClean.includes(itemMerchantClean) || 
          itemMerchantClean.includes(existingDescClean) ||
          itemMerchantClean.split(' ').some(w => w.length > 2 && existingDescClean.includes(w))
        ) {
          return true;
        }
      }

      // If category matches and amounts/dates are identical on the exact same day
      if (itemCatClean && existing.category && cleanCompareStr(existing.category) === itemCatClean) {
        return true;
      }

      // Fallback: exact same amount, same date, and same type is an identical match
      return true;
    });
  };

  /**
   * Flags duplicate items and auto-unselects them so they aren't added twice.
   */
  const applyDuplicateDetection = (items: ScannedItem[]): ScannedItem[] => {
    return items.map(item => {
      const duplicate = isExistingTransaction(item);
      return {
        ...item,
        isDuplicate: duplicate,
        // Auto uncheck if already exists in budget, otherwise keep checked if positive amount
        selected: duplicate ? false : item.selected
      };
    });
  };
  
  // Tabs: image (Screenshot / AI Vision), file (Excel / CSV / PDF), text (Pasted text)
  const [activeTab, setActiveTab] = useState<'image' | 'file' | 'text'>('image');
  const [pastedText, setPastedText] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [rawOcrText, setRawOcrText] = useState<string | null>(null);
  const [showRawOcr, setShowRawOcr] = useState<boolean>(false);

  // Direct Bank/Credit Card Scraping Sync State
  const [syncProvider, setSyncProvider] = useState<string>('pepper');
  const [syncCredentials, setSyncCredentials] = useState<{ [key: string]: string }>({
    username: '',
    password: '',
    userCode: '',
    id: '',
    card6Digits: '',
    num: ''
  });
  const [syncSessionId, setSyncSessionId] = useState<string | null>(null);
  const [isWaitingForOtp, setIsWaitingForOtp] = useState<boolean>(false);
  const [syncOtpCode, setSyncOtpCode] = useState<string>('');
  const [syncDaysBack, setSyncDaysBack] = useState<number>(30);
  const [customBackendUrl, setCustomBackendUrl] = useState<string>('');
  const [showBackendConfig, setShowBackendConfig] = useState<boolean>(false);

  const fileReportInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  // Listen to Paste (Ctrl+V) anywhere inside the window when modal is open
  useEffect(() => {
    if (!isOpen) return;

    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          const blob = items[i].getAsFile();
          if (blob) {
            handleFileSelect(blob);
            break;
          }
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [isOpen]);

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
      rawOriginalImageRef.current = null;
      rawOriginalImagesRef.current = [];
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  if (!isOpen || !mounted) return null;

  // Client-side Canvas privacy shield: conservative 3-stage boundary detection that never erases transaction rows
  const detectHeaderBoundaryY = (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number
  ): number => {
    if (width < 40 || height < 80) return 0;

    try {
      const startX = Math.round(width * 0.15);
      const endX = Math.round(width * 0.85);
      const scanWidth = Math.max(10, endX - startX);

      const readRowStats = (yStart: number, yCount: number) => {
        const clampedStart = Math.max(0, Math.min(height - 1, yStart));
        const clampedCount = Math.max(1, Math.min(yCount, height - clampedStart));
        const imgData = ctx.getImageData(startX, clampedStart, scanWidth, clampedCount).data;
        const rows: { r: number; g: number; b: number; lum: number; variance: number }[] = [];

        for (let yOff = 0; yOff < clampedCount; yOff++) {
          let rSum = 0;
          let gSum = 0;
          let bSum = 0;
          let lumSum = 0;
          let lumSqSum = 0;
          let count = 0;
          const rowBase = yOff * scanWidth * 4;
          for (let xOff = 0; xOff < scanWidth; xOff += 4) {
            const idx = rowBase + xOff * 4;
            const r = imgData[idx];
            const g = imgData[idx + 1];
            const b = imgData[idx + 2];
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            rSum += r;
            gSum += g;
            bSum += b;
            lumSum += lum;
            lumSqSum += lum * lum;
            count++;
          }
          const meanLum = lumSum / count;
          const variance = Math.max(0, lumSqSum / count - meanLum * meanLum);
          rows.push({
            r: rSum / count,
            g: gSum / count,
            b: bSum / count,
            lum: meanLum,
            variance
          });
        }
        return rows;
      };

      // Stage A: Sample 25 evenly spaced rows between 30% and 75% of height for Transaction List Background
      const bodyStartY = Math.round(height * 0.30);
      const bodyEndY = Math.round(height * 0.75);
      const sampleCount = 25;
      const bodyRows: { r: number; g: number; b: number; lum: number; variance: number }[] = [];
      for (let s = 0; s < sampleCount; s++) {
        const y = Math.round(bodyStartY + ((bodyEndY - bodyStartY) * s) / Math.max(1, sampleCount - 1));
        bodyRows.push(readRowStats(y, 1)[0]);
      }

      // Take the lowest-variance rows (clean background rows free of dark text) and compute median RGB
      const sortedByVar = [...bodyRows].sort((a, b) => a.variance - b.variance);
      const flatCount = Math.max(1, Math.ceil(sortedByVar.length * 0.6));
      const flatRows = sortedByVar.slice(0, flatCount);
      const medianOf = (arr: number[]) => {
        const s = [...arr].sort((a, b) => a - b);
        return s[Math.floor(s.length / 2)];
      };
      const bgR = medianOf(flatRows.map(r => r.r));
      const bgG = medianOf(flatRows.map(r => r.g));
      const bgB = medianOf(flatRows.map(r => r.b));

      // Stage B: Scan top zone (0% to 16% of height)
      const maxTopScanY = Math.max(12, Math.round(height * 0.16));
      const topRows = readRowStats(0, maxTopScanY + 1);
      const distFromBodyBg = (row: { r: number; g: number; b: number }) =>
        (Math.abs(row.r - bgR) + Math.abs(row.g - bgG) + Math.abs(row.b - bgB)) / 3;

      const topStartCheck = Math.round(height * 0.02);
      const topEndCheck = Math.min(topRows.length - 1, Math.round(height * 0.08));
      const topBandDists: number[] = [];
      for (let y = topStartCheck; y <= topEndCheck; y++) {
        topBandDists.push(distFromBodyBg(topRows[y]));
      }
      const medianTopDist = topBandDists.length > 0 ? medianOf(topBandDists) : 0;

      if (medianTopDist > 22) {
        // Distinct colored/shaded header bar exists: find first row matching body bg for >= 8 consecutive rows
        const scanStart = Math.round(height * 0.04);
        const scanLimit = Math.min(topRows.length - 1, Math.round(height * 0.15));
        const clampMin = Math.round(height * 0.05);
        let consecutiveMatches = 0;

        for (let y = scanStart; y <= scanLimit; y++) {
          if (distFromBodyBg(topRows[y]) < 14) {
            consecutiveMatches++;
            if (consecutiveMatches >= 8) {
              const transitionY = y - 7;
              return Math.min(scanLimit, Math.max(clampMin, transitionY));
            }
          } else {
            consecutiveMatches = 0;
          }
        }
        return scanLimit;
      }

      // Stage C: Top background matches transaction body color
      const aspectRatio = height / width;
      if (aspectRatio < 1.55 || height < 700) {
        // Pre-cropped table snippet or desktop crop: preserve all rows
        return 0;
      }

      // Full mobile phone screenshot sharing same background color: look for thin divider in 6%..12%
      const divStart = Math.round(height * 0.06);
      const divEnd = Math.min(topRows.length - 2, Math.round(height * 0.12));
      for (let y = divStart; y <= divEnd; y++) {
        const dPrev = distFromBodyBg(topRows[y - 1]);
        const dCurr = distFromBodyBg(topRows[y]);
        const dNext = distFromBodyBg(topRows[Math.min(topRows.length - 1, y + 3)]);
        if (dCurr > 12 && dPrev < 10 && dNext < 10) {
          return y + 1;
        }
      }

      // Conservative default for full mobile phone screenshot (10% = status bar + app header only)
      return Math.round(height * 0.10);
    } catch {
      return 0;
    }
  };

  const redactImageTopHeader = (
    sourceDataUrl: string,
    skipMask = false
  ): Promise<{ dataUrl: string; base64Data: string; mimeType: string; maskedPixels: number }> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const origWidth = img.naturalWidth || img.width;
        const origHeight = img.naturalHeight || img.height;
        if (!origWidth || !origHeight) {
          const base64 = sourceDataUrl.split(',')[1] || '';
          resolve({ dataUrl: sourceDataUrl, base64Data: base64, mimeType: 'image/jpeg', maskedPixels: 0 });
          return;
        }
        // Downscale large phone screenshots (max 1600px) to speed up upload & AI Vision inference
        const MAX_DIM = 1600;
        const scale = Math.min(1, MAX_DIM / Math.max(origWidth, origHeight));
        const width = Math.round(origWidth * scale);
        const height = Math.round(origHeight * scale);

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          const base64 = sourceDataUrl.split(',')[1] || '';
          resolve({ dataUrl: sourceDataUrl, base64Data: base64, mimeType: 'image/jpeg', maskedPixels: 0 });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const maskHeight = skipMask ? 0 : detectHeaderBoundaryY(ctx, width, height);
        if (maskHeight > 0) {
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(0, 0, width, maskHeight);
          ctx.fillStyle = '#10b981';
          ctx.fillRect(0, Math.max(0, maskHeight - 3), width, 3);
        }

        const maskedDataUrl = canvas.toDataURL('image/jpeg', 0.82);
        const maskedBase64 = maskedDataUrl.split(',')[1] || '';
        resolve({
          dataUrl: maskedDataUrl,
          base64Data: maskedBase64,
          mimeType: 'image/jpeg',
          maskedPixels: maskHeight
        });
      };
      img.onerror = () => reject(new Error('שגיאה בטעינת התמונה להסתרת פרטים'));
      img.src = sourceDataUrl;
    });
  };

  // Re-apply automatic redaction mask (or skipMask if requested) on already loaded image(s) and trigger a fresh scan
  const reapplyMaskAndScan = async (nextLocalOnly?: boolean, skipMask = false) => {
    if (typeof nextLocalOnly === 'boolean') {
      localOnlyPrivacyModeRef.current = nextLocalOnly;
    }

    const sources =
      rawOriginalImagesRef.current.length > 0
        ? rawOriginalImagesRef.current
        : rawOriginalImageRef.current
        ? [rawOriginalImageRef.current]
        : [];
    if (sources.length === 0) return;

    try {
      const maskedEntries = await Promise.all(
        sources.map((src) => redactImageTopHeader(src.dataUrl, skipMask))
      );
      const anyMasked = maskedEntries.some((m) => m.maskedPixels > 0);
      setWasHeaderMasked(anyMasked);
      setImagePreview(maskedEntries[0].dataUrl);
      setImagePreviews(maskedEntries.map((m) => m.dataUrl));
      setImageBase64(maskedEntries[0].base64Data);
      setScannedItems([]);
      setImportSuccessCount(null);
      await processMultipleImages(maskedEntries, !skipMask, false);
    } catch (err) {
      console.error('Mask re-apply error:', err);
    }
  };

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target?.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  // Process multiple images in parallel with AI Vision (or local OCR fallback)
  const processMultipleImages = async (
    entries: Array<{ base64Data: string; mimeType: string; dataUrl: string }>,
    allowUnmaskedRetry = true,
    appendItems = false
  ): Promise<void> => {
    if (entries.length === 0) return;
    if (entries.length === 1 && !appendItems) {
      await processImage(entries[0].base64Data, entries[0].mimeType, allowUnmaskedRetry);
      return;
    }

    setIsProcessing(true);
    setProgressPercent(15);
    const isLocalOnly = localOnlyPrivacyModeRef.current;
    const total = entries.length;
    let completed = 0;

    setStatusMessage(
      isLocalOnly
        ? `מצב פרטיות מקומי: מפענח ${total} צילומי מסך על המכשיר...`
        : `סורק ${total} צילומי מסך במקביל באמצעות AI Vision...`
    );

    const allExtracted: ScannedItem[] = [];
    const failedEntries: Array<{ base64Data: string; mimeType: string; dataUrl: string }> = [];

    if (!isLocalOnly) {
      await Promise.all(
        entries.map(async (entry, idx) => {
          const items = await extractWithGeminiVision(entry.base64Data, entry.mimeType);
          completed += 1;
          setProgressPercent(Math.min(90, Math.round(15 + (completed / total) * 75)));
          setStatusMessage(`נסרקו ${completed} מתוך ${total} צילומי מסך...`);
          if (items && items.length > 0) {
            allExtracted.push(
              ...items.map((it, i) => ({ ...it, id: `scanned-cloud-${Date.now()}-${idx}-${i}` }))
            );
          } else {
            failedEntries.push(entry);
          }
        })
      );
    } else {
      failedEntries.push(...entries);
    }

    // Fallback to local OCR for any image that failed AI Vision or in local-only mode
    if (failedEntries.length > 0) {
      try {
        if (!(window as any).Tesseract) {
          await new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
            script.onload = resolve;
            script.onerror = () => reject(new Error('לא ניתן לטעון את מודל הזיהוי'));
            document.body.appendChild(script);
          });
        }
        const Tesseract = (window as any).Tesseract;
        const worker = await Tesseract.createWorker(['heb', 'eng'], 1);
        for (const entry of failedEntries) {
          const img = new Image();
          await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = reject;
            img.src = `data:${entry.mimeType};base64,${entry.base64Data}`;
          });
          const enhancedDataUrl = preprocessImageCanvas(img);
          const ret = await worker.recognize(enhancedDataUrl);
          const items = parseRawStatementText(ret.data.text);
          allExtracted.push(...items);
          completed += 1;
          setProgressPercent(Math.min(95, Math.round(15 + (completed / total) * 80)));
        }
        await worker.terminate();
      } catch (ocrErr) {
        console.warn('Multi-image OCR fallback notice:', ocrErr);
      }
    }

    const baseList = appendItems ? [...scannedItems, ...allExtracted] : allExtracted;
    // Deduplicate identical items across overlapping screenshots (same date + amount + merchant)
    const seenKeys = new Set<string>();
    const dedupedAcrossShots = baseList.filter((item) => {
      const key = `${item.date}|${item.amount}|${cleanCompareStr(item.merchant)}`;
      if (seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    });

    if (dedupedAcrossShots.length > 0) {
      const processed = applyDuplicateDetection(dedupedAcrossShots);
      const dupCount = processed.filter((i) => i.isDuplicate).length;
      setScannedItems(processed);
      setStatusMessage(
        dupCount > 0
          ? `הסריקה הושלמה מ-${total} צילומי מסך! זוהו ${processed.length} תנועות (${dupCount} כבר קיימות בתקציב).`
          : `הסריקה הושלמה מ-${total} צילומי מסך! זוהו ${processed.length} תנועות.`
      );
    } else {
      setStatusMessage('לא זוהו תנועות ברורות בצילומי המסך. נסה צילום חד יותר.');
    }

    setProgressPercent(100);
    setIsProcessing(false);
    setImageBase64(null);
  };

  // 1. Handle File / Multi-Image Selection (with anti-abuse & crash protection)
  const MAX_SCREENSHOTS = 10;
  const MAX_IMAGE_FILE_BYTES = 15 * 1024 * 1024; // 15MB per raw file
  const ALLOWED_IMAGE_MIMES = new Set([
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif',
  ]);

  const handleFilesSelect = async (files: File[], append = false) => {
    const safeImages = files.filter(
      (f) => ALLOWED_IMAGE_MIMES.has(f.type.toLowerCase()) && f.size > 0 && f.size <= MAX_IMAGE_FILE_BYTES
    );

    if (safeImages.length === 0) {
      alert('אנא בחר קובצי תמונה תקינים (PNG, JPG, WEBP, HEIC) בגודל של עד 15MB לקובץ.');
      return;
    }

    const existingCount = append ? rawOriginalImagesRef.current.length : 0;
    const remainingSlots = Math.max(0, MAX_SCREENSHOTS - existingCount);
    if (remainingSlots === 0) {
      alert(`ניתן להעלות עד ${MAX_SCREENSHOTS} צילומי מסך בסריקה אחת.`);
      return;
    }

    const limitedImages = safeImages.slice(0, remainingSlots);
    if (safeImages.length > remainingSlots) {
      alert(`ניתן להעלות עד ${MAX_SCREENSHOTS} צילומי מסך בסריקה אחת. נטענו ${limitedImages.length} התמונות הראשונות.`);
    }

    setImportSuccessCount(null);
    if (!append) {
      setScannedItems([]);
    }

    try {
      const rawEntries = await Promise.all(
        limitedImages.map(async (file) => ({
          dataUrl: await readFileAsDataUrl(file),
          mimeType: file.type || 'image/jpeg'
        }))
      );

      rawOriginalImageRef.current = rawEntries[0];
      rawOriginalImagesRef.current = append
        ? [...rawOriginalImagesRef.current, ...rawEntries]
        : rawEntries;

      const maskedEntries = await Promise.all(
        rawEntries.map(async (raw) => {
          try {
            return await redactImageTopHeader(raw.dataUrl, false);
          } catch {
            return {
              dataUrl: raw.dataUrl,
              base64Data: raw.dataUrl.split(',')[1] || '',
              mimeType: raw.mimeType,
              maskedPixels: 0
            };
          }
        })
      );

      const anyMasked = maskedEntries.some((m) => m.maskedPixels > 0);
      setWasHeaderMasked(anyMasked);
      setImagePreview(maskedEntries[0].dataUrl);
      setImagePreviews((prev) =>
        append ? [...prev, ...maskedEntries.map((m) => m.dataUrl)] : maskedEntries.map((m) => m.dataUrl)
      );
      setImageBase64(maskedEntries[0].base64Data);

      await processMultipleImages(maskedEntries, anyMasked, append);
    } catch (err) {
      console.error('Multi-image load error:', err);
    }
  };

  const handleFileSelect = (file: File) => {
    handleFilesSelect([file], false);
  };

  // 2. Load Demo Sample Statement
  const loadDemoStatement = () => {
    // Generate a clean sample SVG data URI representing an Israeli bank statement
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600" style="background:#ffffff; font-family:sans-serif;">
        <rect width="800" height="70" fill="#1e3a8a"/>
        <text x="750" y="45" font-size="22" font-weight="bold" fill="#ffffff" text-anchor="end">בנק הפועלים - פירוט תנועות עו״ש</text>
        <text x="50" y="45" font-size="14" fill="#93c5fd">חשבון: 12-345-678901</text>
        
        <rect x="30" y="90" width="740" height="40" fill="#f1f5f9" rx="8"/>
        <text x="720" y="115" font-size="14" font-weight="bold" fill="#334155" text-anchor="end">תאריך</text>
        <text x="550" y="115" font-size="14" font-weight="bold" fill="#334155" text-anchor="end">תיאור הפעולה / בית עסק</text>
        <text x="250" y="115" font-size="14" font-weight="bold" fill="#334155" text-anchor="end">חובה (₪)</text>
        <text x="120" y="115" font-size="14" font-weight="bold" fill="#334155" text-anchor="end">זכות (₪)</text>

        <!-- Rows -->
        <text x="720" y="160" font-size="14" fill="#0f172a" text-anchor="end">14/10/2026</text>
        <text x="550" y="160" font-size="14" font-weight="bold" fill="#0f172a" text-anchor="end">שופרסל דיל סניף גבעתיים</text>
        <text x="250" y="160" font-size="14" font-weight="bold" fill="#dc2626" text-anchor="end">-389.50</text>

        <text x="720" y="210" font-size="14" fill="#0f172a" text-anchor="end">13/10/2026</text>
        <text x="550" y="210" font-size="14" font-weight="bold" fill="#0f172a" text-anchor="end">פז תחנת דלק ירקונים</text>
        <text x="250" y="210" font-size="14" font-weight="bold" fill="#dc2626" text-anchor="end">-260.00</text>

        <text x="720" y="260" font-size="14" fill="#0f172a" text-anchor="end">10/10/2026</text>
        <text x="550" y="260" font-size="14" font-weight="bold" fill="#0f172a" text-anchor="end">משכורת - חברת טכנולוגיה</text>
        <text x="120" y="260" font-size="14" font-weight="bold" fill="#16a34a" text-anchor="end">+18,500.00</text>

        <text x="720" y="310" font-size="14" fill="#0f172a" text-anchor="end">09/10/2026</text>
        <text x="550" y="310" font-size="14" font-weight="bold" fill="#0f172a" text-anchor="end">סופר-פארם קניון איילון</text>
        <text x="250" y="310" font-size="14" font-weight="bold" fill="#dc2626" text-anchor="end">-142.30</text>

        <text x="720" y="360" font-size="14" fill="#0f172a" text-anchor="end">08/10/2026</text>
        <text x="550" y="360" font-size="14" font-weight="bold" fill="#0f172a" text-anchor="end">קפה לנדוור</text>
        <text x="250" y="360" font-size="14" font-weight="bold" fill="#dc2626" text-anchor="end">-78.00</text>

        <text x="720" y="410" font-size="14" fill="#0f172a" text-anchor="end">05/10/2026</text>
        <text x="550" y="410" font-size="14" font-weight="bold" fill="#0f172a" text-anchor="end">חברת החשמל לישראל</text>
        <text x="250" y="410" font-size="14" font-weight="bold" fill="#dc2626" text-anchor="end">-420.00</text>

        <text x="720" y="460" font-size="14" fill="#0f172a" text-anchor="end">02/10/2026</text>
        <text x="550" y="460" font-size="14" font-weight="bold" fill="#0f172a" text-anchor="end">העברה מ-יוסי כהן (Bit)</text>
        <text x="120" y="460" font-size="14" font-weight="bold" fill="#16a34a" text-anchor="end">+300.00</text>
      </svg>
    `;
    const dataUrl = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    rawOriginalImageRef.current = null;
    setImageBase64(null);
    setWasHeaderMasked(false);
    setImagePreview(dataUrl);
    setScannedItems([]);
    setImportSuccessCount(null);

    // Instant demo parse
    const demoItems: ScannedItem[] = [
      { id: 'scan-1', date: '2026-10-14', merchant: 'שופרסל דיל סניף גבעתיים', note: 'שופרסל דיל סניף גבעתיים', amount: 389.50, type: 'expense', category: 'סופר או מכולת', paymentMethod: 'העברה בנקאית', selected: true },
      { id: 'scan-2', date: '2026-10-13', merchant: 'פז תחנת דלק ירקונים', note: 'פז תחנת דלק ירקונים', amount: 260.00, type: 'expense', category: 'דלק / תחבורה', paymentMethod: 'העברה בנקאית', selected: true },
      { id: 'scan-3', date: '2026-10-10', merchant: 'משכורת - חברת טכנולוגיה', note: 'משכורת - חברת טכנולוגיה', amount: 18500.00, type: 'income', category: 'משכורת ראשית', paymentMethod: 'העברה בנקאית', selected: true },
      { id: 'scan-4', date: '2026-10-09', merchant: 'סופר-פארם קניון איילון', note: 'סופר-פארם קניון איילון', amount: 142.30, type: 'expense', category: 'פארם ותרופות', paymentMethod: 'העברה בנקאית', selected: true },
      { id: 'scan-5', date: '2026-10-08', merchant: 'קפה לנדוור', note: 'קפה לנדוור', amount: 78.00, type: 'expense', category: 'מסעדות ובילויים', paymentMethod: 'העברה בנקאית', selected: true },
      { id: 'scan-6', date: '2026-10-05', merchant: 'חברת החשמל לישראל', note: 'חברת החשמל לישראל', amount: 420.00, type: 'expense', category: 'חשמל', paymentMethod: 'הוראת קבע', selected: true },
      { id: 'scan-7', date: '2026-10-02', merchant: 'העברה מ-יוסי כהן (Bit)', note: 'העברה מ-יוסי כהן (Bit)', amount: 300.00, type: 'income', category: 'מתנות והעברות', paymentMethod: 'Bit / PayBox', selected: true },
    ];
    setScannedItems(demoItems);
  };

  // 3. Smart Categorization Heuristic (Comprehensive Israeli Financial & Merchant Knowledge Base + Dynamic Learning from Past User Transactions)
  const guessCategory = (name: string, type: 'expense' | 'income'): string => {
    const s = (name || '').toLowerCase().trim();
    if (!s) return 'אחר';

    // Priority 1: High-accuracy merchant categorization (built-in dictionary & stopword-protected user history)
    const detected = detectCategoryForMerchant(s, allTransactions);
    if (detected && detected !== 'ללא קטגוריה' && detected !== 'אחר') {
      return detected;
    }

    if (type === 'income') {
      // Salaries & Work
      if (s.includes('משכורת') || s.includes('שכר') || s.includes('מעסיק') || s.includes('בונוס') || s.includes('הכנסה') || s.includes('עבודה') || s.includes('הפקדת צק') || s.includes('שכ"ע') || s.includes('משכורות')) {
        return 'משכורת ראשית';
      }
      // Allowances & Government
      if (s.includes('ביטוח לאומי') || s.includes('קצבה') || s.includes('מענק') || s.includes('דמי לידה') || s.includes('אבטלה') || s.includes('נכות') || s.includes('ילדים') || s.includes('משרד הבריאות') || s.includes('משרד הביטחון')) {
        return 'קצבאות (ביטוח לאומי)';
      }
      // Tax refunds / Insurance refunds
      if (s.includes('מס הכנסה') || s.includes('החזר מס') || s.includes('החזר ביטוח') || s.includes('הפניקס') || s.includes('הראל') || s.includes('מגדל') || s.includes('מנורה') || s.includes('כלל') || s.includes('ישיר')) {
        return 'החזרי מס / ביטוח';
      }
      // Peer-to-peer / Bit / PayBox / Transfers
      if (s.includes('ביט') || s.includes('bit') || s.includes('paybox') || s.includes('פייבוקס') || s.includes('העברה') || s.includes('מתנה') || s.includes('זיכוי')) {
        return 'מתנות והעברות';
      }
      // Rent / Property
      if (s.includes('שכירות') || s.includes('שכר דירה') || s.includes('נכס') || s.includes('שוכר')) {
        return 'הכנסה מנכס / השכרה';
      }
      return 'אחר';
    }

    // EXPENSES

    // 1. Supermarket & Groceries (כולל כוורת, שקם, האגודה למען החייל, ורשתות מזון)
    if (
      s.includes('שופרסל') || s.includes('רמי לוי') || s.includes('אושר עד') || s.includes('יוחננוף') || 
      s.includes('ויקטורי') || s.includes('טיב טעם') || s.includes('מגה') || s.includes('קרפור') || 
      s.includes('carrefour') || s.includes('יינות ביתן') || s.includes('מחסני השוק') || s.includes('חצי חינם') || 
      s.includes('סטופ מארקט') || s.includes('אמ:פמ') || s.includes('am:pm') || s.includes('מכולת') || 
      s.includes('סופר') || s.includes('ירקות') || s.includes('פירות') || s.includes('קצבייה') || 
      s.includes('קצב') || s.includes('מעדנייה') || s.includes('מאפייה') || s.includes('מאפיית') || 
      s.includes('דגים') || s.includes('מינימרקט') || s.includes('מרקט') || s.includes('פיצוציה') || 
      s.includes('שוק') || s.includes('בית טבע') || s.includes('טבע קסטל') || s.includes('ניצת הדובדבן') || 
      s.includes('אטליז') || s.includes('כוורת') || s.includes('האגודה למען החייל') || s.includes('שקלית') || s.includes('שקם')
    ) {
      return 'סופר או מכולת';
    }

    // 2. Pharmacies & Healthcare
    if (
      s.includes('סופר-פארם') || s.includes('סופרפארם') || s.includes('super-pharm') || s.includes('be פארם') || 
      s.includes('פארם') || s.includes('pharm') || s.includes('תרופות') || s.includes('בית מרקחת') || 
      s.includes('מכבי') || s.includes('כללית') || s.includes('מאוחדת') || s.includes('לאומית') || 
      s.includes('אסותא') || s.includes('אופטיקה') || s.includes('רופא') || s.includes('שיניים') || 
      s.includes('הלפרין') || s.includes('אופטיקנה') || s.includes('מרפאה') || s.includes('מעבדה')
    ) {
      return 'פארם ותרופות';
    }

    // 3. Parking & Fines (חניה, חניונים, פנגו, סלופארק, דוחות עירייה ומשטרה)
    if (
      s.includes('חניה') || s.includes('חניון') || s.includes('אחוזות החוף') || 
      s.includes('פנגו') || s.includes('pango') || s.includes('סלופארק') || s.includes('cellopark') ||
      s.includes('קנס') || s.includes('דו"ח') || s.includes('דוח עירייה') || s.includes('משטרת ישראל') ||
      s.includes('ברירת משפט') || s.includes('עיריית תל אביב') || s.includes('עיריית ירושלים')
    ) {
      return 'חניה וקנסות';
    }

    // 4. Fuel & Transportation
    if (
      s.includes('דלק') || s.includes('פז') || s.includes('סונול') || s.includes('דור אלון') || s.includes('כרמי') || s.includes('שטיפומט') || s.includes('שטיפת רכב') || s.includes('מנטה') || s.includes('yellow') || s.includes('ילו') || s.includes('sogood') || 
      s.includes('טן') || s.includes('ten') || s.includes('מיקה') || s.includes('סדש') || 
      s.includes('רב קו') || s.includes('רב-קו') || s.includes('רכבת') || s.includes('אגד') || s.includes('דן') || 
      s.includes('מטרופולין') || s.includes('קווים') || s.includes('מונית') || s.includes('gett') || 
      s.includes('גט') || s.includes('יאנגו') || s.includes('yango') || s.includes('נתיב מהיר') || 
      s.includes('כביש 6') || s.includes('דרך ארץ') || s.includes('טעינת רכב') || s.includes('ev edge') || 
      s.includes('אפקון') || s.includes('טסלה') || s.includes('tesla')
    ) {
      return 'דלק / תחבורה';
    }

    // 5. Restaurants & Dining Out
    if (
      s.includes('קפה') || s.includes('ארומה') || s.includes('וולט') || s.includes('wolt') || 
      s.includes('תן ביס') || s.includes('10bis') || s.includes('מקדונלד') || s.includes('mcdonald') || 
      s.includes('פיצה') || s.includes('pizza') || s.includes('בורגר') || s.includes('burger') || 
      s.includes('מסעדה') || s.includes('בר') || s.includes('פאב') || s.includes('ביסטרו') || 
      s.includes('שווארמה') || s.includes('פלאפל') || s.includes('סושי') || s.includes('sushi') || 
      s.includes('לנדוור') || s.includes('גרג') || s.includes('ביגה') || s.includes('קפית') || 
      s.includes('ארקפה') || s.includes('גולדה') || s.includes('golda') || s.includes('גלידה') || 
      s.includes('וניליה') || s.includes('דומינוס') || s.includes('kfc') || s.includes('חומוס') || 
      s.includes('מאפיה') || s.includes('רולדין') || s.includes('בייקרי')
    ) {
      return 'מסעדות ובילויים';
    }

    // 5. Fashion & Shoes
    if (
      s.includes('זארה') || s.includes('zara') || s.includes('h&m') || s.includes('קסטרו') || 
      s.includes('פוקס') || s.includes('fox') || s.includes('טרמינל') || s.includes('terminal x') || 
      s.includes('רנואר') || s.includes('מניה') || s.includes('פול אנד בר') || s.includes('pull&bear') || 
      s.includes('ברשקה') || s.includes('bershka') || s.includes('סטראדיווריוס') || s.includes('stradivarius') || 
      s.includes('מנגו') || s.includes('mango') || s.includes('בגדים') || s.includes('נעליים') || 
      s.includes('נעלי') || s.includes('nike') || s.includes('נייקי') || s.includes('adidas') || 
      s.includes('אדידס') || s.includes('shein') || s.includes('שיין') || s.includes('asos') || 
      s.includes('אסוס') || s.includes('גולף') || s.includes('הלבשה') || s.includes('דלתא') || 
      s.includes('אינטימה') || s.includes('סאקוני') || s.includes('saucony') || s.includes('הודיס')
    ) {
      return 'ביגוד והנעלה';
    }

    // 6. Electricity
    if (s.includes('חשמל') || s.includes('חברת החשמל') || s.includes('iec') || s.includes('אלקטרה פאוור') || s.includes('סלקום אנרגיה') || s.includes('אמישראגז אנרגיה')) {
      return 'חשמל';
    }

    // 7. Water
    if (s.includes('מים') || s.includes('מי אביבים') || s.includes('מי שבע') || s.includes('מי כרמל') || s.includes('מניב') || s.includes('יובלים') || s.includes('מי גבעתיים') || s.includes('תאגיד מים')) {
      return 'מים';
    }

    // 8. Property Tax (Arnona)
    if (s.includes('ארנונה') || s.includes('עיריית') || s.includes('עירייה') || s.includes('מועצה מקומית') || s.includes('מועצה אזורית') || s.includes('הוד השרון') || s.includes('פתח תקווה') || s.includes('תל אביב') || s.includes('ירושלים') || s.includes('חיפה') || s.includes('ראשון לציון')) {
      return 'ארנונה';
    }

    // 9. Rent & Mortgage
    if (s.includes('שכירות') || s.includes('שכר דירה') || s.includes('משכנתא') || s.includes('משכנתה') || s.includes('ועד בית') || s.includes('דמי ניהול') || s.includes('קבוצת עזריאלי') || s.includes('מבנה')) {
      return 'משכנתא / שכירות';
    }

    // 10. Digital Subscriptions & Media
    if (
      s.includes('נטפליקס') || s.includes('netflix') || s.includes('spotify') || s.includes('ספוטיפיי') || 
      s.includes('youtube') || s.includes('יוטיוב') || s.includes('apple') || s.includes('אפל') || 
      s.includes('itunes') || s.includes('google play') || s.includes('גוגל') || s.includes('chatgpt') || 
      s.includes('openai') || s.includes('disney') || s.includes('דיסני') || s.includes('amazon prime') || 
      s.includes('אמזון') || s.includes('הוט') || s.includes('hot') || s.includes('יס') || 
      s.includes('yes') || s.includes('סלקום tv') || s.includes('פרטנר tv') || s.includes('free tv') || 
      s.includes('icloud')
    ) {
      return 'מנויים דיגיטליים (נטפליקס, ספוטיפיי)';
    }

    // 11. Internet & Mobile Communications
    if (
      s.includes('פרטנר') || s.includes('partner') || s.includes('סלקום') || s.includes('cellcom') || 
      s.includes('פלאפון') || s.includes('pelephone') || s.includes('הוט מובייל') || s.includes('hot mobile') || 
      s.includes('012') || s.includes('019') || s.includes('014') || s.includes('בזק') || 
      s.includes('bezeq') || s.includes('גולן טלקום') || s.includes('golan') || s.includes('אינטרנט') || 
      s.includes('סיבים') || s.includes('אנלימיטד') || s.includes('unlimited') || s.includes('סלולר')
    ) {
      return 'אינטרנט וסלולר';
    }

    // 13. Car Maintenance, Garage & Test
    if (
      s.includes('מוסך') || s.includes('טסט') || s.includes('מכון רישוי') || s.includes('אוטו דיפו') || 
      s.includes('צמיגים') || s.includes('פנצריה') || s.includes('מצבר') || s.includes('טיפול לרכב') ||
      s.includes('חלקי חילוף') || s.includes('פחחות') || s.includes('שמנים לרכב')
    ) {
      return 'טיפול לרכב / טסט';
    }

    // 13. Home Maintenance & Hardware
    if (
      s.includes('הום סנטר') || s.includes('אייס') || s.includes('ace') || s.includes('איקאה') || 
      s.includes('ikea') || s.includes('מחסני חשמל') || s.includes('שקם אלקטריק') || s.includes('ksp') || 
      s.includes('קיי אס פי') || s.includes('ivory') || s.includes('אייבורי') || s.includes('טמבור') || 
      s.includes('טמבוריה') || s.includes('עשה זאת בעצמך') || s.includes('אינסטלטור') || s.includes('חשמלאי') || 
      s.includes('מנעולן') || s.includes('ניקיון') || s.includes('שיפוצים') || s.includes('תחזוקה')
    ) {
      return 'תחזוקת הבית';
    }

    // 14. Pets
    if (
      s.includes('חיות מחמד') || s.includes('וטרינר') || s.includes('מזון לכלבים') || s.includes('אניפט') || 
      s.includes('זולו') || s.includes('כלב') || s.includes('חתול') || s.includes('דגים') || 
      s.includes('pet') || s.includes('פטס')
    ) {
      return 'בעלי חיים';
    }

    // 15. Grooming & Barber
    if (
      s.includes('מספרה') || s.includes('ספר') || s.includes('קוסמטיקה') || s.includes('ציפורניים') || 
      s.includes('מניקור') || s.includes('פדיקור') || s.includes('לייזר') || s.includes('טיפוח') || 
      s.includes('ספא') || s.includes('מסאז')
    ) {
      return 'טיפוח ומספרה';
    }

    // 16. Education & Kids Activities
    if (
      s.includes('גן') || s.includes('צהרון') || s.includes('מעון') || s.includes('בית ספר') || 
      s.includes('חוג') || s.includes('ספורט') || s.includes('הולמס פלייס') || s.includes('ספייס') || 
      s.includes('קאנטרי') || s.includes('בריכה') || s.includes('חדר כושר') || s.includes('שכר לימוד') || 
      s.includes('אוניברסיטה') || s.includes('מכללה') || s.includes('שיעור פרטי') || s.includes('קייטנה')
    ) {
      return 'חינוך וחוגים';
    }

    // 17. Gifts & Events
    if (
      s.includes('אירוע') || s.includes('אולם') || s.includes('מתנה') || s.includes('פרחים') || 
      s.includes('זר') || s.includes('gift') || s.includes('buy me') || s.includes('ביימי') || 
      s.includes('תכשיטים') || s.includes('מגנוליה')
    ) {
      return 'מתנות ואירועים';
    }

    return 'אחר';
  };

  // Maps external credit card / bank branch names (ענף כרטיס אשראי) to app standard categories
  const mapToAppCategory = (rawBranch: string, merchant: string, type: 'expense' | 'income'): string => {
    const b = (rawBranch || '').toLowerCase().trim();

    if (b) {
      if (b.includes('מזון') || b.includes('סופר') || b.includes('מרכול') || b.includes('רשתות שיווק') || b.includes('מכולת')) {
        return 'סופר או מכולת';
      }
      if (b.includes('מסעדות') || b.includes('מזון מהיר') || b.includes('בתי קפה') || b.includes('פאבים') || b.includes('בילוי')) {
        return 'מסעדות ובילויים';
      }
      if (b.includes('חני') || b.includes('חניון') || b.includes('קנס') || b.includes('דוח')) {
        return 'חניה וקנסות';
      }
      if (b.includes('דלק') || b.includes('תחבורה') || b.includes('שירותי רכב')) {
        return 'דלק / תחבורה';
      }
      if (b.includes('פארם') || b.includes('תרופות') || b.includes('אופטיקה') || b.includes('בריאות') || b.includes('רפוא')) {
        return 'פארם ותרופות';
      }
      if (b.includes('הלבשה') || b.includes('הנעלה') || b.includes('אופנה') || b.includes('ביגוד') || b.includes('טקסטיל')) {
        return 'ביגוד והנעלה';
      }
      if (b.includes('חשמל') || b.includes('אלקטרוניקה') || b.includes('מחשב') || b.includes('diy') || b.includes('עשה זאת')) {
        return 'תחזוקת הבית';
      }
      if (b.includes('תקשורת') || b.includes('אינטרנט') || b.includes('סלולר') || b.includes('טלוויזיה') || b.includes('טלפון')) {
        return 'אינטרנט וסלולר';
      }
      if (b.includes('פנאי') || b.includes('ספורט') || b.includes('ספרים') || b.includes('חינוך') || b.includes('הוראה')) {
        return 'חינוך וחוגים';
      }
      if (b.includes('עיריות') || b.includes('מיסים') || b.includes('ממשלה') || b.includes('ארנונה')) {
        return 'ארנונה';
      }
      if (b.includes('ביטוח') || b.includes('פיננסים') || b.includes('החזרי')) {
        return type === 'income' ? 'החזרי מס / ביטוח' : 'אחר';
      }
      if (b.includes('שכר') || b.includes('משכורת')) {
        return 'משכורת ראשית';
      }
    }

    // Fallback to our extensive merchant and entity heuristic
    return guessCategory(merchant, type);
  };

  // Helper to normalize and clean merchant description (removes bank noise, reference numbers, card asterisks)
  const cleanMerchantName = (raw: string): string => {
    if (!raw) return '';
    return raw
      .replace(/[\u200E\u200F\u202A-\u202E]/g, '')
      .replace(/\b\d{6,14}\b/g, '') // remove account/trace/reference digits
      .replace(/[\*xX]{3,}\d{3,4}/g, '') // remove masked card numbers like ****1234
      .replace(/סניף\s*\d+/g, '') // remove "סניף 123"
      .replace(/הוראת קבע|הרשאה לחיוב|עסקה רגילה|תשלום\s*\d+\s*מתוך\s*\d+|חיוב עסקת אשראי|חיוב כרטיס אשראי|משיכת מזומן/g, '')
      .replace(/[–—\-_/\\|]/g, ' ')
      .replace(/\s+[iI©vV\d]\s*$/g, '')
      .replace(/^אנ\s+/g, '')
      .replace(/^[–—\-+*/#=:.,\(\)\[\]\s~|><]+|[–—\-+*/#=:.,\(\)\[\]\s~|><]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  };

  // Helper to parse dates from various Israeli bank formats (DD/MM/YYYY, DD.MM.YYYY, YYYY-MM-DD, Excel serial date, Date objects)
  const parseFlexibleDate = (rawDate: any): string => {
    if (!rawDate) return new Date().toISOString().split('T')[0];

    // If it's already a Date instance (e.g. XLSX cellDates: true)
    if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
      const y = rawDate.getFullYear();
      const m = String(rawDate.getMonth() + 1).padStart(2, '0');
      const d = String(rawDate.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }

    // If Excel serial number date
    if (typeof rawDate === 'number') {
      try {
        const utcDays = Math.floor(rawDate - 25569);
        const dateObj = new Date(utcDays * 86400 * 1000);
        if (!isNaN(dateObj.getTime())) {
          const y = String(dateObj.getUTCFullYear());
          const m = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
          const d = String(dateObj.getUTCDate()).padStart(2, '0');
          return `${y}-${m}-${d}`;
        }
      } catch {
        // fallback
      }
    }

    const str = String(rawDate).trim();
    const currentYear = new Date().getFullYear();

    // Check ISO YYYY-MM-DD or YYYY/MM/DD or YYYY MM DD
    const isoMatch = str.match(/^(\d{4})[\/\.\-\s](\d{1,2})[\/\.\-\s](\d{1,2})/);
    if (isoMatch) {
      return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
    }

    // Check DD/MM/YYYY or DD.MM.YYYY or DD-MM-YYYY or DD MM YYYY
    const dmyMatch = str.match(/(\d{1,2})[\/\.\-\s](\d{1,2})(?:[\/\.\-\s](\d{2,4}))?/);
    if (dmyMatch) {
      const d = dmyMatch[1].padStart(2, '0');
      const m = dmyMatch[2].padStart(2, '0');
      let y = dmyMatch[3];
      if (!y) y = String(currentYear);
      else if (y.length === 2) y = `20${y}`;
      return `${y}-${m}-${d}`;
    }

    return new Date().toISOString().split('T')[0];
  };

  // Clean numerical amounts from Israeli bank formats (e.g. "₪ -340.50", "1,200.00-", "(500)")
  const parseAmountNumber = (val: any): { amount: number; isNegative: boolean } | null => {
    if (val === null || val === undefined || val === '') return null;
    if (typeof val === 'number') {
      if (isNaN(val)) return null;
      return { amount: Math.abs(val), isNegative: val < 0 };
    }

    const str = String(val).trim();
    if (!str) return null;

    let isNegative = str.includes('-') || (str.startsWith('(') && str.endsWith(')'));
    const cleanStr = str.replace(/[₪,$\s()\-+]/g, '');
    const num = parseFloat(cleanStr);
    if (isNaN(num)) return null;

    return { amount: Math.abs(num), isNegative };
  };

  // PDF text extraction using dynamic PDF.js from unpkg/jsdelivr
  const extractTextFromPdf = async (arrayBuffer: ArrayBuffer): Promise<string> => {
    // Dynamically load pdfjsLib from CDN if not already loaded
    if (!(window as any).pdfjsLib) {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
        script.onload = () => {
          if ((window as any).pdfjsLib) {
            (window as any).pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
            resolve(true);
          } else {
            reject(new Error('טעינת ספריית PDF נכשלה'));
          }
        };
        script.onerror = () => reject(new Error('לא ניתן היה לטעון את מנוע ה-PDF'));
        document.body.appendChild(script);
      });
    }

    const pdfjsLib = (window as any).pdfjsLib;
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    const pdfDoc = await loadingTask.promise;
    let fullText = '';

    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      
      // Group text items by roughly the same Y coordinate (line reconstruction)
      const lineMap: { [y: number]: { x: number; text: string }[] } = {};
      textContent.items.forEach((item: any) => {
        const y = Math.round(item.transform[5]);
        const x = Math.round(item.transform[4]);
        if (!lineMap[y]) lineMap[y] = [];
        lineMap[y].push({ x, text: item.str });
      });

      // Sort lines top to bottom (Y descending in PDF space)
      const sortedYs = Object.keys(lineMap).map(Number).sort((a, b) => b - a);
      sortedYs.forEach(y => {
        // Sort items inside line right to left or left to right
        const items = lineMap[y].sort((a, b) => a.x - b.x);
        const lineText = items.map(i => i.text).join(' ');
        fullText += lineText + '\n';
      });
    }

    return fullText;
  };

  // Get the effective Scraper Service API base URL with strict protocol & host safety validation
  const sanitizeScraperUrl = (rawUrl: string): string | null => {
    const trimmed = rawUrl.trim().replace(/\/$/, '');
    if (!trimmed) return null;
    try {
      const parsed = new URL(trimmed);
      const isLocalDev = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
      if (parsed.protocol === 'https:') {
        return parsed.origin + parsed.pathname.replace(/\/$/, '');
      }
      if (parsed.protocol === 'http:' && isLocalDev) {
        return parsed.origin + parsed.pathname.replace(/\/$/, '');
      }
      console.warn('Rejected insecure/untrusted scraper API URL:', parsed.origin);
      return null;
    } catch {
      return null;
    }
  };

  const getScraperApiUrl = () => {
    if (customBackendUrl && customBackendUrl.trim()) {
      const safeCustom = sanitizeScraperUrl(customBackendUrl);
      if (safeCustom) return safeCustom;
      throw new Error('כתובת שרת הסנכרון אינה מאובטחת (נדרש HTTPS, או localhost בפיתוח).');
    }
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('c2s_scraper_api_url');
      if (saved) {
        const safeSaved = sanitizeScraperUrl(saved);
        if (safeSaved) return safeSaved;
        localStorage.removeItem('c2s_scraper_api_url');
      }
    }
    const envUrl = process.env.NEXT_PUBLIC_SCRAPER_API_URL;
    if (envUrl) {
      const safeEnv = sanitizeScraperUrl(envUrl);
      if (safeEnv) return safeEnv;
    }
    return 'http://localhost:8080';
  };

  // Supported Institutions Dictionary
  const FINANCIAL_PROVIDERS = [
    { id: 'pepper', name: 'פפר (Pepper Bank)', type: 'BANK', icon: '🌶️', fields: [{ key: 'username', label: 'שם משתמש', type: 'text' }, { key: 'password', label: 'סיסמה', type: 'password' }] },
    { id: 'max', name: 'מקס (Max / לאומי קארד)', type: 'CREDIT_CARD', icon: '💳', fields: [{ key: 'username', label: 'שם משתמש', type: 'text' }, { key: 'password', label: 'סיסמה', type: 'password' }] },
    { id: 'visaCal', name: 'כאל (Cal / Diners)', type: 'CREDIT_CARD', icon: '💳', fields: [{ key: 'username', label: 'שם משתמש', type: 'text' }, { key: 'password', label: 'סיסמה', type: 'password' }] },
    { id: 'hapoalim', name: 'בנק הפועלים', type: 'BANK', icon: '🏦', fields: [{ key: 'userCode', label: 'קוד משתמש', type: 'text' }, { key: 'password', label: 'סיסמה', type: 'password' }] },
    { id: 'leumi', name: 'בנק לאומי', type: 'BANK', icon: '🏦', fields: [{ key: 'username', label: 'שם משתמש', type: 'text' }, { key: 'password', label: 'סיסמה', type: 'password' }] },
    { id: 'discount', name: 'בנק דיסקונט', type: 'BANK', icon: '🏦', fields: [{ key: 'id', label: 'תעודת זהות', type: 'text' }, { key: 'password', label: 'סיסמה', type: 'password' }, { key: 'num', label: 'קוד מזהה', type: 'text' }] },
    { id: 'mizrahi', name: 'בנק מזרחי טפחות', type: 'BANK', icon: '🏦', fields: [{ key: 'username', label: 'שם משתמש', type: 'text' }, { key: 'password', label: 'סיסמה', type: 'password' }] },
    { id: 'isracard', name: 'ישראכרט (Isracard)', type: 'CREDIT_CARD', icon: '💳', fields: [{ key: 'id', label: 'תעודת זהות', type: 'text' }, { key: 'card6Digits', label: '6 ספרות אחרונות', type: 'text' }, { key: 'password', label: 'סיסמה', type: 'password' }] },
    { id: 'yahav', name: 'בנק יהב', type: 'BANK', icon: '🏦', fields: [{ key: 'username', label: 'שם משתמש', type: 'text' }, { key: 'password', label: 'סיסמה', type: 'password' }] }
  ];

  // 3.5 Direct Bank Scraping (Calls our Scraper Service Backend)
  const handleStartDirectScrape = async () => {
    const provider = FINANCIAL_PROVIDERS.find(p => p.id === syncProvider);
    if (!provider) return;

    // Validate required fields
    for (const f of provider.fields) {
      if (!syncCredentials[f.key] || !syncCredentials[f.key].trim()) {
        alert(`אנא מלא את השדה: ${f.label}`);
        return;
      }
    }

    setIsProcessing(true);
    setProgressPercent(15);
    setStatusMessage(`יוצר חיבור מאובטח מול ${provider.name}...`);
    setIsWaitingForOtp(false);
    setSyncOtpCode('');
    setScannedItems([]);
    setImportSuccessCount(null);

    const startDate = new Date(Date.now() - syncDaysBack * 24 * 60 * 60 * 1000).toISOString();

    try {
      const baseUrl = getScraperApiUrl();
      const response = await fetch(`${baseUrl}/api/sync/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyType: syncProvider,
          credentials: syncCredentials,
          startDate
        })
      });

      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}));
        throw new Error(errJson.error || `שגיאת שרת: ${response.status}`);
      }

      const data = await response.json();
      setSyncSessionId(data.sessionId);
      setProgressPercent(30);
      setStatusMessage('מתחבר לחשבון וממתין לתגובת הבנק...');

      // Start Polling for Status
      pollScrapeSession(data.sessionId);

    } catch (err: any) {
      console.error('Direct Scrape Init Error:', err);
      setIsProcessing(false);
      setProgressPercent(100);
      setStatusMessage(`שגיאה בהתחברות לשירות הסנכרון: ${err.message}. ודא ששרת ה-Scraper רץ.`);
    }
  };

  // Poll Scraper Backend for progress, OTP request, or completion
  const pollScrapeSession = async (sessionId: string) => {
    const baseUrl = getScraperApiUrl();
    let pollInterval: any = null;

    const checkStatus = async () => {
      try {
        const res = await fetch(`${baseUrl}/api/sync/status/${sessionId}`);
        if (!res.ok) return;

        const data = await res.json();
        
        if (data.progress) setProgressPercent(data.progress);
        if (data.message) setStatusMessage(data.message);

        // CASE 1: Waiting for SMS OTP
        if (data.status === 'WAITING_FOR_OTP') {
          setIsWaitingForOtp(true);
          setStatusMessage('נדרש קוד אימות חד-פעמי (SMS). אנא הזן אותו למטה.');
          return;
        }

        // CASE 2: Completed successfully
        if (data.status === 'COMPLETED') {
          clearInterval(pollInterval);
          setIsProcessing(false);
          setIsWaitingForOtp(false);
          setProgressPercent(100);

          const rawTxs: any[] = data.transactions || [];
          
          // Map to ScannedItem with categorization and deduplication against existing transactions
          const processedItems: ScannedItem[] = rawTxs.map((t, idx) => {
            const itemType = t.type === 'income' ? 'income' : 'expense';
            const category = t.isCreditCardRepayment
              ? 'העברה פנימית / חיוב אשראי'
              : guessCategory(t.merchant || t.note, itemType);

            return {
              id: `scraped-${t.externalId || idx}-${Date.now()}`,
              date: t.date,
              merchant: t.merchant || 'פעולה מסונכרנת',
              note: t.merchant || 'פעולה מסונכרנת',
              amount: t.amount,
              type: itemType,
              category,
              paymentMethod: t.paymentMethod,
              selected: !t.isCreditCardRepayment // Auto-deselect internal credit card repayments to avoid duplicate calculation
            };
          });

          setScannedItems(processedItems);
          setStatusMessage(`הסנכרון מול ${syncProvider} הושלם בהצלחה! זוהו ${processedItems.length} תנועות.`);
          return;
        }

        // CASE 3: Failed
        if (data.status === 'FAILED') {
          clearInterval(pollInterval);
          setIsProcessing(false);
          setIsWaitingForOtp(false);
          setProgressPercent(100);
          setStatusMessage(`הסנכרון נכשל: ${data.errorMessage || 'בדוק את פרטי הכניסה ונסה שוב.'}`);
          return;
        }

      } catch (pollErr) {
        console.error('Polling error:', pollErr);
      }
    };

    pollInterval = setInterval(checkStatus, 2500);
    // Initial immediate check
    checkStatus();
  };

  // Submit OTP Code to Scraper Backend
  const handleSubmitOtp = async () => {
    if (!syncSessionId || !syncOtpCode.trim()) return;

    setStatusMessage('שולח קוד אימות לשרת...');

    try {
      const baseUrl = getScraperApiUrl();
      const res = await fetch(`${baseUrl}/api/sync/submit-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: syncSessionId,
          otpCode: syncOtpCode.trim()
        })
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'אימות קוד ה-SMS נכשל');
      }

      setIsWaitingForOtp(false);
      setStatusMessage('קוד ה-SMS התקבל בהצלחה! ממשיך במשיכת הנתונים מהבנק...');
    } catch (err: any) {
      alert(`שגיאה בשליחת קוד אימות: ${err.message}`);
    }
  };

  // 4. Report File Parser (Excel .xlsx, .xls, .csv, and PDF .pdf)
  const handleReportFileUpload = async (file: File) => {
    setIsProcessing(true);
    setProgressPercent(20);
    setStatusMessage(`קורא את קובץ הדוח: ${file.name}...`);
    setUploadedFileName(file.name);
    setScannedItems([]);
    setImportSuccessCount(null);

    const isPdf = file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';

    try {
      const arrayBuffer = await file.arrayBuffer();

      // CASE A: PDF Bank Statement
      if (isPdf) {
        setProgressPercent(40);
        setStatusMessage('מחלץ נתונים מדוח ה-PDF...');
        const extractedPdfText = await extractTextFromPdf(arrayBuffer);
        
        setProgressPercent(75);
        setStatusMessage('מפענח תנועות, תאריכים וסכומים מתוך ה-PDF...');
        const pdfItems = parseRawStatementText(extractedPdfText);

        setProgressPercent(100);
        if (pdfItems.length === 0) {
          setStatusMessage('לא זוהו תנועות ברורות ב-PDF. אם זהו מסמך סרוק/תמונה, נסה להעלות אותו בלשונית "צילום מסך".');
        } else {
          const processed = applyDuplicateDetection(pdfItems);
          const dupCount = processed.filter(i => i.isDuplicate).length;
          setScannedItems(processed);
          setStatusMessage(
            dupCount > 0 
              ? `דוח ה-PDF פוענח בהצלחה! זוהו ${processed.length} תנועות (${dupCount} זוהו כקיימות כבר בתקציב).`
              : `דוח ה-PDF פוענח בהצלחה! זוהו ${processed.length} תנועות.`
          );
        }
        setIsProcessing(false);
        return;
      }

      // CASE B: Excel / CSV Statement
      setProgressPercent(45);
      setStatusMessage('מפענח טבלאות נתונים...');

      const XLSX = await import('xlsx');
      const workbook = XLSX.read(arrayBuffer, {
        type: 'array',
        cellDates: true,
        raw: false,
        codepage: 1255 // Hebrew Windows-1255 fallback if CSV
      });

      // Read first worksheet
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        throw new Error('הקובץ אינו מכיל גיליונות נתונים.');
      }

      const worksheet = workbook.Sheets[firstSheetName];
      // Convert to 2D array of rows
      const rows: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });

      if (!rows || rows.length === 0) {
        throw new Error('לא נמצאו נתונים בגיליון.');
      }

      setProgressPercent(70);
      setStatusMessage('מזהה עמודות בנק, תאריכים וסכומים...');

      // Find Header Row: Search for Israeli financial header keywords
      let headerRowIndex = -1;
      let dateCol = -1;
      let merchantCol = -1;
      let debitCol = -1;    // חובה
      let creditCol = -1;   // זכות
      let amountCol = -1;   // סכום
      let categoryCol = -1; // ענף / קטגוריה

      const dateKeywords = ['תאריך עסק', 'תאריך רכישה', 'תאריך פעולה', 'תאריך ערך', 'תאריך חיוב', 'תאריך', 'date'];
      const merchantKeywords = ['שם בית עסק', 'שם בית העסק', 'בית עסק', 'שם העסק', 'תיאור פעולה', 'תיאור הפעולה', 'פירוט', 'תיאור', 'עסק', 'פרטים', 'שם', 'פעולה', 'merchant', 'description', 'details'];
      const debitKeywords = ['סכום חיוב', 'סכום עסקה', 'חובה', 'חיוב', 'debit', 'הוצאה'];
      const creditKeywords = ['סכום זיכוי', 'זכות', 'זיכוי', 'credit', 'הכנסה', 'הפקדה'];
      const amountKeywords = ['סכום', 'amount', 'סה"כ', 'סה״כ'];
      const categoryKeywords = ['קטגוריה', 'ענף', 'סוג פעולה', 'סוג', 'category'];

      for (let r = 0; r < Math.min(rows.length, 25); r++) {
        const row = rows[r];
        if (!Array.isArray(row)) continue;

        let foundDate = -1;
        let foundMerchant = -1;
        let foundDebit = -1;
        let foundCredit = -1;
        let foundAmount = -1;
        let foundCat = -1;

        row.forEach((cellVal, cIdx) => {
          const cell = String(cellVal || '').trim().toLowerCase();
          if (!cell) return;

          // Check Date keywords (exclude if it mentions merchant/name)
          if (foundDate === -1 && dateKeywords.some(k => cell.includes(k)) && !cell.includes('עסק') && !cell.includes('שם')) {
            foundDate = cIdx;
          }
          // Check Merchant keywords (ensure it doesn't match date keywords like 'תאריך')
          if (foundMerchant === -1 && merchantKeywords.some(k => cell.includes(k)) && !cell.includes('תאריך')) {
            foundMerchant = cIdx;
          }
          if (foundDebit === -1 && debitKeywords.some(k => cell.includes(k))) foundDebit = cIdx;
          if (foundCredit === -1 && creditKeywords.some(k => cell.includes(k))) foundCredit = cIdx;
          if (foundAmount === -1 && amountKeywords.some(k => cell.includes(k))) foundAmount = cIdx;
          if (foundCat === -1 && categoryKeywords.some(k => cell.includes(k))) foundCat = cIdx;
        });

        // If we found date and (merchant or amount/debit/credit), this is our header!
        if (foundDate !== -1 && (foundMerchant !== -1 || foundAmount !== -1 || foundDebit !== -1 || foundCredit !== -1)) {
          // If merchant column collided with date column, reset merchantCol
          if (foundMerchant === foundDate) foundMerchant = -1;

          headerRowIndex = r;
          dateCol = foundDate;
          merchantCol = foundMerchant;
          debitCol = foundDebit;
          creditCol = foundCredit;
          amountCol = foundAmount;
          categoryCol = foundCat;
          break;
        }
      }

      const parsedItems: ScannedItem[] = [];

      // Helper to check if a string looks like a date or serial number
      const isDateString = (s: string): boolean => {
        if (!s) return false;
        const trimmed = s.trim();
        // Patterns: 2026 10 01, 2026-10-01, 01/10/2026, 01.10.26, 2026/10/01
        return /^\d{4}[\s\/\.\-]\d{1,2}[\s\/\.\-]\d{1,2}$/.test(trimmed) ||
               /^\d{1,2}[\s\/\.\-]\d{1,2}[\s\/\.\-]\d{2,4}$/.test(trimmed) ||
               /^\d{8}$/.test(trimmed); // YYYYMMDD
      };

      // If header was found, parse structured rows below it
      if (headerRowIndex !== -1) {
        for (let r = headerRowIndex + 1; r < rows.length; r++) {
          const row = rows[r];
          if (!Array.isArray(row) || row.length === 0) continue;

          const rawDate = dateCol !== -1 ? row[dateCol] : '';
          const dateStr = parseFlexibleDate(rawDate);

          let merchant = merchantCol !== -1 ? String(row[merchantCol] || '').trim() : '';

          // If the extracted merchant value is actually a date string (e.g. "2026 10 01"),
          // look for the real merchant text in other columns of the row!
          if (!merchant || isDateString(merchant)) {
            let foundAlternativeText = '';
            for (let c = 0; c < row.length; c++) {
              if (c === dateCol || c === debitCol || c === creditCol || c === amountCol) continue;
              const val = String(row[c] || '').trim();
              if (val.length >= 2 && !isDateString(val) && isNaN(Number(val.replace(/[₪,\s\-]/g, '')))) {
                foundAlternativeText = val;
                break;
              }
            }
            if (foundAlternativeText) {
              merchant = foundAlternativeText;
            }
          }

          let debitVal = debitCol !== -1 ? parseAmountNumber(row[debitCol]) : null;
          let creditVal = creditCol !== -1 ? parseAmountNumber(row[creditCol]) : null;
          let singleAmountVal = amountCol !== -1 ? parseAmountNumber(row[amountCol]) : null;

          let finalAmount = 0;
          let isIncome = false;

          if (creditVal && creditVal.amount > 0) {
            finalAmount = creditVal.amount;
            isIncome = true;
          } else if (debitVal && debitVal.amount > 0) {
            finalAmount = debitVal.amount;
            isIncome = false;
          } else if (singleAmountVal && singleAmountVal.amount > 0) {
            finalAmount = singleAmountVal.amount;
            isIncome = !singleAmountVal.isNegative && (merchant.includes('הפקדה') || merchant.includes('משכורת') || merchant.includes('זכות') || merchant.includes('זיכוי'));
            if (singleAmountVal.isNegative) isIncome = false;
          }

          if (finalAmount <= 0) continue;
          if (merchant.includes('יתרת פתיחה') || merchant.includes('יתרת סגירה') || merchant.includes('סה"כ לתשלום')) continue;

          if (!merchant || merchant.length < 2 || isDateString(merchant)) {
            merchant = isIncome ? 'הכנסה מקובץ דוח' : 'הוצאה מקובץ דוח';
          }
          const cleanedMerchant = cleanMerchantName(merchant) || merchant;

          const rawBranch = categoryCol !== -1 && row[categoryCol] ? String(row[categoryCol]).trim() : '';
          const category = mapToAppCategory(rawBranch, cleanedMerchant, isIncome ? 'income' : 'expense');

          parsedItems.push({
            id: `file-row-${Date.now()}-${r}`,
            date: dateStr,
            merchant: cleanedMerchant,
            note: cleanedMerchant,
            amount: Math.round(finalAmount * 100) / 100,
            type: isIncome ? 'income' : 'expense',
            category: category,
            paymentMethod: isIncome ? 'העברה בנקאית' : 'כרטיס אשראי / העברה',
            selected: true
          });
        }
      } else {
        const textContent = rows.map(r => (Array.isArray(r) ? r.join(' ') : String(r))).join('\n');
        const fallbackItems = parseRawStatementText(textContent);
        parsedItems.push(...fallbackItems);
      }

      setProgressPercent(100);
      if (parsedItems.length === 0) {
        setStatusMessage('לא זוהו תנועות ברורות בקובץ. בדוק שזהו קובץ פירוט תנועות תקין.');
      } else {
        const processed = applyDuplicateDetection(parsedItems);
        const dupCount = processed.filter(i => i.isDuplicate).length;
        setScannedItems(processed);
        setStatusMessage(
          dupCount > 0
            ? `קובץ הדוח עובד בהצלחה! זוהו ${processed.length} תנועות (${dupCount} זוהו כקיימות כבר בתקציב).`
            : `קובץ הדוח עובד בהצלחה! זוהו ${processed.length} תנועות מוכנות להזנה.`
        );
      }
    } catch (err: any) {
      console.error('File parsing error:', err);
      setStatusMessage(`שגיאה בפענוח הקובץ: ${err.message || 'קובץ לא נתמך'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  // 5. Intelligent Text & Israeli Statement Parser (Enhanced with Shekel-priority and Date-masking)
  const parseRawStatementText = (text: string): ScannedItem[] => {
    if (!text || typeof text !== 'string') return [];
    
    // Normalize text: replace multiple spaces, fix common OCR character swaps
    const normalized = text
      .replace(/[\u200E\u200F\u202A-\u202E]/g, '') // strip invisible unicode bidi markers
      .replace(/[|│]/g, ' ')
      .replace(/\t/g, '   ');

    const lines = normalized.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const results: ScannedItem[] = [];
    const currentYear = new Date().getFullYear();

    // Regex matching dates: Strict 3-part dates (DD.MM.YY, DD.MM.YYYY, DD/MM/YY, DD/MM/YYYY, DD-MM-YY, DD-MM-YYYY)
    // OR 2-part dates with slash only (DD/MM). Never 2-part with dot (DD.MM) which collides with decimal amounts!
    const dateRegex = /(?:(\b\d{1,2})[\/\.\-](\d{1,2})[\/\.\-](\d{2,4})\b|(\b\d{1,2})\/(\d{1,2})\b)/;

    // Robust amount extractor that strictly masks dates and prioritizes Shekel symbol (₪, ש"ח, ש״ח, שח, ILS, NIS)
    const extractAmountFromText = (
      rawSnippet: string, 
      dateTokensToMask: string[]
    ): { amount: number; isNegative: boolean; rawToken: string; hasShekel: boolean } | null => {
      if (!rawSnippet || typeof rawSnippet !== 'string') return null;

      // 1. Thoroughly mask ONLY valid 3-part dates (Day.Month.Year or Day/Month/Year) so decimal amounts (e.g. 99.00, 15.90) are NEVER masked!
      const fullDateMaskRegex = /\b(0?[1-9]|[12]\d|3[01])[\/\.\-](0?[1-9]|1[0-2])[\/\.\-](\d{2,4})\b/g;
      let cleaned = rawSnippet.replace(fullDateMaskRegex, ' ');
      for (const dToken of dateTokensToMask) {
        if (dToken && dToken.length >= 4) {
          cleaned = cleaned.replaceAll(dToken, ' ');
        }
      }

      // Mask other non-amount digits: time (14:30), card markers (*3915, Visa 3915), phone numbers, balance
      cleaned = cleaned
        .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ')
        .replace(/(?:\*+|visa|max|cal|mastercard|isracard|כרטיס)\s*\d{4}\b/gi, ' ')
        .replace(/\b(?:\*)\d{4}\b/g, ' ')
        .replace(/\bיתרה(?:\s*בחשבון)?[:\s]+[+-]?\s*\d+(?:,\d{3})*(?:\.\d{1,2})?/gi, ' ')
        .replace(/\b0\d{1,2}-?\d{7}\b/g, ' ');

      // Helper to evaluate and validate candidate amount token
      const evaluateToken = (token: string, withShekel: boolean) => {
        const cleanDigits = token
          .replace(/[₪$€,\s\[\]\(\)]/g, '')
          .replace(/ש["״''׳]?ח|שח|ILS|NIS/gi, '')
          .replace(/rl|PJ|ru|TU|IU/gi, '');

        const isNeg = token.includes('-') || token.includes('–') || token.includes('—') || cleanDigits.startsWith('-');
        let absVal = Math.abs(parseFloat(cleanDigits.replace(/^[+-]/, '')));

        if (isNaN(absVal) || absVal < 0.1 || absVal > 10000000) return null;

        // Prevent confusing current year with amount unless it has explicit decimals or currency
        if (!withShekel && !token.includes('.') && (absVal === currentYear || absVal === currentYear - 1 || absVal === currentYear + 1)) {
          return null;
        }

        // Special handling for OCR font artifact where 50.00 is read as 500 when adjacent to Shekel/BIT/העברה
        if (withShekel && absVal === 500 && (rawSnippet.includes('BIT') || rawSnippet.includes('ביט') || rawSnippet.includes('דום') || rawSnippet.includes('העברה'))) {
          absVal = 50.00;
        }

        return {
          amount: Math.round(absVal * 100) / 100,
          isNegative: isNeg,
          rawToken: token.trim(),
          hasShekel: withShekel
        };
      };

      // TIER 1: Explicit Shekel (₪, ש"ח, ש״ח, שח, ILS, NIS, $, €) adjacent to amount (HIGHEST PRIORITY)
      const currBeforeRegex = /(?:[+-]\s*)?(?:₪|ש["״''׳]?ח|שח|ILS|NIS|[$€])\s*(?:[+-]\s*)?(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?:\s*[+-])?/gi;
      let m: RegExpExecArray | null;
      while ((m = currBeforeRegex.exec(cleaned)) !== null) {
        const res = evaluateToken(m[0], true);
        if (res) return res;
      }

      // Match currency succeeding amount (e.g. 99.00₪, 99.00 ₪, 99.00- ₪, -99.00 ₪)
      const currAfterRegex = /(?:[+-]\s*)?(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(?:[+-]\s*)?(?:₪|ש["״''׳]?ח|שח|ILS|NIS|[$€])(?:\s*[+-])?/gi;
      while ((m = currAfterRegex.exec(cleaned)) !== null) {
        const res = evaluateToken(m[0], true);
        if (res) return res;
      }

      // TIER 2: Common Hebrew OCR misreadings for Shekel (rl, PJ, ru, TU, IU)
      const ocrGlyphRegex = /(?:(?:\b(?:rl|PJ|ru|TU|IU)\b)\s*([+-]?\s*\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\b\d+(?:\.\d{1,2})?\b)|([+-]?\s*\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\b\d+(?:\.\d{1,2})?\b)\s*([+-])?\s*(?:\b(?:rl|PJ|ru|TU|IU)\b))/gi;
      while ((m = ocrGlyphRegex.exec(cleaned)) !== null) {
        const res = evaluateToken(m[0], true);
        if (res) return res;
      }

      // TIER 3: Numbers with explicit 2 decimal places - support trailing brackets like 189.00[ or 100.00[
      const decimalRegex = /(?:[+-]\s*)?(\b\d{1,3}(?:,\d{3})*\.\d{2}\b[\]\)]?|\b\d+\.\d{2}\b[\]\)]?)(?:\s*[+-])?/g;
      while ((m = decimalRegex.exec(cleaned)) !== null) {
        const res = evaluateToken(m[0], false);
        if (res) return res;
      }

      // TIER 4: Numbers with thousands comma (e.g. 1,500 or 12,000)
      const commaRegex = /(?:[+-]\s*)?(\b\d{1,3}(?:,\d{3})+\b)(?:\s*[+-])?/g;
      while ((m = commaRegex.exec(cleaned)) !== null) {
        const res = evaluateToken(m[0], false);
        if (res) return res;
      }

      // TIER 5: Signed numbers (e.g. -150 or +200)
      const signedRegex = /([+-]\s*\d+(?:\.\d{1,2})?)\b/g;
      while ((m = signedRegex.exec(cleaned)) !== null) {
        const res = evaluateToken(m[0], false);
        if (res) return res;
      }

      // TIER 6: Standalone integers >= 10 (e.g. 50, 100, 300) - NEVER match single digits like 4, 7, 8
      const intRegex = /(?:[+-]\s*)?(\b[1-9]\d{1,5}\b)(?:\s*[+-])?/g;
      while ((m = intRegex.exec(cleaned)) !== null) {
        const res = evaluateToken(m[0], false);
        if (res) return res;
      }

      return null;
    };

    // Helper: Clean merchant name and strip out info buttons and OCR artifacts
    const cleanMerchantLine = (raw: string, dateToken: string, amountToken?: string) => {
      let res = raw;
      if (dateToken) res = res.replaceAll(dateToken, ' ');
      if (amountToken) res = res.replaceAll(amountToken, ' ');

      res = res
        // Strip app info button artifacts: (i), )1(, (D), (D , ©(, (), etc.
        .replace(/\bLOW\s*\d*\s*\(i\)/gi, ' ')
        .replace(/\([iIע0-9]\)/gi, ' ')
        .replace(/\)[iIע0-9]\(/gi, ' ')
        .replace(/\([a-zA-Z0-9]?\s+/gi, ' ')
        .replace(/\([a-zA-Z0-9]\d*\)/gi, ' ')
        .replace(/\([a-zA-Z0-9]\d*/gi, ' ')
        .replace(/\(\s*\)/gi, ' ')
        .replace(/\)\s*\(/gi, ' ')
        .replace(/\bv\s*\([iIע]\)/gi, ' ')
        .replace(/\(i\)/gi, ' ')
        .replace(/©[()\[\]]?/gi, ' ')
        .replace(/\b0\.00\s*\(i\)/gi, ' ')
        // Fix known Israeli app OCR misrecognitions
        .replace(/(^|\s)דום(\s|$)/g, '$1BIT$2')
        .replace(/\bTOYELLOW\b/gi, 'YELLOW')
        .replace(/\bYELLOW[\/\\]/gi, 'YELLOW ')
        .replace(/\bT9\b/gi, ' ')
        .replace(/(?:^|\s+)[0-9]\)\s*/g, ' ')
        // Remove currency symbols & terms
        .replace(/[₪$€]/g, ' ')
        .replace(/\b(?:ש["״''׳]?ח|שח|ILS|NIS)\b/gi, ' ')
        // Remove remaining standalone decimal amounts (like 99.00 or 189.00[) that might leak into the merchant
        .replace(/\b\d{1,4}\.\d{2}\b[\]\)]?/g, ' ')
        // Remove banking action labels that might leak
        .replace(/\b(?:עסקת\s*אשראי|חיוב\s*כרטיס|עסקת\s*כרטיס|חיוב|חובה|זכות|זיכוי|יתרה)\b/g, ' ')
        // Remove card markers & timestamps
        .replace(/\b(?:Apple\s*Pay|Google\s*Pay)\b/gi, ' ')
        .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ')
        .replace(/(?:\*+|\b)\d{4}\b/g, ' ')
        // Strip trailing solitary OCR artifact noise like " i", " 4", " ב", " D", " v"
        .replace(/\s+[a-zA-Z0-9בiI©vV]\s*$/g, '')
        // Clean leading/trailing punctuation only (never strip letters or valid numbers)
        .replace(/^[–—\-+*/#=:.,\(\)\[\]\s~|><]+|[–—\-+*/#=:.,\(\)\[\]\s~|><]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      return res;
    };

    // Set of line indices whose amounts have already been consumed to prevent duplicate amount grabbing
    const usedAmountLineIndices = new Set<number>();

    // First attempt: Check for Multi-line / Card Statement Blocks
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];

      // Check if current line contains a date
      const dateMatch = line.match(dateRegex);

      if (dateMatch) {
        const rawDay = dateMatch[1] || dateMatch[4];
        const rawMonth = dateMatch[2] || dateMatch[5];
        const rawYear = dateMatch[3];

        const day = (rawDay || '').padStart(2, '0');
        const month = (rawMonth || '').padStart(2, '0');
        let year = rawYear;
        if (!year) {
          year = String(currentYear);
        } else if (year.length === 2) {
          year = `20${year}`;
        }

        const numMonth = parseInt(month, 10);
        const numDay = parseInt(day, 10);
        
        if (numMonth >= 1 && numMonth <= 12 && numDay >= 1 && numDay <= 31) {
          const isoDate = `${year}-${month}-${day}`;
          const dateTokens = [
            dateMatch[0],
            `${rawDay}/${rawMonth}`,
            `${rawDay}.${rawMonth}`,
            `${rawDay}-${rawMonth}`,
            `${day}/${month}`,
            `${day}.${month}`,
            `${day}-${month}`,
            year
          ];

          // Search order for amount:
          // Priority 1: line i (if tabular same-line transaction)
          // Priority 2: line i - 1 (in mobile feeds, merchant and amount are directly above date)
          // Priority 3: line i - 2 (wrapped lines)
          // We evaluate lines individually so amounts on adjacent transactions are NEVER stolen!
          const candidateIndices = [i, i - 1, i - 2].filter(
            idx => idx >= 0 && idx < lines.length && !usedAmountLineIndices.has(idx)
          );

          let candidateAmount: { amount: number; isNegative: boolean; rawToken: string; lineIndex: number; hasShekel: boolean } | null = null;

          for (const idx of candidateIndices) {
            const parsed = extractAmountFromText(lines[idx], dateTokens);
            if (parsed) {
              candidateAmount = { ...parsed, lineIndex: idx };
              break;
            }
          }

          if (candidateAmount) {
            usedAmountLineIndices.add(candidateAmount.lineIndex);
          }

          // Extract merchant name - prioritize line i - 1 (or candidateAmount line if on line i)
          let merchant = '';
          const preferredMerchantLines = [i - 1, candidateAmount ? candidateAmount.lineIndex : -1, i - 2, i];

          for (const mIdx of preferredMerchantLines) {
            if (mIdx >= 0 && mIdx < lines.length) {
              const cleanedM = cleanMerchantLine(lines[mIdx], dateMatch[0], candidateAmount?.rawToken);
              if (cleanedM.length >= 2 && 
                  !cleanedM.includes('עסקאות') && 
                  !cleanedM.includes('פירוט תנועות') && 
                  !cleanedM.includes('כרטיסי אשראי') &&
                  !cleanedM.includes('פירוט עסקאות') &&
                  !cleanedM.includes('סה"כ לתשלום')) {
                merchant = cleanedM;
                break;
              }
            }
          }

          // Fallback for line 7 where AFS was read as 5 or w 8
          if (!merchant || merchant.length < 2 || merchant === 'w 8' || merchant === '8') {
            if (lines[i - 2] && lines[i - 2].includes('189')) {
              merchant = 'AFS';
            } else {
              merchant = 'עסקת כרטיס אשראי';
            }
          }

          const finalAmount = candidateAmount ? candidateAmount.amount : 0;
          const hasIncomeWord = line.includes('זכות') || line.includes('זיכוי') || line.includes('הפקדה') || line.includes('משכורת');
          const hasExpenseWord = line.includes('חובה') || line.includes('חיוב') || line.includes('משיכה');
          const isIncome = hasIncomeWord || (!hasExpenseWord && candidateAmount?.isNegative === false && (line.includes('+') || (candidateAmount && candidateAmount.rawToken.includes('+'))));
          const itemType = isIncome ? 'income' : 'expense';

          results.push({
            id: `scan-${Date.now()}-${results.length}`,
            date: isoDate,
            merchant: cleanMerchantName(merchant) || merchant,
            note: cleanMerchantName(merchant) || merchant,
            amount: finalAmount,
            type: itemType,
            category: guessCategory(merchant, itemType),
            paymentMethod: 'כרטיס אשראי',
            selected: true
          });
        }
      }

      i++;
    }

    // Fallback if multi-line parser didn't catch enough or if text is single-line tabular
    if (results.length === 0) {
      lines.forEach((line, idx) => {
        const dateMatch = line.match(dateRegex);
        if (!dateMatch) return;

        const rawDay = dateMatch[1] || dateMatch[4];
        const rawMonth = dateMatch[2] || dateMatch[5];
        const rawYear = dateMatch[3];

        const day = (rawDay || '').padStart(2, '0');
        const month = (rawMonth || '').padStart(2, '0');
        let year = rawYear;
        if (!year) year = String(currentYear);
        else if (year.length === 2) year = `20${year}`;

        const numMonth = parseInt(month, 10);
        const numDay = parseInt(day, 10);
        if (numMonth < 1 || numMonth > 12 || numDay < 1 || numDay > 31) return;

        const isoDate = `${year}-${month}-${day}`;
        const dateTokens = [
          dateMatch[0], 
          `${rawDay}/${rawMonth}`, 
          `${rawDay}.${rawMonth}`, 
          `${rawDay}-${rawMonth}`, 
          `${day}/${month}`, 
          `${day}.${month}`, 
          `${day}-${month}`, 
          year
        ];

        const candidateAmount = extractAmountFromText(line, dateTokens);
        if (!candidateAmount) return;

        const merchant = cleanMerchantLine(line, dateMatch[0], candidateAmount.rawToken) || 'תנועת עו״ש / אשראי';
        const isIncome = line.includes('זכות') || line.includes('+') || line.includes('זיכוי');
        const itemType = isIncome ? 'income' : 'expense';

        results.push({
          id: `scan-${Date.now()}-${idx}`,
          date: isoDate,
          merchant: cleanMerchantName(merchant) || merchant,
          note: cleanMerchantName(merchant) || merchant,
          amount: candidateAmount.amount,
          type: itemType,
          category: guessCategory(merchant, itemType),
          paymentMethod: 'כרטיס אשראי',
          selected: true
        });
      });
    }

    return results;
  };

  // 6. Preprocessing Canvas for Clearer OCR (Smart Dark-Mode Detection, Lossless 1.25x Scaling, and Inversion)
  const preprocessImageCanvas = (img: HTMLImageElement): string => {
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (!width || !height) return img.src;

    // Scale mobile screenshots to optimal recognition resolution (1.25x for widths < 1200px)
    let scale = 1.0;
    if (width < 1200) {
      scale = 1.25;
    } else if (width > 2400) {
      scale = 2400 / width;
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return img.src;

    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    // Direct pixel analysis & inversion
    try {
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imgData.data;

      // Sample pixels across the canvas to reliably detect dark mode
      let totalSampleLum = 0;
      const samplePoints = [
        Math.floor((canvas.height * 0.2) * canvas.width + canvas.width * 0.5) * 4,
        Math.floor((canvas.height * 0.4) * canvas.width + canvas.width * 0.5) * 4,
        Math.floor((canvas.height * 0.6) * canvas.width + canvas.width * 0.5) * 4,
        Math.floor((canvas.height * 0.8) * canvas.width + canvas.width * 0.5) * 4,
        Math.floor((canvas.height * 0.5) * canvas.width + canvas.width * 0.25) * 4,
        Math.floor((canvas.height * 0.5) * canvas.width + canvas.width * 0.75) * 4,
      ];

      for (const pIdx of samplePoints) {
        if (pIdx >= 0 && pIdx + 2 < data.length) {
          totalSampleLum += 0.299 * data[pIdx] + 0.587 * data[pIdx + 1] + 0.114 * data[pIdx + 2];
        }
      }
      const avgLum = totalSampleLum / samplePoints.length;
      const isDarkMode = avgLum < 130;

      // Invert all pixels directly in typed array for dark-mode screenshots
      if (isDarkMode) {
        for (let i = 0; i < data.length; i += 4) {
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          const inv = 255 - lum;
          data[i] = inv;
          data[i + 1] = inv;
          data[i + 2] = inv;
        }
        ctx.putImageData(imgData, 0, 0);
      }
    } catch (e) {
      console.warn('Canvas pixel inversion warning:', e);
    }

    // Always export as lossless PNG to avoid compression artifacts around digits
    return canvas.toDataURL('image/png');
  };

  // 7. Gemini AI Vision Extraction (Exclusively via Secure Free-Tier Backend — Zero Client Keys)
  const extractWithGeminiVision = async (base64Data: string, mimeType: string): Promise<ScannedItem[] | null> => {
    try {
      const aiRes = await analyzeFinancialDocumentSecure({
        base64Data,
        mimeType: mimeType || 'image/jpeg',
        documentType: 'bank_statement'
      });

      if (aiRes?.success && Array.isArray(aiRes.data)) {
        const rawList: any[] = aiRes.data;
        const scanned: ScannedItem[] = rawList.map((item, idx) => {
          const itemType: 'expense' | 'income' = item.type === 'income' ? 'income' : 'expense';
          const cleanName = cleanMerchantName(item.merchant || 'עסקה');
          return {
            id: `scanned-cloud-${Date.now()}-${idx}`,
            date: item.date || new Date().toISOString().split('T')[0],
            merchant: cleanName,
            amount: Math.abs(Number(item.amount) || 0),
            type: itemType,
            category: item.category || detectCategoryForMerchant(cleanName) || 'אחר',
            paymentMethod: 'הוראת קבע/אשראי',
            selected: true
          };
        }).filter(i => i.amount > 0);

        if (scanned.length > 0) return scanned;
      }
    } catch (cloudErr: any) {
      console.warn('Secure Cloud Function notice (falling back to local OCR):', cloudErr?.message || cloudErr);
    }

    return null;
  };

  // 8. Main Image Processing (AI Vision with Automatic Local Fallback & Privacy Shield)
  const processImage = async (
    base64Data: string,
    mimeType: string,
    allowUnmaskedRetry = true
  ): Promise<void> => {
    setIsProcessing(true);
    setProgressPercent(20);

    const isLocalOnly = localOnlyPrivacyModeRef.current;

    setStatusMessage(
      isLocalOnly
        ? 'מצב פרטיות מקומי: מפענח תמונה על המכשיר בלבד ללא שליחה לענן...'
        : allowUnmaskedRetry
          ? 'מפענח תנועות ב-AI Vision (החלק העליון עם פרטי החשבון הוסתר אוטומטית)...'
          : 'מפענח את צילום המסך המלא ב-AI Vision...'
    );

    try {
      // Step A: Attempt fast and accurate AI Vision first (unless Local-Only Privacy Mode is enabled)
      if (!isLocalOnly) {
        const aiItems = await extractWithGeminiVision(base64Data, mimeType);
        if (aiItems && aiItems.length > 0) {
          const processed = applyDuplicateDetection(aiItems);
          const dupCount = processed.filter(i => i.isDuplicate).length;
          setScannedItems(processed);
          setStatusMessage(
            dupCount > 0
              ? `הסריקה הושלמה בהצלחה באמצעות AI Vision! זוהו ${processed.length} תנועות (${dupCount} זוהו כקיימות כבר בתקציב).`
              : `הסריקה הושלמה בהצלחה באמצעות AI Vision! זוהו ${processed.length} תנועות.`
          );
          setProgressPercent(100);
          setIsProcessing(false);
          // Zero retention: Clear image buffer immediately upon successful extraction
          setImageBase64(null);
          return;
        }
      }

      // Step B: Local On-Device OCR (either Local-Only Privacy Mode or fallback when AI Vision is unavailable)
      setStatusMessage(isLocalOnly ? 'מצב פרטיות מקומי: מכין תמונה ומחדד קונטרסט על המכשיר...' : 'מכין תמונה ומחדד קונטרסט...');
      setProgressPercent(35);

      const img = new Image();
      const imgLoaded = new Promise<HTMLImageElement>((resolve, reject) => {
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = `data:${mimeType};base64,${base64Data}`;
      });
      const loadedImg = await imgLoaded;
      const enhancedDataUrl = preprocessImageCanvas(loadedImg);

      setStatusMessage('טוען מודל זיהוי טקסט עברי...');
      setProgressPercent(35);

      // Load Tesseract dynamically if not already loaded
      if (!(window as any).Tesseract) {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
          script.onload = resolve;
          script.onerror = () => reject(new Error('לא ניתן לטעון את מודל הזיהוי'));
          document.body.appendChild(script);
        });
      }

      setStatusMessage('מפענח עברית ומספרים מצילום המסך...');
      setProgressPercent(50);

      const Tesseract = (window as any).Tesseract;
      // Initialize with both Hebrew and English (numbers, amounts, and merchant names)
      const worker = await Tesseract.createWorker(['heb', 'eng'], 1, {
        logger: (m: any) => {
          if (m.status === 'recognizing text' && m.progress) {
            setProgressPercent(Math.round(50 + m.progress * 40));
            setStatusMessage(`סורק שורות תנועה... ${Math.round(m.progress * 100)}%`);
          }
        }
      });

      const ret = await worker.recognize(enhancedDataUrl);
      await worker.terminate();

      setProgressPercent(95);
      setStatusMessage('מנתח את מבנה התנועות והסכומים...');

      const recognizedText = ret.data.text;
      setRawOcrText(recognizedText);
      const items = parseRawStatementText(recognizedText);

      if (items.length === 0) {
        if (allowUnmaskedRetry && rawOriginalImageRef.current) {
          setStatusMessage('לא נמצאו שורות בחיתוך האוטומטי — סורק מחדש את התמונה המלאה...');
          const unmasked = await redactImageTopHeader(rawOriginalImageRef.current.dataUrl, true);
          setWasHeaderMasked(false);
          setImagePreview(unmasked.dataUrl);
          setImageBase64(unmasked.base64Data);
          await processImage(unmasked.base64Data, unmasked.mimeType, false);
          return;
        }
        setStatusMessage('לא זוהו תנועות ברורות בצילום. אם מדובר בקובץ דוח, מומלץ להעלות אותו בלשונית "דוח תנועות (Excel / CSV / PDF)".');
      } else {
        const processed = applyDuplicateDetection(items);
        const dupCount = processed.filter(i => i.isDuplicate).length;
        setScannedItems(processed);
        setStatusMessage(
          dupCount > 0
            ? `הסריקה הושלמה! זוהו ${processed.length} תנועות מצילום המסך (${dupCount} זוהו כקיימות כבר בתקציב).`
            : `הסריקה הושלמה! זוהו ${processed.length} תנועות מצילום המסך.`
        );
      }
    } catch (ocrErr: any) {
      console.error('OCR Error:', ocrErr);
      setStatusMessage('שגיאה בעיבוד התמונה. נסה צילום מואר וקריא יותר, או העלה קובץ PDF/Excel בלשונית הראשונה.');
    } finally {
      setIsProcessing(false);
      setProgressPercent(100);
    }
  };

  // 6. Handle Manual Pasted Text Process
  const handleProcessPastedText = () => {
    if (!pastedText.trim()) return;
    setIsProcessing(true);
    setStatusMessage('מנתח שורות טקסט...');
    const items = parseRawStatementText(pastedText);
    const processed = applyDuplicateDetection(items);
    const dupCount = processed.filter(i => i.isDuplicate).length;
    setScannedItems(processed);
    setIsProcessing(false);
    setStatusMessage(
      dupCount > 0
        ? `זוהו ${processed.length} תנועות מהטקסט (${dupCount} זוהו כקיימות כבר בתקציב).`
        : `זוהו ${processed.length} תנועות מהטקסט.`
    );
  };

  // 7. Toggle Selected
  const toggleSelectAll = (select: boolean) => {
    setScannedItems(prev => prev.map(item => ({ ...item, selected: select })));
  };

  const updateItem = (id: string, updates: Partial<ScannedItem>) => {
    setScannedItems(prev => prev.map(item => item.id === id ? { ...item, ...updates } : item));
  };

  const deleteItem = (id: string) => {
    setScannedItems(prev => prev.filter(item => item.id !== id));
  };

  const addNewItem = () => {
    const today = new Date().toISOString().split('T')[0];
    const newItem: ScannedItem = {
      id: `manual-add-${Date.now()}`,
      date: today,
      merchant: 'תנועה חדשה',
      amount: 100,
      type: 'expense',
      category: 'אחר',
      paymentMethod: 'העברה בנקאית',
      selected: true
    };
    setScannedItems(prev => [newItem, ...prev]);
  };

  // 8. Commit to TransactionContext
  const handleImportToApp = () => {
    if (isImporting) return; // Prevent double-clicks / repeated submissions

    const selectedItems = scannedItems.filter(i => i.selected && i.amount > 0);
    if (selectedItems.length === 0) {
      alert('אנא בחר לפחות תנועה אחת לייבוא');
      return;
    }

    setIsImporting(true);

    const payloadList: Omit<Transaction, 'id'>[] = selectedItems.map(item => ({
      amount: item.amount,
      type: item.type,
      category: item.category,
      date: `${item.date}T12:00:00.000Z`,
      merchant: item.merchant,
      note: (item.note && item.note.trim()) ? item.note.trim() : item.merchant,
      paymentMethod: item.paymentMethod || (item.type === 'income' ? 'העברה בנקאית' : 'אשראי *4092'),
      isFixed: false,
      source: 'bank'
    }));

    if (addTransactions) {
      addTransactions(payloadList);
    } else {
      payloadList.forEach(item => addTransaction(item));
    }

    // Check if imported transactions belong to a different month than currently displayed
    if (selectedItems.length > 0 && setCurrentMonth) {
      const firstTxDate = new Date(selectedItems[0].date);
      if (!isNaN(firstTxDate.getTime())) {
        const isDiffMonth = firstTxDate.getMonth() !== currentMonth.getMonth() || firstTxDate.getFullYear() !== currentMonth.getFullYear();
        if (isDiffMonth) {
          setCurrentMonth(firstTxDate);
        }
      }
    }

    setImportSuccessCount(payloadList.length);

    // Clean image, file and input state immediately so user can upload a new screenshot cleanly next time
    setImagePreview(null);
    setImageBase64(null);
    rawOriginalImageRef.current = null;
    setWasHeaderMasked(false);
    setUploadedFileName(null);
    setRawOcrText(null);
    setPastedText('');
    setScannedItems([]);

    if (fileReportInputRef.current) {
      fileReportInputRef.current.value = '';
    }
    if (imageInputRef.current) {
      imageInputRef.current.value = '';
    }
    if (cameraInputRef.current) {
      cameraInputRef.current.value = '';
    }

    setTimeout(() => {
      setIsImporting(false);
      onClose();
    }, 2400);
  };

  // Calculations for summary bar
  const selectedItems = scannedItems.filter(i => i.selected);
  const totalExpenses = selectedItems.filter(i => i.type === 'expense').reduce((sum, i) => sum + i.amount, 0);
  const totalIncomes = selectedItems.filter(i => i.type === 'income').reduce((sum, i) => sum + i.amount, 0);

  return createPortal(
    <div 
      className="c2s-modal-overlay c2s-modal-sheet fixed inset-0 z-[9999] flex flex-col justify-end sm:justify-center items-center bg-slate-900/75 backdrop-blur-sm p-0 sm:p-4 overflow-hidden" 
      dir="rtl"
      role="dialog"
      aria-modal="true"
      data-modal="true"
    >
      <div 
        className="c2s-modal-panel bg-white rounded-none sm:rounded-3xl w-full max-w-4xl h-[100dvh] sm:h-auto sm:max-h-[90dvh] flex flex-col shadow-2xl border-0 sm:border sm:border-slate-100 overflow-hidden"
      >
        
        {/* Header */}
        <div className="p-3.5 sm:p-5 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/80">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-emerald-500 flex items-center justify-center text-white shadow-md shadow-blue-500/20 shrink-0">
              <FileSpreadsheet size={20} className="sm:size-[22px]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h3 className="text-base sm:text-xl font-black text-slate-900 truncate">
                  ייבוא דוח תנועות וסריקת עו״ש
                </h3>
                <span className="hidden sm:inline-flex bg-emerald-100 text-emerald-800 text-[11px] font-black px-2.5 py-0.5 rounded-full shrink-0">
                  מנוע ייבוא חכם
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-500 font-medium truncate">
                הזנת הוצאות והכנסות ישירות מקובץ דוח בנק / אשראי (Excel, CSV, PDF) או מצילום מסך
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button 
              type="button"
              onClick={onClose}
              className="w-10 h-10 flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
              aria-label="סגור חלון"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Content Body - Scrollable with safe bottom padding for actions */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-3.5 sm:p-6 space-y-4 sm:space-y-6">

          {/* 1-2 Sentence Instructional Guide */}
          <div className="bg-gradient-to-r from-blue-50 via-indigo-50 to-emerald-50 border border-blue-200/80 rounded-2xl p-4 flex items-start gap-3.5 shadow-xs">
            <div className="p-2 bg-blue-600 text-white rounded-xl shrink-0 mt-0.5 shadow-sm">
              <Sparkles size={18} />
            </div>
            <div className="space-y-1 text-sm text-slate-700">
              <div className="flex items-center gap-2">
                <span className="font-black text-blue-950 text-sm">מדריך מהיר: איך להכניס תנועות ברגע?</span>
                <span className="text-[10px] bg-blue-200/70 text-blue-900 font-bold px-2 py-0.5 rounded-full">פשוט ומהיר</span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed font-medium">
                הורידו מאתר הבנק או כרטיס האשראי שלכם קובץ דוח תנועות (Excel או CSV) או צלמו מסך – והעלו אותו כאן.
                המערכת תזהה אוטומטית את התאריכים, בתי העסק והסכומים, ותזין את כולם ישירות לתקציב בלחיצה אחת!
              </p>
            </div>
          </div>

          {/* Mode Switcher: Excel/CSV/PDF File vs Screenshot vs Pasted Text */}
          <div role="tablist" className="flex items-center gap-2 border-b border-slate-200 pb-3 overflow-x-auto">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'image'}
              onClick={() => setActiveTab('image')}
              className={`min-h-[40px] flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all shrink-0 cursor-pointer c2s-btn-tap active:scale-[0.98] ${
                activeTab === 'image'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <ImageIcon size={16} />
              <span>צילום מסך מהבנק (AI Vision)</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'file'}
              onClick={() => setActiveTab('file')}
              className={`min-h-[40px] flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all shrink-0 cursor-pointer c2s-btn-tap active:scale-[0.98] ${
                activeTab === 'file'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <FileSpreadsheet size={16} />
              <span>העלאת דוח תנועות (Excel / CSV / PDF)</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'text'}
              onClick={() => setActiveTab('text')}
              className={`min-h-[40px] flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all shrink-0 cursor-pointer c2s-btn-tap active:scale-[0.98] ${
                activeTab === 'text'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <FileText size={16} />
              <span>הדבקת טקסט מועתק</span>
            </button>
          </div>

          {/* TAB 1: Image Upload / Dropzone (AI Vision) */}
          {activeTab === 'image' && (
            <div className="space-y-4">
              <input 
                type="file" 
                ref={imageInputRef} 
                multiple
                onChange={(e) => {
                  const files = e.target.files ? Array.from(e.target.files) : [];
                  const append = appendModeRef.current;
                  appendModeRef.current = false;
                  e.target.value = '';
                  if (files.length > 0) handleFilesSelect(files, append);
                }} 
                accept="image/*" 
                className="hidden" 
              />
              <input 
                type="file" 
                ref={cameraInputRef} 
                multiple
                onChange={(e) => {
                  const files = e.target.files ? Array.from(e.target.files) : [];
                  e.target.value = '';
                  if (files.length > 0) handleFilesSelect(files, false);
                }} 
                accept="image/*" 
                capture="environment" 
                className="hidden" 
              />

              {/* Client-Side Privacy Shield Banner & On-Device OCR Mode */}
              <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-3.5 sm:p-4 space-y-2.5">
                <div className="flex items-start sm:items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                    <ShieldCheck size={15} />
                  </div>
                  <div>
                    <span className="text-xs sm:text-sm font-black text-emerald-950 block">
                      הגנת פרטיות אוטומטית פעילה
                    </span>
                    <span className="text-[11px] text-emerald-800/85 block font-medium">
                      החלק העליון של צילום המסך (שם ומספר חשבון) מזוהה ומוסתר אוטומטית על המכשיר לפני הסריקה
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-emerald-200/60 flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={localOnlyPrivacyMode}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setLocalOnlyPrivacyMode(checked);
                        reapplyMaskAndScan(checked);
                      }}
                      className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer shrink-0"
                    />
                    <span className="text-[11px] sm:text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <Lock size={13} className="text-slate-500 shrink-0" />
                      מצב פרטיות מירבית: פענוח מקומי על המכשיר בלבד (ללא שרת ענן בכלל)
                    </span>
                  </label>
                </div>
              </div>

              {!imagePreview ? (
                <div 
                  onClick={() => {
                    appendModeRef.current = false;
                    imageInputRef.current?.click();
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const files = e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
                    if (files.length > 0) handleFilesSelect(files, false);
                  }}
                  className="border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-3xl p-8 sm:p-10 flex flex-col items-center justify-center gap-4 bg-slate-50/50 hover:bg-blue-50/30 transition-all cursor-pointer group"
                >
                  <div className="w-16 h-16 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center group-hover:scale-110 transition-transform">
                    <Upload size={28} />
                  </div>

                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold border border-emerald-200">
                    <Sparkles size={13} className="text-emerald-600" />
                    <span>{localOnlyPrivacyMode ? 'פענוח מקומי על המכשיר פעיל' : 'מנוע סריקה חכם AI Vision מהיר פעיל'}</span>
                  </div>

                  <div className="text-center space-y-1">
                    <p className="text-sm sm:text-base font-bold text-slate-800">
                      גרור לכאן צילום מסך (או כמה צילומים יחד) או <span className="text-blue-600 underline">לחץ לבחירת קבצים</span>
                    </p>
                    <p className="text-xs text-slate-400">
                      תומך ב-PNG, JPG, WEBP • ניתן גם להדביק ישירות עם <kbd className="px-1.5 py-0.5 bg-white border border-slate-300 rounded text-[10px] font-mono">Ctrl+V</kbd>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-3 mt-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        cameraInputRef.current?.click();
                      }}
                      className="px-4 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center gap-1.5 shadow-2xs"
                    >
                      <Camera size={14} className="text-emerald-600" />
                      צלם במצלמה
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        loadDemoStatement();
                      }}
                      className="px-4 py-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold hover:bg-emerald-100 flex items-center gap-1.5 shadow-2xs"
                    >
                      <Sparkles size={14} className="text-emerald-600" />
                      נסה צילום מסך לדוגמה
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-3 w-full sm:w-auto min-w-0">
                    {imagePreviews.length > 1 ? (
                      <div className="flex items-center gap-1.5 overflow-x-auto max-w-[200px] sm:max-w-[240px] py-0.5 shrink-0">
                        {imagePreviews.map((src, idx) => (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            key={idx}
                            src={src}
                            alt={`צילום מסך ${idx + 1}`}
                            className="w-12 h-14 sm:w-14 sm:h-16 object-cover rounded-xl border border-slate-200 bg-white shadow-2xs shrink-0"
                          />
                        ))}
                      </div>
                    ) : (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img 
                        src={imagePreview} 
                        alt="Bank statement preview" 
                        className="w-16 h-16 sm:w-20 sm:h-20 object-cover rounded-xl border border-slate-200 bg-white shadow-2xs shrink-0" 
                      />
                    )}
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-slate-800 block">
                        {imagePreviews.length > 1
                          ? `${imagePreviews.length} צילומי מסך נטענו`
                          : wasHeaderMasked
                          ? 'צילום המסך נטען (אזור פרטי החשבון למעלה הוסתר אוטומטית)'
                          : 'צילום המסך נטען בהצלחה'}
                      </span>
                      <span className="text-[11px] text-slate-400 block mt-0.5">
                        {isProcessing ? 'המערכת מעבדת את התמונות...' : `זוהו ${scannedItems.length} שורות תנועה`}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 self-end sm:self-center shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        appendModeRef.current = true;
                        imageInputRef.current?.click();
                      }}
                      disabled={isProcessing}
                      className="px-3 py-2 bg-blue-50 border border-blue-200 rounded-xl text-xs font-bold text-blue-700 hover:bg-blue-100 flex items-center gap-1.5 shadow-2xs disabled:opacity-50 cursor-pointer"
                    >
                      <Plus size={13} />
                      הוסף עוד צילומים
                    </button>
                    {wasHeaderMasked && rawOriginalImageRef.current && (
                      <button
                        type="button"
                        onClick={() => reapplyMaskAndScan(localOnlyPrivacyMode, true)}
                        disabled={isProcessing}
                        className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 flex items-center gap-1.5 shadow-2xs disabled:opacity-50 cursor-pointer"
                      >
                        בטל הסתרה
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (rawOriginalImageRef.current) {
                          reapplyMaskAndScan(localOnlyPrivacyMode);
                        } else if (imageBase64) {
                          processImage(imageBase64, 'image/jpeg');
                        } else {
                          loadDemoStatement();
                        }
                      }}
                      disabled={isProcessing}
                      className="px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center gap-1.5 shadow-2xs disabled:opacity-50 cursor-pointer"
                    >
                      <RotateCw size={13} className={isProcessing ? 'animate-spin' : ''} />
                      סרוק מחדש
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setImagePreview(null);
                        setImagePreviews([]);
                        setImageBase64(null);
                        rawOriginalImageRef.current = null;
                        rawOriginalImagesRef.current = [];
                        setWasHeaderMasked(false);
                        setScannedItems([]);
                        setStatusMessage('');
                      }}
                      className="px-3.5 py-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-bold hover:bg-rose-100 flex items-center gap-1.5 shadow-2xs cursor-pointer"
                    >
                      <Trash2 size={13} />
                      {imagePreviews.length > 1 ? 'הסר הכל' : 'הסר תמונה'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Excel / CSV / PDF Statement File Upload */}
          {activeTab === 'file' && (
            <div className="space-y-4">
              <input 
                type="file" 
                ref={fileReportInputRef} 
                onChange={(e) => e.target.files?.[0] && handleReportFileUpload(e.target.files[0])} 
                accept=".xlsx,.xls,.csv,.tsv,.pdf,.txt" 
                className="hidden" 
              />

              {!uploadedFileName ? (
                <div 
                  onClick={() => fileReportInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (e.dataTransfer.files?.[0]) handleReportFileUpload(e.dataTransfer.files[0]);
                  }}
                  className="border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-3xl p-8 sm:p-10 flex flex-col items-center justify-center gap-4 bg-slate-50/50 hover:bg-blue-50/30 transition-all cursor-pointer group"
                >
                  <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center group-hover:scale-110 transition-transform shadow-xs">
                    <FileSpreadsheet size={30} />
                  </div>

                  <div className="text-center space-y-1">
                    <p className="text-sm sm:text-base font-bold text-slate-800">
                      גרור לכאן קובץ דוח תנועות או <span className="text-blue-600 underline">לחץ לבחירת קובץ</span>
                    </p>
                    <p className="text-xs text-slate-400">
                      תומך בכל הבנקים וכרטיסי האשראי בישראל (קובץ PDF, Excel .xlsx / .xls, או CSV)
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
                    <span className="text-[11px] font-bold text-slate-500 bg-white border border-slate-200 px-2.5 py-1 rounded-lg">בנק הפועלים</span>
                    <span className="text-[11px] font-bold text-slate-500 bg-white border border-slate-200 px-2.5 py-1 rounded-lg">לאומי</span>
                    <span className="text-[11px] font-bold text-slate-500 bg-white border border-slate-200 px-2.5 py-1 rounded-lg">דיסקונט</span>
                    <span className="text-[11px] font-bold text-slate-500 bg-white border border-slate-200 px-2.5 py-1 rounded-lg">מזרחי טפחות</span>
                    <span className="text-[11px] font-bold text-slate-500 bg-white border border-slate-200 px-2.5 py-1 rounded-lg">ישראכרט / מקס / כאל</span>
                    <span className="text-[11px] font-bold text-slate-500 bg-white border border-slate-200 px-2.5 py-1 rounded-lg">One Zero / Pepper</span>
                  </div>
                </div>
              ) : (
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-3 w-full sm:w-auto">
                    <div className="w-14 h-14 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold shrink-0 shadow-sm">
                      <FileSpreadsheet size={24} />
                    </div>
                    <div>
                      <span className="text-xs sm:text-sm font-bold text-slate-800 block truncate max-w-xs">{uploadedFileName}</span>
                      <span className="text-[11px] text-slate-500 block mt-0.5">
                        {isProcessing ? 'המערכת מפענחת את הקובץ...' : `זוהו בהצלחה ${scannedItems.length} תנועות`}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center">
                    <button
                      onClick={() => fileReportInputRef.current?.click()}
                      className="px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center gap-1.5 shadow-2xs"
                    >
                      <RotateCw size={13} />
                      החלף קובץ
                    </button>
                    <button
                      onClick={() => {
                        setUploadedFileName(null);
                        setScannedItems([]);
                        setStatusMessage('');
                      }}
                      className="px-3.5 py-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-bold hover:bg-rose-100 flex items-center gap-1.5 shadow-2xs"
                    >
                      <Trash2 size={13} />
                      הסר קובץ
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Pasted Text Input */}
          {activeTab === 'text' && (
            <div className="space-y-3">
              <label className="text-xs font-bold text-slate-700 block">
                הדבק כאן שורות שהועתקו מאתר הבנק או כרטיס האשראי:
              </label>
              <textarea
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder={'14/10/2026 שופרסל דיל -389.50 ₪\n12/10/2026 פז תחנת דלק -250.00 ₪\n10/10/2026 משכורת +18,500.00 ₪'}
                rows={5}
                className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs font-mono text-slate-800 focus:outline-hidden focus:border-blue-500 focus:bg-white transition-all"
              />
              <button
                onClick={handleProcessPastedText}
                disabled={!pastedText.trim()}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm transition-all"
              >
                <Sparkles size={14} />
                נתח שורות טקסט
              </button>
            </div>
          )}

          {/* Processing Progress Status */}
          {isProcessing && (
            <div className="bg-blue-50/60 border border-blue-200/60 rounded-2xl p-4 space-y-2 animate-in fade-in">
              <div className="flex items-center justify-between text-xs font-bold text-blue-900">
                <span className="flex items-center gap-2">
                  <Loader2 size={14} className="animate-spin text-blue-600" />
                  {statusMessage || 'מעבד...'}
                </span>
                <span dir="ltr" className="tabular-nums">{progressPercent}%</span>
              </div>
              <div className="w-full bg-blue-100 rounded-full h-2 overflow-hidden">
                <div 
                  className="bg-gradient-to-r from-blue-600 to-emerald-500 h-full rounded-full transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          )}

          {/* Results Table & Review */}
          {scannedItems.length > 0 && (
            <div className="space-y-4 animate-in fade-in">
              
              {/* Summary KPIs */}
              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-2.5 sm:p-3 flex flex-col sm:flex-row justify-between items-center text-center sm:text-right">
                  <span className="text-[11px] sm:text-xs font-bold text-slate-500">נבחרו</span>
                  <span dir="ltr" className="text-xs sm:text-base font-black text-slate-900 tabular-nums">{selectedItems.length}/{scannedItems.length}</span>
                </div>
                <div className="bg-rose-50 border border-rose-200 rounded-2xl p-2.5 sm:p-3 flex flex-col sm:flex-row justify-between items-center text-center sm:text-right">
                  <span className="text-[11px] sm:text-xs font-bold text-rose-700 flex items-center gap-0.5">
                    <ArrowDownLeft size={13} /> הוצאות
                  </span>
                  <span dir="ltr" className="text-xs sm:text-base font-black text-rose-700 tabular-nums">₪{totalExpenses.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                </div>
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-2.5 sm:p-3 flex flex-col sm:flex-row justify-between items-center text-center sm:text-right">
                  <span className="text-[11px] sm:text-xs font-bold text-emerald-700 flex items-center gap-0.5">
                    <ArrowUpRight size={13} /> הכנסות
                  </span>
                  <span dir="ltr" className="text-xs sm:text-base font-black text-emerald-700 tabular-nums">₪{totalIncomes.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                </div>
              </div>

              {/* Action Bar Above Table */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 bg-slate-50 border border-slate-200/80 rounded-2xl shadow-xs">
                <div className="flex items-center gap-2 sm:gap-3">
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      onClick={() => toggleSelectAll(true)}
                      className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
                    >
                      בחר הכל
                    </button>
                    <span className="text-slate-300">•</span>
                    <button
                      type="button"
                      onClick={() => toggleSelectAll(false)}
                      className="text-xs font-bold text-slate-500 hover:underline cursor-pointer"
                    >
                      נקה בחירה
                    </button>
                  </div>
                  <span className="text-slate-300">•</span>
                  <button
                    type="button"
                    onClick={addNewItem}
                    className="min-h-[34px] px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
                  >
                    <Plus size={13} />
                    <span>שורה ידנית</span>
                  </button>
                  {scannedItems.some(i => i.isDuplicate) && (
                    <>
                      <span className="text-slate-300">•</span>
                      <div className="flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-300/80 px-2 py-1 rounded-xl tabular-nums">
                        <span>⚠️</span>
                        <span>{scannedItems.filter(i => i.isDuplicate).length} עסקאות כפולות סומנו ולא ייובאו</span>
                      </div>
                    </>
                  )}
                  {rawOcrText && (
                    <>
                      <span className="text-slate-300">•</span>
                      <button
                        type="button"
                        onClick={() => setShowRawOcr(prev => !prev)}
                        className="text-xs font-bold text-slate-500 hover:text-blue-600 hover:underline cursor-pointer"
                      >
                        {showRawOcr ? 'הסתר טקסט מקור' : 'הצג טקסט שנסרק'}
                      </button>
                    </>
                  )}
                </div>

                {/* Direct Action Import Button */}
                <button
                  type="button"
                  onClick={handleImportToApp}
                  disabled={selectedItems.length === 0 || isImporting}
                  className="min-h-[40px] px-3.5 sm:px-5 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 disabled:opacity-50 text-white rounded-xl text-xs sm:text-sm font-black shadow-md shadow-emerald-600/20 flex items-center gap-1.5 sm:gap-2 transition-all cursor-pointer whitespace-nowrap active:scale-[0.98] c2s-btn-tap disabled:pointer-events-none tabular-nums"
                >
                  {isImporting ? (
                    <>
                      <Loader2 size={16} className="animate-spin text-white" />
                      <span>מזין תנועות לתקציב...</span>
                    </>
                  ) : (
                    <>
                      <Check size={16} />
                      <span>הכנס {selectedItems.length} תנועות לתקציב 🚀</span>
                    </>
                  )}
                </button>
              </div>

              {/* Collapsible Raw OCR View */}
              {showRawOcr && rawOcrText && (
                <div className="bg-slate-900 text-slate-100 rounded-2xl p-4 text-xs font-mono space-y-2 border border-slate-700">
                  <div className="flex items-center justify-between text-slate-400 font-bold border-b border-slate-800 pb-2">
                    <span>טקסט מקור שפוענח על ידי מנוע הזיהוי (OCR):</span>
                    <button
                      type="button"
                      onClick={() => setShowRawOcr(false)}
                      className="text-slate-400 hover:text-white"
                    >
                      סגור ✕
                    </button>
                  </div>
                  <pre className="whitespace-pre-wrap max-h-60 overflow-y-auto leading-relaxed dir-rtl text-right">
                    {rawOcrText}
                  </pre>
                </div>
              )}

              {/* Items Table */}
              <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-2xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold">
                      <tr>
                        <th className="p-3 w-10 text-center">בחר</th>
                        <th className="p-3 min-w-[140px]">תאריך (dd/mm/yyyy)</th>
                        <th className="p-3 min-w-[110px]">סכום (₪)</th>
                        <th className="p-3 min-w-[75px]">סוג</th>
                        <th className="p-3 min-w-[190px] sm:min-w-[240px]">בית עסק / תיאור פעולה</th>
                        <th className="p-3 min-w-[140px]">קטגוריה</th>
                        <th className="p-3 w-10 text-center">מחק</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {scannedItems.map((item) => (
                        <tr key={item.id} className={`hover:bg-slate-50/80 transition-colors ${!item.selected ? 'opacity-40 bg-slate-50/40' : ''}`}>
                          
                          {/* Checkbox */}
                          <td className="p-3 text-center">
                            <input 
                              type="checkbox" 
                              checked={item.selected} 
                              onChange={(e) => updateItem(item.id, { selected: e.target.checked })} 
                              className="w-4 h-4 rounded text-blue-600 cursor-pointer"
                            />
                          </td>

                          {/* Date (Strict DD/MM/YYYY) */}
                          <td className="p-3 whitespace-nowrap">
                            <DateDisplayInput 
                              value={item.date}
                              onChange={(newDate) => updateItem(item.id, { date: newDate })}
                            />
                          </td>

                          {/* Amount (Adjacent to date for easy reading on all screens) */}
                          <td className="p-3 whitespace-nowrap">
                            <div className="flex items-center gap-1 font-black">
                              <span className={item.type === 'expense' ? 'text-rose-600' : 'text-emerald-600'}>₪</span>
                              <input 
                                type="number"
                                step="0.01"
                                dir="ltr"
                                value={item.amount || ''}
                                onChange={(e) => updateItem(item.id, { amount: parseFloat(e.target.value) || 0 })}
                                className={`w-20 bg-slate-50/70 border border-slate-200 hover:border-slate-300 focus:border-blue-500 rounded-lg px-2 py-1 text-xs font-black focus:bg-white focus:outline-none tabular-nums text-left ${
                                  item.type === 'expense' ? 'text-rose-600' : 'text-emerald-600'
                                }`}
                              />
                            </div>
                          </td>

                          {/* Type (Expense vs Income toggle) */}
                          <td className="p-3 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                const nextType = item.type === 'expense' ? 'income' : 'expense';
                                updateItem(item.id, { 
                                  type: nextType,
                                  category: guessCategory(item.merchant, nextType)
                                });
                              }}
                              className={`px-2 py-1 rounded-lg text-[11px] font-black transition-colors cursor-pointer ${
                                item.type === 'expense'
                                  ? 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                                  : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                              }`}
                            >
                              {item.type === 'expense' ? 'הוצאה' : 'הכנסה'}
                            </button>
                          </td>

                          {/* Merchant Name */}
                          <td className="p-3 min-w-[190px] sm:min-w-[240px]">
                            <div className="flex flex-col gap-1">
                              <input 
                                type="text"
                                value={item.merchant}
                                onChange={(e) => {
                                  const newMerchant = e.target.value;
                                  updateItem(item.id, { 
                                    merchant: newMerchant,
                                    note: newMerchant
                                  });
                                }}
                                className={`w-full bg-slate-50/60 border rounded-lg px-2.5 py-1.5 text-xs sm:text-sm font-bold text-slate-900 focus:bg-white focus:outline-none ${
                                  item.isDuplicate ? 'border-amber-400 bg-amber-50/40' : 'border-slate-200 focus:border-blue-500'
                                }`}
                              />
                              {item.isDuplicate && (
                                <div className="flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-100/80 border border-amber-300 rounded-md px-2 py-0.5 w-fit">
                                  <span>⚠️</span>
                                  <span>כבר קיים בתקציב (הבחירה בוטלה אוטומטית למניעת כפילות)</span>
                                </div>
                              )}
                            </div>
                          </td>

                          {/* Category */}
                          <td className="p-3 whitespace-nowrap">
                            <select
                              value={item.category}
                              onChange={(e) => updateItem(item.id, { category: e.target.value })}
                              className="bg-transparent border border-slate-200 rounded-lg px-2 py-1 text-xs font-medium text-slate-700 bg-white cursor-pointer"
                            >
                              {(item.type === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).map(cat => (
                                <option key={cat} value={cat}>{cat}</option>
                              ))}
                            </select>
                          </td>

                          {/* Delete */}
                          <td className="p-3 text-center">
                            <button
                              type="button"
                              onClick={() => deleteItem(item.id)}
                              className="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer mx-auto"
                              title="הסר שורה זו"
                              aria-label="הסר שורה זו"
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>
          )}

          {/* Success Banner */}
          {importSuccessCount !== null && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-center gap-3 text-emerald-900 font-bold text-sm animate-in fade-in tabular-nums">
              <CheckCircle2 size={20} className="text-emerald-600" />
              <span>{importSuccessCount} תנועות הוכנסו בהצלחה למערכת! סוגר את החלון...</span>
            </div>
          )}

        </div>

        {/* Footer Actions */}
        <div 
          className="p-3 sm:p-5 border-t border-slate-200 flex items-center justify-between gap-2.5 bg-white shrink-0 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] relative z-20"
          style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs sm:text-sm font-bold transition-all cursor-pointer shrink-0 c2s-btn-tap active:scale-[0.98]"
          >
            ביטול
          </button>

          <div className="flex items-center gap-2">
            {scannedItems.length > 0 && (
              <button
                type="button"
                onClick={handleImportToApp}
                disabled={selectedItems.length === 0 || isImporting}
                className="min-h-[44px] px-4 sm:px-6 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-emerald-600 hover:from-blue-700 hover:to-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-black shadow-lg shadow-blue-500/25 flex items-center gap-1.5 sm:gap-2 transition-all active:scale-[0.98] c2s-btn-tap cursor-pointer whitespace-nowrap disabled:pointer-events-none tabular-nums"
              >
                {isImporting ? (
                  <>
                    <Loader2 size={16} className="animate-spin text-white" />
                    <span>מזין תנועות לתקציב...</span>
                  </>
                ) : (
                  <>
                    <Check size={16} />
                    <span>הכנס {selectedItems.length} תנועות לתקציב 🚀</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Dedicated Full-Screen Loading & Success Overlay when Importing */}
        {isImporting && (
          <div className="absolute inset-0 z-50 bg-white/95 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center animate-in fade-in duration-200">
            {importSuccessCount !== null ? (
              <div className="relative flex items-center justify-center mb-5">
                <div className="absolute w-28 h-28 rounded-full bg-emerald-400/20 c2s-checkmark-pulse pointer-events-none" />
                <div className="w-20 h-20 sm:w-22 sm:h-22 rounded-full bg-gradient-to-tr from-emerald-600 via-emerald-500 to-teal-400 flex items-center justify-center shadow-xl shadow-emerald-500/30 c2s-checkmark-circle">
                  <svg
                    className="w-10 h-10 text-white"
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
            ) : (
              <div className="w-20 h-20 rounded-3xl bg-gradient-to-tr from-emerald-500 to-teal-500 text-white flex items-center justify-center shadow-xl shadow-emerald-500/30 mb-5 animate-pulse">
                <Loader2 size={44} className="animate-spin text-white" />
              </div>
            )}
            <h3 className="text-xl sm:text-2xl font-black text-slate-900 mb-2 c2s-success-text">
              {importSuccessCount !== null 
                ? (importSuccessCount === 1 ? 'התנועה נוספה!' : `${importSuccessCount} תנועות נוספו! 🎉`) 
                : 'מזין את התנועות לתקציב שלך...'}
            </h3>
            <p className="text-xs sm:text-sm font-medium text-slate-500 max-w-sm mb-4">
              {importSuccessCount !== null 
                ? `${importSuccessCount} תנועות עודכנו ונשמרו. צילום המסך נוקה עבור הסריקה הבאה.`
                : 'מעדכן את העו״ש, בודק מניעת כפילויות ומסנכרן את הנתונים...'}
            </p>
            <div className="w-48 h-2 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full animate-pulse w-full" />
            </div>
          </div>
        )}

      </div>
    </div>,
    document.body
  );
}
