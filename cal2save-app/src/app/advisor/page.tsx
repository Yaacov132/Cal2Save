'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Briefcase,
  Users,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Search,
  FileSpreadsheet,
  Download,
  Copy,
  Check,
  Plus,
  MessageCircle,
  ExternalLink,
  ChevronLeft,
  X,
  Sliders,
  DollarSign,
  ShieldCheck,
  Sparkles,
  HelpCircle,
  LayoutDashboard,
  Calendar,
  Info,
  UserCheck
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useApp } from '@/context/TransactionContext';
import AdvisorConnectExcelModal from '@/components/AdvisorConnectExcelModal';
import {
  AdvisorClientSummary,
  getAdvisorClients,
  updateAdvisorClientNote,
  buildClientCheckInWhatsApp
} from '@/services/advisorClientsService';
import { exportAdvisorExcel } from '@/services/advisorExcelService';

export default function AdvisorPage() {
  const router = useRouter();
  const { user, updateAdvisorProfile } = useAuth();
  const { transactions, sharedBudgets, goals, shifts, customCategories, currentMonth } = useApp();

  const [clients, setClients] = useState<AdvisorClientSummary[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'over_budget' | 'within_budget' | 'no_budget'>('all');
  const [copiedCode, setCopiedCode] = useState(false);

  // Deep-dive inspection modal state
  const [selectedClient, setSelectedClient] = useState<AdvisorClientSummary | null>(null);
  const [isDeepDiveOpen, setIsDeepDiveOpen] = useState(false);
  const [dossierMonth, setDossierMonth] = useState('2026-11');
  const [editingNote, setEditingNote] = useState('');
  const [noteSaved, setNoteSaved] = useState(false);

  // Add client instructions modal
  const [isAddClientOpen, setIsAddClientOpen] = useState(false);

  // Advisor Excel connection modal
  const [isExcelSettingsOpen, setIsExcelSettingsOpen] = useState(false);

  const advisorCode = user?.advisorCode || (user?.username ? `ADV-${user.username.toUpperCase()}` : 'COACH-PRO');
  const advisorFirmName = user?.advisorFirm || (user?.displayName ? `${user.displayName} - ייעוץ כלכלי` : 'משרד ליווי וייעוץ פיננסי');

  useEffect(() => {
    getAdvisorClients(user?.uid).then(setClients);
  }, [user?.uid]);

  // Ensure existing advisors always have their code registered in /advisors/{advisorCode}
  const syncedRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (!user?.uid || !user?.isAdvisor) return;
    const syncKey = `${user.uid}:${user.advisorCode || ''}`;
    if (syncedRef.current === syncKey) return;
    syncedRef.current = syncKey;
    updateAdvisorProfile({ isAdvisor: true, advisorCode: user.advisorCode }).catch(() => {});
  }, [user?.uid, user?.isAdvisor, user?.advisorCode]);

  const handleCopyCode = () => {
    navigator.clipboard.writeText(advisorCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2500);
  };

  const filteredClients = clients.filter(c => {
    const matchesSearch = c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          c.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          (c.phone && c.phone.includes(searchQuery));
    const matchesStatus = statusFilter === 'all' || c.budgetStatus === statusFilter;
    return matchesSearch && matchesStatus;
  });

  // KPI calculations with clear separation between Balance and Budget Status
  const totalClients = clients.length;
  const overBudgetClients = clients.filter(c => c.budgetStatus === 'over_budget').length;
  const balancedClients = clients.filter(c => c.budgetStatus === 'within_budget').length;
  const unbudgetedClients = clients.filter(c => c.budgetStatus === 'no_budget').length;
  const totalManagedVolume = clients.reduce((sum, c) => sum + c.totalIncome, 0);

  // Handle client deep-dive
  const handleOpenClient = (client: AdvisorClientSummary) => {
    setSelectedClient(client);
    setDossierMonth(client.activeMonth || '2026-11');
    setEditingNote(client.advisorNotes || '');
    setNoteSaved(false);
    setIsDeepDiveOpen(true);
  };

  const handleSaveNote = async () => {
    if (!selectedClient) return;
    await updateAdvisorClientNote(selectedClient.id, editingNote);
    setClients(prev => prev.map(c => c.id === selectedClient.id ? { ...c, advisorNotes: editingNote } : c));
    setNoteSaved(true);
    setTimeout(() => setNoteSaved(false), 2500);
  };

  // Handle downloading client excel for the specified month
  const handleExportClientExcel = async (client: AdvisorClientSummary, targetMonthStr?: string) => {
    const exportMonth = targetMonthStr || client.activeMonth || '2026-11';
    const [yearStr, monthNumStr] = exportMonth.split('-');
    const targetDate = new Date(Number(yearStr) || 2026, (Number(monthNumStr) || 11) - 1, 15);

    // Mock/live transactions for this client
    const clientTxs = client.recentTransactions && client.recentTransactions.length > 0
      ? client.recentTransactions.map((tx, idx) => ({
          id: `client-tx-${idx}`,
          amount: tx.amount,
          type: tx.type === 'income' ? 'Income' : 'Expense',
          category: tx.category,
          date: tx.date || `${exportMonth}-10`,
          paymentMethod: 'אשראי',
          merchant: tx.description
        }))
      : transactions;

    await exportAdvisorExcel(
      clientTxs,
      client.budgetLimit ? [{ category: 'כללי', limit: client.budgetLimit }] : sharedBudgets,
      goals,
      shifts,
      targetDate,
      customCategories,
      {
        advisorCode,
        clientName: client.name,
        clientEmail: client.email
      }
    );
  };

  return (
    <div className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-5 pb-24 md:pb-8 animate-in fade-in duration-300" dir="rtl">
      
      {/* Top Banner / Workspace Header */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-blue-900 rounded-3xl p-5 md:p-7 text-white shadow-xl relative overflow-hidden border border-slate-700/60">
        <div className="absolute top-0 left-0 w-96 h-96 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
        
        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="bg-blue-500/20 text-blue-300 border border-blue-400/40 text-[11px] font-black px-2.5 py-0.5 rounded-full flex items-center gap-1">
                <Briefcase size={12} />
                <span>Cal2Save Pro • פורטל יועצים</span>
              </span>
              <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 text-[11px] font-black px-2.5 py-0.5 rounded-full">
                {totalClients} לקוחות מנוהלים
              </span>
            </div>
            
            <h1 className="text-xl md:text-2xl font-black tracking-tight">
              {advisorFirmName}
            </h1>
            <p className="text-xs text-slate-300 max-w-xl leading-relaxed">
              דאשבורד מרכז למעקב תזרימי, חריגות תקציב והפקת דוחות אקסל מותאמים אישית ללקוחות שלך בזמן אמת.
            </p>
          </div>

          <div className="flex items-center gap-2 w-full md:w-auto">
            <Link
              href="/"
              className="flex-1 md:flex-none flex items-center justify-center gap-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-xs py-2.5 px-4 rounded-xl transition-all cursor-pointer backdrop-blur-sm shadow-xs"
            >
              <LayoutDashboard size={14} />
              <span>חזרה לדשבורד האישי שלי 🏠</span>
            </Link>

            <button
              onClick={() => setIsExcelSettingsOpen(true)}
              className="flex-1 md:flex-none flex items-center justify-center gap-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-black text-xs py-2.5 px-4 rounded-xl transition-all cursor-pointer shadow-md"
            >
              <FileSpreadsheet size={15} />
              <span>חיבור אקסל יועץ</span>
            </button>
          </div>
        </div>

        {/* Advisor Personal Code Header Box (Invite Link Removed) */}
        <div className="mt-5 pt-4 border-t border-white/10">
          <div className="bg-white/10 border border-white/15 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 backdrop-blur-sm">
            <div className="space-y-1">
              <span className="text-[11px] text-slate-300 font-bold block">
                קוד היועץ האישי שלך (שהלקוחות מזינים):
              </span>
              <div className="flex items-center gap-2.5 flex-wrap">
                <code className="text-lg md:text-xl font-mono font-black text-emerald-400 tracking-wider bg-black/30 px-3 py-1 rounded-xl border border-emerald-400/30">
                  {advisorCode}
                </code>
                <p className="text-xs text-blue-200">
                  שלח ללקוח את הקוד. הוא יזין אותו בלשונית ‘השתייכות ליועץ’.
                </p>
              </div>
            </div>

            <button
              onClick={handleCopyCode}
              className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 text-white font-black text-xs px-4 py-2 rounded-xl transition-all shrink-0 cursor-pointer shadow-xs"
            >
              {copiedCode ? <Check size={15} className="text-emerald-300" /> : <Copy size={15} />}
              <span>{copiedCode ? 'הקוד הועתק!' : 'העתק קוד'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* KPI Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-1 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-bold">
            <span>סך כל הלקוחות</span>
            <Users size={16} className="text-blue-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">{totalClients}</p>
          <span className="text-[10px] text-slate-400 block">במעקב פעיל החודש</span>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-1 shadow-2xs">
          <div className="flex items-center justify-between text-emerald-700 text-xs font-bold">
            <span>באיזון תקציבי</span>
            <CheckCircle2 size={16} className="text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-emerald-700">{balancedClients}</p>
          <span className="text-[10px] text-emerald-600/80 block">עומדים ביעדי התקציב ✨</span>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-1 shadow-2xs">
          <div className="flex items-center justify-between text-rose-700 text-xs font-bold">
            <span>בחריגה מתקציב</span>
            <AlertTriangle size={16} className="text-rose-600" />
          </div>
          <p className="text-2xl font-black text-rose-700">{overBudgetClients}</p>
          <span className="text-[10px] text-rose-600/80 block">דורשים מעקב ויישור ⚠️</span>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-1 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-bold">
            <span>מחזור הכנסות מנוהל</span>
            <DollarSign size={16} className="text-blue-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">₪{totalManagedVolume.toLocaleString()}</p>
          <span className="text-[10px] text-slate-400 block">סך הכנסות חודשיות</span>
        </div>

      </div>

      {/* Clients Management Section */}
      <div className="bg-white border border-slate-200/90 rounded-3xl p-5 shadow-xs space-y-4">
        
        {/* Search, Filter & Add Button Bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          
          <div className="relative flex-1 max-w-md">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="חיפוש לפי שם לקוח, אימייל או טלפון..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-4 py-2.5 text-xs text-slate-800 font-bold focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all placeholder:font-normal"
            />
            <Search size={16} className="absolute right-3 top-3 text-slate-400" />
          </div>

          {/* Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 text-xs font-bold">
            <button
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                statusFilter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              הכל ({clients.length})
            </button>
            <button
              onClick={() => setStatusFilter('over_budget')}
              className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                statusFilter === 'over_budget'
                  ? 'bg-rose-600 text-white'
                  : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
              }`}
            >
              בחריגה ({overBudgetClients})
            </button>
            <button
              onClick={() => setStatusFilter('within_budget')}
              className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                statusFilter === 'within_budget'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              }`}
            >
              במסגרת ({balancedClients})
            </button>
            <button
              onClick={() => setStatusFilter('no_budget')}
              className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                statusFilter === 'no_budget'
                  ? 'bg-slate-800 text-white'
                  : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
              }`}
            >
              ללא מסגרת ({unbudgetedClients})
            </button>

            <button
              onClick={() => setIsAddClientOpen(true)}
              className="mr-auto sm:mr-2 flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-black text-xs py-2 px-3.5 rounded-xl transition-colors cursor-pointer shadow-xs shrink-0"
            >
              <Plus size={14} />
              <span>הוסף לקוח</span>
            </button>
          </div>

        </div>

        {/* Clients List Cards */}
        <div className="grid grid-cols-1 gap-3">
          {filteredClients.map(client => {
            const hasPositiveIncome = client.totalIncome > 0;
            const savingsRateDisplay = hasPositiveIncome && client.savingsRate !== null && client.savingsRate !== undefined
              ? `${client.savingsRate.toFixed(1)}%`
              : '-';

            return (
              <div
                key={client.id}
                className="bg-slate-50/70 hover:bg-slate-50 border border-slate-200 rounded-2xl p-4 transition-all space-y-3"
              >
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  
                  {/* Client Info */}
                  <div className="flex items-center gap-3">
                    <div className={`w-11 h-11 rounded-2xl flex items-center justify-center text-white font-black text-sm shrink-0 shadow-xs ${
                      client.budgetStatus === 'over_budget'
                        ? 'bg-rose-600'
                        : client.budgetStatus === 'within_budget'
                        ? 'bg-gradient-to-br from-blue-600 to-indigo-600'
                        : 'bg-slate-700'
                    }`}>
                      {client.name.charAt(0)}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-black text-sm sm:text-base text-slate-900">{client.name}</h3>
                        
                        {/* Distinct Budget Status Badge */}
                        <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full ${
                          client.budgetStatus === 'over_budget'
                            ? 'bg-rose-100 text-rose-800'
                            : client.budgetStatus === 'within_budget'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}>
                          {client.budgetStatus === 'over_budget'
                            ? `חריגה מתקציב (₪${(client.overBudgetAmount || Math.abs(client.netSavings)).toLocaleString()}) ⚠️`
                            : client.budgetStatus === 'within_budget'
                            ? 'במסגרת התקציב ✨'
                            : 'ללא מסגרת תקציב ⏳'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5" dir="ltr">
                        {client.email} {client.phone ? `• ${client.phone}` : ''}
                      </p>
                    </div>
                  </div>

                  {/* Financial Stats Bar (Income, Expense, Balance, Savings Rate) */}
                  <div className="flex items-center gap-3 bg-white px-3.5 py-2 rounded-xl border border-slate-200/80 text-xs flex-wrap sm:flex-nowrap">
                    <div>
                      <span className="text-[10px] text-slate-400 block">הכנסות:</span>
                      <strong className="text-emerald-700 font-black">₪{client.totalIncome.toLocaleString()}</strong>
                    </div>
                    <div className="h-6 w-px bg-slate-200" />
                    <div>
                      <span className="text-[10px] text-slate-400 block">הוצאות:</span>
                      <strong className="text-slate-800 font-black">₪{client.totalExpenses.toLocaleString()}</strong>
                    </div>
                    <div className="h-6 w-px bg-slate-200" />
                    <div>
                      <span className="text-[10px] text-slate-400 block">מאזן:</span>
                      <strong className={`font-black ${client.netSavings >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                        {client.netSavings >= 0 ? '+' : ''}₪{client.netSavings.toLocaleString()}
                      </strong>
                    </div>
                    <div className="h-6 w-px bg-slate-200" />
                    <div>
                      <span className="text-[10px] text-slate-400 block">שיעור חיסכון:</span>
                      <strong className="text-blue-900 font-black">{savingsRateDisplay}</strong>
                    </div>
                  </div>

                </div>

                {/* Actions & Notes Footer */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-2 border-t border-slate-200/70 text-xs">
                  
                  <div className="flex items-center gap-1.5 text-slate-400 text-[11px] truncate">
                    <Clock size={13} />
                    <span>חודש: {client.activeMonth || '2026-11'} • סנכרון: {new Date(client.lastSyncAt).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}</span>
                    {client.advisorNotes && (
                      <span className="text-blue-700 font-bold mr-2 hidden md:inline">
                        • הערה: {client.advisorNotes}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleOpenClient(client)}
                      className="flex-1 sm:flex-none flex items-center justify-center gap-1 bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 font-bold px-3 py-1.5 rounded-xl transition-colors cursor-pointer shadow-2xs"
                    >
                      <Search size={13} className="text-blue-600" />
                      <span>צפה בתיק לקוח</span>
                    </button>

                    <button
                      onClick={() => handleExportClientExcel(client, client.activeMonth)}
                      className="flex-1 sm:flex-none flex items-center justify-center gap-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold px-3 py-1.5 rounded-xl transition-colors cursor-pointer border border-emerald-200 shadow-2xs"
                      title="הורד דוח אקסל בפורמט היועץ"
                    >
                      <FileSpreadsheet size={13} className="text-emerald-600" />
                      <span>הורד אקסל</span>
                    </button>

                    {client.phone && (
                      <a
                        href={buildClientCheckInWhatsApp(client, user?.displayName || advisorFirmName)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-xl transition-colors"
                        title="שלח הודעת וואטסאפ ללקוח"
                      >
                        <MessageCircle size={17} />
                      </a>
                    )}
                  </div>

                </div>
              </div>
            );
          })}

          {filteredClients.length === 0 && (
            <div className="text-center py-12 text-slate-400 space-y-2">
              <p className="text-sm font-bold">לא נמצאו לקוחות התואמים לחיפוש</p>
              <p className="text-xs">הזמן לקוחות חדשים להוריד את האפליקציה ולהזין את קוד היועץ שלך ({advisorCode})</p>
            </div>
          )}
        </div>

      </div>

      {/* ----------------- MODAL: CLIENT DOSSIER ("תיק לקוח") ----------------- */}
      {isDeepDiveOpen && selectedClient && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-sm animate-in fade-in"
          role="dialog"
          aria-modal="true"
          dir="rtl"
        >
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
            
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-blue-600 text-white flex items-center justify-center font-black">
                  {selectedClient.name.charAt(0)}
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">תיק לקוח: {selectedClient.name}</h3>
                  <p className="text-xs text-slate-500">
                    {selectedClient.email} {selectedClient.phone ? `• ${selectedClient.phone}` : ''}
                  </p>
                </div>
              </div>
              
              <div className="flex items-center gap-2">
                {/* Month Picker in Dossier */}
                <select
                  value={dossierMonth}
                  onChange={(e) => setDossierMonth(e.target.value)}
                  className="bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none focus:ring-1 focus:ring-blue-500"
                >
                  <option value="2026-11">נובמבר 2026</option>
                  <option value="2026-10">אוקטובר 2026</option>
                  <option value="2026-09">ספטמבר 2026</option>
                </select>

                <button
                  onClick={() => setIsDeepDiveOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Modal Content */}
            <div className="p-5 overflow-y-auto space-y-4 flex-1 text-right text-slate-800 text-xs">
              
              {/* Financial Metrics Overview */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200">
                  <span className="text-slate-400 text-[10px] block">סך הכנסות:</span>
                  <strong className="text-emerald-700 text-sm font-black">₪{selectedClient.totalIncome.toLocaleString()}</strong>
                </div>
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200">
                  <span className="text-slate-400 text-[10px] block">סך הוצאות:</span>
                  <strong className="text-slate-900 text-sm font-black">₪{selectedClient.totalExpenses.toLocaleString()}</strong>
                </div>
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200">
                  <span className="text-slate-400 text-[10px] block">מאזן חודשי:</span>
                  <strong className={`text-sm font-black ${selectedClient.netSavings >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                    {selectedClient.netSavings >= 0 ? '+' : ''}₪{selectedClient.netSavings.toLocaleString()}
                  </strong>
                </div>
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200">
                  <span className="text-slate-400 text-[10px] block">שיעור חיסכון:</span>
                  <strong className="text-blue-900 text-sm font-black">
                    {selectedClient.totalIncome > 0 && selectedClient.savingsRate !== null && selectedClient.savingsRate !== undefined
                      ? `${selectedClient.savingsRate.toFixed(1)}%`
                      : '-'}
                  </strong>
                </div>
              </div>

              {/* Budget Limit vs Execution */}
              <div className="p-3.5 bg-blue-50/50 border border-blue-200 rounded-2xl flex items-center justify-between text-xs">
                <div>
                  <span className="text-slate-500 font-bold block text-[10.5px]">סטטוס מסגרת תקציב:</span>
                  <strong className={`font-black ${
                    selectedClient.budgetStatus === 'over_budget'
                      ? 'text-rose-700'
                      : selectedClient.budgetStatus === 'within_budget'
                      ? 'text-emerald-700'
                      : 'text-slate-700'
                  }`}>
                    {selectedClient.budgetStatus === 'over_budget'
                      ? `חריגה של ₪${(selectedClient.overBudgetAmount || Math.abs(selectedClient.netSavings)).toLocaleString()} ממסגרת התקציב`
                      : selectedClient.budgetStatus === 'within_budget'
                      ? `עומד במסגרת התקציב (הגבלה: ₪${(selectedClient.budgetLimit || 0).toLocaleString()})`
                      : 'הלקוח טרם הגדיר מסגרת תקציב חודשית'}
                  </strong>
                </div>
                <span className="text-[10.5px] text-slate-400">חודש נבחר: {dossierMonth}</span>
              </div>

              {/* Category Breakdown */}
              {selectedClient.categoryBreakdown && selectedClient.categoryBreakdown.length > 0 && (
                <div className="bg-slate-50/70 border border-slate-200 rounded-2xl p-4 space-y-2.5">
                  <h4 className="font-black text-slate-900 text-xs flex items-center justify-between">
                    <span>פילוח קטגוריות מובילות ({dossierMonth}):</span>
                    <span className="text-slate-400 text-[10px] font-normal">לפי אחוז מסך ההוצאות</span>
                  </h4>
                  <div className="space-y-2">
                    {selectedClient.categoryBreakdown.map(cat => (
                      <div key={cat.category} className="space-y-1">
                        <div className="flex justify-between text-[11px] font-bold">
                          <span>{cat.category}</span>
                          <span className="text-slate-600">₪{cat.amount.toLocaleString()} ({cat.pct}%)</span>
                        </div>
                        <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-600 rounded-full transition-all"
                            style={{ width: `${Math.min(cat.pct * 1.5, 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Recent Transactions List */}
              {selectedClient.recentTransactions && selectedClient.recentTransactions.length > 0 && (
                <div className="bg-slate-50/70 border border-slate-200 rounded-2xl p-4 space-y-2">
                  <h4 className="font-black text-slate-900 text-xs">תנועות אחרונות שנקלטו:</h4>
                  <div className="divide-y divide-slate-100 max-h-40 overflow-y-auto">
                    {selectedClient.recentTransactions.map((tx, idx) => (
                      <div key={idx} className="py-2 flex items-center justify-between text-xs">
                        <div>
                          <p className="font-bold text-slate-800">{tx.description}</p>
                          <span className="text-[10px] text-slate-400">{tx.date} • {tx.category}</span>
                        </div>
                        <span className={`font-black ${tx.type === 'income' ? 'text-emerald-700' : 'text-slate-900'}`}>
                          {tx.type === 'income' ? '+' : '-'}₪{tx.amount.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Advisor Notes Box */}
              <div className="bg-blue-50/60 border border-blue-200 rounded-2xl p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="font-black text-blue-950 text-xs">הערות ליווי ומשימות ללקוח:</h4>
                  {noteSaved && (
                    <span className="text-[10px] text-emerald-700 font-bold flex items-center gap-1">
                      <Check size={12} /> נשמר בהצלחה
                    </span>
                  )}
                </div>
                <textarea
                  rows={3}
                  value={editingNote}
                  onChange={(e) => setEditingNote(e.target.value)}
                  placeholder="כתוב כאן דגשים פיננסיים, המלצות לחיסכון או משימות לפגישה הקרובה..."
                  className="w-full bg-white border border-blue-200 rounded-xl p-2.5 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
                />
                <div className="flex justify-end">
                  <button
                    onClick={handleSaveNote}
                    className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer"
                  >
                    שמור הערה
                  </button>
                </div>
              </div>

            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between shrink-0">
              <button
                onClick={() => handleExportClientExcel(selectedClient, dossierMonth)}
                className="flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs px-4 py-2 rounded-xl transition-colors cursor-pointer shadow-xs"
              >
                <Download size={14} />
                <span>הורד דוח אקסל מלא ({dossierMonth})</span>
              </button>
              <button
                onClick={() => setIsDeepDiveOpen(false)}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs rounded-xl cursor-pointer"
              >
                סגור
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ----------------- MODAL: ADD CLIENT GUIDE (Redirect to Code & Instructions) ----------------- */}
      {isAddClientOpen && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-sm animate-in fade-in"
          role="dialog"
          aria-modal="true"
          dir="rtl"
        >
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-md p-6 space-y-5 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <UserCheck size={18} className="text-blue-600" />
                <h3 className="font-black text-sm text-slate-900">צירוף לקוח חדש לתיק הליווי</h3>
              </div>
              <button onClick={() => setIsAddClientOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4 text-xs text-slate-700">
              <p className="leading-relaxed">
                צירוף לקוחות לתיק הליווי מתבצע באופן מאובטח ישירות דרך האפליקציה של הלקוח:
              </p>

              {/* Advisor Code Box */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
                <span className="text-[10px] text-slate-500 font-bold block">קוד היועץ האישי למסירה ללקוח:</span>
                <div className="flex items-center justify-between gap-2">
                  <code className="text-base font-mono font-black text-blue-900 bg-white px-3 py-1.5 rounded-xl border border-slate-200">
                    {advisorCode}
                  </code>
                  <button
                    onClick={handleCopyCode}
                    className="flex items-center gap-1 bg-blue-600 hover:bg-blue-700 text-white font-bold px-3 py-1.5 rounded-xl transition-colors cursor-pointer"
                  >
                    {copiedCode ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copiedCode ? 'הועתק!' : 'העתק קוד'}</span>
                  </button>
                </div>
              </div>

              {/* Instructions steps */}
              <div className="space-y-2 bg-blue-50/50 border border-blue-100 rounded-2xl p-4">
                <h4 className="font-black text-blue-950 text-xs">הוראות פשוטות להעברה ללקוח:</h4>
                <ol className="pr-4 space-y-1.5 list-decimal text-slate-600 leading-relaxed">
                  <li>הלקוח פותח את אפליקציית Cal2Save.</li>
                  <li>נכנס לתפריט שלושת הפסים ובוחר ב-<strong>״השתייכות ליועץ״</strong>.</li>
                  <li>מזין את שמך: <strong>{advisorFirmName || user?.displayName}</strong> ואת הקוד: <strong>{advisorCode}</strong>.</li>
                  <li>לוחץ ״הצטרף ליועץ״ ומאשר את השיתוף.</li>
                </ol>
              </div>

              <p className="text-[11px] text-emerald-700 font-bold flex items-center gap-1.5">
                <CheckCircle2 size={14} />
                <span>הלקוח יופיע כאן אוטומטית ברשימת הלקוחות עם כל נתוניו!</span>
              </p>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setIsAddClientOpen(false)}
                className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer"
              >
                הבנתי, תודה
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Advisor Connect Excel Modal instance */}
      {isExcelSettingsOpen && (
        <AdvisorConnectExcelModal
          isOpen={isExcelSettingsOpen}
          onClose={() => setIsExcelSettingsOpen(false)}
          advisorCode={advisorCode}
          onTemplateSaved={() => {
            getAdvisorClients(user?.uid).then(setClients);
          }}
        />
      )}

    </div>
  );
}
