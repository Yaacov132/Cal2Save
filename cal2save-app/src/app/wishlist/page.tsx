'use client';

import React, { useState, useEffect } from 'react';
import { Menu, ShoppingBag, Clock, Plus, Lock, Unlock, CheckCircle, Trash2, Sparkles, HeartHandshake } from 'lucide-react';
import { useSidebar } from '@/context/SidebarContext';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import Logo from '@/components/Logo';
import UnifiedHeader from '@/components/UnifiedHeader';
import { useSaveConfirmation } from '@/hooks/useSaveConfirmation';

export type WishlistItem = {
  id: string;
  name: string;
  price: number;
  addedAt: number;
};

export default function WishlistPage() {
  const { toggle } = useSidebar();
  const { user } = useAuth();
  const activeUid = user?.uid;

  const [hourlyWage, setHourlyWage] = useState<string>('50'); // Net hourly wage default
  const [items, setItems] = useState<WishlistItem[]>([]);
  const { confirmSave, saveOverlay } = useSaveConfirmation();
  const [newItemName, setNewItemName] = useState('');
  const [newItemPrice, setNewItemPrice] = useState('');
  const [now, setNow] = useState(Date.now());

  const storageKey = activeUid ? `c2s_user_${activeUid}_wishlist` : 'c2s_guest_wishlist';

  // Load items from user-scoped storage & Firestore (clean slate for new accounts!)
  useEffect(() => {
    // 1. Remove legacy hardcoded global mock keys
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('cal2save_wishlist_mock');
        localStorage.removeItem('c2s_wishlist_mock');
      } catch {}
    }

    // 2. Read from user-scoped localStorage
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem(storageKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          const validItems = (parsed.items || []).filter(
            (i: WishlistItem) => !['1', '2', '3'].includes(i.id) && !i.name.includes('אוזניות סוני')
          );
          setItems(validItems);
          if (parsed.hourlyWage) setHourlyWage(parsed.hourlyWage);
        } else {
          setItems([]);
        }
      } catch {
        setItems([]);
      }
    }

    // 3. Sync authoritative data from Firestore if logged in
    if (activeUid) {
      const wishDocRef = doc(db, 'users', activeUid, 'data', 'wishlist');
      getDoc(wishDocRef)
        .then(snap => {
          // Never let an older (or missing) cloud copy wipe a newer edit that is only on this device
          let localCopy: any = null;
          try {
            const raw = typeof window !== 'undefined' ? localStorage.getItem(storageKey) : null;
            localCopy = raw ? JSON.parse(raw) : null;
          } catch {}
          const timeOf = (v: any) => (typeof v === 'string' ? Date.parse(v) || 0 : 0);
          const cloudTime = snap.exists() ? timeOf(snap.data()?.updatedAt) : 0;
          if (localCopy && Array.isArray(localCopy.items) && timeOf(localCopy.updatedAt) > cloudTime
            && (snap.exists() || localCopy.items.length > 0)) {
            setDoc(wishDocRef, localCopy, { merge: true }).catch(err => console.warn('Wishlist Firestore re-sync notice:', err));
            return;
          }
          if (snap.exists()) {
            const data = snap.data();
            const validItems = (data.items || []).filter(
              (i: WishlistItem) => !['1', '2', '3'].includes(i.id) && !i.name.includes('אוזניות סוני')
            );
            setItems(validItems);
            if (data.hourlyWage) setHourlyWage(String(data.hourlyWage));
            if (typeof window !== 'undefined') {
              localStorage.setItem(storageKey, JSON.stringify({ items: validItems, hourlyWage: data.hourlyWage || hourlyWage, updatedAt: data.updatedAt }));
            }
          } else {
            // New account: clean slate
            setItems([]);
          }
        })
        .catch(err => {
          console.warn('Wishlist Firestore fetch notice:', err);
        });
    }
  }, [activeUid, storageKey]);

  // Update timer every minute
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(interval);
  }, []);

  // Returns the Firestore write (resolves once the server acknowledged it); guests: device only
  const saveWishlist = (newItems: WishlistItem[], wage?: string): Promise<void> => {
    setItems(newItems);
    const w = wage !== undefined ? wage : hourlyWage;
    const payload = { items: newItems, hourlyWage: w, updatedAt: new Date().toISOString() };

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(storageKey, JSON.stringify(payload));
      } catch (e) {
        console.warn('Wishlist localStorage save error:', e);
      }
    }

    if (activeUid) {
      const wishDocRef = doc(db, 'users', activeUid, 'data', 'wishlist');
      const write = setDoc(wishDocRef, payload, { merge: true });
      write.catch(err => {
        console.warn('Wishlist Firestore save error:', err);
      });
      return write;
    }
    const deviceOnly = Promise.reject(new Error('no cloud account'));
    deviceOnly.catch(() => {});
    return deviceOnly;
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim() || !newItemPrice) return;

    const price = parseFloat(newItemPrice);
    if (isNaN(price) || price <= 0) return;
    
    const newItems = [
      ...items, 
      { id: Date.now().toString(), name: newItemName.trim(), price, addedAt: Date.now() }
    ];
    confirmSave({ title: 'נוסף לרשימה!', summary: newItemName.trim(), write: saveWishlist(newItems) });
    setNewItemName('');
    setNewItemPrice('');
  };

  const removeItem = (id: string) => {
    const newItems = items.filter(item => item.id !== id);
    confirmSave({ title: 'הרשימה עודכנה', write: saveWishlist(newItems) });
  };

  const wageNum = parseFloat(hourlyWage) || 1;
  const cooldownMs = 72 * 60 * 60 * 1000; // 72 hours

  return (
    <div className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-6 pb-24 md:pb-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <UnifiedHeader
        title="חוק 72 השעות"
        subtitle="השהיית רכישות ספונטניות למניעת קניות אימפולסיביות"
        icon={<ShoppingBag className="text-rose-500 shrink-0" size={20} />}
      />

      {/* Settings Bar */}
      <div className="bg-white border border-slate-200 p-4 rounded-2xl flex flex-col sm:flex-row justify-between items-center gap-4 shadow-sm">
        <div className="flex items-center gap-2">
          <Sparkles className="text-rose-500 shrink-0" size={18} />
          <span className="text-sm font-bold text-slate-700">שכר שעתי אישי לחישוב שעות עבודה פר רכישה:</span>
        </div>
        <div className="flex items-center bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 focus-within:ring-2 focus-within:ring-rose-500 w-full sm:w-48 min-h-[44px]">
          <span className="text-slate-500 font-bold ml-2">₪</span>
          <input 
            type="number" 
            value={hourlyWage} 
            onChange={e => {
              setHourlyWage(e.target.value);
              // auto-saves while typing (no overlay per keystroke)
              saveWishlist(items, e.target.value).catch(() => {});
            }}
            dir="ltr"
            className="bg-transparent w-full focus:outline-none font-bold text-base text-slate-800 tabular-nums"
            placeholder="50"
          />
        </div>
      </div>

      {/* Add New Item Form */}
      <form onSubmit={handleAdd} className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row gap-3 shadow-sm shrink-0">
        <input
          type="text"
          placeholder="מה בא לך לקנות? (למשל: סמארטפון, נעלי ריצה, גאדג'ט...)"
          value={newItemName}
          onChange={e => setNewItemName(e.target.value)}
          className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-rose-500 font-medium text-slate-800 text-sm min-h-[46px]"
        />
        <input
          type="number"
          placeholder="מחיר משוער (₪)"
          value={newItemPrice}
          onChange={e => setNewItemPrice(e.target.value)}
          dir="ltr"
          className="w-full sm:w-48 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-rose-500 font-bold text-slate-800 text-sm tabular-nums min-h-[46px]"
          min="1"
        />
        <button
          type="submit"
          className="c2s-btn-tap active:scale-[0.98] bg-rose-600 hover:bg-rose-700 text-white font-bold py-3 px-6 rounded-xl transition-all shadow-md shadow-rose-500/20 whitespace-nowrap flex items-center justify-center gap-2 cursor-pointer min-h-[46px]"
        >
          <Plus size={18} />
          הוסף להשהייה
        </button>
      </form>

      {/* Items List */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {items.sort((a, b) => b.addedAt - a.addedAt).map(item => {
          const timePassed = now - item.addedAt;
          const isReady = timePassed >= cooldownMs;
          const timeLeft = cooldownMs - timePassed;
          
          const hoursLeft = Math.floor(timeLeft / (1000 * 60 * 60));
          const minutesLeft = Math.floor((timeLeft % (1000 * 60 * 60)) / (1000 * 60));

          const workHoursCost = item.price / wageNum;

          return (
            <div key={item.id} className={`bg-white border-2 rounded-3xl p-6 shadow-sm flex flex-col transition-all ${isReady ? 'border-emerald-200' : 'border-rose-100'}`}>
              <div className="flex justify-between items-start mb-4 gap-3">
                <div className="min-w-0 flex-1">
                  <h3 className="font-bold text-lg text-slate-800 truncate" title={item.name}>{item.name}</h3>
                  <div className="text-2xl font-black text-slate-800 mt-1 tabular-nums" dir="ltr">₪{item.price.toLocaleString()}</div>
                </div>
                {isReady ? (
                  <div className="bg-emerald-100 text-emerald-600 p-3 rounded-xl shrink-0">
                    <Unlock size={24} />
                  </div>
                ) : (
                  <div className="bg-rose-100 text-rose-600 p-3 rounded-xl shrink-0">
                    <Lock size={24} />
                  </div>
                )}
              </div>

              {/* Work Hours Insight */}
              <div className="bg-slate-50 rounded-2xl p-4 mb-6 border border-slate-100">
                <p className="text-sm font-bold text-slate-700 mb-1">מדד שעות עבודה:</p>
                <p className="text-slate-600 text-sm">
                  כדי לקנות את זה, תצטרך לעבוד <strong className="text-indigo-600 text-lg mx-1 tabular-nums" dir="ltr">{workHoursCost.toFixed(1)}</strong> שעות נטו.
                </p>
              </div>

              <div className="mt-auto">
                {isReady ? (
                  <div className="space-y-3">
                    <div className="flex items-center text-emerald-600 font-bold mb-4 bg-emerald-50 p-3 rounded-xl text-xs sm:text-sm">
                      <CheckCircle className="ml-2 shrink-0" size={18} />
                      הסתיים זמן ההמתנה! עדיין רוצה לקנות?
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => removeItem(item.id)} className="c2s-btn-tap active:scale-[0.98] flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 px-4 rounded-xl transition-all cursor-pointer text-sm min-h-[44px]">
                        קניתי
                      </button>
                      <button onClick={() => removeItem(item.id)} className="c2s-btn-tap active:scale-[0.98] flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-3 px-4 rounded-xl transition-all cursor-pointer text-sm min-h-[44px]">
                        ויתרתי וחסכתי!
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center text-rose-600 font-bold mb-4 bg-rose-50 p-3 rounded-xl text-xs sm:text-sm tabular-nums">
                      <Clock className="ml-2 shrink-0" size={18} />
                      <span>נעול להשהייה: <span dir="ltr">{hoursLeft}</span> שעות ו-<span dir="ltr">{minutesLeft}</span> דקות</span>
                    </div>
                    <button onClick={() => removeItem(item.id)} className="c2s-btn-tap active:scale-[0.98] w-full bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-600 font-bold py-3 px-4 rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer text-sm min-h-[44px]">
                      <Trash2 size={16} />
                      התחרטתי ומחקתי
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {items.length === 0 && (
          <div className="col-span-full bg-white border border-slate-200 border-dashed rounded-3xl p-8 sm:p-14 text-center text-slate-500 space-y-3">
            <div className="w-16 h-16 rounded-3xl bg-rose-50 text-rose-500 flex items-center justify-center mx-auto mb-2">
              <ShoppingBag size={32} />
            </div>
            <h3 className="text-lg font-black text-slate-800">רשימת ההשהייה שלך ריקה לחלוטין</h3>
            <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
              מתלבט לגבי רכישה שאינה דחופה? הכנס את שם הפריט והמחיר בטופס שלמעלה. חוק 72 השעות ינעל את הפריט ל-3 ימים כדי שתוכל לחשוב עליו בשיקול דעת ולמנוע בזבוזים מיותרים.
            </p>
          </div>
        )}
      </div>
      {saveOverlay}
    </div>
  );
}
