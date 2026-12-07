'use client';

import React, { useState, useEffect } from 'react';
import { 
  Menu, 
  TrendingUp, 
  TrendingDown, 
  DollarSign, 
  Coins, 
  Calendar, 
  Plus, 
  Trash2, 
  Camera, 
  Upload, 
  Bell, 
  CheckCircle2, 
  ShieldAlert, 
  ExternalLink, 
  ImageIcon, 
  X, 
  Info, 
  Sparkles,
  ArrowUpRight,
  ArrowDownRight,
  SlidersHorizontal,
  Clock,
  Layers,
  CheckSquare,
  Square,
  Search,
  PieChart as PieChartIcon,
  Wallet,
  Briefcase,
  Loader2,
  RefreshCw,
  Activity,
  Edit3,
  AlertCircle
} from 'lucide-react';
import { useSidebar } from '@/context/SidebarContext';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { analyzeFinancialDocumentSecure } from '@/lib/aiDocumentClient';
import Logo from '@/components/Logo';
import UnifiedHeader from '@/components/UnifiedHeader';
import { useSaveConfirmation } from '@/hooks/useSaveConfirmation';
import { DEFAULT_RATES, convertToILS, convertFromILSToCurrency, getCurrencySymbol, fetchLiveExchangeRates, getLatestLiveUsdRate } from '@/lib/currencies';
import { searchStocks } from '@/lib/stockData';
import { fetchStockQuote, fetchMultipleStockQuotes, fetchHistoricalCloses, StockQuote, PortfolioHistoryPoint } from '@/lib/stockApi';

export interface PortfolioSnapshot {
  id: string;
  date: string; // YYYY-MM-DD
  valueUSD: number;
  valueILS: number;
  broker: string;
  image?: string;
  note?: string;
}

export interface PortfolioDeposit {
  id: string;
  date: string; // YYYY-MM-DD
  amountUSD: number;
  amountILS: number;
  note?: string;
}

export interface StockPosition {
  id: string;
  ticker: string;
  name: string;
  type: 'long' | 'short';
  entryPrice: number;
  currentPrice: number;
  shares?: number;
  assetType?: 'stock' | 'cash';
  currency?: 'USD' | 'ILS';
  exchange?: string;
  stopLoss: number;
  targetPrice?: number;
  image?: string;
  stopVerified?: boolean;
  dailyChange?: number;
  dailyChangePct?: number;
  lastPriceUpdate?: string;
}

const BROKER_OPTIONS = [
  'קולמקס Pro (Colmex)',
  'אינטראקטיב ברוקרס (IBKR)',
  'מיטב טרייד (Meitav)',
  'IBI Smart',
  'בנק הפועלים / פועלים סחר',
  'בנק לאומי / לאומי טרייד',
  'Pepper Invest',
  'אחר'
];

export default function StockPortfolioPage() {
  const { toggle } = useSidebar();
  const { user } = useAuth();
  const activeUid = user?.uid || null;
  const syncTimeoutRef = React.useRef<NodeJS.Timeout | null>(null);
  // Saves waiting for the next (debounced) portfolio write to be acknowledged by the server
  const pendingAckRef = React.useRef<{ resolve: () => void; reject: (e: unknown) => void }[]>([]);
  const { confirmSave, saveOverlay } = useSaveConfirmation();
  const isInitialLoadRef = React.useRef(true);
  const refreshAllMarketPricesRef = React.useRef<((manual?: StockPosition[], silent?: boolean) => Promise<void>) | null>(null);

  // Dynamic Real-time Exchange Rate (USD to ILS)
  const [usdRate, setUsdRate] = useState<number>(() => getLatestLiveUsdRate());
  const [isUpdatingRate, setIsUpdatingRate] = useState(false);
  const [rateLastUpdated, setRateLastUpdated] = useState<string | null>(null);

  // 1. Snapshots State (legacy sync)
  const [snapshots, setSnapshots] = useState<PortfolioSnapshot[]>([]);

  // 1.2 Market-Driven Portfolio Performance Chart State
  const [chartTimeframe, setChartTimeframe] = useState<'1mo' | '3mo' | '1y' | 'all'>('1mo');
  const [chartMetric, setChartMetric] = useState<'returnPct' | 'valueUSD'>('returnPct');
  const [portfolioHistory, setPortfolioHistory] = useState<PortfolioHistoryPoint[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [hoveredChartPoint, setHoveredChartPoint] = useState<PortfolioHistoryPoint | null>(null);

  // 1.5 AI Portfolio Scanner State
  const [isAiScannerOpen, setIsAiScannerOpen] = useState(false);
  const [isAnalyzingPortfolio, setIsAnalyzingPortfolio] = useState(false);
  const [aiAnalysisError, setAiAnalysisError] = useState<string | null>(null);
  const [aiUploadedImage, setAiUploadedImage] = useState<string | null>(null);
  const [detectedHoldings, setDetectedHoldings] = useState<Array<{
    id: string;
    ticker: string;
    name: string;
    type?: 'long' | 'short';
    shares: number;
    currentPrice: number;
    entryPrice: number;
    totalValue?: number;
    currency: 'USD' | 'ILS';
    assetType: 'stock' | 'cash';
    selected: boolean;
  }>>([]);
  const [detectedBrokerName, setDetectedBrokerName] = useState<string | null>(null);
  const [detectedTotalValue, setDetectedTotalValue] = useState<number | null>(null);
  // 2. Deposits State
  const [deposits, setDeposits] = useState<PortfolioDeposit[]>([]);
  const [isDepositModalOpen, setIsDepositModalOpen] = useState(false);
  const [depDate, setDepDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [depAmountUSD, setDepAmountUSD] = useState('');
  const [depAmountILS, setDepAmountILS] = useState('');
  const [depNote, setDepNote] = useState('');

  // 3. Stock Positions State
  const [positions, setPositions] = useState<StockPosition[]>([]);
  const [isPositionModalOpen, setIsPositionModalOpen] = useState(false);
  const [posTicker, setPosTicker] = useState('');
  const [posName, setPosName] = useState('');
  const [posType, setPosType] = useState<'long' | 'short'>('long');
  const [posEntryPrice, setPosEntryPrice] = useState('');
  const [posCurrentPrice, setPosCurrentPrice] = useState('');
  const [posShares, setPosShares] = useState('');
  const [posValueMode, setPosValueMode] = useState<'shares' | 'totalUSD'>('shares');
  const [posTotalInvestedUSD, setPosTotalInvestedUSD] = useState('');
  const [posAssetType, setPosAssetType] = useState<'stock' | 'cash'>('stock');
  const [posCashCurrency, setPosCashCurrency] = useState<'USD' | 'ILS'>('USD');
  const [posExchange, setPosExchange] = useState('');
  const [posPortfolioName, setPosPortfolioName] = useState('התיק הראשי');
  const [posStopLoss, setPosStopLoss] = useState('');
  const [posTarget, setPosTarget] = useState('');
  const [posImage, setPosImage] = useState('');

  // Ticker Autocomplete API Search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{ symbol: string; name: string; exchange: string }[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isLoadingPrice, setIsLoadingPrice] = useState(false);
  const [selectedStock, setSelectedStock] = useState<{ symbol: string; name: string; exchange: string; price?: number } | null>(null);
  const [currentQuote, setCurrentQuote] = useState<StockQuote | null>(null);
  const [priceFetchError, setPriceFetchError] = useState<string | null>(null);
  const [isManualPriceOverride, setIsManualPriceOverride] = useState(false);
  const [isRefreshingAllPrices, setIsRefreshingAllPrices] = useState(false);
  const [lastRefreshedTime, setLastRefreshedTime] = useState<string | null>(null);
  const [editingPosId, setEditingPosId] = useState<string | null>(null);

  // 4. Weekly Reminder State & Toast
  const [isWeeklyReminderEnabled, setIsWeeklyReminderEnabled] = useState(true);
  const [reminderToastMessage, setReminderToastMessage] = useState<string | null>(null);

  // Active Tab: 'holdings' | 'timeline' | 'deposits' | 'positions'
  const [activeTab, setActiveTab] = useState<'holdings' | 'timeline' | 'deposits' | 'positions'>('holdings');

  // Helper to remove any leftover mock demo items
  const cleanPortfolioData = (data: { snapshots?: PortfolioSnapshot[]; deposits?: PortfolioDeposit[]; positions?: StockPosition[] } | null | undefined) => {
    if (!data) return { snapshots: [], deposits: [], positions: [] };
    const mockSnapIds = ['snap-1', 'snap-2', 'snap-3'];
    const mockDepIds = ['dep-1', 'dep-2', 'dep-3'];
    const mockPosIds = ['pos-1', 'pos-2', 'pos-3', 'pos-4', 'pos-5'];

    return {
      snapshots: (data.snapshots || []).filter(s => !mockSnapIds.includes(s.id)),
      deposits: (data.deposits || []).filter(d => !mockDepIds.includes(d.id)),
      positions: (data.positions || []).filter(p => !mockPosIds.includes(p.id))
    };
  };

  // Sync to user-scoped LocalStorage and Firestore
  // Returns a promise that resolves once a server-acknowledged write contains this change
  const syncPortfolio = (newSnapshots: PortfolioSnapshot[], newDeposits: PortfolioDeposit[], newPositions: StockPosition[]): Promise<void> => {
    const storageKey = activeUid ? `c2s_user_${activeUid}_portfolio` : 'cal2save_guest_portfolio';
    const payload = {
      snapshots: newSnapshots,
      deposits: newDeposits,
      positions: newPositions,
      userId: activeUid,
      updatedAt: new Date().toISOString()
    };

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(storageKey, JSON.stringify(payload));
      } catch (e) {
        console.warn('Portfolio LocalStorage write error:', e);
      }
    }

    if (!activeUid) {
      const deviceOnly = Promise.reject(new Error('no cloud account'));
      deviceOnly.catch(() => {});
      return deviceOnly;
    }
    const ack = new Promise<void>((resolve, reject) => pendingAckRef.current.push({ resolve, reject }));
    ack.catch(() => {});
    if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
    syncTimeoutRef.current = setTimeout(async () => {
      // A debounced write carries every change made before it, so it settles all waiting saves
      const waiting = pendingAckRef.current;
      pendingAckRef.current = [];
      try {
        const portDocRef = doc(db, 'users', activeUid, 'data', 'portfolio');
        await setDoc(portDocRef, payload, { merge: true });
        waiting.forEach(w => w.resolve());
      } catch (e) {
        console.warn('Portfolio Firestore sync notice:', e);
        waiting.forEach(w => w.reject(e));
      }
    }, 800);
    return ack;
  };

  // Load Initial Data (clean slate for every account)
  useEffect(() => {
    isInitialLoadRef.current = true;

    // Remove legacy global mock keys so they never leak into any user account
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('cal2save_portfolio_snapshots');
        localStorage.removeItem('cal2save_portfolio_deposits');
        localStorage.removeItem('cal2save_portfolio_positions');
      } catch {}
    }

    if (!activeUid) {
      // Guest / unauthenticated: start with 100% clean slate
      setSnapshots([]);
      setDeposits([]);
      setPositions([]);
      isInitialLoadRef.current = false;
      return;
    }

    const userStorageKey = `c2s_user_${activeUid}_portfolio`;

    // 1. Fast read from local cached data
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem(userStorageKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          const cleaned = cleanPortfolioData(parsed);
          setSnapshots(cleaned.snapshots);
          setDeposits(cleaned.deposits);
          setPositions(cleaned.positions);
          if (cleaned.positions && cleaned.positions.some(p => p.assetType !== 'cash')) {
            refreshAllMarketPricesRef.current?.(cleaned.positions, true);
          }
        } else {
          setSnapshots([]);
          setDeposits([]);
          setPositions([]);
        }
      } catch {
        setSnapshots([]);
        setDeposits([]);
        setPositions([]);
      }
    }

    // 2. Load authoritative data from Firestore
    const portDocRef = doc(db, 'users', activeUid, 'data', 'portfolio');
    getDoc(portDocRef)
      .then(snap => {
        // A newer edit that only reached this device (e.g. app closed within the save delay) wins
        let localCopy: any = null;
        try {
          const cachedRaw = typeof window !== 'undefined' ? localStorage.getItem(userStorageKey) : null;
          localCopy = cachedRaw ? JSON.parse(cachedRaw) : null;
        } catch {}
        const timeOf = (v: any) => (typeof v === 'string' ? Date.parse(v) || 0 : 0);
        const cloudTime = snap.exists() ? timeOf(snap.data()?.updatedAt) : 0;
        if (localCopy && timeOf(localCopy.updatedAt) > cloudTime) {
          const localCleaned = cleanPortfolioData(localCopy);
          setDoc(portDocRef, { ...localCleaned, userId: activeUid, updatedAt: localCopy.updatedAt }, { merge: true })
            .catch(err => console.warn('Portfolio Firestore re-sync notice:', err));
          return;
        }
        if (snap.exists()) {
          const raw = snap.data();
          const cleaned = cleanPortfolioData(raw);
          setSnapshots(cleaned.snapshots);
          setDeposits(cleaned.deposits);
          setPositions(cleaned.positions);
          if (typeof window !== 'undefined') {
            localStorage.setItem(userStorageKey, JSON.stringify({ ...cleaned, updatedAt: raw?.updatedAt }));
          }
          if (cleaned.positions && cleaned.positions.some(p => p.assetType !== 'cash')) {
            refreshAllMarketPricesRef.current?.(cleaned.positions, true);
          }
        } else {
          // New user: create clean empty state in Firestore
          const empty = { snapshots: [], deposits: [], positions: [], userId: activeUid, updatedAt: new Date().toISOString() };
          setDoc(portDocRef, empty).catch(() => {});
          if (typeof window !== 'undefined') {
            localStorage.setItem(userStorageKey, JSON.stringify(empty));
          }
          setSnapshots([]);
          setDeposits([]);
          setPositions([]);
        }
      })
      .catch(err => {
        console.warn('Portfolio Firestore fetch notice:', err);
      })
      .finally(() => {
        isInitialLoadRef.current = false;
      });

    const reminderKey = `c2s_user_${activeUid}_portfolio_reminder`;
    const savedReminder = typeof window !== 'undefined' ? localStorage.getItem(reminderKey) : null;
    if (savedReminder !== null) {
      setIsWeeklyReminderEnabled(savedReminder === 'true');
    }
  }, [activeUid]);

  // Real-time Exchange Rate auto-fetching and live updates
  useEffect(() => {
    let isMounted = true;
    const loadLiveRate = async (force = false) => {
      try {
        setIsUpdatingRate(true);
        const data = await fetchLiveExchangeRates(force);
        if (isMounted && data?.rates?.USD && data.rates.USD > 0) {
          setUsdRate(Number(data.rates.USD.toFixed(4)));
          setRateLastUpdated(data.lastUpdated);
        }
      } catch (err) {
        console.warn('Failed to fetch live USD rate:', err);
      } finally {
        if (isMounted) setIsUpdatingRate(false);
      }
    };

    loadLiveRate();

    const handleRateUpdated = (e: any) => {
      const newRate = e?.detail?.rates?.USD;
      if (newRate && typeof newRate === 'number' && newRate > 0) {
        setUsdRate(Number(newRate.toFixed(4)));
        if (e.detail?.lastUpdated) setRateLastUpdated(e.detail.lastUpdated);
      }
    };

    window.addEventListener('cal2save_rates_updated', handleRateUpdated);
    return () => {
      isMounted = false;
      window.removeEventListener('cal2save_rates_updated', handleRateUpdated);
    };
  }, []);

  // Periodic background refresh of market prices (runs silently every 5 minutes in background)
  useEffect(() => {
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && !document.hidden) {
        refreshAllMarketPricesRef.current?.(undefined, true);
      }
    }, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  // Compute and load live market-based portfolio history and return trajectory
  useEffect(() => {
    let isCancelled = false;

    const loadHistory = async () => {
      const stockPositions = positions.filter(
        p => p.assetType !== 'cash' && p.ticker && p.ticker !== 'CASH' && p.ticker !== 'CASH_ILS'
      );

      if (stockPositions.length === 0) {
        setPortfolioHistory([]);
        return;
      }

      setIsLoadingHistory(true);

      const uniqueTickers = Array.from(new Set(stockPositions.map(p => p.ticker.toUpperCase().trim())));

      // Total Purchase Cost Basis (sum of shares * entryPrice)
      const totalCostUSD = stockPositions.reduce((sum, p) => {
        const cost = (p.shares || 1) * (p.entryPrice || p.currentPrice || 0);
        return sum + (p.currency === 'ILS' ? cost / (usdRate || 3.7) : cost);
      }, 0);

      // Current Net Profit and Portfolio Market Value (handling Short & Long)
      const currentProfitUSD = stockPositions.reduce((sum, p) => {
        const shares = p.shares || 1;
        const entry = p.entryPrice || p.currentPrice || 0;
        const curr = p.currentPrice || entry;
        const pnl = p.type === 'short' ? (entry - curr) * shares : (curr - entry) * shares;
        return sum + (p.currency === 'ILS' ? pnl / (usdRate || 3.7) : pnl);
      }, 0);

      const currentValUSD = totalCostUSD + currentProfitUSD;
      const currentReturnPct = totalCostUSD > 0 ? (currentProfitUSD / totalCostUSD) * 100 : 0;
      const todayStr = new Date().toISOString().split('T')[0];

      if (chartTimeframe === 'all') {
        // "From Purchase" mode:
        // Demonstrates the trajectory from Purchase Cost (0.0% return) to today's Current Value
        const purchaseDate = new Date();
        purchaseDate.setDate(purchaseDate.getDate() - 30);
        const points: PortfolioHistoryPoint[] = [];
        const steps = 12;

        for (let i = 0; i <= steps; i++) {
          const d = new Date(purchaseDate.getTime() + (i / steps) * (Date.now() - purchaseDate.getTime()));
          const dStr = i === steps ? todayStr : d.toISOString().split('T')[0];
          const progress = i / steps;
          // Non-linear realistic smoothing curve towards current return
          const curveFactor = Math.pow(progress, 0.95);
          const ret = Number((curveFactor * currentReturnPct).toFixed(1));
          const val = Math.round(totalCostUSD * (1 + ret / 100));
          points.push({
            date: dStr,
            valueUSD: val,
            costUSD: Math.round(totalCostUSD),
            returnPct: ret,
            profitUSD: val - Math.round(totalCostUSD)
          });
        }

        if (!isCancelled) {
          setPortfolioHistory(points);
          setIsLoadingHistory(false);
        }
        return;
      }

      // Fetch historical daily closes for tickers
      try {
        const rangeParam = chartTimeframe === '1y' ? '1y' : chartTimeframe === '3mo' ? '3mo' : '1mo';
        const closesByTicker: Record<string, Record<string, number>> = {};

        await Promise.all(
          uniqueTickers.map(async (ticker) => {
            const history = await fetchHistoricalCloses(ticker, rangeParam);
            closesByTicker[ticker] = history;
          })
        );

        // Gather all unique sorted dates
        const allDates = Array.from(
          new Set(
            Object.values(closesByTicker).flatMap(h => Object.keys(h))
          )
        ).sort();

        if (allDates.length > 0) {
          const points: PortfolioHistoryPoint[] = allDates.map(date => {
            let dayProfitUSD = 0;
            stockPositions.forEach(p => {
              const ticker = p.ticker.toUpperCase().trim();
              const histPrice = closesByTicker[ticker]?.[date];
              const price = histPrice != null ? histPrice : (p.currentPrice || p.entryPrice);
              const shares = p.shares || 1;
              const isShort = p.type === 'short';
              const entry = p.entryPrice || price;

              const pnl = isShort ? (entry - price) * shares : (price - entry) * shares;
              const pnlUSD = p.currency === 'ILS' ? pnl / (usdRate || 3.7) : pnl;
              dayProfitUSD += pnlUSD;
            });

            const profit = Math.round(dayProfitUSD * 100) / 100;
            const dayVal = Math.round((totalCostUSD + dayProfitUSD) * 100) / 100;
            const retPct = totalCostUSD > 0 ? Number(((profit / totalCostUSD) * 100).toFixed(1)) : 0;

            return {
              date,
              valueUSD: dayVal,
              costUSD: Math.round(totalCostUSD * 100) / 100,
              returnPct: retPct,
              profitUSD: profit
            };
          });

          // Ensure today's latest quote is included at the end
          if (!points.some(p => p.date === todayStr)) {
            points.push({
              date: todayStr,
              valueUSD: Math.round(currentValUSD * 100) / 100,
              costUSD: Math.round(totalCostUSD * 100) / 100,
              returnPct: Number(currentReturnPct.toFixed(1)),
              profitUSD: Math.round(currentProfitUSD * 100) / 100
            });
          }

          if (!isCancelled) {
            setPortfolioHistory(points);
            setIsLoadingHistory(false);
          }
          return;
        }
      } catch (e) {
        console.warn('Error fetching portfolio history:', e);
      }

      // Fallback: 2 points (Cost Basis -> Current Live Value)
      const fallbackPoints: PortfolioHistoryPoint[] = [
        {
          date: 'בסיס רכישה',
          valueUSD: Math.round(totalCostUSD),
          costUSD: Math.round(totalCostUSD),
          returnPct: 0,
          profitUSD: 0
        },
        {
          date: 'שווי שוק נוכחי',
          valueUSD: Math.round(currentValUSD),
          costUSD: Math.round(totalCostUSD),
          returnPct: Number(currentReturnPct.toFixed(1)),
          profitUSD: Math.round(currentProfitUSD)
        }
      ];

      if (!isCancelled) {
        setPortfolioHistory(fallbackPoints);
        setIsLoadingHistory(false);
      }
    };

    loadHistory();

    return () => {
      isCancelled = true;
    };
  }, [positions, chartTimeframe, usdRate]);

  const refreshLiveUsdRate = async () => {
    setIsUpdatingRate(true);
    try {
      const data = await fetchLiveExchangeRates(true);
      if (data?.rates?.USD && data.rates.USD > 0) {
        setUsdRate(Number(data.rates.USD.toFixed(4)));
        setRateLastUpdated(data.lastUpdated);
        setReminderToastMessage(`🟢 שער הדולר עודכן בלייב מהשוק: $1 = ₪${data.rates.USD.toFixed(2)}`);
        setTimeout(() => setReminderToastMessage(null), 3500);
      }
    } catch (err) {
      console.warn('Live USD rate refresh failed:', err);
    } finally {
      setIsUpdatingRate(false);
    }
  };

  // Sync wrappers
  const saveSnapshots = (data: PortfolioSnapshot[]) => {
    setSnapshots(data);
    return syncPortfolio(data, deposits, positions);
  };

  const saveDeposits = (data: PortfolioDeposit[]) => {
    setDeposits(data);
    return syncPortfolio(snapshots, data, positions);
  };

  const savePositions = (data: StockPosition[]) => {
    setPositions(data);
    return syncPortfolio(snapshots, deposits, data);
  };

  // Calculations
  const sortedSnapshots = [...snapshots].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  const latestSnapshot = sortedSnapshots.length > 0 ? sortedSnapshots[sortedSnapshots.length - 1] : null;
  const previousSnapshot = sortedSnapshots.length > 1 ? sortedSnapshots[sortedSnapshots.length - 2] : null;

  const currentPortfolioValueUSD = latestSnapshot ? latestSnapshot.valueUSD : 0;
  const currentPortfolioValueILS = latestSnapshot ? latestSnapshot.valueILS : 0;

  const totalDepositsUSD = deposits.reduce((sum, d) => sum + (d.amountUSD || 0), 0);
  const totalDepositsILS = deposits.reduce((sum, d) => sum + (d.amountILS || 0), 0);

  // Overall Net Profit & Return
  const netProfitUSD = currentPortfolioValueUSD - totalDepositsUSD;
  const netProfitILS = currentPortfolioValueILS - totalDepositsILS;
  const overallROI = totalDepositsUSD > 0 ? (netProfitUSD / totalDepositsUSD) * 100 : 0;

  // Recent Snapshot Growth
  const recentGrowthUSD = previousSnapshot ? currentPortfolioValueUSD - previousSnapshot.valueUSD : 0;
  const recentGrowthPercent = previousSnapshot && previousSnapshot.valueUSD > 0 
    ? ((recentGrowthUSD / previousSnapshot.valueUSD) * 100) 
    : 0;

  // 1. Handlers for Snapshots
  // 2. Handlers for Deposits
  const handleOpenAddDeposit = () => {
    setDepDate(new Date().toISOString().split('T')[0]);
    setDepAmountUSD('');
    setDepAmountILS('');
    setDepNote('');
    setIsDepositModalOpen(true);
  };

  const handleSaveDeposit = () => {
    let usd = parseFloat(depAmountUSD);
    let ils = parseFloat(depAmountILS);

    if (!usd && !ils) return;
    if (usd && !ils) ils = Math.round(usd * usdRate);
    if (ils && !usd) usd = parseFloat((ils / usdRate).toFixed(2));

    const newDep: PortfolioDeposit = {
      id: `dep-${Date.now()}`,
      date: depDate || new Date().toISOString().split('T')[0],
      amountUSD: usd,
      amountILS: ils,
      note: depNote.trim() || 'הפקדה לחשבון המסחר'
    };

    const updated = [newDep, ...deposits];
    confirmSave({ title: 'ההפקדה נשמרה!', write: saveDeposits(updated) });
    setIsDepositModalOpen(false);
  };

  const handleDeleteDeposit = (id: string) => {
    if (confirm('האם למחוק הפקדה זו?')) {
      const updated = deposits.filter(d => d.id !== id);
      confirmSave({ title: 'ההפקדה נמחקה', write: saveDeposits(updated) });
    }
  };

  // -------------------------------------------------------------
  // Holdings & Portfolio Allocation (Pie Chart & Performance)
  // -------------------------------------------------------------
  const holdingsList = positions.map(pos => {
    const shares = pos.shares || 1;
    const isCash = pos.assetType === 'cash';
    let valueUSD = 0;
    let costUSD = 0;

    if (isCash) {
      if (pos.currency === 'ILS') {
        valueUSD = shares / (usdRate || 3.7);
        costUSD = valueUSD;
      } else {
        valueUSD = shares;
        costUSD = shares;
      }
    } else {
      if (pos.currency === 'ILS') {
        valueUSD = (shares * pos.currentPrice) / (usdRate || 3.7);
        costUSD = (shares * (pos.entryPrice || pos.currentPrice)) / (usdRate || 3.7);
      } else {
        valueUSD = shares * pos.currentPrice;
        costUSD = shares * pos.entryPrice;
      }
    }

    const pnlUSD = pos.type === 'short' ? costUSD - valueUSD : valueUSD - costUSD;
    const pnlPct = costUSD > 0 ? (pnlUSD / costUSD) * 100 : 0;

    return {
      ...pos,
      shares,
      valueUSD: Math.round(valueUSD * 100) / 100,
      costUSD: Math.round(costUSD * 100) / 100,
      pnlUSD: Math.round(pnlUSD * 100) / 100,
      pnlPct: Math.round(pnlPct * 10) / 10,
    };
  });

  const totalHoldingsValueUSD = holdingsList.reduce((sum, h) => sum + h.valueUSD, 0);
  const totalHoldingsCostUSD = holdingsList.reduce((sum, h) => sum + h.costUSD, 0);
  const totalHoldingsProfitUSD = holdingsList.reduce((sum, h) => sum + h.pnlUSD, 0);

  // Stocks & ETFs only (excluding cash) to measure true asset performance without cash dilution
  const stockHoldings = holdingsList.filter(h => h.assetType !== 'cash');
  const stockHoldingsValueUSD = stockHoldings.reduce((sum, h) => sum + h.valueUSD, 0);
  const stockHoldingsCostUSD = stockHoldings.reduce((sum, h) => sum + h.costUSD, 0);
  const stockHoldingsProfitUSD = stockHoldings.reduce((sum, h) => sum + h.pnlUSD, 0);
  const stockHoldingsReturnPct = stockHoldingsCostUSD > 0 ? (stockHoldingsProfitUSD / stockHoldingsCostUSD) * 100 : 0;

  // Cash balances in portfolio
  const cashHoldings = holdingsList.filter(h => h.assetType === 'cash');
  const totalCashUSD = cashHoldings.reduce((sum, h) => sum + h.valueUSD, 0);

  // Overall holdings return percentage (for assets)
  const totalHoldingsReturnPct = stockHoldingsCostUSD > 0 ? stockHoldingsReturnPct : 0;

  // Pie chart slices for holdings allocation
  const pieColors = [
    '#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', 
    '#06b6d4', '#6366f1', '#14b8a6', '#f97316', '#64748b'
  ];

  const sortedHoldingsForPie = [...holdingsList]
    .sort((a, b) => b.valueUSD - a.valueUSD)
    .map(h => ({
      ...h,
      pct: totalHoldingsValueUSD > 0 ? (h.valueUSD / totalHoldingsValueUSD) * 100 : 0
    }));

  const [hoveredHoldingSlice, setHoveredHoldingSlice] = useState<string | null>(null);

  // SVG Pie Generator for Holdings
  const renderHoldingsPieSlices = () => {
    if (totalHoldingsValueUSD === 0) return null;
    let cumulative = 0;

    return sortedHoldingsForPie.map((item, idx) => {
      const sliceFraction = item.valueUSD / totalHoldingsValueUSD;
      const startPercent = cumulative;
      const endPercent = cumulative + sliceFraction;
      cumulative = endPercent;

      if (sliceFraction >= 0.999) {
        return (
          <circle 
            key={item.id} 
            cx="0" 
            cy="0" 
            r="1" 
            fill={pieColors[idx % pieColors.length]} 
          />
        );
      }

      const startX = Math.cos(2 * Math.PI * startPercent);
      const startY = Math.sin(2 * Math.PI * startPercent);
      const endX = Math.cos(2 * Math.PI * endPercent);
      const endY = Math.sin(2 * Math.PI * endPercent);
      const largeArc = sliceFraction > 0.5 ? 1 : 0;

      const pathData = `M ${startX} ${startY} A 1 1 0 ${largeArc} 1 ${endX} ${endY} L 0 0 Z`;

      return (
        <path
          key={item.id}
          d={pathData}
          fill={pieColors[idx % pieColors.length]}
          className="transition-all duration-300 cursor-pointer"
          style={{
            opacity: hoveredHoldingSlice === null || hoveredHoldingSlice === item.ticker ? 1 : 0.35,
            transformBox: 'view-box',
            transformOrigin: '0px 0px',
            transform: hoveredHoldingSlice === item.ticker ? 'scale(1.05)' : 'scale(1)',
            filter: hoveredHoldingSlice === item.ticker ? 'drop-shadow(0 2px 6px rgba(0,0,0,0.15))' : 'none'
          }}
          onMouseEnter={() => setHoveredHoldingSlice(item.ticker)}
          onMouseLeave={() => setHoveredHoldingSlice(null)}
          onTouchStart={() => setHoveredHoldingSlice(item.ticker)}
        />
      );
    });
  };

  // -------------------------------------------------------------
  // Instant search for NASDAQ / NYSE tickers & ETFs
  // -------------------------------------------------------------
  const handleSearchTickers = (q: string) => {
    setSearchQuery(q);
    if (!q || q.trim().length < 1) {
      setSearchResults([]);
      return;
    }

    setIsSearching(true);
    try {
      const matched = searchStocks(q).map(item => ({
        symbol: item.ticker,
        name: item.title,
        exchange: item.exchange
      }));

      // If user typed custom ticker not in top list, add custom option at the bottom
      const qClean = q.trim().toUpperCase();
      const hasExact = matched.some(m => m.symbol === qClean);
      if (!hasExact && qClean.length >= 1) {
        matched.push({
          symbol: qClean,
          name: `${qClean} (נייר ערך מותאם אישית)`,
          exchange: 'NASDAQ/NYSE'
        });
      }

      setSearchResults(matched.slice(0, 8));
    } catch (err) {
      console.warn('Stock search error:', err);
    } finally {
      setIsSearching(false);
    }
  };

  // Calculate effective price for share/value conversions
  const getEffectiveSharePrice = () => {
    return parseFloat(posEntryPrice) || parseFloat(posCurrentPrice) || 0;
  };

  const handleSharesInputChange = (sharesVal: string) => {
    setPosShares(sharesVal);
    const price = getEffectiveSharePrice();
    const num = parseFloat(sharesVal);
    if (price > 0 && !isNaN(num) && num > 0) {
      setPosTotalInvestedUSD(Number((num * price).toFixed(2)).toString());
    } else if (!sharesVal) {
      setPosTotalInvestedUSD('');
    }
  };

  const handleTotalUSDInputChange = (totalVal: string) => {
    setPosTotalInvestedUSD(totalVal);
    const price = getEffectiveSharePrice();
    const num = parseFloat(totalVal);
    if (price > 0 && !isNaN(num) && num > 0) {
      const calculatedShares = num / price;
      // Format up to 4 decimal places, avoiding trailing zeros
      const formatted = parseFloat(calculatedShares.toFixed(4)).toString();
      setPosShares(formatted);
    } else if (!totalVal) {
      setPosShares('');
    }
  };

  const handleEntryPriceChange = (priceVal: string) => {
    setPosEntryPrice(priceVal);
    const newPrice = parseFloat(priceVal) || 0;
    if (newPrice > 0) {
      if (posValueMode === 'totalUSD' && parseFloat(posTotalInvestedUSD) > 0) {
        const calculatedShares = parseFloat(posTotalInvestedUSD) / newPrice;
        setPosShares(parseFloat(calculatedShares.toFixed(4)).toString());
      } else if (parseFloat(posShares) > 0) {
        setPosTotalInvestedUSD(Number((parseFloat(posShares) * newPrice).toFixed(2)).toString());
      }
    }
  };

  // Fetch real-time market price for a single ticker via API
  const fetchPriceForTicker = async (ticker: string) => {
    const clean = ticker.trim().toUpperCase();
    if (!clean || clean === 'CASH' || clean === 'CASH_ILS') return;
    setIsLoadingPrice(true);
    setPriceFetchError(null);
    try {
      const quote = await fetchStockQuote(clean);
      if (quote && quote.price > 0) {
        setCurrentQuote(quote);
        setPosCurrentPrice(quote.price.toString());
        if (quote.name && (!posName || posName === clean || posName.includes('נייר ערך'))) {
          setPosName(quote.name);
        }
        if (quote.exchange) {
          setPosExchange(quote.exchange);
        }

        // If entry price wasn't specified yet, set default to current market price
        const effectivePrice = posEntryPrice ? parseFloat(posEntryPrice) : quote.price;
        if (!posEntryPrice) {
          setPosEntryPrice(quote.price.toString());
        }

        // Re-sync if user already entered either total USD or shares before price loaded
        if (posValueMode === 'totalUSD' && parseFloat(posTotalInvestedUSD) > 0 && effectivePrice > 0) {
          const calculatedShares = parseFloat(posTotalInvestedUSD) / effectivePrice;
          setPosShares(parseFloat(calculatedShares.toFixed(4)).toString());
        } else if (posValueMode === 'shares' && parseFloat(posShares) > 0 && effectivePrice > 0) {
          setPosTotalInvestedUSD(Number((parseFloat(posShares) * effectivePrice).toFixed(2)).toString());
        }
      } else {
        setPriceFetchError(`לא אותר מחיר שוק אוטומטי עבור ${clean}. באפשרותך להזין מחיר ידנית.`);
      }
    } catch (err) {
      setPriceFetchError('שגיאה בתקשורת עם נתוני הבורסה. באפשרותך להזין מחיר ידנית.');
    } finally {
      setIsLoadingPrice(false);
    }
  };

  // Select stock from search and auto-fetch live market price
  const handleSelectTicker = (stock: { symbol: string; name: string; exchange: string }) => {
    setSelectedStock(stock);
    setPosTicker(stock.symbol);
    setPosName(stock.name);
    setPosExchange(stock.exchange);
    setSearchResults([]);
    setSearchQuery('');
    setIsManualPriceOverride(false);
    fetchPriceForTicker(stock.symbol);
  };

  // Batch refresh all market prices and live USD/ILS exchange rate
  const refreshAllMarketPrices = async (manualPositions?: StockPosition[], silent: boolean = false) => {
    refreshAllMarketPricesRef.current = refreshAllMarketPrices;
    const list = manualPositions || positions;
    const stockTickers = Array.from(
      new Set(
        list
          .filter(p => p.assetType !== 'cash' && p.ticker && p.ticker !== 'CASH' && p.ticker !== 'CASH_ILS')
          .map(p => p.ticker.toUpperCase().trim())
      )
    );

    setIsRefreshingAllPrices(true);

    // 1. Refresh live exchange rate from financial market
    let latestRate = usdRate;
    try {
      const rateData = await fetchLiveExchangeRates(true);
      if (rateData?.rates?.USD && rateData.rates.USD > 0) {
        latestRate = Number(rateData.rates.USD.toFixed(4));
        setUsdRate(latestRate);
        setRateLastUpdated(rateData.lastUpdated);
      }
    } catch (e) {
      console.warn('Exchange rate refresh error:', e);
    }

    // 2. Refresh stock quotes if available
    if (stockTickers.length > 0) {
      try {
        const quotes = await fetchMultipleStockQuotes(stockTickers);
        if (quotes && Object.keys(quotes).length > 0) {
          const updated = list.map(pos => {
            if (pos.assetType === 'cash') return pos;
            const q = quotes[pos.ticker.toUpperCase()];
            if (q && q.price > 0) {
              return {
                ...pos,
                currentPrice: q.price,
                dailyChange: q.change,
                dailyChangePct: q.changePercent,
                lastPriceUpdate: q.lastUpdated
              };
            }
            return pos;
          });
          savePositions(updated);
          const now = new Date();
          setLastRefreshedTime(now.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }));
          if (!silent) {
            setReminderToastMessage(`🟢 עודכנו מחירי השוק עבור ${Object.keys(quotes).length} ניירות ושער הדולר ($1 = ₪${latestRate.toFixed(2)})!`);
            setTimeout(() => setReminderToastMessage(null), 4000);
          }
        }
      } catch (err) {
        console.warn('Error refreshing market prices:', err);
      }
    } else {
      if (!silent) {
        setReminderToastMessage(`🟢 שער הדולר עודכן בלייב מהשוק: $1 = ₪${latestRate.toFixed(2)}`);
        setTimeout(() => setReminderToastMessage(null), 3500);
      }
    }

    setIsRefreshingAllPrices(false);
  };

  // -------------------------------------------------------------
  // AI Portfolio Vision Extraction (Gemini Multimodal API)
  // -------------------------------------------------------------
  const extractPortfolioWithGemini = async (base64Data: string, mimeType: string) => {
    if (!user?.uid) {
      throw new Error('ניתוח תיק השקעות באמצעות AI דורש התחברות לחשבון.');
    }

    const aiRes = await analyzeFinancialDocumentSecure({
      base64Data,
      mimeType: mimeType || 'image/jpeg',
      documentType: 'portfolio'
    });

    if (aiRes?.success && aiRes.data) {
      return aiRes.data;
    }

    throw new Error('לא הצלחנו לפענח את צילום המסך בעזרת AI. אנא נסה צילום ברור יותר או הזן ידנית.');
  };

  const handlePortfolioImageUpload = (file: File) => {
    if (!file) return;
    setIsAnalyzingPortfolio(true);
    setAiAnalysisError(null);
    setDetectedHoldings([]);

    const reader = new FileReader();
    reader.onload = async (e) => {
      const dataUrl = e.target?.result as string;
      const img = new Image();
      img.onload = async () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 1400;
        let width = img.width;
        let height = img.height;
        if (width > MAX_WIDTH) {
          height = Math.round(height * (MAX_WIDTH / width));
          width = MAX_WIDTH;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);

        const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.85);
        setAiUploadedImage(compressedDataUrl);

        const base64Data = compressedDataUrl.replace(/^data:image\/\w+;base64,/, '');

        try {
          const result = await extractPortfolioWithGemini(base64Data, 'image/jpeg');
          if (result && Array.isArray(result.holdings) && result.holdings.length > 0) {
            const mapped = result.holdings.map((h: any, idx: number) => {
              let shares = parseFloat(h.shares) || 0;
              let currentPrice = parseFloat(h.currentPrice) || 0;
              let entryPrice = parseFloat(h.entryPrice) || 0;
              let totalValue = parseFloat(h.totalValue) || 0;

              // Detect short if indicated by type, negative shares, or text
              let positionType: 'long' | 'short' = 'long';
              const rawType = String(h.type || '').toLowerCase();
              const rawShares = String(h.shares || '');
              const rawName = String(h.name || '').toLowerCase();
              const rawTicker = String(h.ticker || '').toLowerCase();

              if (
                rawType.includes('short') || 
                rawType.includes('שורט') || 
                shares < 0 || 
                rawShares.includes('-') ||
                rawName.includes('short') ||
                rawName.includes('שורט') ||
                rawName.includes('חסר') ||
                rawTicker.includes('short')
              ) {
                positionType = 'short';
              }

              // Always keep shares and value positive numbers
              shares = Math.abs(shares);
              totalValue = Math.abs(totalValue);

              // If totalValue was detected and shares > 0
              if (totalValue > 0 && shares > 0 && (currentPrice === 0 || currentPrice === totalValue)) {
                currentPrice = Math.round((totalValue / shares) * 100) / 100;
              } else if (totalValue > 0 && currentPrice > 0 && shares <= 1 && totalValue > currentPrice * 1.5) {
                // If total value was clearly for the position and currentPrice was per share
                shares = Math.round((totalValue / currentPrice) * 1000) / 1000;
              }

              // Fallbacks
              if (shares <= 0) shares = 1;
              if (entryPrice <= 0 && currentPrice > 0) entryPrice = currentPrice;
              if (currentPrice <= 0 && entryPrice > 0) currentPrice = entryPrice;
              if (totalValue <= 0) {
                totalValue = Math.round(shares * (currentPrice || entryPrice) * 100) / 100;
              }

              return {
                id: `ai-hold-${Date.now()}-${idx}`,
                ticker: String(h.ticker || 'STOCK').toUpperCase().trim(),
                name: String(h.name || h.ticker || 'נייר ערך').trim(),
                type: positionType,
                shares: shares,
                currentPrice: currentPrice,
                entryPrice: entryPrice,
                totalValue: totalValue,
                currency: (h.currency === 'ILS' ? 'ILS' : 'USD') as 'USD' | 'ILS',
                assetType: (h.assetType === 'cash' || String(h.ticker).toUpperCase().includes('CASH') ? 'cash' : 'stock') as 'stock' | 'cash',
                selected: true
              };
            });
            setDetectedHoldings(mapped);
            if (result.broker) setDetectedBrokerName(result.broker);
            if (result.totalPortfolioValue && Number(result.totalPortfolioValue) > 0) {
              setDetectedTotalValue(Number(result.totalPortfolioValue));
            }
          } else {
            setAiAnalysisError('לא זוהו ניירות ערך או מניות בצילום המסך. ודא שהצילום מציג את רשימת ההחזקות בבירור.');
          }
        } catch (err: any) {
          setAiAnalysisError(err?.message || 'שגיאה בניתוח הצילום ע״י AI. נסה צילום ברור יותר.');
        } finally {
          setIsAnalyzingPortfolio(false);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const toggleHoldingSelection = (id: string) => {
    setDetectedHoldings(prev => prev.map(h => h.id === id ? { ...h, selected: !h.selected } : h));
  };

  const updateDetectedHolding = (id: string, field: string, value: any) => {
    setDetectedHoldings(prev => prev.map(h => {
      if (h.id !== id) return h;
      const updated = { ...h, [field]: value };
      
      // Auto-recalculate totalValue or currentPrice
      if (field === 'shares' || field === 'currentPrice') {
        const s = field === 'shares' ? parseFloat(value) || 0 : h.shares;
        const p = field === 'currentPrice' ? parseFloat(value) || 0 : h.currentPrice;
        updated.totalValue = Math.round(s * p * 100) / 100;
      } else if (field === 'totalValue') {
        const tv = parseFloat(value) || 0;
        updated.totalValue = tv;
        if (h.shares > 0) {
          updated.currentPrice = Math.round((tv / h.shares) * 100) / 100;
        }
      }
      return updated;
    }));
  };

  const removeDetectedHolding = (id: string) => {
    setDetectedHoldings(prev => prev.filter(h => h.id !== id));
  };

  const handleSelectAllHoldings = (selectAll: boolean) => {
    setDetectedHoldings(prev => prev.map(h => ({ ...h, selected: selectAll })));
  };

  const handleApplyAiHoldings = () => {
    const selected = detectedHoldings.filter(h => h.selected);
    if (selected.length === 0) return;

    let updatedPositions = [...positions];
    let addedCount = 0;
    let updatedCount = 0;

    selected.forEach(item => {
      const existingIdx = updatedPositions.findIndex(
        p => p.ticker.toUpperCase().trim() === item.ticker.toUpperCase().trim()
      );

      const entryPrice = item.entryPrice > 0 ? item.entryPrice : item.currentPrice;
      const currentPrice = item.currentPrice > 0 ? item.currentPrice : entryPrice;

      if (existingIdx >= 0) {
        // Update existing holding
        updatedPositions[existingIdx] = {
          ...updatedPositions[existingIdx],
          type: item.type || updatedPositions[existingIdx].type,
          shares: item.shares,
          entryPrice: entryPrice > 0 ? entryPrice : updatedPositions[existingIdx].entryPrice,
          currentPrice: currentPrice > 0 ? currentPrice : updatedPositions[existingIdx].currentPrice,
          name: item.name || updatedPositions[existingIdx].name,
          currency: item.currency,
          lastPriceUpdate: new Date().toISOString()
        };
        updatedCount++;
      } else {
        // Add new position
        const newPos: StockPosition = {
          id: `pos-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
          ticker: item.ticker,
          name: item.name || item.ticker,
          type: item.type || 'long',
          entryPrice: entryPrice,
          currentPrice: currentPrice,
          shares: item.shares,
          assetType: item.assetType,
          currency: item.currency,
          exchange: item.currency === 'ILS' ? 'TASE' : 'US',
          stopLoss: 0,
          stopVerified: true,
          lastPriceUpdate: new Date().toISOString()
        };
        updatedPositions = [newPos, ...updatedPositions];
        addedCount++;
      }
    });

    confirmSave({ title: 'התיק עודכן!', write: savePositions(updatedPositions) });

    // Refresh quotes in the background
    refreshAllMarketPricesRef.current?.(updatedPositions, true);

    setReminderToastMessage(`🎉 נוספו ${addedCount} ניירות ערך חדשים ועודכנו ${updatedCount} בתיק שלך!`);
    setTimeout(() => setReminderToastMessage(null), 4500);

    setIsAiScannerOpen(false);
    setDetectedHoldings([]);
    setAiUploadedImage(null);
  };

  // Refresh single position price from API
  const refreshSinglePositionPrice = async (posId: string, ticker: string) => {
    if (!ticker || ticker === 'CASH' || ticker === 'CASH_ILS') return;
    try {
      const quote = await fetchStockQuote(ticker);
      if (quote && quote.price > 0) {
        const updated = positions.map(p => {
          if (p.id === posId) {
            return {
              ...p,
              currentPrice: quote.price,
              dailyChange: quote.change,
              dailyChangePct: quote.changePercent,
              lastPriceUpdate: quote.lastUpdated
            };
          }
          return p;
        });
        savePositions(updated);
        setReminderToastMessage(`🟢 מחיר ${ticker} עודכן ל-$${quote.price} (${quote.changePercent >= 0 ? '+' : ''}${quote.changePercent}%)`);
        setTimeout(() => setReminderToastMessage(null), 3000);
      }
    } catch (err) {
      console.warn(`Error updating single price for ${ticker}:`, err);
    }
  };

  // 3. Handlers for Positions & Risk Alerts
  const handleToggleStopVerified = (posId: string) => {
    const updated = positions.map(p => {
      if (p.id === posId) {
        return { ...p, stopVerified: !p.stopVerified };
      }
      return p;
    });
    savePositions(updated);
  };

  const handleOpenAddPosition = () => {
    setEditingPosId(null);
    setPosAssetType('stock');
    setPosTicker('');
    setPosName('');
    setPosType('long');
    setPosEntryPrice('');
    setPosCurrentPrice('');
    setPosShares('');
    setPosTotalInvestedUSD('');
    setPosValueMode('shares');
    setPosCashCurrency('USD');
    setPosExchange('NASDAQ');
    setPosPortfolioName('התיק הראשי');
    setPosStopLoss('');
    setPosTarget('');
    setPosImage('');
    setSearchQuery('');
    setSearchResults([]);
    setSelectedStock(null);
    setCurrentQuote(null);
    setPriceFetchError(null);
    setIsManualPriceOverride(false);
    setIsPositionModalOpen(true);
  };

  const handleEditPosition = (pos: StockPosition) => {
    setEditingPosId(pos.id);
    setPosAssetType(pos.assetType || 'stock');
    setPosTicker(pos.ticker);
    setPosName(pos.name);
    setPosType(pos.type);
    setPosEntryPrice(pos.entryPrice ? pos.entryPrice.toString() : '');
    setPosCurrentPrice(pos.currentPrice ? pos.currentPrice.toString() : '');
    setPosShares(pos.shares ? pos.shares.toString() : '1');
    if (pos.shares && pos.entryPrice) {
      setPosTotalInvestedUSD(Number((pos.shares * pos.entryPrice).toFixed(2)).toString());
    } else {
      setPosTotalInvestedUSD('');
    }
    setPosValueMode('shares');
    setPosCashCurrency(pos.currency || 'USD');
    setPosExchange(pos.exchange || 'NASDAQ');
    setPosPortfolioName('התיק הראשי');
    setPosStopLoss(pos.stopLoss ? pos.stopLoss.toString() : '');
    setPosTarget(pos.targetPrice ? pos.targetPrice.toString() : '');
    setPosImage(pos.image || '');
    setSearchQuery('');
    setSearchResults([]);
    setSelectedStock({ symbol: pos.ticker, name: pos.name, exchange: pos.exchange || 'US' });
    setCurrentQuote(null);
    setPriceFetchError(null);
    setIsManualPriceOverride(false);
    setIsPositionModalOpen(true);
    if (pos.assetType !== 'cash') {
      fetchPriceForTicker(pos.ticker);
    }
  };

  const handleSavePosition = () => {
    if (posAssetType === 'cash') {
      const amount = parseFloat(posShares) || 0;
      if (amount <= 0) return;

      const newCashPos: StockPosition = {
        id: editingPosId || `pos-${Date.now()}`,
        ticker: posCashCurrency === 'ILS' ? 'CASH_ILS' : 'CASH',
        name: posCashCurrency === 'ILS' ? 'יתרת מזומן בשקלים (₪)' : 'יתרת מזומן דולרית ($)',
        type: 'long',
        entryPrice: 1,
        currentPrice: 1,
        shares: amount,
        assetType: 'cash',
        currency: posCashCurrency,
        exchange: 'מזומן נזיל',
        stopLoss: 0,
        stopVerified: true
      };

      const updated = editingPosId 
        ? positions.map(p => p.id === editingPosId ? newCashPos : p)
        : [newCashPos, ...positions];

      confirmSave({ title: editingPosId ? 'הנכס עודכן!' : 'הנכס נוסף!', write: savePositions(updated) });
      setIsPositionModalOpen(false);
      return;
    }

    if (!posTicker) return;
    const entry = parseFloat(posEntryPrice) || parseFloat(posCurrentPrice) || 0;
    const curr = parseFloat(posCurrentPrice) || entry;
    let sharesNum = parseFloat(posShares);
    if (isNaN(sharesNum) || sharesNum <= 0) {
      const totalUSD = parseFloat(posTotalInvestedUSD);
      if (totalUSD > 0 && entry > 0) {
        sharesNum = parseFloat((totalUSD / entry).toFixed(4));
      } else {
        sharesNum = 1;
      }
    }
    const stop = parseFloat(posStopLoss) || 0;
    const target = parseFloat(posTarget) || undefined;

    const newPos: StockPosition = {
      id: editingPosId || `pos-${Date.now()}`,
      ticker: posTicker.toUpperCase().trim(),
      name: posName.trim() || posTicker.toUpperCase().trim(),
      type: posType,
      entryPrice: entry,
      currentPrice: curr,
      shares: sharesNum,
      assetType: 'stock',
      exchange: posExchange || 'US',
      stopLoss: stop,
      targetPrice: target,
      image: posImage || undefined,
      stopVerified: true,
      dailyChange: currentQuote?.change,
      dailyChangePct: currentQuote?.changePercent,
      lastPriceUpdate: currentQuote?.lastUpdated || new Date().toISOString()
    };

    const updated = editingPosId 
      ? positions.map(p => p.id === editingPosId ? newPos : p)
      : [newPos, ...positions];

    confirmSave({ title: editingPosId ? 'הנכס עודכן!' : 'הנכס נוסף!', write: savePositions(updated) });
    setIsPositionModalOpen(false);
  };

  const handleDeletePosition = (id: string) => {
    if (confirm('האם למחוק מניה זו מהמעקב?')) {
      const updated = positions.filter(p => p.id !== id);
      confirmSave({ title: 'הנכס נמחק', write: savePositions(updated) });
    }
  };

  // Trigger simulated reminder
  const handleSimulateReminder = () => {
    setReminderToastMessage('🔔 תזכורת Cal2Save: יום ראשון הגיע! זמן לצלם את מסך התיק בקולמקס/אינטראקטיב ולהעלות לעדכון הגרף השבועי 📈');
    setTimeout(() => {
      setReminderToastMessage(null);
    }, 6000);
  };

  const unverifiedStopsCount = positions.filter(p => !p.stopVerified).length;

  return (
    <div className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-6 pb-24 md:pb-8 animate-in fade-in slide-in-from-bottom-4 duration-500" dir="rtl">
      
      {/* Toast Notification Simulation */}
      {reminderToastMessage && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-[10000] max-w-md w-[92%] bg-slate-900 text-white p-4 rounded-2xl shadow-2xl border border-slate-700 flex items-start gap-3 animate-in slide-in-from-top duration-300" dir="rtl">
          <Bell className="text-amber-400 shrink-0 mt-0.5 animate-bounce" size={20} />
          <div className="flex-1 text-sm font-semibold leading-snug">
            {reminderToastMessage}
          </div>
          <button
            type="button"
            onClick={() => setReminderToastMessage(null)}
            className="c2s-btn-tap p-1 text-slate-400 hover:text-white rounded-lg cursor-pointer"
            aria-label="סגור התראה"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Unified Header */}
      <UnifiedHeader
        title="תיק מניות והשקעות"
        subtitle="שווי שוק, פילוח נכסים וחישוב רווח/הפסד בזמן אמת"
        icon={<TrendingUp className="text-blue-600 shrink-0" size={20} />}
        onAdd={handleOpenAddPosition}
        addLabel="הוסף נייר ערך"
        addTitle="הוספת נייר ערך חדש לתיק"
        controls={
          <div className="flex items-center justify-between sm:justify-end gap-2 flex-wrap w-full sm:w-auto">
            <button
              type="button"
              onClick={refreshLiveUsdRate}
              disabled={isUpdatingRate}
              className="c2s-btn-tap min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200/80 rounded-2xl text-xs font-bold text-emerald-800 shadow-2xs transition-all cursor-pointer"
              title={rateLastUpdated ? `שער דולר מעודכן: ${new Date(rateLastUpdated).toLocaleTimeString('he-IL')} (לחץ לרענון)` : 'לחץ לרענון שער דולר רציף מהשוק'}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <span>שער דולר:</span>
              <span className="font-black text-emerald-950 tabular-nums" dir="ltr">$1 = ₪{usdRate.toFixed(2)}</span>
              <RefreshCw size={12} className={`text-emerald-700 ml-0.5 ${isUpdatingRate ? 'animate-spin' : ''}`} />
            </button>

            {positions.some(p => p.assetType !== 'cash') && (
              <button
                type="button"
                onClick={() => refreshAllMarketPrices(undefined, false)}
                disabled={isRefreshingAllPrices}
                className="c2s-btn-tap min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200/80 border border-slate-200/80 rounded-2xl text-xs font-bold text-slate-700 shadow-2xs transition-all cursor-pointer"
                title="רענן את כל מחירי המניות ושער הדולר מהשוק"
              >
                <RefreshCw size={13} className={`text-blue-600 ${isRefreshingAllPrices ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">רענן מחירי שוק</span>
              </button>
            )}
          </div>
        }
      />

      {/* Quick Action Tiles */}
      <div className="grid grid-cols-2 gap-3 shrink-0">
        {/* 1. AI Portfolio Scanner (Highlight Tile) */}
        <button
          type="button"
          onClick={() => {
            setAiAnalysisError(null);
            setIsAiScannerOpen(true);
          }}
          className="c2s-btn-tap flex flex-col items-center justify-center p-4 sm:p-5 bg-gradient-to-tr from-indigo-600 via-purple-600 to-indigo-700 hover:from-indigo-700 hover:to-purple-800 text-white rounded-3xl transition-all group shadow-md shadow-indigo-500/25 cursor-pointer relative overflow-hidden text-right"
        >
          <span className="absolute top-2.5 right-2.5 bg-amber-400 text-slate-950 text-[10px] font-black px-2 py-0.5 rounded-lg shadow-xs flex items-center gap-1">
            <Sparkles size={11} /> AI סריקה
          </span>
          <div className="bg-white/20 p-2.5 sm:p-3 rounded-2xl mb-2 group-hover:scale-110 transition-transform border border-white/15">
            <Camera size={22} className="text-white" />
          </div>
          <span className="text-xs sm:text-sm font-black text-white text-center">סריקת תיק ב-AI</span>
          <span className="text-[10px] sm:text-[11px] text-indigo-100/90 text-center font-medium mt-0.5">
            צילום מסך ובניית התיק אוטומטית
          </span>
        </button>

        {/* 2. Manual Stock / Cash Position */}
        <button
          type="button"
          onClick={handleOpenAddPosition}
          className="c2s-btn-tap flex flex-col items-center justify-center p-4 sm:p-5 bg-blue-600 hover:bg-blue-700 text-white rounded-3xl transition-all group shadow-md shadow-blue-500/20 cursor-pointer"
        >
          <div className="bg-white/20 p-2.5 sm:p-3 rounded-2xl mb-2 group-hover:scale-110 transition-transform border border-white/15">
            <Plus size={22} className="text-white" />
          </div>
          <span className="text-xs sm:text-sm font-black text-white text-center">הוספת נייר ערך</span>
          <span className="text-[10px] sm:text-[11px] text-blue-100/90 text-center font-medium mt-0.5">
            מניה, קרן סל (ETF) או מזומן
          </span>
        </button>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Portfolio Current Value */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-[var(--c2s-shadow-sm)] relative overflow-hidden">
          <div className="flex justify-between items-center mb-1.5">
            <span className="text-xs font-bold text-slate-500">שווי שוק נוכחי (Live)</span>
            <span className="p-2 bg-blue-50 text-blue-600 rounded-xl border border-blue-100">
              <DollarSign size={16} />
            </span>
          </div>
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-2xl font-black text-slate-900 tracking-tight tabular-nums" dir="ltr">
              ${(totalHoldingsValueUSD > 0 ? totalHoldingsValueUSD : currentPortfolioValueUSD).toLocaleString()}
            </span>
            <span className="text-xs font-bold text-slate-400 tabular-nums" dir="ltr">
              (≈ ₪{Math.round((totalHoldingsValueUSD > 0 ? totalHoldingsValueUSD : currentPortfolioValueUSD) * usdRate).toLocaleString()})
            </span>
          </div>
          <div className="flex items-center justify-between mt-2.5 text-xs font-bold">
            <span className="text-slate-500 flex items-center gap-1 tabular-nums">
              <Clock size={12} className="text-slate-400" />
              {positions.length} נכסים ומזומן בתיק
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200/60">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live API
            </span>
          </div>
        </div>

        {/* 2. Total Cost Basis */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-[var(--c2s-shadow-sm)]">
          <div className="flex justify-between items-center mb-1.5">
            <span className="text-xs font-bold text-slate-500">עלות השקעה בנכסים</span>
            <span className="p-2 bg-indigo-50 text-indigo-600 rounded-xl border border-indigo-100">
              <Coins size={16} />
            </span>
          </div>
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-2xl font-black text-slate-900 tracking-tight tabular-nums" dir="ltr">
              ${(stockHoldingsCostUSD > 0 ? stockHoldingsCostUSD : (totalHoldingsCostUSD > 0 ? totalHoldingsCostUSD : totalDepositsUSD)).toLocaleString()}
            </span>
            <span className="text-xs font-bold text-slate-400 tabular-nums" dir="ltr">
              (≈ ₪{Math.round((stockHoldingsCostUSD > 0 ? stockHoldingsCostUSD : (totalHoldingsCostUSD > 0 ? totalHoldingsCostUSD : totalDepositsUSD)) * usdRate).toLocaleString()})
            </span>
          </div>
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 mt-2.5">
            <span className="tabular-nums">{stockHoldings.length} ניירות ערך</span>
            {totalCashUSD > 0 && (
              <span className="text-[10px] text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200/60 tabular-nums" dir="ltr">
                +${totalCashUSD.toLocaleString()} מזומן
              </span>
            )}
          </div>
        </div>

        {/* 3. Total Net Profit & ROI (תשואת התיק בהתאם למצב השוק - ללא מזומן) */}
        <div className={`border rounded-2xl p-4 sm:p-5 shadow-[var(--c2s-shadow-sm)] transition-all ${
          stockHoldingsProfitUSD >= 0 
            ? 'bg-gradient-to-br from-emerald-50/50 to-white border-emerald-200/80' 
            : 'bg-gradient-to-br from-rose-50/50 to-white border-rose-200/80'
        }`}>
          <div className="flex justify-between items-center mb-1.5">
            <span className="text-xs font-black text-slate-700 flex items-center gap-1">
              תשואת הנכסים לפי השוק
            </span>
            <span className={`p-2 rounded-xl ${(stockHoldingsProfitUSD >= 0) ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
              {(stockHoldingsProfitUSD >= 0) ? <ArrowUpRight size={16} /> : <ArrowDownRight size={16} />}
            </span>
          </div>
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className={`text-2xl font-black tracking-tight tabular-nums ${(stockHoldingsProfitUSD >= 0) ? 'text-emerald-600' : 'text-rose-600'}`} dir="ltr">
              {(stockHoldingsProfitUSD >= 0) ? `+$${stockHoldingsProfitUSD.toLocaleString()}` : `-$${Math.abs(stockHoldingsProfitUSD).toLocaleString()}`}
            </span>
            <span className={`text-xs font-black px-2 py-0.5 rounded-lg tabular-nums ${
              stockHoldingsReturnPct >= 0 ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
            }`} dir="ltr">
              {stockHoldingsReturnPct >= 0 ? `+${stockHoldingsReturnPct.toFixed(1)}%` : `${stockHoldingsReturnPct.toFixed(1)}%`}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs font-bold mt-2.5">
            <span className="text-slate-500 tabular-nums" dir="ltr">
              (≈ {stockHoldingsProfitUSD >= 0 ? `+₪${Math.round(stockHoldingsProfitUSD * usdRate).toLocaleString()}` : `-₪${Math.round(Math.abs(stockHoldingsProfitUSD) * usdRate).toLocaleString()}`})
            </span>
            <span className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
              stockHoldingsProfitUSD >= 0 ? 'text-emerald-700 bg-emerald-100/70' : 'text-rose-700 bg-rose-100/70'
            }`}>
              תשואה משוקללת (נכסים בלבד)
            </span>
          </div>
        </div>

        {/* 4. Active Positions & Stop Status */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-[var(--c2s-shadow-sm)]">
          <div className="flex justify-between items-center mb-1.5">
            <span className="text-xs font-bold text-slate-500">פיזור נכסים וסטופים</span>
            <span className="p-2 bg-amber-50 text-amber-600 rounded-xl border border-amber-100">
              <PieChartIcon size={16} />
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 tracking-tight tabular-nums">
              {positions.filter(p => p.assetType !== 'cash').length} מניות
            </span>
            <span className="text-xs font-bold text-slate-400">
              + מזומן נזיל
            </span>
          </div>
          <div className="mt-2.5 flex items-center gap-1.5">
            {unverifiedStopsCount > 0 ? (
              <button
                type="button"
                onClick={() => setActiveTab('positions')}
                className="c2s-btn-tap text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 px-2.5 py-0.5 rounded-lg border border-amber-200/70 cursor-pointer transition-colors"
              >
                ⚠️ {unverifiedStopsCount} מניות דורשות בדיקת סטופ!
              </button>
            ) : (
              <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-lg border border-emerald-200/60 flex items-center gap-1">
                <CheckCircle2 size={12} /> כל הסטופים מעודכנים
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2.5 overflow-x-auto hide-scrollbar">
        <button
          type="button"
          onClick={() => setActiveTab('holdings')}
          className={`c2s-btn-tap min-h-[42px] flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'holdings'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <PieChartIcon size={16} />
          <span>פיזור התיק והחזקות</span>
          <span className={`text-xs px-2 py-0.5 rounded-full font-black tabular-nums ${activeTab === 'holdings' ? 'bg-blue-700 text-white' : 'bg-slate-200 text-slate-700'}`}>
            {positions.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('timeline')}
          className={`c2s-btn-tap min-h-[42px] flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'timeline'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <TrendingUp size={16} />
          <span>גרף תשואה ושווי תיק</span>
          <span className={`text-xs px-2 py-0.5 rounded-full font-black tabular-nums ${
            activeTab === 'timeline' 
              ? 'bg-blue-700 text-white' 
              : stockHoldingsReturnPct >= 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
          }`} dir="ltr">
            {stockHoldingsReturnPct >= 0 ? `+${stockHoldingsReturnPct.toFixed(1)}%` : `${stockHoldingsReturnPct.toFixed(1)}%`}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('deposits')}
          className={`c2s-btn-tap min-h-[42px] flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'deposits'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Coins size={16} />
          <span>הפקדות לתיק</span>
          <span className={`text-xs px-2 py-0.5 rounded-full font-black tabular-nums ${activeTab === 'deposits' ? 'bg-blue-700 text-white' : 'bg-slate-200 text-slate-700'}`}>
            {deposits.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('positions')}
          className={`c2s-btn-tap min-h-[42px] flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'positions'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <ShieldAlert size={16} />
          <span>משמעת וסטופים</span>
          <span className={`text-xs px-2 py-0.5 rounded-full font-black tabular-nums ${activeTab === 'positions' ? 'bg-blue-700 text-white' : 'bg-slate-200 text-slate-700'}`}>
            {positions.length}
          </span>
        </button>
      </div>

      {/* TAB 0: Portfolio Holdings, Asset Allocation Pie Chart & Performance Return Chart */}
      {activeTab === 'holdings' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          
          {/* Top Row: Portfolio Allocation Donut Chart + Holdings Breakdown */}
          <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl shadow-[var(--c2s-shadow-sm)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                  <PieChartIcon className="text-blue-600 shrink-0" size={22} />
                  <span>פיזור התיק והקצאת נכסים (Asset Allocation)</span>
                </h2>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  פילוח ויזואלי של כל המניות, תעודות הסל ויתרות המזומן הנזילות בתיק שלך
                </p>
              </div>

              <button
                type="button"
                onClick={handleOpenAddPosition}
                className="c2s-btn-tap min-h-[40px] bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl flex items-center gap-1.5 shadow-sm transition-all self-start sm:self-auto cursor-pointer"
              >
                <Plus size={16} /> הוסף נייר ערך / מזומן
              </button>
            </div>

            {positions.length > 0 ? (
              <div className="flex flex-col lg:flex-row items-center justify-center gap-10 w-full py-4">
                {/* Interactive Donut Chart */}
                <div className="w-60 h-60 sm:w-64 sm:h-64 relative animate-in zoom-in duration-500 group shrink-0">
                  <svg 
                    viewBox="-1.15 -1.15 2.3 2.3" 
                    className="w-full h-full transform -rotate-90 overflow-visible"
                    style={{ overflow: 'visible' }}
                  >
                    {renderHoldingsPieSlices()}
                  </svg>
                  {/* Center Hole Overlay */}
                  <div className="absolute inset-0 m-auto w-36 h-36 bg-white rounded-full flex flex-col items-center justify-center shadow-xs pointer-events-none transition-all border border-slate-100">
                    <span className="text-xs font-bold text-slate-400 text-center px-2 truncate max-w-[120px]">
                      {hoveredHoldingSlice 
                        ? hoveredHoldingSlice
                        : 'שווי כלל התיק'}
                    </span>
                    <span className="text-xl font-black text-slate-900 mt-0.5 tabular-nums" dir="ltr">
                      ${hoveredHoldingSlice 
                        ? (sortedHoldingsForPie.find(h => h.ticker === hoveredHoldingSlice)?.valueUSD || 0).toLocaleString()
                        : totalHoldingsValueUSD.toLocaleString()}
                    </span>
                    <span className="text-[10px] font-extrabold text-blue-600 mt-0.5 tabular-nums">
                      {hoveredHoldingSlice 
                        ? `${(sortedHoldingsForPie.find(h => h.ticker === hoveredHoldingSlice)?.pct || 0).toFixed(1)}% מהתיק`
                        : `100% פיזור`}
                    </span>
                  </div>
                </div>

                {/* Allocation Progress Bars and Legend */}
                <div className="flex-1 w-full space-y-3">
                  {sortedHoldingsForPie.map((h, idx) => {
                    const color = pieColors[idx % pieColors.length];
                    const isHovered = hoveredHoldingSlice === h.ticker;
                    const isCash = h.assetType === 'cash';

                    return (
                      <div 
                        key={h.id}
                        className={`p-3 rounded-2xl border transition-all cursor-pointer ${
                          isHovered 
                            ? 'bg-blue-50/70 border-blue-200 shadow-sm' 
                            : 'bg-slate-50/60 hover:bg-slate-50 border-slate-200/80'
                        }`}
                        onMouseEnter={() => setHoveredHoldingSlice(h.ticker)}
                        onMouseLeave={() => setHoveredHoldingSlice(null)}
                      >
                        <div className="flex justify-between items-center mb-1.5">
                          <div className="flex items-center gap-2">
                            <div className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                            <span className="text-sm font-black text-slate-900">{h.ticker}</span>
                            {isCash && (
                              <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-1.5 py-0.5 rounded">
                                מזומן
                              </span>
                            )}
                          </div>
                          
                          <div className="text-left shrink-0 tabular-nums" dir="ltr">
                            <span className="text-sm font-black text-slate-900 mr-1">
                              ${h.valueUSD.toLocaleString()}
                            </span>
                            <span className="text-xs font-bold text-slate-400">
                              ({h.pct.toFixed(1)}%)
                            </span>
                          </div>
                        </div>

                        {/* Progress Bar */}
                        <div className="w-full bg-slate-200/70 rounded-full h-2 overflow-hidden">
                          <div 
                            className="h-full rounded-full transition-all duration-500"
                            style={{ 
                              width: `${Math.max(h.pct, 2)}%`, 
                              backgroundColor: color 
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="py-12 text-center text-slate-400 text-sm bg-slate-50/60 rounded-2xl border border-dashed border-slate-200 flex flex-col items-center justify-center gap-3">
                <p className="font-medium text-slate-500">אין עדיין ניירות ערך או מזומן בתיק.</p>
                <button
                  type="button"
                  onClick={handleOpenAddPosition}
                  className="c2s-btn-tap min-h-[42px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
                >
                  + לחץ להוספת מניה או יתרת מזומן ראשונה
                </button>
              </div>
            )}
          </div>

          {/* Performance & Return Comparison Bar Chart */}
          <div className="bg-white border border-slate-200/90 p-5 sm:p-6 rounded-3xl shadow-[var(--c2s-shadow-sm)] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2 flex-wrap">
                  <TrendingUp className="text-emerald-600 shrink-0" size={20} />
                  <span>גרף תשואת החזקות התיק</span>
                  <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-lg whitespace-nowrap" dir="ltr">P&amp;L %</span>
                </h3>
                <p className="text-xs text-slate-500 font-medium">
                  תשואת רווח/הפסד באחוזים לכל נייר ערך לפי מחיר הקנייה הממוצע
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`text-xs font-black px-2.5 py-1 rounded-xl tabular-nums ${
                  totalHoldingsReturnPct >= 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                }`}>
                  תשואת נכסים משוקללת (ללא מזומן): <span dir="ltr">{totalHoldingsReturnPct >= 0 ? `+${totalHoldingsReturnPct.toFixed(1)}%` : `${totalHoldingsReturnPct.toFixed(1)}%`}</span>
                </span>
              </div>
            </div>

            {/* Performance Sticks & Cards */}
            {holdingsList.filter(h => h.assetType !== 'cash').length === 0 ? (
              <div className="py-8 text-center text-slate-400 text-xs font-medium bg-slate-50/70 rounded-2xl border border-slate-100">
                הוסף מניות או קרנות סל (ETF) כדי לראות השוואת תשואות בין ניירות הערך בתיק.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 pt-2">
                {holdingsList.filter(h => h.assetType !== 'cash').map(pos => {
                  const isPositive = pos.pnlPct >= 0;
                  return (
                    <div key={pos.id} className="p-4 bg-slate-50 border border-slate-200/90 hover:border-slate-300 rounded-2xl flex flex-col justify-between transition-all shadow-2xs">
                      <div>
                        <div className="flex justify-between items-start mb-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-black text-base text-slate-900">{pos.ticker}</span>
                            <span className="text-[10px] bg-slate-200/80 text-slate-700 font-bold px-1.5 py-0.5 rounded">
                              {pos.exchange || 'US'}
                            </span>
                            <span className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                              pos.type === 'short' ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'
                            }`}>
                              {pos.type === 'short' ? 'שורט 🔴' : 'לונג 🟢'}
                            </span>
                          </div>
                          <span className={`text-xs font-black px-2.5 py-0.5 rounded-lg tabular-nums ${
                            isPositive ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                          }`} dir="ltr">
                            {isPositive ? `+${pos.pnlPct}%` : `${pos.pnlPct}%`}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 font-medium truncate mb-3">
                          {pos.name}
                        </p>

                        <div className="grid grid-cols-2 gap-2 text-xs bg-white p-2.5 rounded-xl border border-slate-200/70 mb-2">
                          <div>
                            <span className="text-[10px] text-slate-400 block font-bold">מחיר שוק (Live)</span>
                            <span className="font-black text-slate-900 tabular-nums" dir="ltr">${pos.currentPrice}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 block font-bold">
                              {pos.type === 'short' ? 'שער כניסה (שורט)' : 'מחיר קנייה ממוצע'}
                            </span>
                            <span className="font-bold text-slate-700 tabular-nums" dir="ltr">${pos.entryPrice}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 block font-bold">שווי שוק כולל</span>
                            <span className="font-bold text-slate-800 tabular-nums" dir="ltr">${pos.valueUSD.toLocaleString()}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 block font-bold">תשואה על הנייר</span>
                            <span className={`font-black tabular-nums ${isPositive ? 'text-emerald-600' : 'text-rose-600'}`} dir="ltr">
                              {isPositive ? `+$${pos.pnlUSD}` : `-$${Math.abs(pos.pnlUSD)}`}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between items-center text-xs pt-1.5 border-t border-slate-200/60">
                          <button
                            type="button"
                            onClick={() => refreshSinglePositionPrice(pos.id, pos.ticker)}
                            className="c2s-btn-tap text-blue-600 hover:text-blue-800 font-bold flex items-center gap-1 text-[11px] py-1 px-1.5 rounded-lg hover:bg-blue-50 transition-colors cursor-pointer"
                            title="רענן מחיר שוק עכשיו מה-API"
                          >
                            <RefreshCw size={11} />
                            <span>רענן מחיר שוק</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditPosition(pos)}
                            className="c2s-btn-tap text-slate-500 hover:text-slate-800 p-1.5 rounded-lg hover:bg-slate-200/60 transition-colors cursor-pointer"
                            title="ערוך פוזיציה"
                          >
                            <Edit3 size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Full Holdings Table & Asset Cards */}
          <div className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-[var(--c2s-shadow-sm)] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <Briefcase className="text-blue-600 shrink-0" size={20} />
                  <span>רשימת כלל הנכסים, הכמויות ופרטי הרכישה</span>
                </h3>
                <p className="text-xs text-slate-500 font-medium">
                  פירוט החזקות מניות, מחירי שוק חיים מה-API, תשואות על הנייר ויתרות מזומן
                </p>
              </div>

              <button
                type="button"
                onClick={handleOpenAddPosition}
                className="c2s-btn-tap min-h-[38px] bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-colors self-start sm:self-auto cursor-pointer"
              >
                <Plus size={15} /> הוסף פוזיציה / מניה
              </button>
            </div>

            {holdingsList.length === 0 ? (
              <div className="py-8 text-center text-slate-400 text-xs font-medium bg-slate-50/70 rounded-2xl border border-slate-100">
                אין עדיין רשומות להצגה בטבלת הנכסים.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-slate-400 font-bold">
                      <th className="pb-3 pr-2 text-right">נכס / נייר ערך</th>
                      <th className="pb-3 text-center">בורסה / סוג</th>
                      <th className="pb-3 text-center">כמות מניות</th>
                      <th className="pb-3 text-center">מחיר קנייה</th>
                      <th className="pb-3 text-center">מחיר שוק (Live API)</th>
                      <th className="pb-3 text-center">שווי שוק ($)</th>
                      <th className="pb-3 text-center">תשואה על הנייר</th>
                      <th className="pb-3 text-left pl-2">פעולות</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {holdingsList.map((item) => {
                      const isCash = item.assetType === 'cash';
                      const isPositive = item.pnlPct >= 0;

                      return (
                        <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3.5 pr-2">
                            <div className="flex items-center gap-2.5">
                              <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-black text-xs shrink-0 ${
                                isCash ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'
                              }`}>
                                {isCash ? '💵' : item.ticker.slice(0, 2)}
                              </div>
                              <div className="min-w-0">
                                <p className="font-black text-slate-900 text-sm">{item.ticker}</p>
                                <p className="text-[11px] text-slate-400 truncate max-w-[160px]">{item.name}</p>
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 text-center">
                            <div className="flex flex-col items-center gap-1">
                              <span className="bg-slate-100 text-slate-600 font-bold px-2 py-0.5 rounded-md text-[10px]">
                                {item.exchange || (isCash ? 'מזומן' : 'US')}
                              </span>
                              {!isCash && (
                                <span className={`text-[9px] font-black px-1.5 py-0.5 rounded ${
                                  item.type === 'short' ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'
                                }`}>
                                  {item.type === 'short' ? 'שורט' : 'לונג'}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-3.5 text-center font-bold text-slate-800 tabular-nums" dir="ltr">
                            {isCash ? `${item.shares.toLocaleString()} ${item.currency}` : item.shares}
                          </td>

                          <td className="py-3.5 text-center font-bold text-slate-700 tabular-nums" dir="ltr">
                            {isCash ? '-' : `$${item.entryPrice}`}
                          </td>

                          <td className="py-3.5 text-center tabular-nums" dir="ltr">
                            {isCash ? (
                              <span className="text-slate-400">-</span>
                            ) : (
                              <div>
                                <span className="font-black text-slate-900 text-xs block">${item.currentPrice}</span>
                                {item.dailyChangePct !== undefined && (
                                  <span className={`text-[10px] font-bold block ${item.dailyChangePct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                    {item.dailyChangePct >= 0 ? `+${item.dailyChangePct}%` : `${item.dailyChangePct}%`}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>

                          <td className="py-3.5 text-center font-black text-slate-900 text-sm tabular-nums" dir="ltr">
                            ${item.valueUSD.toLocaleString()}
                            <span className="text-[10px] text-slate-400 font-normal block tabular-nums">
                              ≈ ₪{Math.round(item.valueUSD * usdRate).toLocaleString()}
                            </span>
                          </td>

                          <td className="py-3.5 text-center">
                            {isCash ? (
                              <span className="text-slate-400 font-bold tabular-nums">0.0%</span>
                            ) : (
                              <div className="flex flex-col items-center">
                                <span className={`font-black text-xs px-2 py-0.5 rounded-md tabular-nums ${
                                  isPositive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                                }`} dir="ltr">
                                  {isPositive ? `+${item.pnlPct}%` : `${item.pnlPct}%`}
                                </span>
                                <span className={`text-[10px] font-bold mt-0.5 tabular-nums ${isPositive ? 'text-emerald-600' : 'text-rose-600'}`} dir="ltr">
                                  {isPositive ? `+$${item.pnlUSD}` : `-$${Math.abs(item.pnlUSD)}`}
                                </span>
                              </div>
                            )}
                          </td>

                          <td className="py-3.5 text-left pl-2">
                            <div className="flex items-center gap-1 justify-end">
                              {!isCash && (
                                <button
                                  type="button"
                                  onClick={() => refreshSinglePositionPrice(item.id, item.ticker)}
                                  className="c2s-btn-tap p-2 text-blue-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                                  title="רענן מחיר שוק עכשיו"
                                >
                                  <RefreshCw size={14} />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleEditPosition(item)}
                                className="c2s-btn-tap p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                                title="ערוך פוזיציה"
                              >
                                <Edit3 size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeletePosition(item.id)}
                                className="c2s-btn-tap p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                title="מחק נכס"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 1: Live Market Performance & Total Return Chart */}
      {activeTab === 'timeline' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          
          {/* Main Interactive Market-Driven Performance Chart */}
          <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs">
            {/* Top Bar: Title & High-Level Summary */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                  <TrendingUp className="text-emerald-600 shrink-0" size={22} />
                  <span>גרף תשואה ושווי תיק (נתוני שוק חיים)</span>
                </h2>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  התקדמות התשואה של כלל התיק לפי מחירי הרכישה שלך ונתוני הבורסה בזמן אמת
                </p>
              </div>

              {/* Summary Stats Badges */}
              <div className="flex flex-wrap items-center gap-2.5">
                <div className={`px-3 py-1.5 rounded-2xl flex items-center gap-2 border ${
                  stockHoldingsReturnPct >= 0 
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200' 
                    : 'bg-rose-50 text-rose-800 border-rose-200'
                }`}>
                  <span className="text-[10px] font-bold block text-slate-500">תשואה כוללת:</span>
                  <span className="text-sm font-black" dir="ltr">
                    {stockHoldingsReturnPct >= 0 ? `+${stockHoldingsReturnPct.toFixed(1)}%` : `${stockHoldingsReturnPct.toFixed(1)}%`}
                  </span>
                  <span className="text-xs font-bold" dir="ltr">
                    ({stockHoldingsProfitUSD >= 0 ? `+$${stockHoldingsProfitUSD.toLocaleString()}` : `-$${Math.abs(stockHoldingsProfitUSD).toLocaleString()}`})
                  </span>
                </div>

                <div className="bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-2xl flex items-center gap-2 text-xs">
                  <span className="text-slate-400 font-bold">שווי נוכחי:</span>
                  <span className="font-black text-slate-900" dir="ltr">
                    ${stockHoldingsValueUSD.toLocaleString()}
                  </span>
                </div>

                <div className="bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-2xl flex items-center gap-2 text-xs">
                  <span className="text-slate-400 font-bold">עלות קנייה (קרן):</span>
                  <span className="font-bold text-slate-700" dir="ltr">
                    ${stockHoldingsCostUSD.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            {/* Controls Bar: Timeframe & Metric Toggles */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 bg-slate-50/80 p-2.5 rounded-2xl border border-slate-100">
              {/* Metric Toggle */}
              <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setChartMetric('returnPct')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                    chartMetric === 'returnPct'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  תשואה באחוזים (% רווח)
                </button>
                <button
                  type="button"
                  onClick={() => setChartMetric('valueUSD')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                    chartMetric === 'valueUSD'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  שווי שוק ($ USD)
                </button>
              </div>

              {/* Timeframe Buttons */}
              <div className="flex items-center gap-1 overflow-x-auto self-end sm:self-auto">
                {[
                  { id: 'all', label: 'מתחילת ההשקעה' },
                  { id: '1mo', label: '1 חודש' },
                  { id: '3mo', label: '3 חודשים' },
                  { id: '1y', label: '1 שנה' },
                ].map((tf) => (
                  <button
                    key={tf.id}
                    type="button"
                    onClick={() => setChartTimeframe(tf.id as any)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                      chartTimeframe === tf.id
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-500 hover:text-slate-900 hover:bg-white'
                    }`}
                  >
                    {tf.label}
                  </button>
                ))}
              </div>
            </div>

            {/* SVG Interactive Market Chart */}
            {stockHoldings.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-sm bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                אין עדיין מניות או ניירות ערך בתיק שלך כדי להציג גרף תשואה.
                <button onClick={handleOpenAddPosition} className="block mx-auto mt-2 text-blue-600 font-bold hover:underline">
                  + הוסף מניה ראשונה לתיק
                </button>
              </div>
            ) : portfolioHistory.length === 0 || isLoadingHistory ? (
              <div className="py-16 text-center text-slate-400 text-sm flex flex-col items-center justify-center gap-2">
                <RefreshCw size={24} className="animate-spin text-emerald-600" />
                <span>טוען נתוני שוק היסטוריים ומחשב תשואה כוללת...</span>
              </div>
            ) : (() => {
              const pointsData = portfolioHistory;
              const values = pointsData.map(p => chartMetric === 'returnPct' ? p.returnPct : p.valueUSD);
              const minRaw = Math.min(...values);
              const maxRaw = Math.max(...values);
              
              const isProfit = stockHoldingsReturnPct >= 0;
              const primaryColor = isProfit ? '#10b981' : '#f43f5e';
              const gradientId = isProfit ? 'profitGradient' : 'lossGradient';

              const paddingX = 45;
              const paddingY = 35;
              const chartWidth = 760;
              const chartHeight = 250;

              // Ensure zero baseline is visible if we are plotting return %
              const minVal = chartMetric === 'returnPct' ? Math.min(minRaw, -1) : minRaw * 0.96;
              const maxVal = chartMetric === 'returnPct' ? Math.max(maxRaw, 1) : maxRaw * 1.04;
              const range = maxVal - minVal || 1;

              const getX = (idx: number) => paddingX + (idx / Math.max(pointsData.length - 1, 1)) * (chartWidth - paddingX * 2);
              const getY = (val: number) => chartHeight - paddingY - ((val - minVal) / range) * (chartHeight - paddingY * 2);

              const coords = pointsData.map((p, idx) => ({
                x: getX(idx),
                y: getY(chartMetric === 'returnPct' ? p.returnPct : p.valueUSD),
                point: p
              }));

              const polylinePoints = coords.map(c => `${c.x},${c.y}`).join(' ');
              const areaPoints = `${coords[0].x},${chartHeight - paddingY} ` + polylinePoints + ` ${coords[coords.length - 1].x},${chartHeight - paddingY}`;

              return (
                <div className="w-full overflow-x-auto">
                  <div className="min-w-[620px] relative">
                    <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} className="w-full h-64 overflow-visible">
                      <defs>
                        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={primaryColor} stopOpacity="0.28" />
                          <stop offset="100%" stopColor={primaryColor} stopOpacity="0.0" />
                        </linearGradient>
                      </defs>

                      {/* Horizontal Grid lines */}
                      {[0, 0.25, 0.5, 0.75, 1].map((pct, i) => {
                        const y = paddingY + pct * (chartHeight - paddingY * 2);
                        const labelVal = Number((maxVal - pct * range).toFixed(1));
                        return (
                          <g key={i}>
                            <line x1={paddingX} y1={y} x2={chartWidth - paddingX} y2={y} stroke="#f1f5f9" strokeDasharray="3 3" />
                            <text x={paddingX - 8} y={y + 3.5} textAnchor="end" className="text-[10px] fill-slate-400 font-bold">
                              {chartMetric === 'returnPct' ? `${labelVal > 0 ? '+' : ''}${labelVal}%` : `$${Math.round(labelVal).toLocaleString()}`}
                            </text>
                          </g>
                        );
                      })}

                      {/* Area Gradient Fill */}
                      <polygon points={areaPoints} fill={`url(#${gradientId})`} />

                      {/* Line Stroke */}
                      <polyline
                        fill="none"
                        stroke={primaryColor}
                        strokeWidth="3.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={polylinePoints}
                      />

                      {/* Interactive Point Markers */}
                      {coords.map((c, idx) => {
                        const isHovered = hoveredChartPoint?.date === c.point.date;
                        const isFirst = idx === 0;
                        const isLast = idx === coords.length - 1;
                        const showMarker = isFirst || isLast || isHovered || (coords.length <= 15) || (idx % Math.ceil(coords.length / 8) === 0);

                        return (
                          <g 
                            key={c.point.date + idx}
                            className="cursor-pointer group/point"
                            onMouseEnter={() => setHoveredChartPoint(c.point)}
                            onClick={() => setHoveredChartPoint(c.point)}
                          >
                            {/* Hit Area */}
                            <circle cx={c.x} cy={c.y} r="14" fill="transparent" />

                            {showMarker && (
                              <>
                                {/* Outer Glow */}
                                <circle 
                                  cx={c.x} 
                                  cy={c.y} 
                                  r={isHovered || isLast ? '7' : '4'} 
                                  fill={primaryColor} 
                                  fillOpacity="0.25" 
                                  className="transition-all"
                                />
                                {/* Inner Dot */}
                                <circle 
                                  cx={c.x} 
                                  cy={c.y} 
                                  r={isHovered || isLast ? '4.5' : '2.5'} 
                                  fill={primaryColor} 
                                  stroke="#ffffff" 
                                  strokeWidth="1.8" 
                                />
                              </>
                            )}

                            {/* Date Label on Bottom Axis */}
                            {showMarker && (
                              <text 
                                x={c.x} 
                                y={chartHeight - 12} 
                                textAnchor="middle" 
                                className="text-[10px] font-bold fill-slate-400"
                              >
                                {c.point.date.includes('-') ? c.point.date.split('-').slice(1).reverse().join('/') : c.point.date}
                              </text>
                            )}

                            {/* Highlight Latest Point */}
                            {isLast && !hoveredChartPoint && (
                              <g>
                                <rect 
                                  x={c.x - 38} 
                                  y={c.y - 24} 
                                  width="76" 
                                  height="18" 
                                  rx="6" 
                                  fill="#0f172a" 
                                />
                                <text 
                                  x={c.x} 
                                  y={c.y - 12} 
                                  textAnchor="middle" 
                                  className="text-[10px] font-black fill-white"
                                >
                                  {chartMetric === 'returnPct' ? `+${c.point.returnPct}%` : `$${c.point.valueUSD.toLocaleString()}`}
                                </text>
                              </g>
                            )}
                          </g>
                        );
                      })}
                    </svg>

                    {/* Hovered Point Card Floating Badge */}
                    {hoveredChartPoint && (
                      <div className="mt-3 p-3 bg-slate-900 text-white rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs animate-in fade-in duration-150">
                        <div className="flex items-center gap-2">
                          <span className="text-slate-400 font-bold">תאריך:</span>
                          <span className="font-black text-amber-300" dir="ltr">{hoveredChartPoint.date}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-400 font-bold">שווי תיק:</span>
                          <span className="font-black" dir="ltr">${hoveredChartPoint.valueUSD.toLocaleString()}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-400 font-bold">תשואה כוללת:</span>
                          <span className={`font-black ${hoveredChartPoint.returnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`} dir="ltr">
                            {hoveredChartPoint.returnPct >= 0 ? `+${hoveredChartPoint.returnPct}%` : `${hoveredChartPoint.returnPct}%`}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-400 font-bold">רווח כספי:</span>
                          <span className={`font-black ${hoveredChartPoint.profitUSD >= 0 ? 'text-emerald-400' : 'text-rose-400'}`} dir="ltr">
                            {hoveredChartPoint.profitUSD >= 0 ? `+$${hoveredChartPoint.profitUSD.toLocaleString()}` : `-$${Math.abs(hoveredChartPoint.profitUSD).toLocaleString()}`}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Bottom Insight Note */}
            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span className="flex items-center gap-1.5 font-medium">
                <Sparkles size={14} className="text-emerald-600 shrink-0" />
                <span>הגרף מחושב ישירות מנתוני השוק: מעקב מדויק אחר תשואת התיק מול מחיר הקנייה הממוצע.</span>
              </span>
              <button
                type="button"
                onClick={() => refreshAllMarketPrices(undefined, false)}
                className="text-blue-600 hover:text-blue-800 font-bold flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <RefreshCw size={12} className={isRefreshingAllPrices ? 'animate-spin' : ''} />
                <span>רענן נתוני שוק</span>
              </button>
            </div>
          </div>


        </div>
      )}

      {/* TAB 2: Deposits Management (ממש כמו ביעדי החיסכון) */}
      {activeTab === 'deposits' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200/80 rounded-3xl p-4 sm:p-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <div>
                <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                  <Coins className="text-blue-600" size={20} />
                  מעקב הפקדות לתיק ההשקעות
                </h2>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  תיעוד כל ההפקדות וההעברות שבוצעו לחשבון המסחר (בשקלים ובדולרים)
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3">
                <div className="text-left bg-slate-50 px-3.5 py-2 rounded-xl border border-slate-200/80">
                  <span className="text-[10px] text-slate-500 block font-bold">סה״כ הופקד בתיק:</span>
                  <span className="text-sm font-black text-slate-900 tabular-nums" dir="ltr">
                    ${totalDepositsUSD.toLocaleString()} <span className="text-xs text-slate-500 font-bold">(₪{totalDepositsILS.toLocaleString()})</span>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleOpenAddDeposit}
                  className="c2s-btn-tap min-h-[44px] bg-blue-600 hover:bg-blue-700 text-white text-xs font-black px-4 py-2.5 rounded-xl flex items-center gap-1.5 shadow-sm transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 cursor-pointer"
                >
                  <Plus size={15} /> הוסף הפקדה חדשה
                </button>
              </div>
            </div>

            {/* Deposits Table */}
            {deposits.length === 0 ? (
              <div className="text-center py-12 px-4 text-slate-500 text-xs bg-slate-50/70 rounded-2xl border border-dashed border-slate-200 flex flex-col items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100">
                  <Coins size={20} />
                </div>
                <p className="font-bold text-slate-700 text-sm">עדיין לא תועדו הפקדות לחשבון זה</p>
                <button
                  type="button"
                  onClick={handleOpenAddDeposit}
                  className="c2s-btn-tap min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs transition-all active:scale-[0.98] cursor-pointer"
                >
                  + הוסף הפקדה ראשונה
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {deposits.map((dep) => (
                  <div 
                    key={dep.id} 
                    className="flex justify-between items-center p-3.5 sm:p-4 bg-slate-50/70 hover:bg-slate-50 rounded-2xl border border-slate-200/80 transition-all gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-black text-sm shrink-0 border border-emerald-200/60">
                        +
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-slate-800 truncate">
                          {dep.note || 'הפקדה לתיק השקעות'}
                        </p>
                        <p className="text-xs text-slate-500 flex items-center gap-1 font-medium mt-0.5 tabular-nums">
                          <Calendar size={12} className="shrink-0" />
                          <span dir="ltr">{dep.date}</span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                      <div className="text-left tabular-nums" dir="ltr">
                        <span className="font-black text-base text-emerald-600 block">
                          +${dep.amountUSD.toLocaleString()}
                        </span>
                        <span className="text-xs font-bold text-slate-500 block">
                          ≈ +₪{dep.amountILS.toLocaleString()}
                        </span>
                      </div>
                      <button 
                        type="button"
                        onClick={() => handleDeleteDeposit(dep.id)}
                        className="c2s-btn-tap min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors active:scale-[0.96] cursor-pointer"
                        title="מחק הפקדה"
                        aria-label="מחק הפקדה"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Stock Positions & Risk Alerts (מניות פתוחות, לונג/שורט והתראות סטופים) */}
      {activeTab === 'positions' && (
        <div className="space-y-6">
          {/* Risk & Discipline Alerts Banner */}
          <div className="bg-amber-50/90 border border-amber-200/90 rounded-3xl p-4 sm:p-6 shadow-xs">
            <div className="flex items-start gap-3.5 sm:gap-4">
              <div className="p-3 bg-amber-100 text-amber-800 rounded-2xl shrink-0">
                <ShieldAlert size={24} />
              </div>
              <div className="flex-1 space-y-2.5 min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="font-black text-base text-amber-950">
                    התראות משמעת מסחר וניהול סיכונים
                  </h3>
                  <span className="text-xs font-bold text-amber-800 bg-amber-100/80 px-2.5 py-1 rounded-full w-fit">
                    בדיקה שבועית מומלצת
                  </span>
                </div>
                <p className="text-xs text-amber-900/85 font-medium leading-relaxed">
                  האם עדכנת סטופים לכל המניות הפתוחות השבוע? האם מימשת חלק מהרווחים בסחורה שהגיעה ליעד?
                  סמן את הצ׳קבוקס של כל מניה שווידאת עבורה סטופ פעיל במערכת המסחר:
                </p>

                {/* Quick Interactive Checklist */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 pt-2">
                  {positions.map((pos) => (
                    <button
                      key={pos.id}
                      type="button"
                      onClick={() => handleToggleStopVerified(pos.id)}
                      className={`c2s-btn-tap min-h-[44px] flex items-center justify-between px-3 py-2.5 rounded-xl border text-xs font-bold transition-all text-right active:scale-[0.98] cursor-pointer ${
                        pos.stopVerified
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                          : 'bg-white border-amber-200 text-slate-700 hover:bg-amber-100/50'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {pos.stopVerified ? (
                          <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                        ) : (
                          <Square size={16} className="text-amber-500 shrink-0" />
                        )}
                        <span className="truncate" dir="ltr">{pos.ticker}</span>
                      </div>
                      <span className="text-[11px] text-slate-500 font-bold tabular-nums shrink-0" dir="ltr">
                        SL: ${pos.stopLoss}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Positions Table & Header */}
          <div className="bg-white border border-slate-200/80 rounded-3xl p-4 sm:p-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <div>
                <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                  <SlidersHorizontal className="text-blue-600" size={20} />
                  מניות פתוחות (לונג ושורט)
                </h2>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  פירוט החזקות פעילות, מחירי כניסה, סטופ-לוס ויעדי מימוש רווחים
                </p>
              </div>

              <button
                type="button"
                onClick={handleOpenAddPosition}
                className="c2s-btn-tap min-h-[44px] bg-blue-600 hover:bg-blue-700 text-white text-xs font-black px-4 py-2.5 rounded-xl flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 cursor-pointer"
              >
                <Plus size={15} /> הוסף מניה / פוזיציה
              </button>
            </div>

            {/* Positions Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {positions.map((pos) => {
                const isLong = pos.type === 'long';
                const pnl = isLong ? pos.currentPrice - pos.entryPrice : pos.entryPrice - pos.currentPrice;
                const pnlPct = pos.entryPrice > 0 ? (pnl / pos.entryPrice) * 100 : 0;
                const isProfitable = pnl >= 0;

                return (
                  <div 
                    key={pos.id} 
                    className="bg-slate-50/70 border border-slate-200/80 rounded-2xl p-4 flex flex-col justify-between hover:border-slate-300 transition-all space-y-3"
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        <span className="text-lg font-black text-slate-900 tracking-tight" dir="ltr">
                          {pos.ticker}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                          isLong ? 'bg-emerald-50 text-emerald-700 border-emerald-200/60' : 'bg-rose-50 text-rose-700 border-rose-200/60'
                        }`}>
                          {isLong ? 'לונג (Long 🟢)' : 'שורט (Short 🔴)'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <span
                          className={`text-xs font-black px-2 py-1 rounded-lg tabular-nums border ${
                            isProfitable ? 'bg-emerald-50 text-emerald-700 border-emerald-200/60' : 'bg-rose-50 text-rose-700 border-rose-200/60'
                          }`}
                          dir="ltr"
                        >
                          {isProfitable ? `+${pnlPct.toFixed(1)}%` : `${pnlPct.toFixed(1)}%`}
                        </span>
                        {pos.assetType !== 'cash' && (
                          <button
                            type="button"
                            onClick={() => refreshSinglePositionPrice(pos.id, pos.ticker)}
                            className="c2s-btn-tap min-w-[40px] min-h-[40px] flex items-center justify-center text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded-xl transition-colors cursor-pointer"
                            title="רענן מחיר שוק עכשיו"
                            aria-label={`רענן מחיר עבור ${pos.ticker}`}
                          >
                            <RefreshCw size={15} />
                          </button>
                        )}
                        <button 
                          type="button"
                          onClick={() => handleEditPosition(pos)}
                          className="c2s-btn-tap min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 rounded-xl transition-colors cursor-pointer"
                          title="ערוך פוזיציה"
                          aria-label={`ערוך פוזיציה ${pos.ticker}`}
                        >
                          <Edit3 size={15} />
                        </button>
                        <button 
                          type="button"
                          onClick={() => handleDeletePosition(pos.id)}
                          className="c2s-btn-tap min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                          title="מחק פוזיציה"
                          aria-label={`מחק פוזיציה ${pos.ticker}`}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>

                    <p className="text-xs text-slate-500 font-medium truncate">
                      {pos.name}
                    </p>

                    <div className="grid grid-cols-4 gap-2 text-center bg-white p-2.5 rounded-xl border border-slate-200/70 text-xs tabular-nums">
                      <div>
                        <span className="text-[10px] text-slate-500 block font-bold mb-0.5">מחיר כניסה</span>
                        <span className="font-bold text-slate-800" dir="ltr">${pos.entryPrice}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-blue-600 block font-bold mb-0.5">מחיר שוק (Live)</span>
                        <span className="font-black text-slate-900" dir="ltr">${pos.currentPrice}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-rose-600 block font-bold mb-0.5">סטופ לוס</span>
                        <span className="font-bold text-rose-600" dir="ltr">${pos.stopLoss}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-emerald-600 block font-bold mb-0.5">יעד מימוש</span>
                        <span className="font-bold text-emerald-600" dir="ltr">{pos.targetPrice ? `$${pos.targetPrice}` : '-'}</span>
                      </div>
                    </div>

                    <div className="flex justify-between items-center pt-1 text-xs">
                      <button
                        type="button"
                        onClick={() => handleToggleStopVerified(pos.id)}
                        className={`c2s-btn-tap min-h-[40px] px-2.5 py-1.5 rounded-xl flex items-center gap-1.5 font-bold transition-colors cursor-pointer ${
                          pos.stopVerified ? 'text-emerald-700 bg-emerald-50/70' : 'text-amber-700 hover:bg-amber-50'
                        }`}
                      >
                        {pos.stopVerified ? <CheckCircle2 size={15} /> : <ShieldAlert size={15} />}
                        <span>{pos.stopVerified ? 'סטופ אומת במערכת' : 'לחץ כדי לאשר עדכון סטופ'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}



      {/* MODAL 3: Add Deposit Modal */}
      {isDepositModalOpen && (
        <div 
          className="c2s-modal-overlay fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-3.5 sm:p-4 overflow-y-auto animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          data-modal="true"
        >
          <div className="c2s-modal-card bg-white rounded-3xl w-full max-w-sm overflow-y-auto max-h-[92dvh] my-auto shrink-0 shadow-2xl border border-slate-200 flex flex-col">
            <div className="flex justify-between items-center p-4 border-b border-slate-100 bg-slate-50/80">
              <h2 className="font-black text-slate-900 flex items-center gap-2 text-base">
                <Coins size={18} className="text-blue-600" />
                הוספת הפקדה לתיק
              </h2>
              <button
                type="button"
                onClick={() => setIsDepositModalOpen(false)}
                className="c2s-btn-tap min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
                aria-label="סגור"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">סכום בדולרים ($)</label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">$</span>
                  <input
                    type="number"
                    value={depAmountUSD}
                    onChange={e => {
                      const v = e.target.value;
                      setDepAmountUSD(v);
                      if (parseFloat(v) > 0) {
                        setDepAmountILS(Math.round(parseFloat(v) * usdRate).toString());
                      } else {
                        setDepAmountILS('');
                      }
                    }}
                    placeholder="1000"
                    className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 pl-8 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 text-sm font-black text-slate-900 tabular-nums"
                    dir="ltr"
                    autoFocus
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">סכום בשקלים (₪)</label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">₪</span>
                  <input
                    type="number"
                    value={depAmountILS}
                    onChange={e => {
                      const v = e.target.value;
                      setDepAmountILS(v);
                      if (parseFloat(v) > 0) {
                        setDepAmountUSD((parseFloat(v) / usdRate).toFixed(2));
                      } else {
                        setDepAmountUSD('');
                      }
                    }}
                    placeholder="3700"
                    className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 pl-8 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 text-sm font-black text-slate-900 tabular-nums"
                    dir="ltr"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">תאריך ההפקדה</label>
                <input
                  type="date"
                  value={depDate}
                  onChange={e => setDepDate(e.target.value)}
                  className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 text-xs font-bold text-slate-800 tabular-nums"
                  dir="ltr"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">הערה / פירוט</label>
                <input
                  type="text"
                  value={depNote}
                  onChange={e => setDepNote(e.target.value)}
                  placeholder="לדוגמה: הפקדה חודשית / קרן השתלמות"
                  className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 text-xs font-medium text-slate-800"
                />
              </div>

              <button
                type="button"
                onClick={handleSaveDeposit}
                className="c2s-btn-tap w-full min-h-[48px] bg-blue-600 hover:bg-blue-700 text-white font-black text-sm py-3 rounded-2xl shadow-md transition-all mt-2 active:scale-[0.98] cursor-pointer"
              >
                שמור הפקדה
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Add Stock / Security / Cash with NASDAQ/NYSE API Search */}
      {isPositionModalOpen && (
        <div 
          className="c2s-modal-overlay fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          data-modal="true"
        >
          <div className="c2s-modal-panel bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200 flex flex-col max-h-[92dvh] my-auto shrink-0">
            
            {/* Modal Header */}
            <div className="flex justify-between items-center p-4 border-b border-slate-100 bg-slate-50/80">
              <button 
                type="button"
                onClick={() => setIsPositionModalOpen(false)} 
                className="c2s-btn-tap min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
                aria-label="סגור"
              >
                <X size={20} />
              </button>
              <h2 className="font-black text-slate-900 text-lg">
                {editingPosId ? 'עריכת פוזיציה' : 'הוספה לתיק'}
              </h2>
              <div className="w-11" /> {/* Spacer for centering */}
            </div>

            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
              
              {/* Asset Type Selector: Stock vs Cash */}
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setPosAssetType('stock');
                    if (posTicker === 'CASH' || posTicker === 'CASH_ILS') {
                      setPosTicker('');
                      setPosName('');
                    }
                  }}
                  className={`c2s-btn-tap min-h-[44px] py-2 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 active:scale-[0.98] cursor-pointer ${
                    posAssetType === 'stock'
                      ? 'bg-white text-blue-600 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <TrendingUp size={15} />
                  <span>נייר ערך / מניה</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPosAssetType('cash');
                    setSelectedStock(null);
                    setPosTicker('CASH');
                    setPosName('יתרת מזומן דולרית ($)');
                    setPosCurrentPrice('1');
                    setPosEntryPrice('1');
                  }}
                  className={`c2s-btn-tap min-h-[44px] py-2 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 active:scale-[0.98] cursor-pointer ${
                    posAssetType === 'cash'
                      ? 'bg-white text-emerald-600 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Wallet size={15} />
                  <span>הוספת מזומן</span>
                </button>
              </div>

              {posAssetType === 'stock' ? (
                <>
                  {/* Position Direction: Long vs Short */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">
                      כיוון פוזיציה
                    </label>
                    <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-2xl">
                      <button
                        type="button"
                        onClick={() => setPosType('long')}
                        className={`c2s-btn-tap min-h-[44px] py-2 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] ${
                          posType === 'long'
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <TrendingUp size={15} />
                        <span>לונג (Long 🟢)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPosType('short')}
                        className={`c2s-btn-tap min-h-[44px] py-2 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] ${
                          posType === 'short'
                            ? 'bg-rose-600 text-white shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <TrendingDown size={15} />
                        <span>שורט (Short 🔴)</span>
                      </button>
                    </div>
                  </div>

                  {/* Stock API Search Input & Popular Chips */}
                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <label className="text-xs font-bold text-slate-700 block">
                        חיפוש טיקר ב-NASDAQ וב-NYSE
                      </label>
                      <span className="text-[10px] text-emerald-600 font-extrabold flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        API שוק חי
                      </span>
                    </div>

                    <div className="relative">
                      <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => handleSearchTickers(e.target.value)}
                        placeholder="חפש לפי סימול או שם חברה (למשל VOO, AAPL, NVDA, TSLA)..."
                        className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-2xl py-2.5 pr-10 pl-9 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 text-xs font-bold text-slate-800"
                        autoFocus
                      />
                      {isSearching && (
                        <Loader2 className="absolute left-3.5 top-1/2 -translate-y-1/2 text-blue-500 animate-spin" size={16} />
                      )}
                    </div>

                    {/* Quick popular ETF/Stock Chips */}
                    <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                      <span className="text-[10px] text-slate-500 font-bold ml-1">נפוצים:</span>
                      {['VOO', 'QQQ', 'SPY', 'AAPL', 'NVDA', 'MSFT', 'AMZN', 'TSLA'].map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => {
                            setPosTicker(chip);
                            setSelectedStock({ symbol: chip, name: chip, exchange: 'US' });
                            setIsManualPriceOverride(false);
                            fetchPriceForTicker(chip);
                          }}
                          className={`c2s-btn-tap min-h-[34px] text-[11px] font-black px-2.5 py-1 rounded-xl border transition-all active:scale-[0.96] cursor-pointer ${
                            posTicker === chip 
                              ? 'bg-blue-600 text-white border-blue-600 shadow-xs' 
                              : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300 hover:bg-blue-50/50'
                          }`}
                          dir="ltr"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>

                    {/* Autocomplete Results Dropdown */}
                    {searchResults.length > 0 && (
                      <div className="bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden divide-y divide-slate-100 max-h-56 overflow-y-auto">
                        {searchResults.map((item) => (
                          <button
                            key={item.symbol}
                            type="button"
                            onClick={() => handleSelectTicker(item)}
                            className="w-full min-h-[48px] p-3 text-right hover:bg-blue-50 flex items-center justify-between transition-colors cursor-pointer"
                          >
                            <div className="min-w-0 pr-1">
                              <div className="flex items-center gap-2">
                                <span className="font-black text-sm text-slate-900" dir="ltr">{item.symbol}</span>
                                <span className="text-[10px] font-bold bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded" dir="ltr">
                                  {item.exchange}
                                </span>
                              </div>
                              <p className="text-xs text-slate-500 truncate">{item.name}</p>
                            </div>
                            <span className="text-xs text-blue-600 font-bold shrink-0">בחר ומצא מחיר ↵</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Stock Details & Live Market Price Header Card */}
                  <div className="bg-gradient-to-br from-slate-50 to-blue-50/30 border border-slate-200/90 p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-lg font-black text-slate-900 tracking-tight" dir="ltr">
                          {posTicker || 'בחר נייר ערך'}
                        </span>
                        <span className="bg-blue-600 text-white text-[11px] font-bold px-2 py-0.5 rounded-md" dir="ltr">
                          {posExchange || 'US'}
                        </span>
                        {posTicker && (
                          <button
                            type="button"
                            onClick={() => fetchPriceForTicker(posTicker)}
                            disabled={isLoadingPrice}
                            className="c2s-btn-tap min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-colors cursor-pointer"
                            title="רענן מחיר שוק עכשיו מה-API"
                            aria-label="רענן מחיר שוק"
                          >
                            <RefreshCw size={14} className={isLoadingPrice ? 'animate-spin text-blue-600' : ''} />
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 font-medium mt-0.5 truncate max-w-[240px]">
                        {posName || 'יש לבחור מניה בחיפוש או להקליד ידנית'}
                      </p>
                    </div>

                    <div className="text-left shrink-0 tabular-nums">
                      {isLoadingPrice ? (
                        <div className="flex items-center gap-1.5 text-xs font-bold text-blue-600 bg-blue-50 px-2.5 py-1 rounded-xl border border-blue-200">
                          <Loader2 size={13} className="animate-spin" />
                          <span>טוען מחיר שוק חי...</span>
                        </div>
                      ) : posCurrentPrice ? (
                        <div>
                          <div className="flex items-center gap-1.5 text-sm font-black text-emerald-600" dir="ltr">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                            ${posCurrentPrice}
                          </div>
                          {currentQuote?.changePercent !== undefined && (
                            <span className={`text-[11px] font-bold block ${currentQuote.changePercent >= 0 ? 'text-emerald-600' : 'text-rose-600'}`} dir="ltr">
                              {currentQuote.changePercent >= 0 ? `+${currentQuote.changePercent}%` : `${currentQuote.changePercent}%`} היום
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs font-bold text-slate-400">
                          טרם נבחר נייר
                        </span>
                      )}
                    </div>
                  </div>

                  {priceFetchError && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs font-medium text-amber-800 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5">
                        <AlertCircle size={14} className="text-amber-600 shrink-0" />
                        {priceFetchError}
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsManualPriceOverride(true)}
                        className="min-h-[36px] px-2.5 py-1 rounded-lg bg-amber-100/80 text-amber-900 font-bold underline text-[11px] shrink-0 mr-2 cursor-pointer"
                      >
                        ערוך ידנית
                      </button>
                    </div>
                  )}

                  {/* Portfolio Selection Badge */}
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1.5">בחר תיק</label>
                    <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-300 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 size={18} className="text-emerald-600" />
                        <span className="text-sm font-black text-emerald-900">{posPortfolioName}</span>
                      </div>
                      <Briefcase size={18} className="text-emerald-700" />
                    </div>
                  </div>

                  {/* Purchase Details Section */}
                  <div className="space-y-3 pt-1">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                        <Coins size={14} className="text-blue-600" />
                        <span>גודל הפוזיציה ופרטי הרכישה</span>
                      </h4>
                      <span className="text-[11px] text-slate-500 font-medium">הזן כמות או סכום שווי כולל</span>
                    </div>

                    {/* Dual Interlinked Input Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-slate-50/80 border border-slate-200/90 rounded-2xl">
                      {/* 1. כמות מניות (Shares) */}
                      <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-xs">
                        <div className="flex justify-between items-center mb-1.5">
                          <label className="text-xs font-black text-slate-800">
                            כמות מניות
                          </label>
                          <span className="text-[10px] text-slate-500 font-medium">יחידות</span>
                        </div>
                        <div className="relative">
                          <input
                            type="number"
                            step="any"
                            value={posShares}
                            onChange={e => handleSharesInputChange(e.target.value)}
                            placeholder="למשל: 1 או 10"
                            className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm font-black text-slate-900 tabular-nums focus:outline-none focus:bg-white focus:border-blue-500"
                            dir="ltr"
                          />
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-[11px] font-bold tabular-nums">
                          <span className="text-slate-500">יחידות:</span>
                          <span className="text-slate-800 font-black" dir="ltr">
                            {posShares ? `${posShares} מניות` : '-'}
                          </span>
                        </div>
                      </div>

                      {/* 2. שווי מניות / סכום השקעה כולל ($ USD) */}
                      <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-xs">
                        <div className="flex justify-between items-center mb-1.5">
                          <label className="text-xs font-black text-slate-800">
                            שווי מניות כולל ($)
                          </label>
                          <span className="text-[10px] text-slate-500 font-medium">סך השקעה</span>
                        </div>
                        <div className="relative">
                          <input
                            type="number"
                            step="any"
                            value={posTotalInvestedUSD}
                            onChange={e => handleTotalUSDInputChange(e.target.value)}
                            placeholder={posCurrentPrice ? `למשל: ${posCurrentPrice}` : "למשל: 100"}
                            className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl p-2.5 pl-8 text-sm font-black text-slate-900 tabular-nums focus:outline-none focus:bg-white focus:border-emerald-500"
                            dir="ltr"
                          />
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">$</span>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-[11px] font-bold tabular-nums">
                          <span className="text-slate-500">בשקלים ($1 = ₪{usdRate.toFixed(2)}):</span>
                          <span className="text-emerald-700 font-black" dir="ltr">
                            {parseFloat(posTotalInvestedUSD) > 0 ? `≈ ₪${Math.round(parseFloat(posTotalInvestedUSD) * usdRate).toLocaleString()}` : '-'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      {/* Entry Price Input */}
                      <div>
                        <label className="text-xs font-bold text-slate-700 block mb-1.5">
                          {posType === 'short' ? 'שער כניסה לשורט (מכירה בחסר)' : 'מחיר רכישה ממוצע (כמה שילמת למניה)'}
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            step="any"
                            value={posEntryPrice}
                            onChange={e => handleEntryPriceChange(e.target.value)}
                            placeholder={posCurrentPrice || "למשל: 100.00"}
                            className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-2xl p-3 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 text-sm font-bold text-slate-800 pl-14 tabular-nums"
                            dir="ltr"
                          />
                          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                            USD
                          </span>
                        </div>
                      </div>

                      {/* Current Market Price (Automated via API) */}
                      <div>
                        <div className="flex justify-between items-center mb-1.5">
                          <label className="text-xs font-bold text-slate-700 block">מחיר שוק נוכחי (Live API)</label>
                          <button
                            type="button"
                            onClick={() => setIsManualPriceOverride(!isManualPriceOverride)}
                            className="text-[11px] text-blue-600 hover:underline font-bold cursor-pointer"
                          >
                            {isManualPriceOverride ? 'חזור למחיר API' : 'עריכה ידנית'}
                          </button>
                        </div>

                        {isManualPriceOverride ? (
                          <div className="relative">
                            <input
                              type="number"
                              step="any"
                              value={posCurrentPrice}
                              onChange={e => setPosCurrentPrice(e.target.value)}
                              placeholder="מחיר שוק ידני"
                              className="w-full min-h-[46px] bg-amber-50/50 border border-amber-300 rounded-2xl p-3 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 text-sm font-bold text-slate-800 pl-14 tabular-nums"
                              dir="ltr"
                            />
                            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xs font-bold text-amber-600">
                              USD
                            </span>
                          </div>
                        ) : (
                          <div className="min-h-[46px] px-3 py-2.5 bg-emerald-50/70 border border-emerald-200 rounded-2xl flex items-center justify-between tabular-nums">
                            <div className="flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                              <span className="text-sm font-black text-emerald-800" dir="ltr">
                                {posCurrentPrice ? `$${posCurrentPrice}` : 'טרם נטען'}
                              </span>
                            </div>
                            {posTicker && (
                              <button
                                type="button"
                                onClick={() => fetchPriceForTicker(posTicker)}
                                disabled={isLoadingPrice}
                                className="min-h-[32px] px-2 py-1 rounded-lg text-xs text-emerald-700 font-bold hover:bg-emerald-100/70 flex items-center gap-1 cursor-pointer"
                              >
                                <RefreshCw size={12} className={isLoadingPrice ? 'animate-spin' : ''} />
                                <span>רענן</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                /* Cash Deposit Mode */
                <div className="space-y-4 pt-1">
                  <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-2.5">
                    <Wallet size={22} className="text-emerald-600 shrink-0" />
                    <p className="text-xs text-emerald-900 leading-snug">
                      הוסף יתרת מזומן נזילה בתיק המסחר שלך. המזומן יוצג בגרף העוגה כחלק מפיזור התיק הכולל.
                    </p>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1.5">מטבע המזומן</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPosCashCurrency('USD');
                          setPosName('יתרת מזומן דולרית ($)');
                          setPosTicker('CASH');
                        }}
                        className={`c2s-btn-tap min-h-[44px] py-2.5 rounded-xl text-xs font-bold border transition-all active:scale-[0.98] cursor-pointer ${
                          posCashCurrency === 'USD'
                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm font-black'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        דולר אמריקאי ($ USD)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPosCashCurrency('ILS');
                          setPosName('יתרת מזומן בשקלים (₪)');
                          setPosTicker('CASH_ILS');
                        }}
                        className={`c2s-btn-tap min-h-[44px] py-2.5 rounded-xl text-xs font-bold border transition-all active:scale-[0.98] cursor-pointer ${
                          posCashCurrency === 'ILS'
                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm font-black'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        שקל חדש (₪ ILS)
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1.5">
                      סכום המזומן להוספה ({posCashCurrency === 'ILS' ? '₪' : '$'})
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={posShares}
                      onChange={e => setPosShares(e.target.value)}
                      placeholder={posCashCurrency === 'ILS' ? 'לדוגמה: 5000' : 'לדוגמה: 1200'}
                      className="w-full min-h-[46px] bg-slate-50 border border-slate-200 rounded-2xl p-3 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 text-sm font-black text-slate-900 tabular-nums"
                      dir="ltr"
                    />
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="grid grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleSavePosition}
                  disabled={posAssetType === 'stock' ? (!posTicker || (!posShares && !posTotalInvestedUSD)) : !posShares}
                  className={`c2s-btn-tap min-h-[48px] py-3.5 rounded-2xl font-black text-sm transition-all shadow-sm ${
                    (posAssetType === 'stock' ? (posTicker && (posShares || posTotalInvestedUSD)) : posShares)
                      ? 'bg-slate-900 hover:bg-black text-white cursor-pointer active:scale-[0.98]'
                      : 'bg-slate-300 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  {editingPosId ? 'שמור שינויים' : 'הוסף לתיק'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsPositionModalOpen(false)}
                  className="c2s-btn-tap min-h-[48px] py-3.5 rounded-2xl font-bold text-sm bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 transition-all active:scale-[0.98] cursor-pointer"
                >
                  ביטול
                </button>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: AI Portfolio Vision Scanner Modal */}
      {isAiScannerOpen && (
        <div 
          className="c2s-modal-overlay fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/65 backdrop-blur-md p-3 sm:p-4 overflow-y-auto animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          data-modal="true"
        >
          <div className="c2s-modal-panel bg-white rounded-3xl w-full max-w-2xl overflow-hidden shadow-2xl border border-slate-200 flex flex-col max-h-[90dvh] my-auto shrink-0 animate-in zoom-in-95 duration-200">
            
            {/* Modal Header */}
            <div className="flex justify-between items-center p-4 border-b border-indigo-100 bg-gradient-to-r from-indigo-50/90 via-purple-50/70 to-indigo-50/90 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-600 to-purple-600 text-white flex items-center justify-center shadow-md shadow-indigo-500/20 shrink-0">
                  <Sparkles size={20} />
                </div>
                <div>
                  <h2 className="font-black text-slate-900 text-base sm:text-lg flex items-center gap-2 flex-wrap">
                    <span>סריקת תיק ובנייה ב-AI</span>
                    <span className="bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 text-[10px] font-black px-2 py-0.5 rounded-full shadow-xs">
                      Gemini Vision
                    </span>
                  </h2>
                  <p className="text-xs text-slate-500 font-medium">
                    העלאת צילום מסך מחשבון המסחר לזיהוי והוספה אוטומטית של המניות לתיק
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsAiScannerOpen(false);
                  setDetectedHoldings([]);
                  setAiUploadedImage(null);
                  setAiAnalysisError(null);
                }}
                className="c2s-btn-tap min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer shrink-0"
                aria-label="סגור"
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
              
              {/* Step 1: Upload Dropzone (if no holdings detected and not analyzing) */}
              {!isAnalyzingPortfolio && detectedHoldings.length === 0 && (
                <div className="space-y-4">
                  <label className="border-2 border-dashed border-indigo-300 hover:border-indigo-500 bg-indigo-50/30 hover:bg-indigo-50/60 rounded-3xl p-6 sm:p-8 flex flex-col items-center justify-center cursor-pointer transition-all group">
                    <div className="w-16 h-16 rounded-2xl bg-indigo-100 text-indigo-600 flex items-center justify-center mb-3 group-hover:scale-110 group-hover:bg-indigo-600 group-hover:text-white transition-all shadow-sm">
                      <Camera size={30} />
                    </div>
                    <span className="text-sm font-black text-slate-800 text-center mb-1">
                      לחץ לבחירת צילום מסך של התיק או צלם עכשיו
                    </span>
                    <span className="text-xs text-slate-500 text-center max-w-sm mb-3">
                      צלם את טבלת ההחזקות מאפליקציית המסחר שלך (ניירות ערך, כמויות ושערים)
                    </span>

                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold shadow-xs">
                        <Upload size={14} /> בחר מהגלריה
                      </span>
                    </div>

                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handlePortfolioImageUpload(file);
                      }}
                    />
                  </label>

                  {/* Supported Brokers Pills */}
                  <div>
                    <span className="text-[11px] font-bold text-slate-500 block mb-2 text-center">
                      תומך בצילומי מסך מכל הפלטפורמות המובילות בישראל ובעולם:
                    </span>
                    <div className="flex flex-wrap gap-1.5 justify-center">
                      {[
                        'אינטראקטיב ברוקרס (IBKR)',
                        'מיטב טרייד / Spark',
                        'IBI Smart / Trade',
                        'אקסלנס Trade',
                        'בנק הפועלים',
                        'בנק לאומי',
                        'Robinhood',
                        'Charles Schwab',
                        'eToro',
                        'קולמקס Pro'
                      ].map((broker) => (
                        <span
                          key={broker}
                          className="text-[10px] font-bold px-2.5 py-1 bg-slate-100 text-slate-600 rounded-lg border border-slate-200/80"
                        >
                          {broker}
                        </span>
                      ))}
                    </div>
                  </div>

                  {aiAnalysisError && (
                    <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-bold text-rose-800 flex items-start gap-2">
                      <AlertCircle size={16} className="text-rose-600 shrink-0 mt-0.5" />
                      <div className="flex-1">{aiAnalysisError}</div>
                    </div>
                  )}
                </div>
              )}

              {/* Step 2: Analyzing / Scanning Animation */}
              {isAnalyzingPortfolio && (
                <div className="py-8 px-4 flex flex-col items-center justify-center space-y-4 text-center">
                  <div className="relative w-48 h-48 rounded-2xl overflow-hidden border-2 border-indigo-400 shadow-xl bg-slate-900">
                    {aiUploadedImage ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={aiUploadedImage} alt="סריקת תיק" className="w-full h-full object-cover opacity-70" />
                    ) : (
                      <div className="w-full h-full bg-slate-800 flex items-center justify-center text-slate-600">
                        <ImageIcon size={32} />
                      </div>
                    )}
                    {/* Glowing Scan Line Animation */}
                    <div className="absolute inset-x-0 h-1.5 bg-gradient-to-r from-cyan-400 via-indigo-300 to-purple-400 shadow-[0_0_15px_#818cf8] animate-pulse top-1/2 -translate-y-1/2" />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-center gap-2 text-indigo-700 font-black text-sm">
                      <Loader2 size={16} className="animate-spin text-indigo-600" />
                      <span>Gemini AI Vision מנתח את צילום התיק...</span>
                    </div>
                    <p className="text-xs text-slate-500 font-medium">
                      מזהה טיקרים של מניות, כמויות יחידות, מחירי קנייה ושערי שוק
                    </p>
                  </div>
                </div>
              )}

              {/* Step 3: Detected Holdings Review & Confirmation */}
              {!isAnalyzingPortfolio && detectedHoldings.length > 0 && (
                <div className="space-y-4">
                  {/* Summary bar */}
                  <div className="bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 p-3.5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <CheckCircle2 size={18} />
                      </div>
                      <div>
                        <span className="text-xs font-black text-emerald-950 block">
                          זוהו {detectedHoldings.length} ניירות ערך בצילום!
                        </span>
                        <div className="flex items-center gap-2 text-[11px] text-emerald-800 font-medium flex-wrap">
                          {detectedBrokerName && (
                            <span className="bg-white/80 px-2 py-0.5 rounded-md border border-emerald-200 font-bold">
                              {detectedBrokerName}
                            </span>
                          )}
                          {detectedTotalValue && detectedTotalValue > 0 && (
                            <span className="font-bold tabular-nums" dir="ltr">
                              שווי תיק כולל שזוהה: ${detectedTotalValue.toLocaleString()}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 self-end sm:self-auto">
                      <button
                        type="button"
                        onClick={() => handleSelectAllHoldings(true)}
                        className="min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-bold text-emerald-700 hover:bg-emerald-100/70 transition-colors cursor-pointer"
                      >
                        בחר הכל
                      </button>
                      <span className="text-emerald-300">|</span>
                      <button
                        type="button"
                        onClick={() => handleSelectAllHoldings(false)}
                        className="min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-bold text-slate-600 hover:bg-slate-200/60 transition-colors cursor-pointer"
                      >
                        נקה הכל
                      </button>
                    </div>
                  </div>

                  {/* Holdings List */}
                  <div className="space-y-2.5 max-h-[46vh] overflow-y-auto pr-1">
                    {detectedHoldings.map((item) => {
                      const isShort = item.type === 'short';
                      const posValue = item.totalValue && item.totalValue > 0
                        ? item.totalValue
                        : Math.round(item.shares * (item.currentPrice || item.entryPrice) * 100) / 100;
                      const totalCost = Math.round(item.shares * item.entryPrice * 100) / 100;
                      const profitLoss = isShort ? totalCost - posValue : posValue - totalCost;
                      const profitLossPct = totalCost > 0 ? (profitLoss / totalCost) * 100 : 0;
                      const currencySymbol = item.currency === 'ILS' ? '₪' : '$';

                      return (
                        <div
                          key={item.id}
                          className={`p-3 rounded-2xl border transition-all ${
                            item.selected 
                              ? 'bg-white border-indigo-200 shadow-sm' 
                              : 'bg-slate-50 border-slate-200 opacity-60'
                          }`}
                        >
                          {/* Row 1: Checkbox, Ticker, Long/Short Toggle, Currency badge, Delete Button */}
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                              <button
                                type="button"
                                onClick={() => toggleHoldingSelection(item.id)}
                                className="c2s-btn-tap min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 shrink-0 cursor-pointer"
                                aria-label={`בחר או בטל בחירת ${item.ticker}`}
                              >
                                {item.selected ? <CheckSquare size={19} /> : <Square size={19} className="text-slate-400" />}
                              </button>
                              
                              {/* Editable Ticker */}
                              <input
                                type="text"
                                value={item.ticker}
                                onChange={(e) => updateDetectedHolding(item.id, 'ticker', e.target.value.toUpperCase())}
                                className="min-h-[36px] font-black text-xs text-indigo-950 bg-indigo-50 border border-indigo-200 px-2 py-1 rounded-lg w-20 text-center tracking-wider focus:outline-none focus:bg-white focus:ring-1 focus:ring-indigo-500"
                                title="ערוך סימול במידת הצורך"
                                dir="ltr"
                              />

                              {/* Long / Short Toggle */}
                              {item.assetType !== 'cash' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextType = item.type === 'short' ? 'long' : 'short';
                                    updateDetectedHolding(item.id, 'type', nextType);
                                  }}
                                  className={`min-h-[36px] text-[10px] font-black px-2.5 py-1 rounded-lg border transition-all flex items-center gap-1 cursor-pointer shrink-0 ${
                                    isShort
                                      ? 'bg-rose-100 text-rose-800 border-rose-300 hover:bg-rose-200'
                                      : 'bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200'
                                  }`}
                                  title="לחץ כדי לשנות בין לונג לשורט"
                                >
                                  {isShort ? (
                                    <>
                                      <TrendingDown size={12} className="text-rose-600" />
                                      <span>שורט (Short 🔴)</span>
                                    </>
                                  ) : (
                                    <>
                                      <TrendingUp size={12} className="text-emerald-600" />
                                      <span>לונג (Long 🟢)</span>
                                    </>
                                  )}
                                </button>
                              )}

                              {/* Currency Badge */}
                              <span className="text-[10px] font-black px-2 py-1 rounded-md bg-slate-100 text-slate-600 border border-slate-200/60 shrink-0" dir="ltr">
                                {item.currency === 'ILS' ? '₪ ILS' : '$ USD'}
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() => removeDetectedHolding(item.id)}
                              className="c2s-btn-tap min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                              title="הסר נייר זה"
                              aria-label={`הסר ${item.ticker}`}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>

                          {/* Row 2: Stock Name */}
                          <div className="mb-2 px-0.5">
                            <input
                              type="text"
                              value={item.name}
                              onChange={(e) => updateDetectedHolding(item.id, 'name', e.target.value)}
                              className="w-full min-h-[34px] text-[11px] sm:text-xs font-semibold text-slate-700 bg-transparent border-b border-dashed border-slate-200 hover:border-slate-300 focus:border-indigo-500 focus:outline-none pb-0.5 transition-colors"
                              placeholder="שם נייר הערך / החברה"
                              dir="auto"
                            />
                          </div>

                          {/* Row 3: Inputs Grid: כמות מניות, מחיר קנייה ממוצע / שער כניסה, מחיר שוק */}
                          <div className="grid grid-cols-3 gap-2 bg-slate-50/80 p-2.5 rounded-xl border border-slate-100 text-xs items-end">
                            <div>
                              <label className="text-[10px] font-bold text-slate-500 h-5 flex items-center justify-center text-center whitespace-nowrap mb-1">
                                כמות מניות
                              </label>
                              <input
                                type="number"
                                step="any"
                                value={item.shares}
                                onChange={(e) => updateDetectedHolding(item.id, 'shares', parseFloat(e.target.value) || 0)}
                                className="w-full min-h-[38px] bg-white border border-slate-200 rounded-lg p-1.5 font-black text-slate-900 text-xs text-center tabular-nums focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                                dir="ltr"
                              />
                            </div>

                            <div>
                              <label className="text-[10px] font-bold text-amber-700 h-5 flex items-center justify-center text-center whitespace-nowrap mb-1">
                                {isShort ? 'שער כניסה (שורט)' : 'מחיר קנייה ממוצע'}
                              </label>
                              <input
                                type="number"
                                step="any"
                                value={item.entryPrice}
                                onChange={(e) => updateDetectedHolding(item.id, 'entryPrice', parseFloat(e.target.value) || 0)}
                                className="w-full min-h-[38px] bg-white border border-amber-200 rounded-lg p-1.5 font-black text-slate-900 text-xs text-center tabular-nums focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                                placeholder={isShort ? "שער כניסה" : "שער ממוצע"}
                                dir="ltr"
                              />
                            </div>

                            <div>
                              <label className="text-[10px] font-bold text-slate-500 h-5 flex items-center justify-center text-center whitespace-nowrap mb-1">
                                מחיר שוק
                              </label>
                              <input
                                type="number"
                                step="any"
                                value={item.currentPrice}
                                onChange={(e) => updateDetectedHolding(item.id, 'currentPrice', parseFloat(e.target.value) || 0)}
                                className="w-full min-h-[38px] bg-white border border-slate-200 rounded-lg p-1.5 font-black text-slate-900 text-xs text-center tabular-nums focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                                dir="ltr"
                              />
                            </div>
                          </div>

                          {/* Row 4: Total Stock Value Bar (שווי המניות / שווי פוזיציה) */}
                          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-2 px-1 tabular-nums">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-black text-slate-700">
                                שווי מניות (שווי שוק):
                              </span>
                              <div className="flex items-center gap-1 bg-emerald-50 text-emerald-800 border border-emerald-200/80 px-2 py-0.5 rounded-lg">
                                <span className="text-xs font-black" dir="ltr">
                                  {currencySymbol}{posValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </span>
                              </div>
                            </div>

                            {/* Profit/Loss Badge if entryPrice is set and different */}
                            {item.entryPrice > 0 && item.currentPrice > 0 && Math.abs(profitLoss) > 0.01 && (
                              <div className={`text-[10px] font-black px-1.5 py-0.5 rounded flex items-center gap-0.5 ${
                                profitLoss >= 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                              }`} dir="ltr">
                                <span>{profitLoss >= 0 ? '+' : ''}{profitLossPct.toFixed(1)}%</span>
                                <span>({profitLoss >= 0 ? '+' : ''}{currencySymbol}{Math.abs(profitLoss).toLocaleString(undefined, { maximumFractionDigits: 0 })})</span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Actions Footer */}
                  <div className="flex flex-col sm:flex-row gap-2 pt-2 pb-4 sm:pb-0">
                    <button
                      type="button"
                      onClick={handleApplyAiHoldings}
                      disabled={detectedHoldings.filter(h => h.selected).length === 0}
                      className="c2s-btn-tap flex-1 min-h-[48px] py-3.5 rounded-2xl font-black text-sm bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-700 hover:from-indigo-700 hover:to-purple-800 text-white shadow-md shadow-indigo-500/25 transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Sparkles size={16} />
                      <span>
                        הוסף {detectedHoldings.filter(h => h.selected).length} ניירות ערך לתיק שלי 🚀
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setDetectedHoldings([]);
                        setAiUploadedImage(null);
                        setAiAnalysisError(null);
                      }}
                      className="c2s-btn-tap min-h-[48px] py-3.5 px-4 rounded-2xl font-bold text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 transition-all text-center cursor-pointer active:scale-[0.98]"
                    >
                      סרוק צילום אחר
                    </button>
                  </div>
                </div>
              )}

            </div>
          </div>
        </div>
      )}

      {saveOverlay}
    </div>
  );
}
