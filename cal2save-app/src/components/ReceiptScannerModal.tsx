'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Camera,
  Upload,
  X,
  Check,
  AlertCircle,
  Loader2,
  Trash2,
  Plus,
  Users,
  Utensils,
  Receipt,
  Sparkles,
  ArrowRight,
  UserCheck,
  Share2
} from 'lucide-react';

import { parseDinerNames } from '@/lib/dinerUtils';
import { httpsCallable } from 'firebase/functions';
import { functions } from '@/lib/firebase';

export interface ScannedReceiptDish {
  id: string;
  name: string;
  price: number;
  assignedTo: string; // 'shared' or diner.id
  assignedDiners?: string[]; // list of diner names or ids
}

interface DinerOption {
  id: string;
  name: string;
}

interface ReceiptScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  diners: DinerOption[];
  onApplyItems: (
    assignedItems: { dinerId: string; dishName: string; price: number; dinerNames?: string[] }[],
    sharedItems: { dishName: string; price: number; dinerNames?: string[] }[],
    detectedReceiptTotal?: number
  ) => void;
  onAddDiner?: (name: string) => string; // returns created diner id
}

export default function ReceiptScannerModal({
  isOpen,
  onClose,
  diners,
  onApplyItems,
  onAddDiner
}: ReceiptScannerModalProps) {
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progressPercent, setProgressPercent] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  
  // Scanned dishes ready for review and diner assignment
  const [scannedDishes, setScannedDishes] = useState<ScannedReceiptDish[]>([]);
  const [detectedTotal, setDetectedTotal] = useState<number | null>(null);
  const [isAiDetected, setIsAiDetected] = useState<boolean>(false);
  
  // Quick Add Diner inline state
  const [quickDinerName, setQuickDinerName] = useState('');
  const [activeDiners, setActiveDiners] = useState<DinerOption[]>(diners);
  const [rowDinersInput, setRowDinersInput] = useState<Record<string, string>>({});

  const allKnownTableDiners = useMemo(() => {
    const namesSet = new Set<string>();
    (diners || []).forEach(d => {
      if (d.name && d.name !== 'כל השולחן' && d.name !== 'משותף') namesSet.add(d.name.trim());
    });
    (activeDiners || []).forEach(d => {
      if (d.name && d.name !== 'כל השולחן' && d.name !== 'משותף') namesSet.add(d.name.trim());
    });
    scannedDishes.forEach(d => {
      (d.assignedDiners || []).forEach(n => {
        if (n && n !== 'כל השולחן' && n !== 'משותף') namesSet.add(n.trim());
      });
      if (rowDinersInput[d.id]) {
        parseDinerNames(rowDinersInput[d.id]).forEach(n => {
          if (n && n !== 'כל השולחן' && n !== 'משותף') namesSet.add(n.trim());
        });
      }
    });
    return Array.from(namesSet);
  }, [diners, activeDiners, scannedDishes, rowDinersInput]);

  // Sync internal diner list if parent diners change
  useEffect(() => {
    setActiveDiners(diners);
  }, [diners]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  // Close on ESC
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Prevent background scrolling
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  // 1. Canvas Preprocessing (grayscale + contrast stretching for sharp receipt OCR)
  const preprocessCanvas = (img: HTMLImageElement): string => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return img.src;

    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;

    // Scale up if receipt image is small
    if (width < 1400) {
      const scale = 1400 / width;
      width = 1400;
      height = Math.round(height * scale);
    }

    canvas.width = width;
    canvas.height = height;
    ctx.drawImage(img, 0, 0, width, height);

    try {
      const imgData = ctx.getImageData(0, 0, width, height);
      const data = imgData.data;

      for (let i = 0; i < data.length; i += 4) {
        const gray = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
        // Moderate contrast boost for thermal paper text
        const contrast = 1.35;
        let c = Math.floor((gray - 128) * contrast + 128);
        c = Math.max(0, Math.min(255, c));

        data[i] = c;
        data[i + 1] = c;
        data[i + 2] = c;
      }
      ctx.putImageData(imgData, 0, 0);
      return canvas.toDataURL('image/jpeg', 0.95);
    } catch {
      return img.src;
    }
  };

  // 2. Receipt Line Parser
  const parseReceiptText = (rawText: string) => {
    const lines = rawText.split('\n').map(l => l.trim()).filter(Boolean);
    const parsedItems: ScannedReceiptDish[] = [];
    let detectedSum: number | null = null;

    // Common receipt non-dish phrases to ignore
    const ignoreKeywords = [
      'תאריך', 'שעה', 'חשבונית', 'קבלה', 'מספר שולחן', 'מלצר', 'סניף', 'עוסק מורשה',
      'ח.פ', 'טלפון', 'תודה שביקרתם', 'להתראות', 'דמי שירות', 'לא כולל שירות', 'מע"מ',
      'מע״מ', 'אשראי', 'הוראת קבע', 'כרטיס', 'תוקף', 'אישור', 'שם לקוח', 'מס שולחן',
      'table', 'waiter', 'invoice', 'receipt', 'date', 'time', 'tel', 'phone', 'vat',
      'tax', 'change', 'cash', 'visa', 'mastercard', 'order'
    ];

    const totalKeywords = ['סה"כ', 'סה״כ', 'סה"כ לתשלום', 'סה״כ לתשלום', 'סך הכל', 'סך הכל לתשלום', 'סך לתשלום', 'לתשלום', 'total', 'grand total', 'amount'];

    // Regex to detect price: numbers like 48, 48.00, 120.50, ₪55.00
    // Accommodates formats: "המבורגר 68", "פיצה מרגריטה 55.00", "65.00 רביולי בטטה"
    const priceRegex = /(?:₪\s*)?(\d{1,4}(?:\.\d{1,2})?)(?:\s*₪)?/g;

    lines.forEach((line, idx) => {
      const lower = line.toLowerCase();

      // Check if this line is the Grand Total
      if (totalKeywords.some(kw => lower.includes(kw))) {
        const matches = Array.from(line.matchAll(priceRegex));
        if (matches.length > 0) {
          // Usually the highest or last number in a total line
          const possibleTotals = matches
            .map(m => parseFloat(m[1]))
            .filter(n => !isNaN(n) && n > 0);
          if (possibleTotals.length > 0) {
            const maxVal = Math.max(...possibleTotals);
            if (!detectedSum || maxVal > detectedSum) {
              detectedSum = maxVal;
            }
          }
        }
        return; // Don't treat the total line as a dish
      }

      // Skip lines with metadata
      if (ignoreKeywords.some(kw => lower.includes(kw))) {
        return;
      }

      // Check if line contains dishes and prices
      const matches = Array.from(line.matchAll(priceRegex));
      const validNumbers = matches
        .map(m => ({ token: m[0], val: parseFloat(m[1]) }))
        .filter(n => !isNaN(n.val) && n.val >= 1 && n.val <= 3000); // Food item reasonable price range

      if (validNumbers.length === 0) return;

      // Extract price (usually the last number on the line in Hebrew receipt)
      const chosen = validNumbers[validNumbers.length - 1];
      const price = chosen.val;

      // Extract dish name by stripping price, quantity prefixes (e.g. "1x", "2*"), punctuation
      let name = line
        .replace(chosen.token, '')
        .replace(/^[\d\s*xX×\.\-]+/, '') // leading quantities like 1x or 2*
        .replace(/[₪$#*+=|\\\/]/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      // Skip if name is too short or just numbers
      if (!name || name.length < 2 || /^\d+$/.test(name)) {
        return;
      }

      // Check for quantity multiplier e.g. "2 קולה זירו 28"
      const qtyMatch = line.match(/^(\d{1,2})\s*[xX*×]\s*/);
      const qty = qtyMatch ? parseInt(qtyMatch[1], 10) : 1;

      if (qty > 1 && qty <= 10) {
        // If multiple items in 1 line, split or add with qty
        const unitPrice = Math.round((price / qty) * 100) / 100;
        for (let q = 1; q <= qty; q++) {
          parsedItems.push({
            id: `scan-${Date.now()}-${idx}-${q}`,
            name: `${name} (${q}/${qty})`,
            price: unitPrice,
            assignedTo: '', assignedDiners: []
          });
        }
      } else {
        parsedItems.push({
          id: `scan-${Date.now()}-${idx}`,
          name,
          price,
          assignedTo: '', assignedDiners: []
        });
      }
    });

    return { parsedItems, detectedSum };
  };

  // 2.5 Gemini AI Vision Receipt Parser (Secure Cloud Function with local fallback)
  const GEMINI_API_KEY = process.env.NEXT_PUBLIC_GEMINI_API_KEY || '';

  const extractDishesWithGemini = async (base64Data: string, mimeType: string): Promise<{ items: ScannedReceiptDish[]; total: number | null } | null> => {
    // Priority 1: Secure Cloud Function (Zero Retention - image processed in-memory only)
    try {
      const analyzeDoc = httpsCallable(functions, 'analyzeFinancialDocument');
      const cloudRes: any = await analyzeDoc({
        base64Data,
        mimeType: mimeType || 'image/jpeg',
        documentType: 'receipt'
      });

      if (cloudRes?.data?.success && cloudRes.data.data) {
        const parsed = cloudRes.data.data;
        const rawItems = parsed.items || [];
        const detectedTotal = typeof parsed.totalAmount === 'number' ? parsed.totalAmount : (typeof parsed.total === 'number' ? parsed.total : null);

        const mappedItems: ScannedReceiptDish[] = [];
        let itemIndex = 0;

        rawItems.forEach((it: any) => {
          const qty = Math.max(1, Math.min(10, parseInt(it.quantity || it.qty || 1, 10)));
          const totalPrice = parseFloat(it.price || it.total || 0);
          if (!totalPrice || totalPrice <= 0) return;
          const unitPrice = parseFloat((totalPrice / qty).toFixed(2));
          const cleanName = (it.name || 'מנה').trim();

          for (let q = 0; q < qty; q++) {
            itemIndex++;
            mappedItems.push({
              id: `cloud-dish-${Date.now()}-${itemIndex}`,
              name: qty > 1 ? `${cleanName} (${q + 1}/${qty})` : cleanName,
              price: unitPrice,
              assignedTo: '',
              assignedDiners: []
            });
          }
        });

        if (mappedItems.length > 0) {
          return { items: mappedItems, total: detectedTotal };
        }
      }
    } catch (cloudErr: any) {
      console.warn('Receipt Cloud Function notice (attempting local fallback if configured):', cloudErr?.message || cloudErr);
    }

    // Priority 2: Direct client-side call (Fallback only if local key is provided in dev)
    if (!GEMINI_API_KEY) return null;

    const prompt = `אתה מומחה לפענוח חשבוניות וקבלות של מסעדות, בתי קפה ופאבים בישראל.
סרוק את תמונת הקבלה וחלץ בדיוק של 100% את כל הפריטים והמנות שהוזמנו, הכמויות, המחירים, ואת הסכום הסופי לתשלום (סה"כ לתשלום).

החזר אובייקט JSON במבנה הבא בדיוק (ללא שום טקסט מקדים, ללא מרקדאון \`\`\`json):
{
  "totalAmount": 280, // סך הכל לתשלום בחשבונית (סה"כ לתשלום / סך הכל) כמספר בלבד ללא סימול ₪
  "items": [
    {
      "name": "שם המנה או הפריט הנקי (למשל: המבורגר 220 גרם, פיצה מרגריטה, קולה זירו, אספרסו כפול)",
      "price": 68, // מחיר כולל עבור שורה זו
      "quantity": 1 // כמות שהוזמנה
    }
  ]
}

כללים סופר קריטיים:
1. התעלם לחלוטין משורות מידע טכניות שאינן מנות (תאריך, שעה, מספר שולחן, מספר עוסק מורשה, שם מלצר, פרטי אשראי, 'לא כולל שירות', 'תודה שביקרתם').
2. "totalAmount" הוא הסכום הסופי לתשלום המופיע בחשבונית (סה"כ לתשלום).
3. אם פריט הוזמן בכמות גדולה מ-1 (למשל: "2 קולה זירו 28" או "3 צ'יפס 60"): ציין quantity מדויק.
4. שמות מנות נקיים בעברית תקינה.`;

    const candidateModels = ['gemini-flash-lite-latest', 'gemini-flash-latest', 'gemini-2.5-flash'];

    for (const model of candidateModels) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              parts: [
                { text: prompt },
                {
                  inline_data: {
                    mime_type: mimeType || 'image/jpeg',
                    data: base64Data
                  }
                }
              ]
            }],
            generationConfig: {
              response_mime_type: 'application/json',
              temperature: 0.1
            }
          })
        });

        if (!res.ok) continue;

        const data = await res.json();
        const jsonText = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!jsonText) continue;

        const cleaned = jsonText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        const parsed = JSON.parse(cleaned);

        if (!parsed || !Array.isArray(parsed.items) || parsed.items.length === 0) continue;

        const dishes: ScannedReceiptDish[] = [];
        parsed.items.forEach((item: any, idx: number) => {
          const qty = Number(item.quantity) || 1;
          const totalPrice = typeof item.price === 'number' ? Math.abs(item.price) : parseFloat(String(item.price).replace(/[^\d.]/g, '')) || 0;
          const cleanName = String(item.name || 'מנה').trim();

          if (qty > 1 && qty <= 10) {
            const unitPrice = Math.round((totalPrice / qty) * 100) / 100;
            for (let q = 1; q <= qty; q++) {
              dishes.push({
                id: `ai-dish-${Date.now()}-${idx}-${q}`,
                name: `${cleanName} (${q}/${qty})`,
                price: unitPrice,
                assignedTo: '', assignedDiners: []
              });
            }
          } else {
            dishes.push({
              id: `ai-dish-${Date.now()}-${idx}`,
              name: cleanName,
              price: totalPrice,
              assignedTo: '', assignedDiners: []
            });
          }
        });

        const totalNum = parsed.totalAmount ? Number(parsed.totalAmount) : null;
        return { items: dishes, total: totalNum };

      } catch (e) {
        console.warn(`Receipt AI model ${model} error, trying next:`, e);
      }
    }

    return null;
  };

  // 3. Process Uploaded File
  const handleFileProcess = async (file: File) => {
    setIsProcessing(true);
    setProgressPercent(15);
    setStatusMessage('מכין את תמונת הקבלה לפענוח AI...');
    setScannedDishes([]);
    setDetectedTotal(null);
    setIsAiDetected(false);

    try {
      const reader = new FileReader();
      const readPromise = new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
      });
      reader.readAsDataURL(file);
      const dataUrl = await readPromise;
      setImagePreview(dataUrl);

      const mime = file.type || 'image/jpeg';
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;

      // 1. Try Gemini AI Vision first (super fast and 100% accurate)
      setStatusMessage('ה-AI מפענח את המנות והמחירים מהקבלה...');
      setProgressPercent(45);

      const aiResult = await extractDishesWithGemini(base64, mime);

      if (aiResult && aiResult.items.length > 0) {
        setProgressPercent(100);
        setIsProcessing(false);
        setIsAiDetected(true);
        setScannedDishes(aiResult.items);
        if (aiResult.total) setDetectedTotal(aiResult.total);
        setStatusMessage(`ה-AI זיהה בהצלחה ${aiResult.items.length} מנות וסכום כולל!`);
        return;
      }

      // 2. Fallback to Tesseract OCR if AI unavailable
      setStatusMessage('מפעיל מנוע זיהוי גיבוי...');
      setProgressPercent(55);

      // Load image into canvas for contrast enhancement
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const imgPromise = new Promise<HTMLImageElement>((resolve, reject) => {
        img.onload = () => resolve(img);
        img.onerror = reject;
      });
      img.src = dataUrl;
      const loadedImg = await imgPromise;

      const enhancedDataUrl = preprocessCanvas(loadedImg);

      setStatusMessage('טוען מנוע OCR לזיהוי עברית ומספרים...');
      setProgressPercent(65);

      // Load Tesseract if not already present
      if (!(window as any).Tesseract) {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
          script.onload = resolve;
          script.onerror = () => reject(new Error('טעינת מנוע הזיהוי נכשלה'));
          document.body.appendChild(script);
        });
      }

      setStatusMessage('מפענח את המנות, הכמויות והמחירים...');
      setProgressPercent(50);

      const Tesseract = (window as any).Tesseract;
      const worker = await Tesseract.createWorker(['heb', 'eng'], 1, {
        logger: (m: any) => {
          if (m.status === 'recognizing text' && m.progress) {
            setProgressPercent(Math.round(50 + m.progress * 45));
            setStatusMessage(`סורק שורות חשבונית... ${Math.round(m.progress * 100)}%`);
          }
        }
      });

      const ret = await worker.recognize(enhancedDataUrl);
      await worker.terminate();

      setProgressPercent(95);
      setStatusMessage('מחלץ מנות וסכום כולל מתוך הקבלה...');

      const rawText = ret.data.text || '';
      const { parsedItems, detectedSum } = parseReceiptText(rawText);

      setProgressPercent(100);
      setIsProcessing(false);

      if (parsedItems.length === 0) {
        setStatusMessage('לא זוהו מנות ברורות. נסה צילום מקרוב באור טוב, או הזן ידנית למטה.');
      } else {
        setScannedDishes(parsedItems);
        if (detectedSum) setDetectedTotal(detectedSum);
        setStatusMessage(`זוהו בהצלחה ${parsedItems.length} מנות!`);
      }
    } catch (err: any) {
      console.error('OCR Error:', err);
      setIsProcessing(false);
      setStatusMessage('שגיאה בזיהוי הקבלה. אנא ודא שהתמונה ברורה ונסה שוב.');
    }
  };

  // Demo receipt loader for instant testing without camera
  const handleLoadDemoReceipt = () => {
    setIsProcessing(true);
    setProgressPercent(40);
    setStatusMessage('טוען קבלת דוגמה ממסעדה ישראלית...');

    setTimeout(() => {
      const demoItems: ScannedReceiptDish[] = [
        { id: 'dish-1', name: 'המבורגר אנטריקוט 250 גרם', price: 78, assignedTo: '', assignedDiners: [] },
        { id: 'dish-2', name: 'צ\'יפס פריך ענק', price: 34, assignedTo: '', assignedDiners: [] },
        { id: 'dish-3', name: 'פיצה מרגריטה קלאסית', price: 62, assignedTo: '', assignedDiners: [] },
        { id: 'dish-4', name: 'סלט קיסר עוף', price: 58, assignedTo: '', assignedDiners: [] },
        { id: 'dish-5', name: 'קולה זירו', price: 14, assignedTo: '', assignedDiners: [] },
        { id: 'dish-6', name: 'בירה מהחבית 0.5L', price: 32, assignedTo: '', assignedDiners: [] },
        { id: 'dish-7', name: 'קינוח עוגת שוקולד חמה', price: 44, assignedTo: '', assignedDiners: [] }
      ];
      setScannedDishes(demoItems);
      setDetectedTotal(322);
      setIsProcessing(false);
      setProgressPercent(100);
      setStatusMessage('קבלת דוגמה נטענה בהצלחה! כעת תוכל לשייך כל מנה לסועד.');
    }, 700);
  };

  // Handlers for modifying scanned dishes
  const handleUpdateDishName = (id: string, name: string) => {
    setScannedDishes(prev => prev.map(d => d.id === id ? { ...d, name } : d));
  };

  const handleUpdateDishPrice = (id: string, priceStr: string) => {
    const price = parseFloat(priceStr) || 0;
    setScannedDishes(prev => prev.map(d => d.id === id ? { ...d, price } : d));
  };

  const handleUpdateAssignment = (id: string, assignedTo: string) => {
    setScannedDishes(prev => prev.map(d => {
      if (d.id !== id) return d;
      const dinersList = assignedTo === 'shared' ? ['כל השולחן'] : [assignedTo];
      return { ...d, assignedTo, assignedDiners: dinersList };
    }));
  };

  const handleDinersInputChange = (dishId: string, val: string) => {
    setRowDinersInput(prev => ({ ...prev, [dishId]: val }));
    const parsed = parseDinerNames(val);
    setScannedDishes(prev => prev.map(d => d.id === dishId ? { ...d, assignedDiners: parsed, assignedTo: parsed[0] || '' } : d));
  };

  const handleToggleDinerChip = (dishId: string, dinerName: string) => {
    setScannedDishes(prev => prev.map(d => {
      if (d.id !== dishId) return d;
      const current = d.assignedDiners || [];
      let next: string[];
      if (current.includes(dinerName)) {
        next = current.filter(n => n !== dinerName);
      } else {
        next = [...current, dinerName];
      }
      const newText = next.join(', ');
      setRowDinersInput(rPrev => ({ ...rPrev, [dishId]: newText }));
      return {
        ...d,
        assignedDiners: next,
        assignedTo: next[0] || ''
      };
    }));
  };

  const handleRemoveDish = (id: string) => {
    setScannedDishes(prev => prev.filter(d => d.id !== id));
  };

  const handleAddManualDish = () => {
    const newDish: ScannedReceiptDish = {
      id: `manual-${Date.now()}`,
      name: '',
      price: 0,
      assignedTo: '',
      assignedDiners: []
    };
    setScannedDishes(prev => [...prev, newDish]);
  };

  // Quick add diner right inside the modal - supports multiple names: "יעקב אביעד ואיתיאל"
  const handleQuickAddDiner = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickDinerName.trim();
    if (!trimmed) return;

    const names = parseDinerNames(trimmed);
    const toAdd = names.length > 0 ? names : [trimmed];

    const newOptions: DinerOption[] = [];
    toAdd.forEach(name => {
      if (!activeDiners.some(d => d.name === name || d.id === name)) {
        const createdId = onAddDiner ? onAddDiner(name) : `quick-diner-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
        newOptions.push({ id: createdId, name });
      }
    });

    if (newOptions.length > 0) {
      setActiveDiners(prev => [...prev, ...newOptions]);
    }
    setQuickDinerName('');
  };

  // Apply all items to Split Calculator
  const handleApplyToBill = () => {
    if (scannedDishes.length === 0) {
      alert('אין מנות להעברה.');
      return;
    }

    const assignedItems: { dinerId: string; dishName: string; price: number; dinerNames?: string[] }[] = [];

    scannedDishes.forEach(item => {
      const price = item.price || 0;
      const name = item.name.trim() || 'מנה ללא שם';
      if (price <= 0) return;

      const textFromInput = rowDinersInput[item.id] !== undefined 
        ? rowDinersInput[item.id] 
        : (item.assignedDiners ? item.assignedDiners.join(', ') : '');
      const parsedFromText = parseDinerNames(textFromInput);
      const namesList = parsedFromText.length > 0 ? parsedFromText : (item.assignedDiners || []);

      const cleanList = namesList.filter(n => n && n.trim() && n !== 'כל השולחן' && n !== 'משותף' && n !== 'shared');
      const finalDiners = cleanList.length > 0 
        ? cleanList 
        : (allKnownTableDiners.length > 0 ? [allKnownTableDiners[0]] : ['סועד']);

      assignedItems.push({
        dinerId: finalDiners[0],
        dishName: name,
        price,
        dinerNames: finalDiners
      });
    });

    const sumDishes = scannedDishes.reduce((acc, d) => acc + (d.price || 0), 0);
    const finalReceiptTotal = detectedTotal && detectedTotal >= sumDishes ? detectedTotal : sumDishes;

    onApplyItems(assignedItems, [], finalReceiptTotal);
    onClose();
  };

  const totalSumDishes = scannedDishes.reduce((acc, d) => acc + (d.price || 0), 0);

  return (
    <div 
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      data-modal="true"
    >
      <div 
        className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-100"
        dir="rtl"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-linear-to-r from-blue-600 via-indigo-600 to-emerald-600 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-white/15 rounded-xl backdrop-blur-xs">
              <Camera size={24} className="text-white" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black flex items-center gap-2">
                <span>זיהוי וסריקת קבלה חכמה</span>
                <span className="text-[10px] bg-emerald-400/30 text-emerald-100 border border-emerald-300/40 px-2 py-0.5 rounded-full font-bold flex items-center gap-1">
                  <Sparkles size={11} />
                  סריקת AI חכמה
                </span>
              </h2>
              <p className="text-xs text-blue-100/90 font-medium mt-0.5">
                צלם או העלה קבלה מהמסעדה, ה-AI יפענח את המנות והמחירים והחשבון יחולק בדיוק מושלם!
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 rounded-xl transition-all cursor-pointer c2s-btn-tap active:scale-[0.98]"
            aria-label="סגור"
          >
            <X size={20} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Top Actions: Capture Photo or Upload File */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* 1. Camera Capture (Mobile & Webcams) */}
            <input
              type="file"
              ref={cameraInputRef}
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={e => {
                const file = e.target.files?.[0];
                if (file) handleFileProcess(file);
              }}
            />
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              disabled={isProcessing}
              className="min-h-[48px] flex items-center justify-center gap-2.5 p-3.5 bg-blue-50 hover:bg-blue-100 border-2 border-dashed border-blue-300 rounded-2xl text-blue-800 font-bold text-sm transition-all hover:scale-[1.01] active:scale-[0.98] c2s-btn-tap disabled:opacity-50 cursor-pointer"
            >
              <Camera size={20} className="text-blue-600 shrink-0" />
              <span>צלם קבלה במצלמה (AI)</span>
            </button>

            {/* 2. File Upload from Gallery/Computer */}
            <input
              type="file"
              ref={fileInputRef}
              accept="image/*"
              className="hidden"
              onChange={e => {
                const file = e.target.files?.[0];
                if (file) handleFileProcess(file);
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isProcessing}
              className="min-h-[48px] flex items-center justify-center gap-2.5 p-3.5 bg-slate-50 hover:bg-slate-100 border-2 border-dashed border-slate-300 rounded-2xl text-slate-800 font-bold text-sm transition-all hover:scale-[1.01] active:scale-[0.98] c2s-btn-tap disabled:opacity-50 cursor-pointer"
            >
              <Upload size={20} className="text-slate-600 shrink-0" />
              <span>העלאת תמונה / גלריה (AI)</span>
            </button>

            {/* 3. Demo Receipt Button */}
            <button
              type="button"
              onClick={handleLoadDemoReceipt}
              disabled={isProcessing}
              className="min-h-[48px] flex items-center justify-center gap-2.5 p-3.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-2xl text-emerald-800 font-bold text-sm transition-all hover:scale-[1.01] active:scale-[0.98] c2s-btn-tap disabled:opacity-50 cursor-pointer"
            >
              <Sparkles size={18} className="text-emerald-600 shrink-0" />
              <span>טען קבלת דוגמה</span>
            </button>
          </div>

          {/* Processing Status Banner */}
          {isProcessing && (
            <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 sm:p-5 space-y-3 animate-in fade-in duration-300">
              <div className="flex items-center justify-between text-xs sm:text-sm font-bold text-blue-900">
                <span className="flex items-center gap-2">
                  <Loader2 size={16} className="animate-spin text-blue-600" />
                  {statusMessage || 'מעבד תמונה...'}
                </span>
                <span dir="ltr" className="tabular-nums">{progressPercent}%</span>
              </div>
              <div className="w-full bg-blue-200/60 rounded-full h-2.5 overflow-hidden">
                <div
                  className="bg-blue-600 h-2.5 rounded-full transition-all duration-300 ease-out"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          )}

          {/* Quick Add Diner Bar */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 sm:p-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Users size={18} className="text-slate-700" />
                <span className="text-xs sm:text-sm font-black text-slate-800 tabular-nums">
                  סועדים בשולחן ({activeDiners.length}):
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {activeDiners.map(d => (
                    <span 
                      key={d.id} 
                      className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 shadow-2xs"
                    >
                      {d.name}
                    </span>
                  ))}
                  {activeDiners.length === 0 && (
                    <span className="text-xs text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md font-semibold">
                      עדיין לא הוספו סועדים
                    </span>
                  )}
                </div>
              </div>

              {/* Add Diner Inline Form */}
              <form onSubmit={handleQuickAddDiner} className="flex items-center gap-2">
                <input
                  type="text"
                  value={quickDinerName}
                  onChange={e => setQuickDinerName(e.target.value)}
                  placeholder="שם סועד (למשל: דניאל)"
                  className="min-h-[38px] px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                />
                <button
                  type="submit"
                  disabled={!quickDinerName.trim()}
                  className="min-h-[38px] px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all disabled:opacity-50 shrink-0 flex items-center gap-1 cursor-pointer c2s-btn-tap active:scale-[0.98]"
                >
                  <Plus size={14} />
                  <span>הוסף</span>
                </button>
              </form>
            </div>
          </div>

          {/* Scanned Items Table / List */}
          {scannedDishes.length > 0 ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 flex-wrap">
                  <Utensils size={18} className="text-blue-600 shrink-0" />
                  <h3 className="text-sm sm:text-base font-black text-slate-900 tabular-nums">
                    מנות שזוהו בקבלה ({scannedDishes.length})
                  </h3>
                  {isAiDetected && (
                    <span className="text-[10px] sm:text-xs font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 flex items-center gap-1 shadow-2xs">
                      <Sparkles size={11} className="text-blue-600" />
                      פוענח באמצעות AI
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleAddManualDish}
                  className="min-h-[36px] flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-700 hover:bg-blue-50 px-2.5 py-1.5 rounded-xl transition-all cursor-pointer c2s-btn-tap active:scale-[0.98]"
                >
                  <Plus size={14} />
                  <span>הוסף מנה ידנית</span>
                </button>
              </div>

              {/* Table of dishes */}
              <div className="border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100 bg-white shadow-2xs">
                {/* Header Row */}
                <div className="bg-slate-50 px-4 py-2.5 text-[11px] sm:text-xs font-bold text-slate-500 grid grid-cols-12 gap-2">
                  <div className="col-span-4 sm:col-span-4">שם המנה</div>
                  <div className="col-span-2 sm:col-span-2">מחיר (₪)</div>
                  <div className="col-span-5 sm:col-span-5">מי אכל מהמנה? (סועדים)</div>
                  <div className="col-span-1 text-center">פעולה</div>
                </div>

                {/* Dish Rows */}
                {scannedDishes.map((dish) => {
                  const isShared = (dish.assignedDiners && dish.assignedDiners.includes('כל השולחן')) || 
                                   dish.assignedTo === 'shared' || 
                                   !dish.assignedDiners || 
                                   dish.assignedDiners.length === 0;

                  return (
                    <div 
                      key={dish.id} 
                      className="px-4 py-3 grid grid-cols-12 gap-2 items-center hover:bg-slate-50/80 transition-colors"
                    >
                      {/* Dish Name */}
                      <div className="col-span-4 sm:col-span-4">
                        <input
                          type="text"
                          value={dish.name}
                          onChange={e => handleUpdateDishName(dish.id, e.target.value)}
                          placeholder="שם המנה"
                          className="w-full text-xs sm:text-sm font-bold text-slate-800 bg-transparent border-b border-transparent hover:border-slate-300 focus:border-blue-500 focus:outline-none py-1"
                        />
                      </div>

                      {/* Price */}
                      <div className="col-span-2 sm:col-span-2">
                        <div className="relative">
                          <input
                            type="number"
                            step="any"
                            value={dish.price || ''}
                            onChange={e => handleUpdateDishPrice(dish.id, e.target.value)}
                            placeholder="0"
                            className="w-full text-xs sm:text-sm font-black text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-500 tabular-nums"
                            dir="ltr"
                          />
                        </div>
                      </div>

                      <div>{/* Diners Input & Quick Chips */}</div>
                      <div className="col-span-5 sm:col-span-5 space-y-1.5">
                        <input
                          type="text"
                          value={rowDinersInput[dish.id] ?? (dish.assignedDiners && dish.assignedDiners.length > 0 ? dish.assignedDiners.join(', ') : '')}
                          onChange={e => handleDinersInputChange(dish.id, e.target.value)}
                          placeholder="מי אכל? הקלד שמות (למשל: איתיאל, יעקב)"
                          className="w-full text-xs font-bold text-slate-800 bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all shadow-2xs"
                        />

                        {allKnownTableDiners.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            {allKnownTableDiners.map((name: string) => {
                              const isAssigned = (dish.assignedDiners || []).includes(name);
                              return (
                                <button
                                  key={name}
                                  type="button"
                                  onClick={() => handleToggleDinerChip(dish.id, name)}
                                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${
                                    isAssigned
                                      ? 'bg-blue-600 text-white border-blue-600 shadow-2xs font-black'
                                      : 'bg-white text-slate-600 border-slate-200 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300'
                                  }`}
                                >
                                  {isAssigned ? `✓ ${name}` : `+ ${name}`}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Delete button */}
                      <div className="col-span-1 flex justify-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveDish(dish.id)}
                          className="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all cursor-pointer c2s-btn-tap active:scale-[0.98]"
                          title="מחק מנה"
                          aria-label="מחק מנה"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Summary Stats bar */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs sm:text-sm">
                <div className="flex items-center gap-4 flex-wrap">
                  <div className="text-slate-600 font-medium">
                    <span>סך המנות שחולקו: </span>
                    <span dir="ltr" className="font-black text-slate-900 tabular-nums">₪{totalSumDishes.toFixed(0)}</span>
                  </div>

                  {detectedTotal && (
                    <div className="text-slate-600 font-medium border-r border-slate-200 pr-4">
                      <span>סך הקבלה שזוהה: </span>
                      <span dir="ltr" className="font-black text-blue-600 tabular-nums">₪{detectedTotal.toFixed(0)}</span>
                    </div>
                  )}

                  {detectedTotal && Math.abs(detectedTotal - totalSumDishes) > 0.5 && (
                    <div className="text-amber-700 bg-amber-50 px-2.5 py-1 rounded-lg font-bold border border-amber-200 text-xs tabular-nums">
                      הפרש מהקבלה: <span dir="ltr">₪{Math.abs(detectedTotal - totalSumDishes).toFixed(0)}</span>
                    </div>
                  )}
                </div>

                <div className="text-[11px] text-slate-400 font-medium">
                  טיפ: תוכל לערוך שמות ומחירים בכל רגע גם לאחר ההעברה
                </div>
              </div>
            </div>
          ) : (
            !isProcessing && (
              <div className="text-center py-10 px-4 border-2 border-dashed border-slate-200 rounded-3xl space-y-3">
                <div className="w-14 h-14 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mx-auto">
                  <Receipt size={28} />
                </div>
                <h4 className="text-sm sm:text-base font-black text-slate-800">
                  טרם נסרקה קבלה
                </h4>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  צלם את החשבונית מהמסעדה, העלה תמונה קיימת או לחץ על &quot;טען קבלת דוגמה&quot; כדי לראות איך המערכת מחלקת את המנות בצורה מושלמת.
                </p>
              </div>
            )
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-4 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col-reverse sm:flex-row items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs sm:text-sm transition-all cursor-pointer c2s-btn-tap active:scale-[0.98]"
          >
            ביטול
          </button>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              disabled={scannedDishes.length === 0}
              onClick={handleApplyToBill}
              className="w-full sm:w-auto min-h-[44px] flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] c2s-btn-tap text-white font-black text-xs sm:text-sm shadow-md shadow-blue-500/20 transition-all disabled:opacity-50 disabled:pointer-events-none cursor-pointer tabular-nums"
            >
              <Check size={16} />
              <span>העבר הכל לחשבון המסעדה ({scannedDishes.length} מנות)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
