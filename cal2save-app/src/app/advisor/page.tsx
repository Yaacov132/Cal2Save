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
  UserCheck,
  ChevronRight,
  UserMinus,
  Loader2,
  Wallet
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useApp } from '@/context/TransactionContext';
import AdvisorConnectExcelModal from '@/components/AdvisorConnectExcelModal';
import AdvisorTasksPanel from '@/components/AdvisorTasksPanel';
import {
  AdvisorClientSummary,
  AdvisorClientMonth,
  getAdvisorClients,
  subscribeAdvisorClients,
  subscribeClientMonths,
  currentMonthKey,
  updateAdvisorClientNote,
  buildClientCheckInWhatsApp,
  describeAdvisorWriteError,
  removeClientFromAdvisor
} from '@/services/advisorClientsService';
import AdvisorClientAnalysis from '@/components/AdvisorClientAnalysis';

function formatMonthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return month;
  return new Date(y, m - 1, 1).toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });
}

function formatSyncTime(iso?: string): string {
  if (!iso) return 'טרם סונכרן';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? 'טרם סונכרן' : d.toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' });
}
import { exportAdvisorExcel } from '@/services/advisorExcelService';

export default function AdvisorPage() {
  const router = useRouter();
  const { user, loading: authLoading, updateAdvisorProfile } = useAuth();
  const { transactions, sharedBudgets, goals, shifts, customCategories, currentMonth } = useApp();

  const [clients, setClients] = useState<AdvisorClientSummary[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'over_budget' | 'within_budget' | 'no_budget'>('all');
  const [copiedCode, setCopiedCode] = useState(false);

  // Deep-dive inspection modal state
  const [selectedClient, setSelectedClient] = useState<AdvisorClientSummary | null>(null);
  const [isDeepDiveOpen, setIsDeepDiveOpen] = useState(false);
  const [dossierMonth, setDossierMonth] = useState(currentMonthKey());
  const [clientMonths, setClientMonths] = useState<Record<string, AdvisorClientMonth>>({});
  const [editingNote, setEditingNote] = useState('');
  const [noteSaved, setNoteSaved] = useState(false);
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [removedNotice, setRemovedNotice] = useState<string | null>(null);

  // Add client instructions modal
  const [isAddClientOpen, setIsAddClientOpen] = useState(false);

  // Advisor Excel connection modal
  const [isExcelSettingsOpen, setIsExcelSettingsOpen] = useState(false);

  // Only show a code that is actually registered in /advisors (it is generated automatically).
  // A made-up fallback here used to show advisors a code that clients could not find.
  const advisorCode = user?.advisorCode || '';
  const advisorCodeLabel = advisorCode || 'יוצר קוד...';
  const advisorFirmName = user?.advisorFirm || (user?.displayName ? `${user.displayName} - ייעוץ כלכלי` : 'משרד ליווי וייעוץ פיננסי');

  // Route & Role Guard: redirect unauthenticated or non-advisor accounts away from client portal
  useEffect(() => {
    if (!authLoading && (!user || !user.isAdvisor)) {
      router.replace('/');
    }
  }, [authLoading, user, router]);

  // Live client list: updates as soon as a client's app syncs
  useEffect(() => {
    if (authLoading || !user?.uid || !user?.isAdvisor) return;
    let unsub: (() => void) | null = null;
    try {
      unsub = subscribeAdvisorClients(user.uid, setClients);
    } catch (e) {
      console.warn('Advisor clients subscribe notice:', e);
      getAdvisorClients(user.uid).then(setClients);
    }
    return () => { if (unsub) unsub(); };
  }, [authLoading, user?.uid, user?.isAdvisor]);

  // Keep the open dossier in step with the live list
  useEffect(() => {
    if (!selectedClient) return;
    const fresh = clients.find(c => c.id === selectedClient.id);
    if (fresh && fresh !== selectedClient) setSelectedClient(fresh);
  }, [clients]);

  // Month history of the open client (live)
  const openLinkId = isDeepDiveOpen && selectedClient?.clientUid ? selectedClient.id : null;
  useEffect(() => {
    if (!openLinkId) return;
    return subscribeClientMonths(openLinkId, setClientMonths);
  }, [openLinkId]);

  const dossierMonthOptions = React.useMemo(() => {
    const set = new Set<string>(Object.keys(clientMonths));
    set.add(currentMonthKey());
    if (selectedClient?.activeMonth) set.add(selectedClient.activeMonth);
    return Array.from(set).sort().reverse();
  }, [clientMonths, selectedClient?.activeMonth]);

  // Data shown for the chosen month: month history first, then the link summary for its own month
  const dossierView: AdvisorClientMonth | null = React.useMemo(() => {
    if (!selectedClient) return null;
    if (clientMonths[dossierMonth]) return clientMonths[dossierMonth];
    if (dossierMonth === selectedClient.activeMonth) {
      return {
        month: dossierMonth,
        totalIncome: selectedClient.totalIncome,
        totalExpenses: selectedClient.totalExpenses,
        netSavings: selectedClient.netSavings,
        savingsRate: selectedClient.savingsRate ?? null,
        budgetLimit: selectedClient.budgetLimit || 0,
        budgetStatus: selectedClient.budgetStatus,
        overBudgetAmount: selectedClient.overBudgetAmount || 0,
        transactionsCount: selectedClient.transactionsCount,
        categoryBreakdown: selectedClient.categoryBreakdown || [],
        transactions: selectedClient.recentTransactions || []
      };
    }
    return null;
  }, [clientMonths, dossierMonth, selectedClient]);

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
    if (!advisorCode) return;
    navigator.clipboard.writeText(advisorCode).catch(() => {});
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
  const handleOpenClient = (client: AdvisorClientSummary, fromUrl = false) => {
    setConfirmRemove(false);
    setRemoveError(null);
    setRemovedNotice(null);
    if (!fromUrl && typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('client', client.id);
      window.history.pushState({ advisorClient: client.id }, '', url.toString());
      window.scrollTo({ top: 0 });
    }
    setSelectedClient(client);
    setDossierMonth(currentMonthKey());
    setClientMonths({});
    setEditingNote(client.advisorNotes || '');
    setNoteSaved(false);
    setNoteError(null);
    setIsDeepDiveOpen(true);
  };

  // Close the client file. With pushState history, going back keeps the browser's back button in step.
  const handleCloseClient = () => {
    if (typeof window !== 'undefined' && new URL(window.location.href).searchParams.has('client')) {
      if (window.history.state && window.history.state.advisorClient) {
        window.history.back();
        return;
      }
      const url = new URL(window.location.href);
      url.searchParams.delete('client');
      window.history.replaceState(null, '', url.toString());
    }
    setIsDeepDiveOpen(false);
  };

  // Browser back/forward: open or close the client file to match ?client=
  useEffect(() => {
    const onPop = () => {
      const id = new URL(window.location.href).searchParams.get('client');
      if (!id) { setIsDeepDiveOpen(false); return; }
      const c = clients.find(x => x.id === id);
      if (c) handleOpenClient(c, true);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [clients]);

  // Opening /advisor?client=<id> directly (refresh or shared link) opens that client's file
  const urlOpenedRef = React.useRef(false);
  useEffect(() => {
    if (urlOpenedRef.current || clients.length === 0 || typeof window === 'undefined') return;
    const id = new URL(window.location.href).searchParams.get('client');
    if (!id) return;
    const c = clients.find(x => x.id === id);
    if (c) {
      urlOpenedRef.current = true;
      handleOpenClient(c, true);
    }
  }, [clients]);

  // Advisor removes the client from the advisor space: ends the link only (no data is deleted)
  const handleRemoveClient = async () => {
    if (!selectedClient || removing) return;
    setRemoving(true);
    setRemoveError(null);
    try {
      await removeClientFromAdvisor(selectedClient.id);
      const name = selectedClient.name;
      setClients(prev => prev.filter(c => c.id !== selectedClient.id));
      setConfirmRemove(false);
      handleCloseClient();
      setRemovedNotice(`${name} הוסר/ה מרשימת הלקוחות שלך. הגישה לנתונים הופסקה, והנתונים של הלקוח נשארו אצלו.`);
    } catch (err: any) {
      console.warn('Remove client failed:', err);
      setRemoveError('הלקוח לא הוסר. ' + describeAdvisorWriteError(err));
    } finally {
      setRemoving(false);
    }
  };

  const handleSaveNote = async () => {
    if (!selectedClient || noteSaving) return;
    setNoteError(null);
    setNoteSaving(true);
    try {
      // Real linked clients have a clientUid; demo families live only in local cache
      await updateAdvisorClientNote(selectedClient.id, editingNote, Boolean(selectedClient.clientUid));
      setClients(prev => prev.map(c => c.id === selectedClient.id ? { ...c, advisorNotes: editingNote } : c));
      setSelectedClient(prev => prev ? { ...prev, advisorNotes: editingNote } : prev);
      setNoteSaved(true);
      setTimeout(() => setNoteSaved(false), 2500);
    } catch (err: any) {
      console.warn('Save advisor note failed:', err);
      const code = String(err?.code || '');
      const message = String(err?.message || '').slice(0, 160);
      const raw = [code, message].filter(Boolean).join(': ');
      setNoteError(
        'ההערה לא נשמרה ולכן הלקוח לא יראה אותה. בדוק את החיבור ונסה שוב.\n' +
        describeAdvisorWriteError(err) +
        (raw ? ` [${raw}]` : '')
      );
    } finally {
      setNoteSaving(false);
    }
  };

  // Handle downloading client excel for the specified month
  const handleExportClientExcel = async (client: AdvisorClientSummary, targetMonthStr?: string) => {
    const exportMonth = targetMonthStr || client.activeMonth || currentMonthKey();
    const [yearStr, monthNumStr] = exportMonth.split('-');
    const targetDate = new Date(Number(yearStr) || 2026, (Number(monthNumStr) || 11) - 1, 15);

    // Mock/live transactions for this client
    const monthTxs = (client.id === selectedClient?.id && clientMonths[exportMonth]?.transactions)
      || (exportMonth === client.activeMonth ? client.recentTransactions : undefined);
    const clientTxs = monthTxs && monthTxs.length > 0
      ? monthTxs.map((tx, idx) => ({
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
        advisorCode: advisorCode || 'DEFAULT',
        clientName: client.name,
        clientEmail: client.email
      }
    );
  };

  // Budget lines of the month shown (the client's budget categories and what was spent in each)
  const budgetLines = (dossierView?.budgets && dossierView.budgets.length > 0)
    ? dossierView.budgets
    : (dossierMonth === selectedClient?.activeMonth ? (selectedClient?.budgets || []) : []);

  // The client file ("תיק לקוח") as its own page
  const renderClientFile = (client: AdvisorClientSummary) => {
    const selectedClient = client;
    const budgetTotal = budgetLines.reduce((sum, b) => sum + (Number(b.limit) || 0), 0);
    const budgetSpent = budgetLines.reduce((sum, b) => sum + (Number(b.spent) || 0), 0);
    const budgetRemaining = budgetTotal - budgetSpent;
    const unbudgetedSpent = Math.max(0, (dossierView?.totalExpenses || 0) - budgetSpent);
    return (
      <div className="space-y-4" dir="rtl">
        {/* Page header */}
        <div className="bg-white border border-slate-200 rounded-3xl p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={handleCloseClient}
              className="c2s-btn-tap active:scale-[0.98] flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl px-3 py-2 min-h-[40px] cursor-pointer shrink-0"
            >
              <ChevronRight size={16} />
              <span>לכל הלקוחות</span>
            </button>
            <div className="w-10 h-10 rounded-2xl bg-blue-600 text-white flex items-center justify-center font-black shrink-0">
              {selectedClient.name.charAt(0)}
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-lg font-black text-slate-900 truncate">תיק לקוח: {selectedClient.name}</h1>
              <p className="text-xs text-slate-500 truncate" dir="ltr">
                {selectedClient.email} {selectedClient.phone ? `• ${selectedClient.phone}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <select
              value={dossierMonth}
              onChange={(e) => setDossierMonth(e.target.value)}
              className="bg-white border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 min-h-[40px] cursor-pointer"
            >
              {dossierMonthOptions.map(m => (
                <option key={m} value={m}>{formatMonthLabel(m)}</option>
              ))}
            </select>
            <button
              onClick={() => handleExportClientExcel(selectedClient, dossierMonth)}
              className="c2s-btn-tap active:scale-[0.98] flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs px-3.5 py-2 rounded-xl transition-all cursor-pointer min-h-[40px]"
            >
              <Download size={14} />
              <span>אקסל</span>
            </button>
          </div>
        </div>

        <div className="text-right text-slate-800 text-xs space-y-4">
          <p className="text-[10.5px] text-slate-400">
            סנכרון אחרון מהלקוח: <span dir="ltr" className="tabular-nums">{formatSyncTime(selectedClient.lastSyncAt)}</span>
            {selectedClient.shareHistory !== 'full_history' && ' • הלקוח משתף את השנה הנוכחית בלבד'}
          </p>

          {!dossierView ? (
            <div className="p-6 bg-slate-50 border border-slate-200 rounded-2xl text-center text-slate-500 font-bold">
              אין נתונים לחודש {formatMonthLabel(dossierMonth)}. הנתונים יופיעו אחרי שהלקוח יפתח את האפליקציה.
            </div>
          ) : (
          <>
              {/* Financial Metrics Overview */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center tabular-nums">
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200">
                  <span className="text-slate-400 text-[10px] block">סך הכנסות:</span>
                  <strong className="text-emerald-700 text-sm font-black" dir="ltr">₪{dossierView.totalIncome.toLocaleString()}</strong>
                </div>
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200">
                  <span className="text-slate-400 text-[10px] block">סך הוצאות:</span>
                  <strong className="text-slate-900 text-sm font-black" dir="ltr">₪{dossierView.totalExpenses.toLocaleString()}</strong>
                </div>
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200">
                  <span className="text-slate-400 text-[10px] block">מאזן חודשי:</span>
                  <strong className={`text-sm font-black ${dossierView.netSavings >= 0 ? 'text-emerald-700' : 'text-rose-600'}`} dir="ltr">
                    {dossierView.netSavings >= 0 ? '+' : ''}₪{dossierView.netSavings.toLocaleString()}
                  </strong>
                </div>
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200">
                  <span className="text-slate-400 text-[10px] block">שיעור חיסכון:</span>
                  <strong className="text-blue-900 text-sm font-black" dir="ltr">
                    {dossierView.totalIncome > 0 && dossierView.savingsRate !== null && dossierView.savingsRate !== undefined
                      ? `${dossierView.savingsRate.toFixed(1)}%`
                      : '-'}
                  </strong>
                </div>
              </div>


              {/* Client budget: total and every budget category with what was spent in it */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                <h4 className="font-black text-slate-900 text-sm flex items-center gap-2">
                  <Wallet size={16} className="text-blue-600" />
                  <span>תקציב הלקוח ({formatMonthLabel(dossierMonth)})</span>
                </h4>
                {budgetLines.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    {dossierView.budgetLimit > 0
                      ? <>מסגרת תקציב כוללת: <span dir="ltr" className="font-black tabular-nums">₪{dossierView.budgetLimit.toLocaleString()}</span>. פירוט לפי קטגוריות יופיע אחרי שהלקוח יפתח את הגרסה החדשה של האפליקציה.</>
                      : 'הלקוח עדיין לא הגדיר תקציב לפי קטגוריות.'}
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                      <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-slate-400 text-[10px] block">תקציב כולל</span>
                        <strong className="text-slate-900 font-black" dir="ltr">₪{budgetTotal.toLocaleString()}</strong>
                      </div>
                      <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-slate-400 text-[10px] block">יצא מהתקציב</span>
                        <strong className="text-slate-900 font-black" dir="ltr">₪{budgetSpent.toLocaleString()}</strong>
                      </div>
                      <div className={`p-2.5 rounded-xl border ${budgetRemaining < 0 ? 'bg-rose-50 border-rose-200' : 'bg-emerald-50 border-emerald-200'}`}>
                        <span className="text-slate-400 text-[10px] block">{budgetRemaining < 0 ? 'חריגה' : 'נשאר'}</span>
                        <strong className={`font-black ${budgetRemaining < 0 ? 'text-rose-700' : 'text-emerald-700'}`} dir="ltr">₪{Math.abs(budgetRemaining).toLocaleString()}</strong>
                      </div>
                    </div>
                    <div className="space-y-2.5">
                      {budgetLines.map(b => {
                        const limit = Number(b.limit) || 0;
                        const spent = Number(b.spent) || 0;
                        const pct = limit > 0 ? Math.round((spent / limit) * 100) : (spent > 0 ? 100 : 0);
                        const over = limit > 0 ? spent > limit : spent > 0;
                        return (
                          <div key={b.category} className="space-y-1">
                            <div className="flex justify-between gap-2 text-[11.5px] font-bold tabular-nums">
                              <span className="truncate">{b.category}</span>
                              <span className={over ? 'text-rose-700' : 'text-slate-600'} dir="ltr">
                                ₪{spent.toLocaleString()} / ₪{limit.toLocaleString()}
                                <span className="text-[10px] font-medium"> ({pct}%)</span>
                              </span>
                            </div>
                            <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${over ? 'bg-rose-500' : pct >= 80 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                                style={{ width: `${Math.min(pct, 100)}%` }}
                              />
                            </div>
                            <p className={`text-[10px] ${over ? 'text-rose-600 font-bold' : 'text-slate-400'}`}>
                              {over ? `חריגה של ₪${(spent - limit).toLocaleString()}` : `נשאר ₪${(limit - spent).toLocaleString()}`}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                    {unbudgetedSpent > 0 && (
                      <p className="text-[11px] text-amber-700 font-bold bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                        הוצאות מחוץ לתקציב: <span dir="ltr" className="tabular-nums">₪{unbudgetedSpent.toLocaleString()}</span>
                      </p>
                    )}
                  </>
                )}
              </div>

              {/* Analysis like the app's analytics page: pie, month vs month, weekly */}
              <AdvisorClientAnalysis month={dossierMonth} view={dossierView} months={clientMonths} />

              {/* Month Transactions List */}
              {dossierView.transactions && dossierView.transactions.length > 0 && (
                <div className="bg-slate-50/70 border border-slate-200 rounded-2xl p-4 space-y-2">
                  <h4 className="font-black text-slate-900 text-xs">
                    תנועות החודש (<span className="tabular-nums">{dossierView.transactionsCount || dossierView.transactions.length}</span>)
                    {dossierView.transactions.length < (dossierView.transactionsCount || 0) && (
                      <span className="text-slate-400 font-normal text-[10px]"> • מוצגות {dossierView.transactions.length} האחרונות</span>
                    )}
                  </h4>
                  <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                    {dossierView.transactions.map((tx, idx) => (
                      <div key={idx} className="py-2 flex items-center justify-between text-xs tabular-nums">
                        <div>
                          <p className="font-bold text-slate-800">{tx.description}</p>
                          <span className="text-[10px] text-slate-400"><span dir="ltr">{tx.date ? new Date(tx.date).toLocaleDateString('he-IL') : ''}</span> • {tx.category}</span>
                        </div>
                        <span className={`font-black ${tx.type === 'income' ? 'text-emerald-700' : 'text-slate-900'}`} dir="ltr">
                          {tx.type === 'income' ? '+' : '-'}₪{tx.amount.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
          </>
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
                <p className="text-[10.5px] text-blue-800/80 leading-relaxed">
                  {selectedClient.clientUid
                    ? 'הלקוח רואה את ההערות האלה בעמוד "השתייכות ליועץ" שלו (לקריאה בלבד).'
                    : 'לקוח לדוגמה: ההערה נשמרת רק במכשיר הזה.'}
                </p>
                <textarea
                  rows={3}
                  maxLength={5000}
                  value={editingNote}
                  onChange={(e) => { setEditingNote(e.target.value); setNoteError(null); }}
                  placeholder="כתוב כאן דגשים פיננסיים, המלצות לחיסכון או משימות לפגישה הקרובה..."
                  className="w-full bg-white border border-blue-200 rounded-xl p-2.5 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
                />
                {noteError && (
                  <p className="text-[11px] text-rose-700 font-bold bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5 whitespace-pre-line break-words">
                    {noteError}
                  </p>
                )}
                <div className="flex justify-end">
                  <button
                    onClick={handleSaveNote}
                    disabled={noteSaving}
                    className="c2s-btn-tap active:scale-[0.98] px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-xs rounded-xl transition-all cursor-pointer min-h-[38px]"
                  >
                    {noteSaving ? 'שומר...' : 'שמור הערה'}
                  </button>
                </div>
              </div>

              {/* Goals / tasks for the client (live status from the client) */}
              <AdvisorTasksPanel linkId={selectedClient.id} isLinkedClient={Boolean(selectedClient.clientUid)} />


          {/* Remove the client from the advisor space (unlink only) */}
          {selectedClient.clientUid && (
            <div className="bg-white border border-rose-200 rounded-2xl p-4 space-y-2">
              <h4 className="font-black text-rose-800 text-xs flex items-center gap-1.5">
                <UserMinus size={14} />
                <span>הסרת הלקוח מהמרחב שלך</span>
              </h4>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                ההסרה מנתקת את השיוך: הלקוח ייעלם מהרשימה שלך ולא תוכל לראות יותר את הנתונים שלו. החשבון והנתונים של הלקוח לא נמחקים, והוא יוכל להצטרף שוב עם הקוד שלך.
              </p>
              {removeError && (
                <p className="text-[11px] text-rose-700 font-bold bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">{removeError}</p>
              )}
              {!confirmRemove ? (
                <button
                  onClick={() => { setConfirmRemove(true); setRemoveError(null); }}
                  className="c2s-btn-tap active:scale-[0.98] flex items-center gap-1.5 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-bold text-xs px-3.5 py-2 rounded-xl cursor-pointer min-h-[38px]"
                >
                  <UserMinus size={14} />
                  <span>הסר לקוח</span>
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-slate-700">להסיר את {selectedClient.name}?</span>
                  <button
                    onClick={handleRemoveClient}
                    disabled={removing}
                    className="c2s-btn-tap active:scale-[0.98] flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-bold text-xs px-3.5 py-2 rounded-xl cursor-pointer min-h-[38px]"
                  >
                    {removing ? <Loader2 size={13} className="animate-spin" /> : <UserMinus size={13} />}
                    <span>כן, הסר</span>
                  </button>
                  <button
                    onClick={() => setConfirmRemove(false)}
                    disabled={removing}
                    className="c2s-btn-tap active:scale-[0.98] px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl cursor-pointer min-h-[38px]"
                  >
                    ביטול
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  if (authLoading || !user || !user.isAdvisor) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center space-y-3" dir="rtl">
        <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500">
          <ShieldCheck size={24} />
        </div>
        <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
          {authLoading ? 'מאמת הרשאות גישה לפורטל היועצים...' : 'גישה מורשית ליועצים בלבד. מעביר לדף הבית...'}
        </p>
      </div>
    );
  }

  return (
    <div className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-5 pb-24 md:pb-8 animate-in fade-in duration-300" dir="rtl">
      
      {isDeepDiveOpen && selectedClient ? renderClientFile(selectedClient) : (
      <>
      {/* Compact header: only the advisor code (the clients dashboard follows below) */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-blue-900 rounded-2xl px-4 py-3 text-white shadow-md border border-slate-700/60 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap min-w-0">
          <span className="text-[11px] text-slate-300 font-bold">קוד היועץ שלך:</span>
          <code dir="ltr" className="text-base md:text-lg font-mono font-black text-emerald-400 tracking-wider bg-black/30 px-2.5 py-0.5 rounded-lg border border-emerald-400/30">
            {advisorCodeLabel}
          </code>
        </div>
        <button
          onClick={handleCopyCode}
          className="c2s-btn-tap active:scale-[0.98] flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 text-white font-black text-xs px-3.5 py-2 rounded-xl transition-all shrink-0 cursor-pointer min-h-[38px]"
        >
          {copiedCode ? <Check size={14} className="text-emerald-300 shrink-0" /> : <Copy size={14} className="shrink-0" />}
          <span>{copiedCode ? 'הקוד הועתק!' : 'העתק קוד'}</span>
        </button>
      </div>

      {removedNotice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
          <span>{removedNotice}</span>
          <button onClick={() => setRemovedNotice(null)} className="text-emerald-700 hover:text-emerald-900 cursor-pointer" aria-label="סגור"><X size={16} /></button>
        </div>
      )}

      {/* KPI Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-1 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-bold">
            <span>סך כל הלקוחות</span>
            <Users size={16} className="text-blue-600 shrink-0" />
          </div>
          <p className="text-2xl font-black text-slate-900 tabular-nums" dir="ltr">{totalClients}</p>
          <span className="text-[10px] text-slate-400 block">במעקב פעיל החודש</span>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-1 shadow-2xs">
          <div className="flex items-center justify-between text-emerald-700 text-xs font-bold">
            <span>באיזון תקציבי</span>
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
          </div>
          <p className="text-2xl font-black text-emerald-700 tabular-nums" dir="ltr">{balancedClients}</p>
          <span className="text-[10px] text-emerald-600/80 block">עומדים ביעדי התקציב ✨</span>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-1 shadow-2xs">
          <div className="flex items-center justify-between text-rose-700 text-xs font-bold">
            <span>בחריגה מתקציב</span>
            <AlertTriangle size={16} className="text-rose-600 shrink-0" />
          </div>
          <p className="text-2xl font-black text-rose-700 tabular-nums" dir="ltr">{overBudgetClients}</p>
          <span className="text-[10px] text-rose-600/80 block">דורשים מעקב ויישור ⚠️</span>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-1 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-bold">
            <span>מחזור הכנסות מנוהל</span>
            <DollarSign size={16} className="text-blue-600 shrink-0" />
          </div>
          <p className="text-2xl font-black text-slate-900 tabular-nums" dir="ltr">₪{totalManagedVolume.toLocaleString()}</p>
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
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-4 py-2.5 text-xs text-slate-800 font-bold focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all placeholder:font-normal min-h-[42px]"
            />
            <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          </div>

          {/* Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 text-xs font-bold">
            <button
              onClick={() => setStatusFilter('all')}
              className={`c2s-btn-tap active:scale-[0.98] px-3 py-2 rounded-xl transition-all cursor-pointer whitespace-nowrap min-h-[38px] tabular-nums ${
                statusFilter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              הכל ({clients.length})
            </button>
            <button
              onClick={() => setStatusFilter('over_budget')}
              className={`c2s-btn-tap active:scale-[0.98] px-3 py-2 rounded-xl transition-all cursor-pointer whitespace-nowrap min-h-[38px] tabular-nums ${
                statusFilter === 'over_budget'
                  ? 'bg-rose-600 text-white'
                  : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
              }`}
            >
              בחריגה ({overBudgetClients})
            </button>
            <button
              onClick={() => setStatusFilter('within_budget')}
              className={`c2s-btn-tap active:scale-[0.98] px-3 py-2 rounded-xl transition-all cursor-pointer whitespace-nowrap min-h-[38px] tabular-nums ${
                statusFilter === 'within_budget'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              }`}
            >
              במסגרת ({balancedClients})
            </button>
            <button
              onClick={() => setStatusFilter('no_budget')}
              className={`c2s-btn-tap active:scale-[0.98] px-3 py-2 rounded-xl transition-all cursor-pointer whitespace-nowrap min-h-[38px] tabular-nums ${
                statusFilter === 'no_budget'
                  ? 'bg-slate-800 text-white'
                  : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
              }`}
            >
              ללא מסגרת ({unbudgetedClients})
            </button>

            <button
              onClick={() => setIsExcelSettingsOpen(true)}
              className="c2s-btn-tap active:scale-[0.98] flex items-center gap-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-black text-xs py-2 px-3.5 rounded-xl transition-all cursor-pointer shrink-0 min-h-[38px]"
            >
              <FileSpreadsheet size={14} />
              <span>חיבור אקסל יועץ</span>
            </button>

            <button
              onClick={() => setIsAddClientOpen(true)}
              className="c2s-btn-tap active:scale-[0.98] mr-auto sm:mr-2 flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-black text-xs py-2 px-3.5 rounded-xl transition-all cursor-pointer shadow-xs shrink-0 min-h-[38px]"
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
                        <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full tabular-nums ${
                          client.budgetStatus === 'over_budget'
                            ? 'bg-rose-100 text-rose-800'
                            : client.budgetStatus === 'within_budget'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}>
                          {client.budgetStatus === 'over_budget'
                            ? <>חריגה מתקציב (<span dir="ltr">₪{(client.overBudgetAmount || Math.abs(client.netSavings)).toLocaleString()}</span>) ⚠️</>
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
                  <div className="flex items-center gap-3 bg-white px-3.5 py-2 rounded-xl border border-slate-200/80 text-xs flex-wrap sm:flex-nowrap tabular-nums">
                    <div>
                      <span className="text-[10px] text-slate-400 block">הכנסות:</span>
                      <strong className="text-emerald-700 font-black" dir="ltr">₪{client.totalIncome.toLocaleString()}</strong>
                    </div>
                    <div className="h-6 w-px bg-slate-200" />
                    <div>
                      <span className="text-[10px] text-slate-400 block">הוצאות:</span>
                      <strong className="text-slate-800 font-black" dir="ltr">₪{client.totalExpenses.toLocaleString()}</strong>
                    </div>
                    <div className="h-6 w-px bg-slate-200" />
                    <div>
                      <span className="text-[10px] text-slate-400 block">מאזן:</span>
                      <strong className={`font-black ${client.netSavings >= 0 ? 'text-emerald-700' : 'text-rose-600'}`} dir="ltr">
                        {client.netSavings >= 0 ? '+' : ''}₪{client.netSavings.toLocaleString()}
                      </strong>
                    </div>
                    <div className="h-6 w-px bg-slate-200" />
                    <div>
                      <span className="text-[10px] text-slate-400 block">שיעור חיסכון:</span>
                      <strong className="text-blue-900 font-black" dir="ltr">{savingsRateDisplay}</strong>
                    </div>
                  </div>

                </div>

                {/* Actions & Notes Footer */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-2 border-t border-slate-200/70 text-xs">
                  
                  <div className="flex items-center gap-1.5 text-slate-400 text-[11px] truncate tabular-nums">
                    <Clock size={13} className="shrink-0" />
                    <span>חודש: <span dir="ltr">{client.activeMonth || currentMonthKey()}</span> • סנכרון: <span dir="ltr">{formatSyncTime(client.lastSyncAt)}</span></span>
                    {client.advisorNotes && (
                      <span className="text-blue-700 font-bold mr-2 hidden md:inline truncate">
                        • הערה: {client.advisorNotes}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleOpenClient(client)}
                      className="c2s-btn-tap active:scale-[0.98] flex-1 sm:flex-none flex items-center justify-center gap-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 font-bold px-3 py-2 rounded-xl transition-all cursor-pointer shadow-2xs min-h-[38px]"
                    >
                      <Search size={13} className="text-blue-600 shrink-0" />
                      <span>צפה בתיק לקוח</span>
                    </button>

                    <button
                      onClick={() => handleExportClientExcel(client, client.activeMonth)}
                      className="c2s-btn-tap active:scale-[0.98] flex-1 sm:flex-none flex items-center justify-center gap-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold px-3 py-2 rounded-xl transition-all cursor-pointer border border-emerald-200 shadow-2xs min-h-[38px]"
                      title="הורד דוח אקסל בפורמט היועץ"
                    >
                      <FileSpreadsheet size={13} className="text-emerald-600 shrink-0" />
                      <span>הורד אקסל</span>
                    </button>

                    {client.phone && (
                      <a
                        href={buildClientCheckInWhatsApp(client, user?.displayName || advisorFirmName)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="c2s-btn-tap active:scale-[0.98] p-2 text-emerald-600 hover:bg-emerald-50 rounded-xl transition-all inline-flex items-center justify-center min-w-[38px] min-h-[38px]"
                        title="שלח הודעת וואטסאפ ללקוח"
                        aria-label="שלח הודעת וואטסאפ ללקוח"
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
              <p className="text-xs">הזמן לקוחות חדשים להוריד את האפליקציה ולהזין את קוד היועץ שלך ({advisorCodeLabel})</p>
            </div>
          )}
        </div>

      </div>

      </>
      )}

      {/* ----------------- MODAL: ADD CLIENT GUIDE (Redirect to Code & Instructions) ----------------- */}
      {isAddClientOpen && (
        <div
          className="c2s-modal-overlay fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-sm animate-in fade-in"
          role="dialog"
          aria-modal="true"
          data-modal="true"
          dir="rtl"
        >
          <div className="c2s-modal-card bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-md p-6 space-y-5 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <UserCheck size={18} className="text-blue-600 shrink-0" />
                <h3 className="font-black text-sm text-slate-900">צירוף לקוח חדש לתיק הליווי</h3>
              </div>
              <button
                onClick={() => setIsAddClientOpen(false)}
                className="c2s-btn-tap active:scale-[0.98] w-10 h-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-all cursor-pointer"
                aria-label="סגור"
              >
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
                  <code dir="ltr" className="text-base font-mono font-black text-blue-900 bg-white px-3 py-1.5 rounded-xl border border-slate-200">
                    {advisorCodeLabel}
                  </code>
                  <button
                    onClick={handleCopyCode}
                    className="c2s-btn-tap active:scale-[0.98] flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold px-3.5 py-2 rounded-xl transition-all cursor-pointer min-h-[38px]"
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
                  <li>מזין את הקוד: <strong dir="ltr">{advisorCodeLabel}</strong>.</li>
                  <li>מוודא שמופיע השם שלך: <strong>{user?.displayName || advisorFirmName}</strong>.</li>
                  <li>לוחץ ״הצטרף ליועץ״ ומאשר את השיתוף.</li>
                </ol>
              </div>

              <p className="text-[11px] text-emerald-700 font-bold flex items-center gap-1.5">
                <CheckCircle2 size={14} className="shrink-0" />
                <span>הלקוח יופיע כאן אוטומטית ברשימת הלקוחות עם כל נתוניו!</span>
              </p>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setIsAddClientOpen(false)}
                className="c2s-btn-tap active:scale-[0.98] px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer min-h-[42px]"
              >
                הבנתי, תודה
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Advisor Connect Excel Modal instance */}
      {isExcelSettingsOpen && advisorCode && (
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
