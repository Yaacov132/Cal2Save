export interface StockQuote {
  ticker: string;
  name: string;
  price: number;
  previousClose: number;
  change: number;
  changePercent: number;
  currency: string;
  exchange: string;
  marketState?: string;
  dayHigh?: number;
  dayLow?: number;
  lastUpdated: string;
  source?: string;
}

// In-memory memory cache with 45-second TTL
const quotesCache = new Map<string, { quote: StockQuote; timestamp: number }>();
const CACHE_TTL_MS = 45 * 1000;

function parseYahooChartData(data: any, cleanTicker: string, source: string): StockQuote | null {
  try {
    const meta = data?.chart?.result?.[0]?.meta;
    if (!meta || typeof meta.regularMarketPrice !== 'number') {
      return null;
    }
    const price = meta.regularMarketPrice;
    const prevClose = typeof meta.chartPreviousClose === 'number' ? meta.chartPreviousClose : price;
    const change = price - prevClose;
    const changePercent = prevClose ? (change / prevClose) * 100 : 0;

    return {
      ticker: cleanTicker,
      name: meta.shortName || meta.longName || cleanTicker,
      price: Number(price.toFixed(2)),
      previousClose: Number(prevClose.toFixed(2)),
      change: Number(change.toFixed(2)),
      changePercent: Number(changePercent.toFixed(2)),
      currency: meta.currency || 'USD',
      exchange: meta.exchangeName || meta.fullExchangeName || 'US',
      marketState: meta.currentTradingPeriod?.regular ? 'REGULAR' : undefined,
      dayHigh: meta.regularMarketDayHigh ? Number(meta.regularMarketDayHigh.toFixed(2)) : undefined,
      dayLow: meta.regularMarketDayLow ? Number(meta.regularMarketDayLow.toFixed(2)) : undefined,
      lastUpdated: new Date().toISOString(),
      source
    };
  } catch {
    return null;
  }
}

/**
 * Fetch real-time market quote for a single stock or ETF ticker.
 * Automatically attempts multi-tier CORS proxies with in-memory & localStorage fallback.
 */
const VALID_TICKER_REGEX = /^[A-Z0-9.\-^=]{1,15}$/;

export async function fetchStockQuote(ticker: string, forceRefresh = false): Promise<StockQuote | null> {
  const cleanTicker = ticker.trim().toUpperCase();
  if (!cleanTicker || cleanTicker === 'CASH' || cleanTicker === 'CASH_ILS' || !VALID_TICKER_REGEX.test(cleanTicker)) {
    return null;
  }

  // 1. Check in-memory cache
  if (!forceRefresh) {
    const cached = quotesCache.get(cleanTicker);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      return cached.quote;
    }
  }

  const targetYahooUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(cleanTicker)}?interval=1d`;

  // Strategy 1: CORS Proxy (corsfix)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const originHeader = typeof window !== 'undefined' && window.location.origin ? window.location.origin : 'http://localhost:3000';

    const res = await fetch(`https://proxy.corsfix.com/?${targetYahooUrl}`, {
      headers: {
        'Origin': originHeader,
        'User-Agent': 'Mozilla/5.0'
      },
      signal: controller.signal
    });
    clearTimeout(timer);

    if (res.ok) {
      const data = await res.json();
      const quote = parseYahooChartData(data, cleanTicker, 'corsfix');
      if (quote) {
        quotesCache.set(cleanTicker, { quote, timestamp: Date.now() });
        saveQuoteToLocalStorage(cleanTicker, quote);
        return quote;
      }
    }
  } catch {
    // Strategy 1 failed, fall through to Strategy 2
  }

  // Strategy 2: AllOrigins proxy
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);

    const res = await fetch(`https://api.allorigins.win/get?url=${encodeURIComponent(targetYahooUrl)}`, {
      signal: controller.signal
    });
    clearTimeout(timer);

    if (res.ok) {
      const wrapper = await res.json();
      if (wrapper && wrapper.contents) {
        const data = JSON.parse(wrapper.contents);
        const quote = parseYahooChartData(data, cleanTicker, 'allorigins');
        if (quote) {
          quotesCache.set(cleanTicker, { quote, timestamp: Date.now() });
          saveQuoteToLocalStorage(cleanTicker, quote);
          return quote;
        }
      }
    }
  } catch {
    // Strategy 2 failed, fall through to Strategy 3
  }

  // Strategy 3: Direct fetch (works in Capacitor native WebViews / Node environments)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);

    const res = await fetch(targetYahooUrl, {
      signal: controller.signal
    });
    clearTimeout(timer);

    if (res.ok) {
      const data = await res.json();
      const quote = parseYahooChartData(data, cleanTicker, 'direct');
      if (quote) {
        quotesCache.set(cleanTicker, { quote, timestamp: Date.now() });
        saveQuoteToLocalStorage(cleanTicker, quote);
        return quote;
      }
    }
  } catch {
    // Direct fetch failed
  }

  // Fallback: check localStorage for last known quote
  const localQuote = getQuoteFromLocalStorage(cleanTicker);
  if (localQuote) {
    return localQuote;
  }

  return null;
}

/**
 * Batch fetch real-time market quotes for multiple tickers.
 */
export async function fetchMultipleStockQuotes(tickers: string[], forceRefresh = false): Promise<Record<string, StockQuote>> {
  const uniqueTickers = Array.from(new Set(tickers.map(t => t.trim().toUpperCase()))).filter(t => t && t !== 'CASH' && t !== 'CASH_ILS');
  if (uniqueTickers.length === 0) return {};

  const results: Record<string, StockQuote> = {};
  
  // Concurrently fetch in small batches of 5 to avoid browser throttling
  const batchSize = 5;
  for (let i = 0; i < uniqueTickers.length; i += batchSize) {
    const batch = uniqueTickers.slice(i, i + batchSize);
    const batchPromises = batch.map(t => fetchStockQuote(t, forceRefresh));
    const settled = await Promise.allSettled(batchPromises);

    settled.forEach((res, idx) => {
      const ticker = batch[idx];
      if (res.status === 'fulfilled' && res.value) {
        results[ticker] = res.value;
      }
    });
  }

  return results;
}

export interface PortfolioHistoryPoint {
  date: string;
  valueUSD: number;
  costUSD: number;
  returnPct: number;
  profitUSD: number;
}

/**
 * Fetch historical daily closing prices for a ticker over a given range.
 */
export async function fetchHistoricalCloses(ticker: string, range: '5d' | '1mo' | '3mo' | '1y' = '1mo'): Promise<Record<string, number>> {
  const cleanTicker = ticker.trim().toUpperCase();
  if (!cleanTicker || cleanTicker === 'CASH' || cleanTicker === 'CASH_ILS' || !VALID_TICKER_REGEX.test(cleanTicker)) return {};

  const targetYahooUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(cleanTicker)}?range=${encodeURIComponent(range)}&interval=1d`;
  
  const urls = [
    `https://proxy.corsfix.com/?${targetYahooUrl}`,
    `https://api.allorigins.win/get?url=${encodeURIComponent(targetYahooUrl)}`,
    targetYahooUrl
  ];

  for (const url of urls) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      const isAllOrigins = url.includes('allorigins');

      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: controller.signal
      });
      clearTimeout(timer);

      if (res.ok) {
        let json = await res.json();
        if (isAllOrigins && json?.contents) {
          json = JSON.parse(json.contents);
        }
        const result = json?.chart?.result?.[0];
        if (result && Array.isArray(result.timestamp)) {
          const timestamps = result.timestamp;
          const closes = result.indicators?.quote?.[0]?.close || [];
          const closesByDate: Record<string, number> = {};

          timestamps.forEach((ts: number, idx: number) => {
            const dateStr = new Date(ts * 1000).toISOString().split('T')[0];
            const close = closes[idx];
            if (typeof close === 'number' && !isNaN(close) && close > 0) {
              closesByDate[dateStr] = Number(close.toFixed(2));
            }
          });

          if (Object.keys(closesByDate).length > 0) {
            return closesByDate;
          }
        }
      }
    } catch {
      // Continue to next strategy
    }
  }

  return {};
}

function saveQuoteToLocalStorage(ticker: string, quote: StockQuote) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(`cal2save_quote_${ticker}`, JSON.stringify({ quote, timestamp: Date.now() }));
  } catch {
    // Ignore storage quota errors
  }
}

function getQuoteFromLocalStorage(ticker: string): StockQuote | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`cal2save_quote_${ticker}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.quote) {
        return parsed.quote;
      }
    }
  } catch {
    // Ignore parsing errors
  }
  return null;
}

