'use client';


import React, { useState } from 'react';
import { 
  Menu, 
  Calculator, 
  Banknote, 
  ShieldAlert, 
  LineChart, 
  TrendingDown, 
  Percent, 
  Users,
  Plus,
  Trash2,
  Copy,
  Check,
  Share2,
  Utensils,
  UserPlus,
  CheckCircle2,
  DollarSign,
  X,
  AlertTriangle,
  RotateCcw,
  Receipt,
  MessageCircle,
  Sparkles,
  Camera,
  Edit2
} from 'lucide-react';
import { useSidebar } from '@/context/SidebarContext';
import Logo from '@/components/Logo';
import UnifiedHeader from '@/components/UnifiedHeader';
import ReceiptScannerModal from '@/components/ReceiptScannerModal';

export default function CalculatorsPage() {
  const { toggle } = useSidebar();
  const [activeTab, setActiveTab] = useState<'split' | 'salary' | 'compound' | 'emergency' | 'fire' | 'inflation'>('split');

  // Basic layout for the calculators page
  return (
    <div className="w-full max-w-7xl mx-auto p-3 sm:p-4 md:p-8 space-y-4 sm:space-y-6 pb-28 md:pb-8 animate-in fade-in slide-in-from-bottom-4 duration-500 overflow-x-hidden">
      <UnifiedHeader
        title="מחשבונים פיננסיים"
        subtitle="ריבית דריבית, פרישה, תשואה, שכר וחלוקת חשבון"
        icon={<Calculator className="text-blue-600 shrink-0" size={20} />}
        showProfilePill={true}
      />

      {/* Tabs */}
      <div className="flex overflow-x-auto gap-2 pb-2 hide-scrollbar shrink-0" role="tablist" aria-label="מחשבונים פיננסיים">
        <button
          role="tab"
          aria-selected={activeTab === 'split'}
          onClick={() => setActiveTab('split')}
          className={`c2s-btn-tap active:scale-[0.98] flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold whitespace-nowrap transition-all min-h-[44px] cursor-pointer ${
            activeTab === 'split' ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Users size={18} className="shrink-0" />
          חלוקת חשבון
        </button>
        <button
          role="tab"
          aria-selected={activeTab === 'salary'}
          onClick={() => setActiveTab('salary')}
          className={`c2s-btn-tap active:scale-[0.98] flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold whitespace-nowrap transition-all min-h-[44px] cursor-pointer ${
            activeTab === 'salary' ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Banknote size={18} className="shrink-0" />
          שכר נטו/ברוטו
        </button>
        <button
          role="tab"
          aria-selected={activeTab === 'compound'}
          onClick={() => setActiveTab('compound')}
          className={`c2s-btn-tap active:scale-[0.98] flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold whitespace-nowrap transition-all min-h-[44px] cursor-pointer ${
            activeTab === 'compound' ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <LineChart size={18} className="shrink-0" />
          ריבית דריבית
        </button>
        <button
          role="tab"
          aria-selected={activeTab === 'emergency'}
          onClick={() => setActiveTab('emergency')}
          className={`c2s-btn-tap active:scale-[0.98] flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold whitespace-nowrap transition-all min-h-[44px] cursor-pointer ${
            activeTab === 'emergency' ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <ShieldAlert size={18} className="shrink-0" />
          קרן חירום
        </button>
        <button
          role="tab"
          aria-selected={activeTab === 'fire'}
          onClick={() => setActiveTab('fire')}
          className={`c2s-btn-tap active:scale-[0.98] flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold whitespace-nowrap transition-all min-h-[44px] cursor-pointer ${
            activeTab === 'fire' ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Percent size={18} className="shrink-0" />
          עצמאות כלכלית (FIRE)
        </button>
        <button
          role="tab"
          aria-selected={activeTab === 'inflation'}
          onClick={() => setActiveTab('inflation')}
          className={`c2s-btn-tap active:scale-[0.98] flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold whitespace-nowrap transition-all min-h-[44px] cursor-pointer ${
            activeTab === 'inflation' ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <TrendingDown size={18} className="shrink-0" />
          שחיקת אינפלציה
        </button>
      </div>

      <div className="flex-1 bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-3 sm:p-6 md:p-8 shadow-sm">
        {activeTab === 'salary' && <SalaryCalculator />}
        {activeTab === 'compound' && <CompoundCalculator />}
        {activeTab === 'emergency' && <EmergencyCalculator />}
        {activeTab === 'fire' && <FireCalculator />}
        {activeTab === 'inflation' && <InflationCalculator />}
        {activeTab === 'split' && <SplitCalculator />}
      </div>
    </div>
  );
}

// 1. Salary Calculator
function SalaryCalculator() {
  const [gross, setGross] = useState<string>('15000');
  const [points, setPoints] = useState<string>('2.25');
  const [hasPension, setHasPension] = useState(true);
  const [hasKeren, setHasKeren] = useState(false);

  const calculateNet = () => {
    const grossNum = parseFloat(gross) || 0;
    const pointsNum = parseFloat(points) || 0;
    
    // Simplistic Israeli tax brackets 2024 (approximate)
    let tax = 0;
    let income = grossNum;
    if (income > 58800) { tax += (income - 58800) * 0.50; income = 58800; }
    if (income > 45180) { tax += (income - 45180) * 0.47; income = 45180; }
    if (income > 22440) { tax += (income - 22440) * 0.35; income = 22440; }
    if (income > 16150) { tax += (income - 16150) * 0.31; income = 16150; }
    if (income > 10050) { tax += (income - 10050) * 0.20; income = 10050; }
    if (income > 7010)  { tax += (income - 7010) * 0.14; income = 7010; }
    if (income > 0)     { tax += (income) * 0.10; }

    const creditValue = 242; // ILS per point
    tax = Math.max(0, tax - (pointsNum * creditValue));

    // Bituach Leumi & Briut (approx)
    let bl = 0;
    const reducedLimit = 7522;
    if (grossNum > reducedLimit) {
      bl += reducedLimit * 0.035;
      bl += Math.min(grossNum - reducedLimit, 49030 - reducedLimit) * 0.12;
    } else {
      bl += grossNum * 0.035;
    }

    const pensionDeduction = hasPension ? grossNum * 0.06 : 0;
    const kerenDeduction = hasKeren ? grossNum * 0.025 : 0;

    const net = grossNum - tax - bl - pensionDeduction - kerenDeduction;

    return { net, tax, bl, pensionDeduction, kerenDeduction };
  };

  const results = calculateNet();

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div>
        <h2 className="text-xl font-black text-slate-800">מחשבון שכר נטו</h2>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-1">שכר ברוטו (₪)</label>
            <input type="number" value={gross} onChange={e => setGross(e.target.value)} dir="ltr" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold tabular-nums min-h-[46px]" />
          </div>
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-1">נקודות זיכוי</label>
            <input type="number" step="0.25" value={points} onChange={e => setPoints(e.target.value)} dir="ltr" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold tabular-nums min-h-[46px]" />
          </div>
          
          <div className="pt-2 space-y-3">
            <label className="flex items-center gap-3 p-3.5 border border-slate-200 rounded-xl cursor-pointer hover:bg-slate-50 transition-colors min-h-[48px]">
              <input type="checkbox" checked={hasPension} onChange={e => setHasPension(e.target.checked)} className="w-4 h-4 text-blue-600 rounded shrink-0" />
              <span className="font-bold text-slate-700 text-sm">הפרשה לפנסיה (6% עובד)</span>
            </label>
            <label className="flex items-center gap-3 p-3.5 border border-slate-200 rounded-xl cursor-pointer hover:bg-slate-50 transition-colors min-h-[48px]">
              <input type="checkbox" checked={hasKeren} onChange={e => setHasKeren(e.target.checked)} className="w-4 h-4 text-blue-600 rounded shrink-0" />
              <span className="font-bold text-slate-700 text-sm">קרן השתלמות (2.5% עובד)</span>
            </label>
          </div>
        </div>

        <div className="bg-slate-50 rounded-2xl p-6 border border-slate-200 flex flex-col justify-center">
          <h3 className="text-slate-500 font-bold mb-4 text-center">השכר שלך נטו</h3>
          <div className="text-4xl sm:text-5xl font-black text-emerald-600 text-center mb-8 tabular-nums" dir="ltr">
            ₪{Math.round(results.net).toLocaleString()}
          </div>
          
          <div className="space-y-3 border-t border-slate-200 pt-6">
            <div className="flex justify-between text-sm">
              <span className="text-slate-500">מס הכנסה:</span>
              <span className="font-bold text-slate-700 tabular-nums" dir="ltr">₪{Math.round(results.tax).toLocaleString()}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-500">ביטוח לאומי ובריאות:</span>
              <span className="font-bold text-slate-700 tabular-nums" dir="ltr">₪{Math.round(results.bl).toLocaleString()}</span>
            </div>
            {hasPension && (
              <div className="flex justify-between text-sm">
                <span className="text-slate-500">הפרשה לפנסיה:</span>
                <span className="font-bold text-slate-700 tabular-nums" dir="ltr">₪{Math.round(results.pensionDeduction).toLocaleString()}</span>
              </div>
            )}
            {hasKeren && (
              <div className="flex justify-between text-sm">
                <span className="text-slate-500">קרן השתלמות:</span>
                <span className="font-bold text-slate-700 tabular-nums" dir="ltr">₪{Math.round(results.kerenDeduction).toLocaleString()}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// 2. Compound Interest Calculator
function CompoundCalculator() {
  const [initial, setInitial] = useState('10000');
  const [monthly, setMonthly] = useState('1000');
  const [years, setYears] = useState('10');
  const [rate, setRate] = useState('7'); // 7% average stock market return

  const initialNum = parseFloat(initial) || 0;
  const monthlyNum = parseFloat(monthly) || 0;
  const yearsNum = parseFloat(years) || 0;
  const rateNum = parseFloat(rate) || 0;

  // A = P(1+r/n)^(nt) + PMT * (((1+r/n)^(nt)-1)/(r/n))
  // We'll assume n=12 (monthly compounding)
  const r = rateNum / 100;
  const n = 12;
  const t = yearsNum;
  
  const principalGrowth = initialNum * Math.pow(1 + r/n, n * t);
  const futureValueOfSeries = monthlyNum * ((Math.pow(1 + r/n, n * t) - 1) / (r/n));
  
  const totalAmount = principalGrowth + futureValueOfSeries;
  const totalInvested = initialNum + (monthlyNum * 12 * t);
  const totalInterest = totalAmount - totalInvested;

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div>
        <h2 className="text-xl font-black text-slate-800">פלא הריבית הדריבית</h2>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-sm font-bold text-slate-700 mb-1">הפקדה ראשונית (₪)</label>
            <input type="number" value={initial} onChange={e => setInitial(e.target.value)} dir="ltr" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold tabular-nums min-h-[46px]" />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-sm font-bold text-slate-700 mb-1">הפקדה חודשית (₪)</label>
            <input type="number" value={monthly} onChange={e => setMonthly(e.target.value)} dir="ltr" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold tabular-nums min-h-[46px]" />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-sm font-bold text-slate-700 mb-1">תקופה (בשנים)</label>
            <input type="number" value={years} onChange={e => setYears(e.target.value)} dir="ltr" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold tabular-nums min-h-[46px]" />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-sm font-bold text-slate-700 mb-1">תשואה שנתית (%)</label>
            <input type="number" value={rate} onChange={e => setRate(e.target.value)} dir="ltr" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold tabular-nums min-h-[46px]" />
          </div>
        </div>

        <div className="bg-slate-50 rounded-2xl p-6 border border-slate-200 flex flex-col justify-center text-center">
          <h3 className="text-slate-500 font-bold mb-2">סכום סופי צפוי</h3>
          <div className="text-4xl sm:text-5xl font-black text-blue-600 mb-6 tabular-nums" dir="ltr">
            ₪{Math.round(totalAmount).toLocaleString()}
          </div>
          
          <div className="flex items-center justify-between gap-2 text-sm px-1">
            <div className="flex-1">
              <p className="text-slate-500 text-xs sm:text-sm">סך הפקדות</p>
              <p className="font-bold text-slate-700 tabular-nums" dir="ltr">₪{Math.round(totalInvested).toLocaleString()}</p>
            </div>
            <div className="w-px h-8 bg-slate-200"></div>
            <div className="flex-1">
              <p className="text-emerald-500 font-bold text-xs sm:text-sm">רווח ריבית</p>
              <p className="font-black text-emerald-600 tabular-nums" dir="ltr">₪{Math.round(totalInterest).toLocaleString()}</p>
            </div>
            <div className="w-px h-8 bg-slate-200"></div>
            <div className="flex-1">
              <p className="text-blue-500 font-bold text-xs sm:text-sm">תשואה</p>
              <p className="font-black text-blue-600 tabular-nums" dir="ltr">{totalInvested > 0 ? ((totalInterest / totalInvested) * 100).toFixed(1) : 0}%</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// 3. Emergency Fund Simulator
function EmergencyCalculator() {
  const [expenses, setExpenses] = useState('8500');
  const [months, setMonths] = useState('3');

  const required = (parseFloat(expenses) || 0) * (parseFloat(months) || 0);

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div>
        <h2 className="text-xl font-black text-slate-800">קרן חירום</h2>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-1">הוצאות חודשיות בסיסיות (₪)</label>
            <input type="number" value={expenses} onChange={e => setExpenses(e.target.value)} dir="ltr" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold tabular-nums min-h-[46px]" />
          </div>
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-1">חודשי ביטחון (<span dir="ltr" className="tabular-nums">{months}</span> חודשים)</label>
            <input type="range" min="1" max="12" step="1" value={months} onChange={e => setMonths(e.target.value)} className="w-full accent-blue-600 cursor-pointer" />
            <div className="flex justify-between text-xs text-slate-400 mt-1 tabular-nums">
              <span>1</span>
              <span>3</span>
              <span>6</span>
              <span>9</span>
              <span>12</span>
            </div>
          </div>
        </div>

        <div className="bg-emerald-50 rounded-2xl p-6 border border-emerald-200 flex flex-col justify-center text-center">
          <ShieldAlert size={40} className="text-emerald-500 mx-auto mb-4" />
          <h3 className="text-emerald-700 font-bold mb-2">יעד קרן החירום</h3>
          <div className="text-4xl sm:text-5xl font-black text-emerald-600 mb-2 tabular-nums" dir="ltr">
            ₪{Math.round(required).toLocaleString()}
          </div>
        </div>
      </div>
    </div>
  );
}

// 4. FIRE Calculator
function FireCalculator() {
  const [annualSpend, setAnnualSpend] = useState('120000'); // 10k monthly
  const [currentNetWorth, setCurrentNetWorth] = useState('500000');
  const [monthlySaving, setMonthlySaving] = useState('3000');
  const [withdrawalRate, setWithdrawalRate] = useState('4');
  const [returnRate, setReturnRate] = useState('7'); // Real return

  const spendNum = parseFloat(annualSpend) || 0;
  const nwNum = parseFloat(currentNetWorth) || 0;
  const saveNum = parseFloat(monthlySaving) || 0;
  const wrNum = (parseFloat(withdrawalRate) || 4) / 100;
  const rrNum = (parseFloat(returnRate) || 7) / 100;

  // FIRE Number: Annual Spend / Withdrawal Rate (e.g. 120k / 4% = 3,000,000)
  const fireNumber = wrNum > 0 ? spendNum / wrNum : 0;
  
  // Calculate years to FIRE
  let yearsToFire = 0;
  if (fireNumber > nwNum) {
    let current = nwNum;
    let months = 0;
    const monthlyRate = rrNum / 12;
    while (current < fireNumber && months < 1200) {
      current = current * (1 + monthlyRate) + saveNum;
      months++;
    }
    yearsToFire = months / 12;
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div>
        <h2 className="text-xl font-black text-slate-800">עצמאות כלכלית (FIRE)</h2>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2">
            <label className="block text-sm font-bold text-slate-700 mb-1">הוצאה שנתית צפויה בפרישה (₪)</label>
            <input type="number" value={annualSpend} onChange={e => setAnnualSpend(e.target.value)} dir="ltr" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold tabular-nums min-h-[46px]" />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-sm font-bold text-slate-700 mb-1">הון עצמי נוכחי (₪)</label>
            <input type="number" value={currentNetWorth} onChange={e => setCurrentNetWorth(e.target.value)} dir="ltr" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold tabular-nums min-h-[46px]" />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-sm font-bold text-slate-700 mb-1">חיסכון חודשי (₪)</label>
            <input type="number" value={monthlySaving} onChange={e => setMonthlySaving(e.target.value)} dir="ltr" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold tabular-nums min-h-[46px]" />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-sm font-bold text-slate-700 mb-1">משיכה בטוחה (%)</label>
            <input type="number" step="0.5" value={withdrawalRate} onChange={e => setWithdrawalRate(e.target.value)} dir="ltr" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold tabular-nums min-h-[46px]" />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-sm font-bold text-slate-700 mb-1">תשואה ריאלית (%)</label>
            <input type="number" step="0.5" value={returnRate} onChange={e => setReturnRate(e.target.value)} dir="ltr" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold tabular-nums min-h-[46px]" />
          </div>
        </div>

        <div className="bg-slate-50 rounded-2xl p-6 border border-slate-200 flex flex-col justify-center">
          <h3 className="text-slate-500 font-bold mb-4 text-center">הון נדרש לפרישה</h3>
          <div className="text-4xl font-black text-indigo-600 text-center mb-6 tabular-nums" dir="ltr">
            ₪{Math.round(fireNumber).toLocaleString()}
          </div>
          
          <div className="border-t border-slate-200 pt-6 text-center">
            <p className="text-slate-500 font-bold text-sm mb-1">זמן נותר ליעד</p>
            {yearsToFire <= 0 ? (
              <p className="text-2xl font-black text-emerald-600">הגעת ליעד! 🎉</p>
            ) : yearsToFire >= 100 ? (
              <p className="text-lg font-bold text-rose-500">מעל 100 שנה</p>
            ) : (
              <p className="text-3xl font-black text-slate-800 tabular-nums"><span dir="ltr">{yearsToFire.toFixed(1)}</span> שנים</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// 5. Inflation Calculator
function InflationCalculator() {
  const [amount, setAmount] = useState('100000');
  const [inflationRate, setInflationRate] = useState('3');
  const [years, setYears] = useState('10');

  const amt = parseFloat(amount) || 0;
  const inf = parseFloat(inflationRate) || 0;
  const y = parseFloat(years) || 0;

  // Real value = Amount / ((1 + rate/100) ^ years)
  const realValue = amt / Math.pow(1 + inf/100, y);
  const lostPower = amt - realValue;

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div>
        <h2 className="text-xl font-black text-slate-800">שחיקת אינפלציה</h2>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="grid grid-cols-1 gap-4">
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-1">סכום נוכחי (₪)</label>
            <input type="number" value={amount} onChange={e => setAmount(e.target.value)} dir="ltr" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold tabular-nums min-h-[46px]" />
          </div>
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-1">אינפלציה שנתית ממוצעת (%)</label>
            <input type="number" step="0.5" value={inflationRate} onChange={e => setInflationRate(e.target.value)} dir="ltr" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold tabular-nums min-h-[46px]" />
          </div>
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-1">תקופה (שנים)</label>
            <input type="number" value={years} onChange={e => setYears(e.target.value)} dir="ltr" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold tabular-nums min-h-[46px]" />
          </div>
        </div>

        <div className="bg-rose-50 rounded-2xl p-6 border border-rose-200 flex flex-col justify-center text-center">
          <h3 className="text-rose-800 font-bold mb-2">כוח הקנייה העתידי</h3>
          <div className="text-4xl sm:text-5xl font-black text-rose-600 mb-4 tabular-nums" dir="ltr">
            ₪{Math.round(realValue).toLocaleString()}
          </div>
          <p className="text-rose-700 text-sm px-4 font-bold tabular-nums">
            הפסד כוח קנייה: <span dir="ltr">₪{Math.round(lostPower).toLocaleString()}</span> (<span dir="ltr">{Math.round((lostPower/amt)*100) || 0}%</span>)
          </p>
        </div>
      </div>
    </div>
  );
}

// Direct WhatsApp share helper
function openWhatsAppDirect(text: string) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
  }
  const encoded = encodeURIComponent(text);
  const waUrl = `https://api.whatsapp.com/send?text=${encoded}`;
  const win = window.open(waUrl, '_blank');
  if (!win || win.closed || typeof win.closed === 'undefined') {
    window.location.href = waUrl;
  }
}

// Smart parser for free-text diner names in Hebrew & English
// Handles: "יעקב אביעד ואיתיאל", "יעקב, אביעד, איתיאל", "יעקב ואביעד", "דניאל", etc.
function parseDinerNames(input: string): string[] {
  if (!input || !input.trim()) return [];
  const raw = input.trim();
  const hasComma = raw.includes(',') || raw.includes(';') || raw.includes('\n');
  let tokens: string[] = [];

  if (hasComma) {
    const parts = raw.split(/[,;\n\r\t/\\+&]+/).map(p => p.trim()).filter(Boolean);
    for (const part of parts) {
      const subParts = part.split(/\s+ו(?=[\u0590-\u05FF\w])|\s+and\s+/i);
      for (const sp of subParts) {
        let trimmed = sp.trim();
        if (trimmed.length > 2 && trimmed.startsWith('ו') && !trimmed.startsWith('וו')) {
          trimmed = trimmed.substring(1).trim();
        }
        if (trimmed) tokens.push(trimmed);
      }
    }
  } else {
    const withDelimiter = raw
      .replace(/\s+ו(?=[\u0590-\u05FF\w])/g, ' __SEP__ ')
      .replace(/\s+and\s+/gi, ' __SEP__ ');

    const words = withDelimiter.split(/\s+/).filter(Boolean);
    for (const word of words) {
      if (word === '__SEP__') continue;
      let trimmed = word.trim();
      if (trimmed.length > 2 && trimmed.startsWith('ו') && !trimmed.startsWith('וו')) {
        trimmed = trimmed.substring(1).trim();
      }
      if (trimmed) tokens.push(trimmed);
    }
  }

  const unique: string[] = [];
  for (const t of tokens) {
    const clean = t.trim();
    if (clean && !unique.includes(clean)) {
      unique.push(clean);
    }
  }
  return unique;
}

interface PersonDish {
  id: string;
  name: string;
  price: number;
}

interface Diner {
  id: string;
  name: string;
  items: PersonDish[];
  tipPercent: number;
}

interface SharedDish {
  id: string;
  name: string;
  price: number;
  participantIds?: string[];
}

interface DishItem {
  id: string;
  name: string;
  price: number;
  dinerNames: string[];
}

function SplitCalculator() {
  const [splitMode, setSplitMode] = useState<'dish-first' | 'person-first' | 'simple'>('dish-first');

  // ==========================================
  // MODE 1: DISH-FIRST STATE & LOGIC
  // ==========================================
  const [dishItems, setDishItems] = useState<DishItem[]>([]);
  const [newDishName, setNewDishName] = useState('');
  const [newDishPrice, setNewDishPrice] = useState('');
  const [newDishDinersText, setNewDishDinersText] = useState('');
  const [dishReceiptTotal, setDishReceiptTotal] = useState('');
  const [dishTipPercent, setDishTipPercent] = useState<number>(12);
  const [dishCopiedSuccess, setDishCopiedSuccess] = useState(false);

  // Table diners (known diners at the table even before assigning to dishes)
  const [tableDiners, setTableDiners] = useState<string[]>([]);
  const [newTableDinerInput, setNewTableDinerInput] = useState('');

  // State for inline diner adding per dish
  const [inlineDinerNameForDish, setInlineDinerNameForDish] = useState<Record<string, string>>({});

  // State for editing a dish (name or price)
  const [editingDishId, setEditingDishId] = useState<string | null>(null);
  const [editingDishName, setEditingDishName] = useState('');
  const [editingDishPrice, setEditingDishPrice] = useState('');

  // All unique diners accumulated across all dishes AND table diners
  const allKnownDishDiners = React.useMemo(() => {
    const set = new Set<string>();
    tableDiners.forEach(name => {
      const trimmed = name.trim();
      if (trimmed && trimmed !== 'כל השולחן') set.add(trimmed);
    });
    dishItems.forEach(dish => {
      dish.dinerNames.forEach(name => {
        const trimmed = name.trim();
        if (trimmed && trimmed !== 'כל השולחן') set.add(trimmed);
      });
    });
    return Array.from(set);
  }, [dishItems, tableDiners]);

  // Real-time preview of diners detected in the input
  const detectedDinersInInput = React.useMemo(() => {
    return parseDinerNames(newDishDinersText);
  }, [newDishDinersText]);

  // Add Dish in Dish-First Mode
  const handleAddDishItem = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const price = parseFloat(newDishPrice);
    if (isNaN(price) || price <= 0) return;

    let dinerNames = parseDinerNames(newDishDinersText);
    if (dinerNames.length === 0) {
      if (allKnownDishDiners.length > 0) {
        dinerNames = [...allKnownDishDiners];
      } else {
        dinerNames = ['סועד 1'];
      }
    }

    const name = newDishName.trim() || `מנה ${dishItems.length + 1}`;
    const newDish: DishItem = {
      id: `dish-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name,
      price,
      dinerNames
    };

    setDishItems(prev => [...prev, newDish]);
    setNewDishName('');
    setNewDishPrice('');
    setNewDishDinersText('');
  };

  const handleRemoveDishItem = (dishId: string) => {
    setDishItems(prev => prev.filter(d => d.id !== dishId));
  };

  const handleAppendDinerToDishInput = (name: string) => {
    const current = parseDinerNames(newDishDinersText);
    if (!current.includes(name)) {
      if (!newDishDinersText.trim()) {
        setNewDishDinersText(name);
      } else {
        setNewDishDinersText(`${newDishDinersText.trim()}, ${name}`);
      }
    }
  };

  const handleSelectAllDinersForDish = () => {
    if (allKnownDishDiners.length > 0) {
      setNewDishDinersText(allKnownDishDiners.join(', '));
    }
  };

  // Toggle a diner on a dish (assign or unassign with 1 click)
  const handleToggleDinerOnDish = (dishId: string, dinerName: string) => {
    const cleanDiner = dinerName.trim();
    if (!cleanDiner) return;

    setDishItems(prev => prev.map(dish => {
      if (dish.id !== dishId) return dish;
      const currentWithoutShared = dish.dinerNames.filter(n => n !== 'כל השולחן' && n.trim());

      let updatedDiners: string[];
      if (currentWithoutShared.includes(cleanDiner)) {
        updatedDiners = currentWithoutShared.filter(n => n !== cleanDiner);
        if (updatedDiners.length === 0) {
          updatedDiners = ['כל השולחן'];
        }
      } else {
        updatedDiners = [...currentWithoutShared, cleanDiner];
      }

      return {
        ...dish,
        dinerNames: updatedDiners
      };
    }));
  };

  // Set a dish as shared by all
  const handleSetDishShared = (dishId: string) => {
    setDishItems(prev => prev.map(dish => {
      if (dish.id !== dishId) return dish;
      return {
        ...dish,
        dinerNames: ['כל השולחן']
      };
    }));
  };

  // Add custom diner(s) directly to a specific dish
  const handleAddCustomDinerToDish = (dishId: string, inputText: string) => {
    const names = parseDinerNames(inputText);
    if (names.length === 0) return;

    setTableDiners(prev => Array.from(new Set([...prev, ...names])));

    setDishItems(prev => prev.map(dish => {
      if (dish.id !== dishId) return dish;
      const currentWithoutShared = dish.dinerNames.filter(n => n !== 'כל השולחן' && n.trim());
      const combined = Array.from(new Set([...currentWithoutShared, ...names]));
      return {
        ...dish,
        dinerNames: combined
      };
    }));
  };

  // Quick add table diners
  const handleQuickAddTableDiners = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const names = parseDinerNames(newTableDinerInput);
    if (names.length === 0) return;
    setTableDiners(prev => Array.from(new Set([...prev, ...names])));
    setNewTableDinerInput('');
  };

  // Remove table diner
  const handleRemoveTableDiner = (dinerNameToRemove: string) => {
    setTableDiners(prev => prev.filter(n => n !== dinerNameToRemove));
    setDishItems(prev => prev.map(dish => {
      const filtered = dish.dinerNames.filter(n => n !== dinerNameToRemove);
      return {
        ...dish,
        dinerNames: filtered.length > 0 ? filtered : ['כל השולחן']
      };
    }));
  };

  // Editing dish
  const handleStartEditingDish = (dish: DishItem) => {
    setEditingDishId(dish.id);
    setEditingDishName(dish.name);
    setEditingDishPrice(String(dish.price));
  };

  const handleSaveEditingDish = (dishId: string) => {
    const price = parseFloat(editingDishPrice);
    setDishItems(prev => prev.map(d => {
      if (d.id !== dishId) return d;
      return {
        ...d,
        name: editingDishName.trim() || d.name,
        price: !isNaN(price) && price > 0 ? price : d.price
      };
    }));
    setEditingDishId(null);
  };

  // Calculations for Dish-First Mode
  const totalDishFoodBill = dishItems.reduce((sum, d) => sum + d.price, 0);
  const totalDishTipBill = totalDishFoodBill * (dishTipPercent / 100);
  const grandTotalDishBill = totalDishFoodBill + totalDishTipBill;

  const dishDinersSummary = React.useMemo(() => {
    return allKnownDishDiners.map(dinerName => {
      const participatedDishes = dishItems.filter(dish => 
        dish.dinerNames.includes(dinerName) || 
        dish.dinerNames.includes('כל השולחן') ||
        dish.dinerNames.length === 0
      );
      const dishesBreakdown = participatedDishes.map(dish => {
        const isAllTable = dish.dinerNames.includes('כל השולחן') || dish.dinerNames.length === 0;
        const count = isAllTable ? (allKnownDishDiners.length || 1) : (dish.dinerNames.length || 1);
        const sharePrice = dish.price / count;
        const coDiners = isAllTable 
          ? allKnownDishDiners.filter(n => n !== dinerName)
          : dish.dinerNames.filter(n => n !== dinerName);
        return {
          dishId: dish.id,
          dishName: isAllTable ? `${dish.name} (משותף)` : dish.name,
          fullPrice: dish.price,
          count,
          sharePrice,
          coDiners
        };
      });

      const foodTotal = dishesBreakdown.reduce((sum, d) => sum + d.sharePrice, 0);
      const tipAmount = foodTotal * (dishTipPercent / 100);
      const finalTotal = foodTotal + tipAmount;

      return {
        name: dinerName,
        dishes: dishesBreakdown,
        foodTotal,
        tipAmount,
        finalTotal
      };
    });
  }, [allKnownDishDiners, dishItems, dishTipPercent]);

  // Dish-First receipt check
  const dishReceiptNum = parseFloat(dishReceiptTotal) || 0;
  const hasDishReceipt = dishReceiptNum > 0;
  const dishDifference = hasDishReceipt ? Math.round((dishReceiptNum - totalDishFoodBill) * 100) / 100 : 0;
  const isDishMissing = hasDishReceipt && dishDifference > 0.5;
  const isDishExact = hasDishReceipt && Math.abs(dishDifference) <= 0.5;
  const isDishExceeded = hasDishReceipt && dishDifference < -0.5;

  const handleAddMissingDishDifference = () => {
    if (!isDishMissing || dishDifference <= 0) return;
    const diners = allKnownDishDiners.length > 0 ? allKnownDishDiners : ['כל השולחן'];
    const newDish: DishItem = {
      id: `dish-missing-${Date.now()}`,
      name: `הפרש חסר מהחשבונית (מנה/שתייה שנשכחו)`,
      price: Math.round(dishDifference),
      dinerNames: diners
    };
    setDishItems(prev => [...prev, newDish]);
  };

  const buildDishWhatsAppText = () => {
    let text = `🧾 *סיכום חלוקת חשבון במסעדה (לפי מנות)*\n`;
    text += `━━━━━━━━━━━━━━━━━━━━\n`;

    if (hasDishReceipt) {
      text += `📋 *סכום החשבון מהמסעדה:* ₪${dishReceiptNum.toFixed(0)}\n`;
      if (isDishMissing) {
        text += `⚠️ *שים לב:* חסרים ₪${dishDifference.toFixed(0)} להשלמת החשבון (מישהו שכח מנה!)\n`;
      } else if (isDishExact) {
        text += `✅ *החשבון מאוזן ומדויק 100%!*\n`;
      }
      text += `━━━━━━━━━━━━━━━━━━━━\n`;
    }

    text += `👥 *כמה כל אחד משלם (כולל ${dishTipPercent}% טיפ):*\n\n`;

    dishDinersSummary.forEach(d => {
      text += `👤 *${d.name}*: ₪${Math.round(d.finalTotal)} (אוכל: ₪${Math.round(d.foodTotal)} + טיפ: ₪${Math.round(d.tipAmount)})\n`;
      if (d.dishes.length > 0) {
        d.dishes.forEach(dish => {
          if (dish.count === 1) {
            text += `   ↳ ${dish.dishName}: ₪${Math.round(dish.sharePrice)}\n`;
          } else {
            text += `   ↳ ${dish.dishName}: ₪${Math.round(dish.sharePrice)} (חולק עם ${dish.coDiners.join(', ')})\n`;
          }
        });
      }
      text += `\n`;
    });

    if (dishItems.length > 0) {
      text += `━━━━━━━━━━━━━━━━━━━━\n`;
      text += `🍲 *פירוט כל המנות שנרשמו:*\n`;
      dishItems.forEach(d => {
        const perPerson = Math.round(d.price / (d.dinerNames.length || 1));
        if (d.dinerNames.length === 1) {
          text += `• ${d.name} (₪${d.price}) ➔ ${d.dinerNames[0]}\n`;
        } else {
          text += `• ${d.name} (₪${d.price}) ➔ ${d.dinerNames.join(', ')} (₪${perPerson} כ״א)\n`;
        }
      });
      text += `\n`;
    }

    text += `━━━━━━━━━━━━━━━━━━━━\n`;
    text += `🍽️ *סך המנות:* ₪${Math.round(totalDishFoodBill)}\n`;
    text += `✨ *סך הטיפ (${dishTipPercent}%):* ₪${Math.round(totalDishTipBill)}\n`;
    text += `💳 *סה״כ לתשלום לשולחן:* ₪${Math.round(grandTotalDishBill)}\n`;

    return text;
  };

  const handleShareDishWhatsApp = () => {
    const text = buildDishWhatsAppText();
    openWhatsAppDirect(text);
    setDishCopiedSuccess(true);
    setTimeout(() => setDishCopiedSuccess(false), 3000);
  };

  const handleCopyDishOnly = () => {
    const text = buildDishWhatsAppText();
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text);
      setDishCopiedSuccess(true);
      setTimeout(() => setDishCopiedSuccess(false), 3000);
    }
  };

  // ==========================================
  // MODE 2: PERSON-FIRST STATE & LOGIC
  // ==========================================
  const [receiptTotal, setReceiptTotal] = useState<string>('');
  const [diners, setDiners] = useState<Diner[]>([]);
  const [newDinerName, setNewDinerName] = useState<string>('');
  const [dinerDishName, setDinerDishName] = useState<Record<string, string>>({});
  const [dinerDishPrice, setDinerDishPrice] = useState<Record<string, string>>({});
  const [sharedDishes, setSharedDishes] = useState<SharedDish[]>([]);
  const [newSharedName, setNewSharedName] = useState('');
  const [newSharedPrice, setNewSharedPrice] = useState('');
  const [selectedSharedDiners, setSelectedSharedDiners] = useState<string[]>([]);
  const [defaultTipPercent, setDefaultTipPercent] = useState<number>(10);
  const [copiedSuccess, setCopiedSuccess] = useState(false);

  // ==========================================
  // MODE 3: SIMPLE MODE STATE & LOGIC
  // ==========================================
  const [simpleAmount, setSimpleAmount] = useState('500');
  const [simplePeople, setSimplePeople] = useState('2');
  const [simpleTipPercent, setSimpleTipPercent] = useState('10');
  const [simpleCopiedSuccess, setSimpleCopiedSuccess] = useState(false);

  // Scanner modal state
  const [isReceiptScannerOpen, setIsReceiptScannerOpen] = useState(false);

  const handleAddDinerFromScanner = (name: string): string => {
    if (splitMode === 'dish-first') {
      const names = parseDinerNames(name);
      const toAdd = names.length > 0 ? names : [name.trim()];
      setTableDiners(prev => Array.from(new Set([...prev, ...toAdd])));
      return toAdd[0];
    }
    const newId = `diner-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const newDiner: Diner = {
      id: newId,
      name,
      items: [],
      tipPercent: defaultTipPercent
    };
    setDiners(prev => [...prev, newDiner]);
    return newId;
  };

  const handleApplyScannedReceipt = (
    assignedItems: { dinerId: string; dishName: string; price: number; dinerNames?: string[] }[],
    scannedSharedItems: { dishName: string; price: number; dinerNames?: string[] }[],
    detectedReceiptTotal?: number
  ) => {
    if (splitMode === 'dish-first') {
      if (detectedReceiptTotal && detectedReceiptTotal > 0) {
        setDishReceiptTotal(String(Math.round(detectedReceiptTotal)));
      }
      const newItems: DishItem[] = [];
      const extractedDiners = new Set<string>();

      assignedItems.forEach((item, idx) => {
        let names = item.dinerNames && item.dinerNames.length > 0 
          ? item.dinerNames.map(n => n.trim()).filter(Boolean)
          : [];
        if (names.length === 0) {
          const foundDiner = diners.find(d => d.id === item.dinerId);
          names = [foundDiner ? foundDiner.name : (item.dinerId || 'סועד')];
        }
        names.forEach(n => {
          if (n !== 'כל השולחן') extractedDiners.add(n);
        });
        newItems.push({
          id: `dish-scan-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 5)}`,
          name: item.dishName,
          price: item.price,
          dinerNames: names
        });
      });

      scannedSharedItems.forEach((item, idx) => {
        let names = item.dinerNames && item.dinerNames.length > 0 
          ? item.dinerNames.map(n => n.trim()).filter(Boolean)
          : [];
        if (names.length === 0) {
          names = allKnownDishDiners.length > 0 ? [...allKnownDishDiners] : ['כל השולחן'];
        }
        names.forEach(n => {
          if (n !== 'כל השולחן') extractedDiners.add(n);
        });
        newItems.push({
          id: `dish-scan-sh-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 5)}`,
          name: item.dishName,
          price: item.price,
          dinerNames: names
        });
      });

      if (extractedDiners.size > 0) {
        setTableDiners(prev => Array.from(new Set([...prev, ...Array.from(extractedDiners)])));
      }

      if (newItems.length > 0) {
        setDishItems(prev => [...prev, ...newItems]);
      }
      return;
    }

    if (detectedReceiptTotal && detectedReceiptTotal > 0) {
      setReceiptTotal(String(Math.round(detectedReceiptTotal)));
    }

    if (assignedItems.length > 0) {
      setDiners(prevDiners => {
        return prevDiners.map(diner => {
          const dinerNewItems = assignedItems.filter(item => item.dinerId === diner.id);
          if (dinerNewItems.length === 0) return diner;

          const createdDishes: PersonDish[] = dinerNewItems.map((item, idx) => ({
            id: `dish-scanned-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 5)}`,
            name: item.dishName,
            price: item.price
          }));

          return {
            ...diner,
            items: [...diner.items, ...createdDishes]
          };
        });
      });
    }

    if (scannedSharedItems.length > 0) {
      const createdShared: SharedDish[] = scannedSharedItems.map((item, idx) => ({
        id: `shared-scanned-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 5)}`,
        name: item.dishName,
        price: item.price
      }));
      setSharedDishes(prev => [...prev, ...createdShared]);
    }
  };

  const handleReset = () => {
    const hasData = 
      diners.length > 0 || !!receiptTotal || sharedDishes.length > 0 ||
      dishItems.length > 0 || !!dishReceiptTotal;
    if (hasData) {
      if (!window.confirm('האם לאפס את כל פרטי החשבון ולהתחיל חשבון חדש?')) {
        return;
      }
    }
    // Person-first reset
    setReceiptTotal('');
    setDiners([]);
    setNewDinerName('');
    setDinerDishName({});
    setDinerDishPrice({});
    setSharedDishes([]);
    setNewSharedName('');
    setNewSharedPrice('');
    setSelectedSharedDiners([]);
    // Dish-first reset
    setDishItems([]);
    setNewDishName('');
    setNewDishPrice('');
    setNewDishDinersText('');
    setDishReceiptTotal('');
    // Simple reset
    setSimpleAmount('500');
    setSimplePeople('2');
    setSimpleTipPercent('10');
  };

  // Person-First Handlers
  const handleAddDiner = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = newDinerName.trim();
    if (!trimmed) return;

    const parsedNames = trimmed.split(/[,،\n]+/).map(n => n.trim()).filter(Boolean);
    if (parsedNames.length === 0) return;

    const newEntries: Diner[] = parsedNames.map((name, idx) => ({
      id: `diner-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
      name,
      items: [],
      tipPercent: defaultTipPercent
    }));

    setDiners(prev => [...prev, ...newEntries]);
    setNewDinerName('');
  };

  const handleRemoveDiner = (dinerId: string) => {
    setDiners(prev => prev.filter(d => d.id !== dinerId));
  };

  const handleAddDishToDiner = (dinerId: string, e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const name = (dinerDishName[dinerId] || '').trim();
    const priceStr = dinerDishPrice[dinerId] || '';
    const price = parseFloat(priceStr);

    if (isNaN(price) || price <= 0) return;

    const currentDiner = diners.find(d => d.id === dinerId);
    const newDish: PersonDish = {
      id: `dish-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: name || `מנה ${(currentDiner?.items.length || 0) + 1}`,
      price
    };

    setDiners(prev => prev.map(d => {
      if (d.id === dinerId) {
        return { ...d, items: [...d.items, newDish] };
      }
      return d;
    }));

    setDinerDishName(prev => ({ ...prev, [dinerId]: '' }));
    setDinerDishPrice(prev => ({ ...prev, [dinerId]: '' }));
  };

  const handleRemoveDishFromDiner = (dinerId: string, dishId: string) => {
    setDiners(prev => prev.map(d => {
      if (d.id === dinerId) {
        return { ...d, items: d.items.filter(i => i.id !== dishId) };
      }
      return d;
    }));
  };

  const handleAddSharedDish = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const name = newSharedName.trim() || 'מנה משותפת';
    const price = parseFloat(newSharedPrice);
    if (isNaN(price) || price <= 0) return;

    const newDish: SharedDish = {
      id: `shared-${Date.now()}`,
      name,
      price,
      participantIds: selectedSharedDiners.length > 0 && selectedSharedDiners.length < diners.length
        ? [...selectedSharedDiners]
        : undefined
    };

    setSharedDishes(prev => [...prev, newDish]);
    setNewSharedName('');
    setNewSharedPrice('');
    setSelectedSharedDiners([]);
  };

  const handleRemoveSharedDish = (dishId: string) => {
    setSharedDishes(prev => prev.filter(d => d.id !== dishId));
  };

  // Person-First Calculations
  const totalPersonalFood = diners.reduce((sum, d) => 
    sum + d.items.reduce((itemSum, item) => itemSum + item.price, 0), 0
  );
  const totalSharedFood = sharedDishes.reduce((sum, d) => sum + d.price, 0);
  const totalFoodBill = totalPersonalFood + totalSharedFood;
  const sharedPerDiner = diners.length > 0 ? totalSharedFood / diners.length : 0;

  const dinersSummary = diners.map(d => {
    const personalFood = d.items.reduce((sum, i) => sum + i.price, 0);
    const sharedFood = sharedDishes.reduce((sum, dish) => {
      const isAll = !dish.participantIds || dish.participantIds.length === 0 || dish.participantIds.length === diners.length;
      if (isAll) {
        return sum + (diners.length > 0 ? dish.price / diners.length : 0);
      }
      if (dish.participantIds && dish.participantIds.includes(d.id)) {
        return sum + (dish.price / dish.participantIds.length);
      }
      return sum;
    }, 0);

    const totalFoodForDiner = personalFood + sharedFood;
    const tipPercent = d.tipPercent !== undefined ? d.tipPercent : defaultTipPercent;
    const tipAmount = totalFoodForDiner * (tipPercent / 100);
    const finalTotal = totalFoodForDiner + tipAmount;

    return {
      ...d,
      personalFood,
      sharedFood,
      totalFood: totalFoodForDiner,
      tipPercent,
      tipAmount,
      finalTotal
    };
  });

  const totalTipBill = dinersSummary.reduce((sum, d) => sum + d.tipAmount, 0);
  const grandTotalBill = totalFoodBill + totalTipBill;

  const receiptNum = parseFloat(receiptTotal) || 0;
  const hasReceipt = receiptNum > 0;
  const difference = hasReceipt ? Math.round((receiptNum - totalFoodBill) * 100) / 100 : 0;
  const isMissing = hasReceipt && difference > 0.5;
  const isExact = hasReceipt && Math.abs(difference) <= 0.5;
  const isExceeded = hasReceipt && difference < -0.5;

  const handleAutoAddMissingDifference = () => {
    if (!isMissing || difference <= 0) return;
    const newDish: SharedDish = {
      id: `shared-missing-${Date.now()}`,
      name: `הפרש חסר מהקבלה (צ'יפס/שתייה שנשכחו)`,
      price: Math.round(difference)
    };
    setSharedDishes(prev => [...prev, newDish]);
  };

  const buildPersonWhatsAppText = () => {
    let text = `🧾 *סיכום חלוקת חשבון במסעדה:*\n`;
    text += `━━━━━━━━━━━━━━━━━━━━\n`;
    
    if (hasReceipt) {
      text += `📋 *סכום החשבון המקורי מהמסעדה:* ₪${receiptNum.toFixed(0)}\n`;
      if (isMissing) {
        text += `⚠️ *שים לב:* חסרים ₪${difference.toFixed(0)} להשלמת החשבון (מישהו שכח מנה/תוספת!)\n`;
      } else if (isExact) {
        text += `✅ *החשבון מאוזן ומדויק 100%!*\n`;
      }
      text += `━━━━━━━━━━━━━━━━━━━━\n`;
    }

    dinersSummary.forEach(d => {
      text += `👤 *${d.name}*: ₪${Math.round(d.finalTotal)} (כולל ${d.tipPercent}% טיפ)\n`;
      if (d.items.length > 0) {
        const itemsStr = d.items.map(i => `${i.name} (₪${i.price})`).join(', ');
        text += `   ↳ מנות: ${itemsStr}\n`;
      }
      if (d.sharedFood > 0) {
        text += `   ↳ חלק במנות משותפות: ₪${Math.round(d.sharedFood)}\n`;
      }
      text += `\n`;
    });

    if (sharedDishes.length > 0) {
      text += `🍲 *מנות משותפות:*\n`;
      sharedDishes.forEach(s => {
        const isSpecific = s.participantIds && s.participantIds.length > 0 && s.participantIds.length < diners.length;
        const participantNames = isSpecific
          ? diners.filter(d => s.participantIds?.includes(d.id)).map(d => d.name).join(', ')
          : 'כל השולחן';
        const perPerson = isSpecific
          ? Math.round(s.price / (s.participantIds?.length || 1))
          : diners.length > 0 ? Math.round(s.price / diners.length) : s.price;

        text += `   • ${s.name} (₪${s.price}) ➔ ${isSpecific ? `בין: ${participantNames}` : 'כל השולחן'} (₪${perPerson} כ״א)\n`;
      });
      text += `\n`;
    }

    text += `━━━━━━━━━━━━━━━━━━━━\n`;
    text += `🍽️ *סך האוכל שנרשם:* ₪${totalFoodBill.toFixed(0)}\n`;
    text += `✨ *סך הטיפים:* ₪${totalTipBill.toFixed(0)}\n`;
    text += `💳 *סך הכל לתשלום לשולחן:* ₪${grandTotalBill.toFixed(0)}\n`;
    return text;
  };

  const handleShareWhatsApp = () => {
    const text = buildPersonWhatsAppText();
    openWhatsAppDirect(text);
    setCopiedSuccess(true);
    setTimeout(() => setCopiedSuccess(false), 3000);
  };

  const handleCopyPersonOnly = () => {
    const text = buildPersonWhatsAppText();
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text);
      setCopiedSuccess(true);
      setTimeout(() => setCopiedSuccess(false), 3000);
    }
  };

  // Simple Mode calculations
  const simpleBillNum = parseFloat(simpleAmount) || 0;
  const simpleNumPeople = parseInt(simplePeople) || 1;
  const simpleTipAmount = simpleBillNum * ((parseFloat(simpleTipPercent) || 0) / 100);
  const simpleGrandTotal = simpleBillNum + simpleTipAmount;
  const simplePerPerson = simpleGrandTotal / simpleNumPeople;

  const handleShareSimpleWhatsApp = () => {
    let text = `🧾 *סיכום חשבון במסעדה (חלוקה שווה):*\n`;
    text += `━━━━━━━━━━━━━━━━━━━━\n`;
    text += `💰 *סך החשבון המקורי:* ₪${simpleBillNum.toLocaleString()}\n`;
    text += `👥 *מספר סועדים:* ${simpleNumPeople}\n`;
    text += `✨ *טיפ (${simpleTipPercent}%):* ₪${Math.round(simpleTipAmount).toLocaleString()}\n`;
    text += `💳 *סך הכל כולל טיפ:* ₪${Math.round(simpleGrandTotal).toLocaleString()}\n`;
    text += `━━━━━━━━━━━━━━━━━━━━\n`;
    text += `👉 *כל אחד משלם:* ₪${Math.round(simplePerPerson).toLocaleString()}\n`;

    openWhatsAppDirect(text);
    setSimpleCopiedSuccess(true);
    setTimeout(() => setSimpleCopiedSuccess(false), 3000);
  };

  return (
    <div className="space-y-4 sm:space-y-6 animate-in fade-in duration-500 overflow-x-hidden">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col gap-3">
        {/* Title row */}
        <div className="flex items-center justify-between w-full">
          <div>
            <h2 className="text-lg sm:text-xl md:text-2xl font-black text-slate-800 flex items-center gap-2">
              <Utensils className="text-blue-600 shrink-0" size={22} />
              <span>חלוקת חשבון במסעדה</span>
            </h2>
          </div>

          <button
            onClick={handleReset}
            className="c2s-btn-tap active:scale-[0.98] flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-600 hover:text-rose-600 bg-slate-100 hover:bg-rose-50 border border-slate-200 rounded-xl transition-all shrink-0 cursor-pointer min-h-[38px]"
            title="איפוס והתחלת חשבון חדש"
            aria-label="איפוס והתחלת חשבון חדש"
          >
            <RotateCcw size={13} />
            <span>איפוס</span>
          </button>
        </div>

        {/* Large Prominent Scan Receipt Button */}
        <button
          onClick={() => setIsReceiptScannerOpen(true)}
          className="c2s-btn-tap active:scale-[0.99] w-full flex items-center justify-center gap-2.5 py-3.5 px-5 bg-blue-600 hover:bg-blue-700 text-white font-black text-sm sm:text-base rounded-2xl shadow-md shadow-blue-500/20 hover:shadow-blue-500/30 transition-all duration-200 cursor-pointer min-h-[48px]"
          title="סריקת קבלה חכמה ממצלמה או גלריה"
        >
          <Camera size={20} className="shrink-0" />
          <span>סרוק קבלה</span>
        </button>
      </div>

      {/* =================================================================== */}
      {/* MODE: DISH-FIRST SPLIT */}
      {/* =================================================================== */}
      {splitMode === 'dish-first' && (
        <div className="space-y-4 sm:space-y-6">

          {/* 2. ADD DISH INPUT FORM (DISH NAME + PRICE + FREE-TEXT DINERS) */}
          <div className="bg-slate-50 border border-slate-200 p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs sm:text-sm font-black text-slate-800 flex items-center gap-2">
                <Utensils className="text-blue-600 shrink-0" size={18} />
                <span>הוספת מנה ומי אכל אותה</span>
              </h3>
              {allKnownDishDiners.length > 0 && (
                <span className="text-[11px] text-slate-500 font-bold tabular-nums">
                  {allKnownDishDiners.length} סועדים רשומים בשולחן
                </span>
              )}
            </div>

            <form onSubmit={handleAddDishItem} className="space-y-3">
              {/* Row 1: Dish Name and Price */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    שם המנה
                  </label>
                  <input
                    type="text"
                    value={newDishName}
                    onChange={e => setNewDishName(e.target.value)}
                    placeholder="לדוגמה: פיצה מרגריטה, המבורגר, בקבוק יין, צ'יפס..."
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[44px]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    מחיר המנה (₪)
                  </label>
                  <div className="relative">
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">₪</span>
                    <input
                      type="number"
                      step="any"
                      value={newDishPrice}
                      onChange={e => setNewDishPrice(e.target.value)}
                      placeholder="מחיר"
                      className="w-full bg-white border border-slate-200 rounded-xl pr-7 pl-3 py-2.5 text-xs sm:text-sm font-black text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[44px]"
                      dir="ltr"
                    />
                  </div>
                </div>
              </div>

              {/* Row 2: Free text diners input */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] font-bold text-slate-700">
                    מי אכל מהמנה? (שמות בטקסט חופשי)
                  </label>
                  <span className="text-[10px] text-slate-400">
                    לדוגמה: יעקב אביעד ואיתיאל או דני, רון
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newDishDinersText}
                    onChange={e => setNewDishDinersText(e.target.value)}
                    placeholder="הקלד שמות (למשל: יעקב אביעד ואיתיאל)"
                    className="flex-1 bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[44px]"
                  />

                  <button
                    type="submit"
                    disabled={!newDishPrice}
                    className="c2s-btn-tap active:scale-[0.98] px-4 sm:px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black rounded-xl text-xs sm:text-sm shadow-sm transition-all flex items-center justify-center gap-1.5 shrink-0 cursor-pointer min-h-[44px]"
                  >
                    <Plus size={16} />
                    <span>הוסף מנה</span>
                  </button>
                </div>
              </div>

              {/* Live Detection Helper & Quick Suggestion Badges */}
              <div className="space-y-2 pt-1">
                {/* Live detection feedback */}
                {detectedDinersInInput.length > 0 && (
                  <div className="flex items-center flex-wrap gap-1.5 bg-blue-50/80 border border-blue-100 rounded-xl p-2 text-xs">
                    <span className="font-bold text-blue-900">
                      💡 זוהו {detectedDinersInInput.length} סועדים:
                    </span>
                    {detectedDinersInInput.map((name, i) => (
                      <span key={i} className="bg-white px-2 py-0.5 rounded-lg border border-blue-200 font-bold text-blue-700 shadow-2xs">
                        {name}
                      </span>
                    ))}
                    {parseFloat(newDishPrice) > 0 && (
                      <span className="text-emerald-700 font-black mr-auto tabular-nums" dir="ltr">
                        ➔ ₪{(parseFloat(newDishPrice) / detectedDinersInInput.length).toFixed(1)} לכל סועד
                      </span>
                    )}
                  </div>
                )}

                {/* Quick Add Existing Diners Pills */}
                {allKnownDishDiners.length > 0 && (
                  <div className="flex items-center flex-wrap gap-1.5 pt-1">
                    <span className="text-[11px] font-bold text-slate-500 ml-1">הוסף בלחיצה:</span>
                    
                    <button
                      type="button"
                      onClick={handleSelectAllDinersForDish}
                      className="c2s-btn-tap active:scale-[0.98] px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-[11px] font-black transition-all flex items-center gap-1 cursor-pointer min-h-[32px]"
                      title="חלק מנה זו שווה בין כל הסועדים הקיימים"
                    >
                      <Users size={12} />
                      <span>כל השולחן ({allKnownDishDiners.length})</span>
                    </button>

                    {allKnownDishDiners.map(dinerName => {
                      const isAlreadyIncluded = detectedDinersInInput.includes(dinerName);
                      return (
                        <button
                          key={dinerName}
                          type="button"
                          onClick={() => handleAppendDinerToDishInput(dinerName)}
                          disabled={isAlreadyIncluded}
                          className={`c2s-btn-tap active:scale-[0.98] px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1 border cursor-pointer min-h-[32px] ${
                            isAlreadyIncluded
                              ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-default'
                              : 'bg-white hover:bg-blue-50 text-slate-700 border-slate-200 hover:border-blue-300'
                          }`}
                        >
                          <Plus size={11} />
                          <span>{dinerName}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </form>
          </div>

          {/* 3. DISHES LIST & DINER ASSIGNMENTS */}
          <div className="space-y-3 sm:space-y-4">
            <div className="flex justify-between items-center px-1">
              <h3 className="text-xs sm:text-sm font-black text-slate-800 flex items-center gap-2">
                <Utensils size={16} className="text-blue-600 shrink-0" />
                <span>המנות שהוזמנו ({dishItems.length})</span>
              </h3>
              {dishItems.length > 0 && (
                <span className="text-[11px] sm:text-xs text-slate-500 font-bold tabular-nums">
                  סה״כ מנות: <span dir="ltr">₪{totalDishFoodBill.toFixed(0)}</span>
                </span>
              )}
            </div>

            {/* Table Diners Management Toolbar (Quick Assignment Bar) */}
            <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 shadow-xs space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                  <div className="flex items-center gap-1 text-slate-700 font-black text-xs sm:text-sm">
                    <Users size={16} className="text-blue-600 shrink-0" />
                    <span>סועדים בשולחן ({allKnownDishDiners.length}):</span>
                  </div>
                  {allKnownDishDiners.length === 0 ? (
                    <span className="text-[11px] text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md font-medium border border-amber-200/60">
                      הוסף שמות סועדים כאן כדי לשייך אותם בלחיצה לכל מנה
                    </span>
                  ) : (
                    allKnownDishDiners.map(name => (
                      <span 
                        key={name} 
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-blue-50 border border-blue-200/80 text-blue-800 font-bold text-xs shadow-2xs"
                      >
                        <span>👤 {name}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveTableDiner(name)}
                          className="text-blue-400 hover:text-rose-600 rounded-full p-1 transition-colors cursor-pointer"
                          title={`הסר את ${name} מהשולחן`}
                          aria-label={`הסר את ${name} מהשולחן`}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))
                  )}
                </div>

                {/* Quick Add Diners Input */}
                <form onSubmit={handleQuickAddTableDiners} className="flex items-center gap-1.5 w-full sm:w-auto">
                  <input
                    type="text"
                    value={newTableDinerInput}
                    onChange={e => setNewTableDinerInput(e.target.value)}
                    placeholder="הוסף סועדים (למשל: דני, נועה, רועי)"
                    className="flex-1 sm:w-60 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[40px]"
                  />
                  <button
                    type="submit"
                    disabled={!newTableDinerInput.trim()}
                    className="c2s-btn-tap active:scale-[0.98] px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded-xl text-xs font-black transition-all flex items-center gap-1 shrink-0 cursor-pointer min-h-[40px]"
                  >
                    <Plus size={14} />
                    <span>הוסף לשולחן</span>
                  </button>
                </form>
              </div>
            </div>

            {dishItems.length === 0 ? (
              <div className="text-center py-8 bg-white border border-dashed border-slate-300 rounded-2xl text-slate-400 text-xs sm:text-sm p-4">
                <Utensils size={28} className="mx-auto text-slate-300 mb-1.5" />
                <p className="font-bold text-slate-600">עדיין לא הוספת מנות</p>
                <p className="text-[11px] text-slate-400 mt-1">
                  הוסף למעלה מנות ידנית או סרוק חשבונית מהמסעדה, ומיד תוכל לשייך כל מנה לסועדים שהזמינו אותה!
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-3.5">
                {dishItems.map((dish) => {
                  const isEditing = editingDishId === dish.id;
                  const isShared = dish.dinerNames.includes('כל השולחן') || dish.dinerNames.length === 0;
                  const effectiveCount = isShared 
                    ? (allKnownDishDiners.length > 0 ? allKnownDishDiners.length : 1)
                    : (dish.dinerNames.length || 1);
                  const perPerson = Math.round((dish.price / effectiveCount) * 10) / 10;
                  const otherDiners = allKnownDishDiners.filter(n => !dish.dinerNames.includes(n));

                  return (
                    <div
                      key={dish.id}
                      className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 shadow-xs flex flex-col justify-between hover:border-blue-300 transition-all gap-3"
                    >
                      {/* Top: Dish Name, Price & Actions */}
                      <div className="flex justify-between items-start gap-2">
                        {isEditing ? (
                          <div className="flex-1 flex items-center gap-1.5">
                            <input
                              type="text"
                              value={editingDishName}
                              onChange={e => setEditingDishName(e.target.value)}
                              className="flex-1 bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1 text-xs font-bold text-slate-800"
                              placeholder="שם המנה"
                            />
                            <div className="relative w-20">
                              <span className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">₪</span>
                              <input
                                type="number"
                                step="any"
                                value={editingDishPrice}
                                onChange={e => setEditingDishPrice(e.target.value)}
                                className="w-full bg-slate-50 border border-slate-300 rounded-xl pr-5 pl-1.5 py-1 text-xs font-black text-slate-900"
                                dir="ltr"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => handleSaveEditingDish(dish.id)}
                              className="p-1.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 cursor-pointer"
                              title="שמור שינויים"
                            >
                              <Check size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingDishId(null)}
                              className="p-1.5 bg-slate-100 text-slate-600 rounded-lg hover:bg-slate-200 cursor-pointer"
                              title="בטל"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="min-w-0 flex-1">
                              <h4 className="font-black text-sm sm:text-base text-slate-900 truncate" title={dish.name}>
                                {dish.name}
                              </h4>
                              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                <span className="text-xs sm:text-sm text-blue-600 font-black">
                                  ₪{dish.price}
                                </span>
                                <span className="text-[11px] text-slate-400 font-medium">
                                  {isShared 
                                    ? `(משותף ➔ ₪${perPerson} כ״א)` 
                                    : dish.dinerNames.length > 1 
                                      ? `(חולק בין ${dish.dinerNames.length} ➔ ₪${perPerson} כ״א)` 
                                      : `(של ${dish.dinerNames[0]})`}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleStartEditingDish(dish)}
                                className="text-slate-400 hover:text-blue-600 hover:bg-blue-50 p-1.5 rounded-lg transition-colors cursor-pointer"
                                title="ערוך שם ומחיר"
                              >
                                <Edit2 size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveDishItem(dish.id)}
                                className="text-slate-300 hover:text-rose-500 hover:bg-rose-50 p-1.5 rounded-lg transition-colors cursor-pointer"
                                title="מחק מנה זו"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </>
                        )}
                      </div>

                      {/* Middle: Diner Assignment Section */}
                      <div className="pt-2 border-t border-slate-100 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-black text-slate-600">
                            מי הזמין / אכל מהמנה?
                          </span>
                          {!isShared && (
                            <button
                              type="button"
                              onClick={() => handleSetDishShared(dish.id)}
                              className="text-[10px] text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2 py-0.5 rounded-lg font-bold transition-colors cursor-pointer"
                            >
                              🍲 הפוך למשותף
                            </button>
                          )}
                        </div>

                        {/* Current Diner Badges & One-click assignment chips */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isShared ? (
                            <div className="w-full bg-amber-50/80 border border-amber-200/80 p-2 rounded-xl text-[11px] text-amber-900 flex items-center justify-between gap-1">
                              <span className="font-bold">🍲 משותף לכל השולחן</span>
                              <span className="text-[10px] text-amber-700">לחץ סועד לשיוך בלעדי ➔</span>
                            </div>
                          ) : (
                            dish.dinerNames.map((dName, dIdx) => (
                              <span
                                key={dIdx}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-blue-600 text-white text-xs font-black shadow-2xs animate-in zoom-in-95 duration-150"
                              >
                                <span>✓ {dName}</span>
                                <button
                                  type="button"
                                  onClick={() => handleToggleDinerOnDish(dish.id, dName)}
                                  className="text-blue-200 hover:text-white p-0.5 rounded-full transition-colors cursor-pointer"
                                  title={`הסר את ${dName} ממנה זו`}
                                >
                                  <X size={12} />
                                </button>
                              </span>
                            ))
                          )}

                          {/* Quick assign other known table diners */}
                          {otherDiners.map(otherName => (
                            <button
                              key={otherName}
                              type="button"
                              onClick={() => handleToggleDinerOnDish(dish.id, otherName)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-slate-700 hover:text-blue-700 text-xs font-bold transition-all cursor-pointer"
                              title={`שייך את ${otherName} למנה זו`}
                            >
                              <Plus size={11} />
                              <span>{otherName}</span>
                            </button>
                          ))}
                        </div>

                        {/* Quick Inline Add Diner for this specific dish */}
                        <div className="pt-1 flex items-center gap-1.5">
                          <input
                            type="text"
                            value={inlineDinerNameForDish[dish.id] || ''}
                            onChange={e => setInlineDinerNameForDish(prev => ({ ...prev, [dish.id]: e.target.value }))}
                            onKeyDown={e => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const val = inlineDinerNameForDish[dish.id];
                                if (val && val.trim()) {
                                  handleAddCustomDinerToDish(dish.id, val.trim());
                                  setInlineDinerNameForDish(prev => ({ ...prev, [dish.id]: '' }));
                                }
                              }
                            }}
                            placeholder="הוסף סועד למנה (למשל: דניאל או יוסי ושיר)"
                            className="flex-1 bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 transition-all placeholder:text-slate-400 placeholder:font-normal"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const val = inlineDinerNameForDish[dish.id];
                              if (val && val.trim()) {
                                handleAddCustomDinerToDish(dish.id, val.trim());
                                setInlineDinerNameForDish(prev => ({ ...prev, [dish.id]: '' }));
                              }
                            }}
                            disabled={!inlineDinerNameForDish[dish.id]?.trim()}
                            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer"
                            title="הוסף סועד למנה זו"
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 4. TIP SELECTOR */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs sm:text-sm font-black text-slate-800 block tabular-nums">
                טיפ לשולחן (<span dir="ltr">{dishTipPercent}%</span>)
              </span>
              <span className="text-[11px] text-slate-400 font-medium tabular-nums">
                סה״כ טיפ: <span dir="ltr">₪{Math.round(totalDishTipBill).toLocaleString()}</span>
              </span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {[0, 10, 12, 15, 18, 20].map(tipPct => (
                <button
                  key={tipPct}
                  type="button"
                  onClick={() => setDishTipPercent(tipPct)}
                  className={`c2s-btn-tap active:scale-[0.98] px-3 py-2 rounded-xl text-xs font-bold tabular-nums transition-all cursor-pointer min-h-[38px] ${
                    dishTipPercent === tipPct
                      ? 'bg-blue-600 text-white font-black shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <span dir="ltr">{tipPct}%</span>
                </button>
              ))}
            </div>
          </div>

          {/* 5. SUMMARY & DINERS BREAKDOWN (כמה כל אחד משלם) */}
          <div className="bg-white border border-slate-200 p-4 sm:p-5 rounded-2xl sm:rounded-3xl shadow-xs space-y-4">
            {/* Totals Grid: אוכל, טיפ, סך הכל */}
            <div className="grid grid-cols-3 gap-2 sm:gap-3 text-center">
              <div className="bg-slate-50 border border-slate-100 rounded-xl p-2.5 sm:p-3">
                <span className="text-[11px] font-bold text-slate-400 block mb-0.5">אוכל</span>
                <span className="text-sm sm:text-base font-black text-slate-700 tabular-nums" dir="ltr">
                  ₪{Math.round(totalDishFoodBill).toLocaleString()}
                </span>
              </div>
              <div className="bg-slate-50 border border-slate-100 rounded-xl p-2.5 sm:p-3">
                <span className="text-[11px] font-bold text-slate-400 block mb-0.5 tabular-nums">טיפ (<span dir="ltr">{dishTipPercent}%</span>)</span>
                <span className="text-sm sm:text-base font-black text-slate-700 tabular-nums" dir="ltr">
                  ₪{Math.round(totalDishTipBill).toLocaleString()}
                </span>
              </div>
              <div className="bg-blue-50 border border-blue-100 rounded-xl p-2.5 sm:p-3">
                <span className="text-[11px] font-bold text-blue-500 block mb-0.5">סה״כ לתשלום</span>
                <span className="text-base sm:text-lg font-black text-blue-700 tabular-nums" dir="ltr">
                  ₪{Math.round(grandTotalDishBill).toLocaleString()}
                </span>
              </div>
            </div>

            {/* Diners breakdown: כמה כל אחד משלם ופירוט מנותיו */}
            {dishDinersSummary.length > 0 && (
              <div className="pt-2 border-t border-slate-100 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-slate-800 block tabular-nums">
                    כמה כל אחד משלם ({dishDinersSummary.length} סועדים):
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {dishDinersSummary.map(diner => (
                    <div
                      key={diner.name}
                      className="bg-slate-50 border border-slate-200/90 rounded-2xl p-3.5 space-y-2 hover:border-blue-300 transition-all"
                    >
                      <div className="flex justify-between items-center pb-2 border-b border-slate-200/70">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 font-black text-xs flex items-center justify-center shrink-0">
                            {diner.name.slice(0, 1)}
                          </div>
                          <span className="text-sm font-black text-slate-900 truncate">
                            {diner.name}
                          </span>
                        </div>
                        <div className="text-left shrink-0">
                          <span className="text-lg font-black text-emerald-600 block leading-tight tabular-nums" dir="ltr">
                            ₪{Math.round(diner.finalTotal).toLocaleString()}
                          </span>
                          <span className="text-[10px] text-slate-400 font-medium block">
                            כולל טיפ
                          </span>
                        </div>
                      </div>

                      {/* Dishes breakdown for this person */}
                      <div className="space-y-1 text-xs">
                        <div className="flex justify-between text-[11px] text-slate-500 font-medium tabular-nums">
                          <span>אוכל: <span dir="ltr">₪{Math.round(diner.foodTotal)}</span></span>
                          <span>טיפ: <span dir="ltr">₪{Math.round(diner.tipAmount)}</span></span>
                        </div>

                        <div className="space-y-1 pt-1 max-h-36 overflow-y-auto">
                          {diner.dishes.map(dish => (
                            <div
                              key={dish.dishId}
                              className="flex justify-between items-center text-[11px] bg-white border border-slate-200/70 rounded-lg px-2 py-1"
                            >
                              <span className="text-slate-800 font-bold truncate">
                                {dish.dishName}
                                {dish.count > 1 && (
                                  <span className="text-[10px] text-slate-400 font-normal mr-1 tabular-nums" dir="ltr">
                                    (1/{dish.count})
                                  </span>
                                )}
                              </span>
                              <span className="font-black text-blue-600 shrink-0 tabular-nums" dir="ltr">
                                ₪{Math.round(dish.sharePrice)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Direct WhatsApp Action & Reset */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={handleShareDishWhatsApp}
                className="c2s-btn-tap active:scale-[0.98] flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs sm:text-sm font-black transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer min-h-[46px]"
                title="פותח ישירות את וואטסאפ עם פירוט החשבון"
              >
                <Share2 size={16} />
                <span>{dishCopiedSuccess ? 'נפתח בוואטסאפ! ✓' : 'שתף ישירות בוואטסאפ'}</span>
              </button>

              <button
                onClick={handleCopyDishOnly}
                className="c2s-btn-tap active:scale-[0.98] px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 border border-slate-200 cursor-pointer min-h-[46px]"
                title="העתק ללוח בלבד"
              >
                <Copy size={15} />
                <span>העתק פירוט</span>
              </button>

              <button
                onClick={handleReset}
                className="c2s-btn-tap active:scale-[0.98] px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 border border-slate-200 shrink-0 cursor-pointer min-h-[46px]"
                title="איפוס והתחלת חשבון חדש"
              >
                <RotateCcw size={14} />
                <span>איפוס</span>
              </button>
            </div>
          </div>

        </div>
      )}

      {/* =================================================================== */}
      {/* MODE 2: PERSON-FIRST SPLIT (PRESERVED & ENHANCED) */}
      {/* =================================================================== */}
      {splitMode === 'person-first' && (
        <div className="space-y-4 sm:space-y-6">

          {/* 1. RESTAURANT RECEIPT VERIFICATION BOX */}
          <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 shadow-xs space-y-3 sm:space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <label className="text-xs sm:text-sm font-black text-slate-800 flex items-center gap-2">
                  <Receipt className="text-blue-600 shrink-0" size={18} />
                  <span>סכום חשבון כולל:</span>
                </label>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setIsReceiptScannerOpen(true)}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 rounded-xl text-xs font-bold transition-all shrink-0 shadow-2xs hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
                  title="סרוק את הקבלה במצלמה לקליטת הסכום והמנות"
                >
                  <Camera size={15} />
                  <span>סרוק קבלה</span>
                </button>

                <div className="relative flex-1 sm:w-48 sm:flex-none">
                  <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">₪</span>
                  <input
                    type="number"
                    value={receiptTotal}
                    onChange={e => setReceiptTotal(e.target.value)}
                    placeholder="סכום (₪)"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-8 pl-3 py-2 text-sm sm:text-base font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    dir="ltr"
                  />
                </div>
              </div>
            </div>

            {/* Verification Status Banner */}
            {hasReceipt && (
              <div className={`p-3 sm:p-4 rounded-xl sm:rounded-2xl border transition-all animate-in fade-in duration-300 ${
                isMissing 
                  ? 'bg-amber-50/90 border-amber-300 text-amber-950'
                  : isExact 
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                    : 'bg-rose-50 border-rose-300 text-rose-950'
              }`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    {isMissing ? (
                      <AlertTriangle className="text-amber-600 shrink-0" size={18} />
                    ) : isExact ? (
                      <CheckCircle2 className="text-emerald-600 shrink-0" size={18} />
                    ) : (
                      <AlertTriangle className="text-rose-600 shrink-0" size={18} />
                    )}
                    <div>
                      <h4 className="font-black text-xs sm:text-sm">
                        {isMissing && `חסרים ₪${difference.toFixed(0)} להשלמת החשבון`}
                        {isExact && `החשבון מאוזן במדויק (₪${receiptNum.toFixed(0)})`}
                        {isExceeded && `סכום המנות גבוה ב-₪${Math.abs(difference).toFixed(0)} מהחשבון`}
                      </h4>
                    </div>
                  </div>

                  {isMissing && (
                    <button
                      onClick={handleAutoAddMissingDifference}
                      className="w-full sm:w-auto px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs shrink-0 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus size={14} />
                      <span>חלק הפרש שווה</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 2. ADD DINER INPUT */}
          <div className="bg-slate-50 border border-slate-200 p-3 sm:p-5 rounded-2xl sm:rounded-3xl space-y-2.5">
            <h3 className="text-xs sm:text-sm font-black text-slate-800 flex items-center gap-2">
              <UserPlus className="text-blue-600 shrink-0" size={18} />
              <span>הוספת סועד לשולחן</span>
            </h3>

            <form onSubmit={handleAddDiner} className="flex gap-2">
              <input
                type="text"
                value={newDinerName}
                onChange={e => setNewDinerName(e.target.value)}
                placeholder="שם סועד"
                className="flex-1 min-w-0 bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs sm:text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                disabled={!newDinerName.trim()}
                className="px-3.5 sm:px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold rounded-xl text-xs sm:text-sm shadow-sm transition-all flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Plus size={16} />
                <span>הוסף סועד</span>
              </button>
            </form>
          </div>

          {/* 3. DINERS CARDS */}
          <div className="space-y-3 sm:space-y-4">
            <div className="flex justify-between items-center px-1">
              <h3 className="text-xs sm:text-sm font-black text-slate-800 flex items-center gap-2">
                <Users size={16} className="text-blue-600 shrink-0" />
                <span>סועדים ומנות ({diners.length} רשומים)</span>
              </h3>
              {diners.length > 0 && (
                <span className="text-[11px] sm:text-xs text-slate-400 font-medium">
                  סה״כ מנות: ₪{totalPersonalFood.toFixed(0)}
                </span>
              )}
            </div>

            {diners.length === 0 ? (
              <div className="text-center py-8 bg-white border border-dashed border-slate-300 rounded-2xl text-slate-400 text-xs sm:text-sm p-4">
                <Utensils size={28} className="mx-auto text-slate-300 mb-1.5" />
                <p className="font-bold text-slate-600">עדיין לא הוספת סועדים לשולחן</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
                {dinersSummary.map(diner => {
                  return (
                    <div 
                      key={diner.id}
                      className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 shadow-xs hover:border-blue-300 transition-all flex flex-col justify-between space-y-3 sm:space-y-4 overflow-hidden"
                    >
                      {/* Diner Header: Name, Total to Pay, Remove Diner */}
                      <div className="flex justify-between items-start gap-2 border-b border-slate-100 pb-2.5">
                        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-blue-50 text-blue-600 font-black text-sm sm:text-base flex items-center justify-center border border-blue-100 shrink-0">
                            {diner.name.slice(0, 1)}
                          </div>
                          <div className="min-w-0">
                            <h4 className="font-black text-sm sm:text-base text-slate-900 truncate">{diner.name}</h4>
                            <p className="text-[11px] sm:text-xs text-slate-400 font-medium truncate">
                              {diner.items.length} מנות אישיות
                              {diner.sharedFood > 0 && ` + ₪${Math.round(diner.sharedFood)} משותף`}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                          <div className="text-left">
                            <span className="text-[10px] text-slate-400 block font-bold leading-none mb-0.5">סה״כ:</span>
                            <span className="text-xl sm:text-2xl font-black text-emerald-600 block leading-none">
                              ₪{Math.round(diner.finalTotal)}
                            </span>
                          </div>
                          <button
                            onClick={() => handleRemoveDiner(diner.id)}
                            className="text-slate-300 hover:text-rose-500 hover:bg-rose-50 p-1.5 rounded-lg transition-colors cursor-pointer"
                            title="הסר סועד"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </div>

                      {/* Items Ordered by this person */}
                      <div className="space-y-1.5 sm:space-y-2">
                        <span className="text-[11px] sm:text-xs font-bold text-slate-600 block">
                          מה ש{diner.name} אכל/ה:
                        </span>

                        {diner.items.length === 0 ? (
                          <p className="text-xs text-slate-400 italic py-1.5">
                            טרם הוספת מנות. הוסף מטה ⬇️
                          </p>
                        ) : (
                          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                            {diner.items.map(dish => (
                              <div 
                                key={dish.id} 
                                className="flex justify-between items-center p-2 rounded-xl bg-slate-50 border border-slate-200/70 text-xs font-bold gap-2"
                              >
                                <span className="text-slate-800 truncate">{dish.name}</span>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-blue-600 font-black">₪{dish.price}</span>
                                  <button
                                    onClick={() => handleRemoveDishFromDiner(diner.id, dish.id)}
                                    className="text-slate-300 hover:text-rose-500 p-0.5 cursor-pointer"
                                  >
                                    <X size={13} />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Shared dishes contribution */}
                        {diner.sharedFood > 0 && (
                          <div className="flex justify-between items-center p-2 rounded-xl bg-indigo-50/70 border border-indigo-100 text-xs font-medium text-indigo-900 gap-2">
                            <span className="truncate">חלק במנות משותפות</span>
                            <span className="font-bold shrink-0">₪{Math.round(diner.sharedFood)}</span>
                          </div>
                        )}
                      </div>

                      {/* Inline Input to Add Dish for this Diner */}
                      <div className="bg-slate-50 p-2 sm:p-2.5 rounded-xl sm:rounded-2xl border border-slate-200/80 space-y-2">
                        <div className="flex gap-1.5 sm:gap-2">
                          <input
                            type="text"
                            value={dinerDishName[diner.id] || ''}
                            onChange={e => setDinerDishName(prev => ({ ...prev, [diner.id]: e.target.value }))}
                            placeholder="מנה (פיצה, פסטה...)"
                            className="flex-1 min-w-0 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-blue-500"
                            onKeyDown={e => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddDishToDiner(diner.id);
                              }
                            }}
                          />
                          <div className="relative w-16 sm:w-24 shrink-0">
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-bold">₪</span>
                            <input
                              type="number"
                              value={dinerDishPrice[diner.id] || ''}
                              onChange={e => setDinerDishPrice(prev => ({ ...prev, [diner.id]: e.target.value }))}
                              placeholder="מחיר"
                              className="w-full bg-white border border-slate-200 rounded-xl pr-5 pl-1.5 py-1.5 text-xs font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                              dir="ltr"
                              onKeyDown={e => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddDishToDiner(diner.id);
                                }
                              }}
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => handleAddDishToDiner(diner.id)}
                            className="px-2.5 sm:px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs shrink-0 flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Plus size={14} />
                            <span>הוסף</span>
                          </button>
                        </div>
                      </div>

                      {/* Diner Tip Selector & Subtotal Breakdown */}
                      <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="text-slate-500 font-medium text-[11px] sm:text-xs">
                          אוכל: <strong>₪{diner.totalFood.toFixed(0)}</strong> + טיפ: <strong>₪{diner.tipAmount.toFixed(0)}</strong>
                        </div>

                        <div className="flex items-center gap-1 flex-wrap">
                          <span className="text-[10px] text-slate-400 font-bold">טיפ:</span>
                          {[0, 10, 12, 15, 20].map(tipPct => (
                            <button
                              key={tipPct}
                              onClick={() => {
                                setDiners(prev => prev.map(d => d.id === diner.id ? { ...d, tipPercent: tipPct } : d));
                              }}
                              className={`px-1.5 sm:px-2 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                                diner.tipPercent === tipPct 
                                  ? 'bg-blue-600 text-white font-black' 
                                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                              }`}
                            >
                              {tipPct}%
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 4. SHARED DISHES (מנות משותפות) */}
          <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 shadow-xs space-y-3 sm:space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-xs sm:text-sm font-black text-slate-800 flex items-center gap-2">
                  <Utensils className="text-indigo-600 shrink-0" size={18} />
                  <span>מנות משותפות</span>
                </h3>
              </div>

              {sharedDishes.length > 0 && (
                <span className="text-xs font-bold text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded-xl self-start sm:self-auto">
                  סה״כ משותף: ₪{totalSharedFood} (₪{sharedPerDiner.toFixed(0)} לסועד)
                </span>
              )}
            </div>

            {/* Add Shared Dish Form */}
            <form onSubmit={handleAddSharedDish} className="space-y-2.5">
              <div className="flex gap-1.5 sm:gap-2">
                <input
                  type="text"
                  value={newSharedName}
                  onChange={e => setNewSharedName(e.target.value)}
                  placeholder="מנה משותפת (צ'יפס, יין, קינוח...)"
                  className="flex-1 min-w-0 bg-slate-50 border border-slate-200 rounded-xl px-2.5 sm:px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <div className="relative w-20 sm:w-28 shrink-0">
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-bold">₪</span>
                  <input
                    type="number"
                    value={newSharedPrice}
                    onChange={e => setNewSharedPrice(e.target.value)}
                    placeholder="מחיר"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-5 sm:pr-7 pl-1.5 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    dir="ltr"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!newSharedPrice}
                  className="px-3.5 sm:px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white rounded-xl text-xs font-bold transition-all shadow-xs shrink-0 flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus size={14} />
                  <span>הוסף</span>
                </button>
              </div>

              {/* Selector: מי חלק מהמנה? */}
              {diners.length > 1 && (
                <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200/80 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                    <span>מי חלק מהמנה?</span>
                    <span className="text-[10px] text-indigo-600 font-black">
                      {selectedSharedDiners.length === 0 || selectedSharedDiners.length === diners.length
                        ? 'מתחלק שווה בין כל השולחן'
                        : `מתחלק רק בין ${selectedSharedDiners.length} סועדים`}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 items-center">
                    <button
                      type="button"
                      onClick={() => setSelectedSharedDiners([])}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        selectedSharedDiners.length === 0
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      כל השולחן ({diners.length})
                    </button>

                    {diners.map(d => {
                      const isSelected = selectedSharedDiners.includes(d.id);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => {
                            setSelectedSharedDiners(prev => {
                              if (prev.includes(d.id)) {
                                return prev.filter(id => id !== d.id);
                              } else {
                                return [...prev, d.id];
                              }
                            });
                          }}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1 border cursor-pointer ${
                            isSelected
                              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300'
                          }`}
                        >
                          <span>{d.name}</span>
                          {isSelected && <Check size={11} className="stroke-[3]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </form>

            {/* Shared dishes list */}
            {sharedDishes.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {sharedDishes.map(dish => {
                  const isSpecific = dish.participantIds && dish.participantIds.length > 0 && dish.participantIds.length < diners.length;
                  const participantNames = isSpecific
                    ? diners.filter(d => dish.participantIds?.includes(d.id)).map(d => d.name).join(', ')
                    : 'כל השולחן';
                  const perPerson = isSpecific
                    ? Math.round(dish.price / (dish.participantIds?.length || 1))
                    : diners.length > 0 ? Math.round(dish.price / diners.length) : dish.price;

                  return (
                    <div 
                      key={dish.id} 
                      className="flex items-center gap-2 bg-indigo-50 border border-indigo-200 px-3 py-1.5 rounded-xl text-xs font-bold text-indigo-900 shadow-xs"
                    >
                      <div className="min-w-0">
                        <span>{dish.name}: ₪{dish.price}</span>
                        <span className="text-[10px] text-indigo-700 font-semibold block">
                          {isSpecific ? `חולקים: ${participantNames} (₪${perPerson} כ״א)` : `כל השולחן (₪${perPerson} כ״א)`}
                        </span>
                      </div>
                      <button
                        onClick={() => handleRemoveSharedDish(dish.id)}
                        className="text-indigo-400 hover:text-rose-600 p-1 cursor-pointer"
                        title="הסר מנה זו"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 5. CLEAN SUMMARY CARD */}
          <div className="bg-white border border-slate-200 p-4 sm:p-5 rounded-2xl sm:rounded-3xl shadow-xs space-y-4">
            {/* Totals Grid: אוכל, טיפ, סך הכל */}
            <div className="grid grid-cols-3 gap-2 sm:gap-3 text-center">
              <div className="bg-slate-50 border border-slate-100 rounded-xl p-2.5 sm:p-3">
                <span className="text-[11px] font-bold text-slate-400 block mb-0.5">אוכל</span>
                <span className="text-sm sm:text-base font-black text-slate-700" dir="ltr">
                  ₪{Math.round(totalFoodBill).toLocaleString()}
                </span>
              </div>
              <div className="bg-slate-50 border border-slate-100 rounded-xl p-2.5 sm:p-3">
                <span className="text-[11px] font-bold text-slate-400 block mb-0.5">טיפ</span>
                <span className="text-sm sm:text-base font-black text-slate-700" dir="ltr">
                  ₪{Math.round(totalTipBill).toLocaleString()}
                </span>
              </div>
              <div className="bg-blue-50 border border-blue-100 rounded-xl p-2.5 sm:p-3">
                <span className="text-[11px] font-bold text-blue-500 block mb-0.5">סה״כ לתשלום</span>
                <span className="text-base sm:text-lg font-black text-blue-700" dir="ltr">
                  ₪{Math.round(grandTotalBill).toLocaleString()}
                </span>
              </div>
            </div>

            {/* Diners breakdown: כמה כל אחד משלם */}
            {dinersSummary.length > 0 && (
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <span className="text-xs font-bold text-slate-500 block">חלוקה לפי סועד:</span>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {dinersSummary.map(d => (
                    <div key={d.id} className="bg-slate-50 border border-slate-200/80 rounded-xl p-2.5 flex justify-between items-center">
                      <span className="text-xs font-bold text-slate-800 truncate">{d.name}</span>
                      <span className="text-xs font-black text-emerald-600 shrink-0" dir="ltr">
                        ₪{Math.round(d.finalTotal).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Actions: Share directly to WhatsApp, Copy, & Reset */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={handleShareWhatsApp}
                className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white rounded-xl text-xs sm:text-sm font-black transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                title="פותח ישירות את וואטסאפ עם פירוט החשבון"
              >
                <Share2 size={16} />
                <span>{copiedSuccess ? 'נפתח בוואטסאפ! ✓' : 'שתף ישירות בוואטסאפ'}</span>
              </button>

              <button
                onClick={handleCopyPersonOnly}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 border border-slate-200 cursor-pointer"
                title="העתק ללוח בלבד"
              >
                <Copy size={15} />
                <span>העתק פירוט</span>
              </button>

              <button
                onClick={handleReset}
                className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 border border-slate-200 shrink-0 cursor-pointer"
                title="איפוס והתחלת חשבון חדש"
              >
                <RotateCcw size={14} />
                <span>איפוס</span>
              </button>
            </div>
          </div>

        </div>
      )}

      {/* =================================================================== */}
      {/* MODE 3: QUICK SIMPLE SPLIT (WITH WHATSAPP SHARE) */}
      {/* =================================================================== */}
      {splitMode === 'simple' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 animate-in fade-in duration-300">
          <div className="space-y-5">
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">סך החשבון (₪)</label>
              <input 
                type="number" 
                value={simpleAmount} 
                onChange={e => setSimpleAmount(e.target.value)} 
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold" 
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">מספר סועדים / משתתפים</label>
              <div className="flex items-center gap-4">
                <input 
                  type="range" 
                  min="1" 
                  max="20" 
                  value={simplePeople} 
                  onChange={e => setSimplePeople(e.target.value)} 
                  className="flex-1 accent-blue-600" 
                />
                <div className="w-12 text-center font-bold text-lg text-slate-800">{simplePeople}</div>
              </div>
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">אחוז טיפ ({simpleTipPercent}%)</label>
              <div className="flex gap-2">
                {[0, 10, 12, 15, 20].map(p => (
                  <button
                    key={p}
                    onClick={() => setSimpleTipPercent(p.toString())}
                    className={`flex-1 py-2 rounded-xl font-bold transition-colors cursor-pointer ${
                      parseInt(simpleTipPercent) === p ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {p}%
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-emerald-50 rounded-2xl p-6 border border-emerald-200 flex flex-col justify-between">
            <div>
              <div className="text-center mb-6">
                <h3 className="text-emerald-800 font-bold mb-1">כל אחד צריך לשלם</h3>
                <div className="text-5xl font-black text-emerald-600 mb-2">
                  ₪{Math.round(simplePerPerson).toLocaleString()}
                </div>
              </div>
              
              <div className="space-y-3 pt-4 border-t border-emerald-200/60">
                <div className="flex justify-between items-center text-emerald-800 font-medium">
                  <span>סך הכל טיפ:</span>
                  <span className="font-bold">₪{Math.round(simpleTipAmount).toLocaleString()}</span>
                </div>
                <div className="flex justify-between items-center text-emerald-800 font-medium">
                  <span>סך הכל חשבון (כולל הכל):</span>
                  <span className="font-bold">₪{Math.round(simpleGrandTotal).toLocaleString()}</span>
                </div>
              </div>
            </div>

            <div className="pt-6 border-t border-emerald-200/60 flex items-center gap-2">
              <button
                onClick={handleShareSimpleWhatsApp}
                className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white rounded-xl text-xs sm:text-sm font-black transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                title="שתף סיכום בוואטסאפ"
              >
                <Share2 size={16} />
                <span>{simpleCopiedSuccess ? 'נפתח בוואטסאפ! ✓' : 'שתף ישירות בוואטסאפ'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Receipt Scanner Modal */}
      <ReceiptScannerModal
        isOpen={isReceiptScannerOpen}
        onClose={() => setIsReceiptScannerOpen(false)}
        diners={
          splitMode === 'dish-first'
            ? allKnownDishDiners.map(name => ({ id: name, name }))
            : diners.map(d => ({ id: d.id, name: d.name }))
        }
        onAddDiner={handleAddDinerFromScanner}
        onApplyItems={handleApplyScannedReceipt}
      />
    </div>
  );
}
