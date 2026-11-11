export type CurrencyCode = 'ILS' | 'USD' | 'EUR';

export interface CurrencyConfig {
  code: CurrencyCode;
  symbol: string;
  name: string;
  defaultRateToILS: number;
}

export const SUPPORTED_CURRENCIES: Record<CurrencyCode, CurrencyConfig> = {
  ILS: {
    code: 'ILS',
    symbol: '₪',
    name: 'שקל ישראלי (ILS)',
    defaultRateToILS: 1
  },
  USD: {
    code: 'USD',
    symbol: '$',
    name: 'דולר ארה״ב (USD)',
    defaultRateToILS: 3.11
  },
  EUR: {
    code: 'EUR',
    symbol: '€',
    name: 'אירו (EUR)',
    defaultRateToILS: 3.49
  }
};

export const DEFAULT_RATES: Record<CurrencyCode, number> = {
  ILS: 1,
  USD: 3.11,
  EUR: 3.49
};

export interface ExchangeRateData {
  rates: Record<CurrencyCode, number>;
  lastUpdated: string;
  source: string;
}

// In-memory cache with 10-minute TTL
let cachedExchangeRates: ExchangeRateData | null = null;
const CACHE_KEY = 'cal2save_live_exchange_rates';
const CACHE_TTL_MS = 10 * 60 * 1000;

export const getCurrencySymbol = (code?: string): string => {
  if (code === 'USD') return '$';
  if (code === 'EUR') return '€';
  return '₪';
};

export const convertToILS = (
  amount: number, 
  currency: CurrencyCode | string = 'ILS', 
  rates: Record<string, number> = DEFAULT_RATES
): number => {
  if (currency === 'ILS' || !currency) return amount;
  const rate = rates[currency] || DEFAULT_RATES[currency as CurrencyCode] || 1;
  return amount * rate;
};

export const convertFromILSToCurrency = (
  amountInILS: number, 
  currency: CurrencyCode | string = 'ILS', 
  rates: Record<string, number> = DEFAULT_RATES
): number => {
  if (currency === 'ILS' || !currency) return amountInILS;
  const rate = rates[currency] || DEFAULT_RATES[currency as CurrencyCode] || 1;
  return rate > 0 ? amountInILS / rate : amountInILS;
};

/**
 * Synchronous getter to read latest cached USD rate from memory or localStorage.
 */
export function getLatestLiveUsdRate(): number {
  if (cachedExchangeRates?.rates?.USD && cachedExchangeRates.rates.USD > 0) {
    return cachedExchangeRates.rates.USD;
  }
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem(CACHE_KEY) || localStorage.getItem('cal2save_exchange_rates');
      if (stored) {
        const parsed = JSON.parse(stored);
        const val = parsed?.rates?.USD || parsed?.USD;
        if (typeof val === 'number' && val > 0) return Number(val.toFixed(4));
      }
    } catch {}
  }
  return DEFAULT_RATES.USD;
}

/**
 * Fetch real-time live currency exchange rates from multi-tier free APIs.
 */
export async function fetchLiveExchangeRates(forceRefresh = false): Promise<ExchangeRateData> {
  const now = Date.now();

  // 1. In-memory cache
  if (!forceRefresh && cachedExchangeRates && (now - new Date(cachedExchangeRates.lastUpdated).getTime() < CACHE_TTL_MS)) {
    return cachedExchangeRates;
  }

  // 2. LocalStorage cache
  if (typeof window !== 'undefined' && !forceRefresh) {
    try {
      const stored = localStorage.getItem(CACHE_KEY);
      if (stored) {
        const parsed: ExchangeRateData = JSON.parse(stored);
        if (parsed?.rates?.USD && (now - new Date(parsed.lastUpdated).getTime() < CACHE_TTL_MS)) {
          cachedExchangeRates = parsed;
          return parsed;
        }
      }
    } catch {}
  }

  // 3. Multi-tier live fetching
  // Tier 1: open.er-api.com (Reliable, fast, updated hourly)
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD');
    if (res.ok) {
      const data = await res.json();
      if (data?.rates?.ILS && typeof data.rates.ILS === 'number') {
        const usdToIls = Number(data.rates.ILS.toFixed(4));
        const eurToIls = data.rates.EUR ? Number((data.rates.ILS / data.rates.EUR).toFixed(4)) : 3.49;
        const result: ExchangeRateData = {
          rates: {
            ILS: 1,
            USD: usdToIls,
            EUR: eurToIls
          },
          lastUpdated: new Date().toISOString(),
          source: 'open.er-api'
        };
        saveRatesToStorage(result);
        return result;
      }
    }
  } catch (e) {
    console.warn('Tier 1 rate fetch failed, trying Yahoo...', e);
  }

  // Tier 2: Yahoo Finance USDILS=X (Real-time Forex tick)
  try {
    const res = await fetch('https://query1.finance.yahoo.com/v8/finance/chart/USDILS=X');
    if (res.ok) {
      const data = await res.json();
      const price = data?.chart?.result?.[0]?.meta?.regularMarketPrice;
      if (typeof price === 'number' && price > 0) {
        const usdToIls = Number(price.toFixed(4));
        const result: ExchangeRateData = {
          rates: {
            ILS: 1,
            USD: usdToIls,
            EUR: Number((usdToIls / 0.89).toFixed(4))
          },
          lastUpdated: new Date().toISOString(),
          source: 'yahoo'
        };
        saveRatesToStorage(result);
        return result;
      }
    }
  } catch (e) {
    console.warn('Tier 2 rate fetch failed, trying Frankfurter...', e);
  }

  // Tier 3: Frankfurter API
  try {
    const res = await fetch('https://api.frankfurter.dev/v1/latest?base=USD&symbols=ILS,EUR');
    if (res.ok) {
      const data = await res.json();
      if (data?.rates?.ILS) {
        const usdToIls = Number(data.rates.ILS.toFixed(4));
        const eurToIls = data.rates.EUR ? Number((data.rates.ILS / data.rates.EUR).toFixed(4)) : 3.49;
        const result: ExchangeRateData = {
          rates: {
            ILS: 1,
            USD: usdToIls,
            EUR: eurToIls
          },
          lastUpdated: new Date().toISOString(),
          source: 'frankfurter'
        };
        saveRatesToStorage(result);
        return result;
      }
    }
  } catch (e) {
    console.warn('Tier 3 rate fetch failed', e);
  }

  // Fallback if network unavailable
  if (cachedExchangeRates) return cachedExchangeRates;

  return {
    rates: DEFAULT_RATES,
    lastUpdated: new Date().toISOString(),
    source: 'default'
  };
}

function saveRatesToStorage(data: ExchangeRateData) {
  cachedExchangeRates = data;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(data));
      // Save legacy format for compatibility
      localStorage.setItem('cal2save_exchange_rates', JSON.stringify(data.rates));
      window.dispatchEvent(new CustomEvent('cal2save_rates_updated', { detail: data }));
    } catch {}
  }
}
