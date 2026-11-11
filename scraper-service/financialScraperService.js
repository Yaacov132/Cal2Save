/**
 * Financial Scraper Service using israeli-bank-scrapers
 * Handles in-memory session management, interactive OTP events, and transaction normalization.
 */

const { createScraper, CompanyTypes, ScraperEventTypes } = require('israeli-bank-scrapers');
const EventEmitter = require('events');

// In-Memory active sessions store (Auto-expires after 5 minutes)
// STRICT SECURITY: Credentials are kept strictly in-memory during scraping and destroyed immediately.
const activeSessions = new Map();

/**
 * Standard Unified Transaction Format matching Cal2Save App
 */
function normalizeTransaction(tx, accountType, companyType) {
  const originalDate = new Date(tx.date || tx.processedDate);
  const isoDate = !isNaN(originalDate.getTime()) 
    ? originalDate.toISOString().split('T')[0] 
    : new Date().toISOString().split('T')[0];

  const processedDateStr = tx.processedDate 
    ? new Date(tx.processedDate).toISOString().split('T')[0] 
    : isoDate;

  const rawAmount = typeof tx.chargedAmount === 'number' ? tx.chargedAmount : (tx.originalAmount || 0);
  // In Cal2Save: positive = income, negative = expense, or absolute amount with type
  const isNegative = rawAmount < 0;
  const isIncome = rawAmount > 0;
  const absAmount = Math.abs(rawAmount);

  const description = String(tx.description || tx.memo || '').trim();
  const lowerDesc = description.toLowerCase();

  // Deduplication signature
  const externalId = tx.identifier 
    ? String(tx.identifier)
    : `${companyType}-${isoDate}-${absAmount.toFixed(2)}-${description.replace(/\s+/g, '_')}`;

  // Credit card repayment reconciliation in Bank statement
  let isCreditCardRepayment = false;
  if (accountType === 'BANK') {
    if (
      lowerDesc.includes('מקס') || 
      lowerDesc.includes('max it') ||
      lowerDesc.includes('כאל') || 
      lowerDesc.includes('cal') || 
      lowerDesc.includes('ישראכרט') || 
      lowerDesc.includes('isracard') ||
      lowerDesc.includes('חיוב כרטיס') ||
      lowerDesc.includes('חיוב אשראי') ||
      lowerDesc.includes('כרטיסי אשראי')
    ) {
      isCreditCardRepayment = true;
    }
  }

  return {
    id: `sync-${externalId}`,
    externalId,
    date: isoDate,
    processedDate: processedDateStr,
    amount: absAmount,
    type: isIncome ? 'income' : 'expense',
    merchant: description,
    note: description,
    category: isCreditCardRepayment ? 'העברה פנימית / חיוב אשראי' : 'אחר',
    isCreditCardRepayment,
    paymentMethod: accountType === 'CREDIT_CARD' ? `אשראי ${companyType}` : 'העברה בנקאית',
    accountType,
    companyType,
    rawDetails: {
      originalAmount: tx.originalAmount,
      originalCurrency: tx.originalCurrency,
      chargedAmount: tx.chargedAmount,
      chargedCurrency: tx.chargedCurrency,
      status: tx.status,
      type: tx.type
    }
  };
}

/**
 * Initiates an account scraping session
 */
async function startScrapeSession(sessionId, config) {
  const { companyType, credentials, startDate } = config;

  const sessionEmitter = new EventEmitter();

  activeSessions.set(sessionId, {
    sessionId,
    companyType,
    status: 'INITIALIZING',
    progress: 10,
    message: 'מאתחל דפדפן ומנוע התחברות...',
    transactions: [],
    emitter: sessionEmitter,
    createdAt: Date.now()
  });

  // Schedule cleanup after 5 minutes
  setTimeout(() => {
    if (activeSessions.has(sessionId)) {
      activeSessions.delete(sessionId);
    }
  }, 5 * 60 * 1000);

  // Background Scraper Execution
  (async () => {
    const session = activeSessions.get(sessionId);
    try {
      session.status = 'LOGGING_IN';
      session.progress = 25;
      session.message = `מתחבר לחשבון ב-${companyType}...`;

      const scraper = createScraper({
        companyId: companyType,
        startDate: startDate ? new Date(startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
        combineInstallments: true,
        showBrowser: false,
        verbose: false,
        // Chromium configuration for container/serverless environments
        puppeteer: {
          executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
          args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-accelerated-2d-canvas',
            '--no-first-run',
            '--no-zygote',
            '--single-process',
            '--disable-gpu'
          ]
        }
      });

      // Handle OTP Event (SMS / 2FA)
      scraper.on(ScraperEventTypes.WaitOnOtp, (callback) => {
        session.status = 'WAITING_FOR_OTP';
        session.progress = 45;
        session.message = 'נדרש קוד אימות חד-פעמי (SMS). אנא הזן אותו בממשק.';
        
        // Wait for OTP code from client via EventEmitter
        sessionEmitter.once('OTP_SUBMITTED', (otpCode) => {
          session.status = 'PROCESSING_OTP';
          session.progress = 60;
          session.message = 'מאמת קוד SMS מול הבנק...';
          callback(otpCode);
        });
      });

      scraper.on(ScraperEventTypes.General, (event) => {
        if (event && event.message) {
          session.message = event.message;
        }
      });

      const scrapeResult = await scraper.scrape(credentials);

      // Destroy credentials from memory immediately
      delete config.credentials;

      if (!scrapeResult.success) {
        session.status = 'FAILED';
        session.progress = 100;
        session.errorMessage = scrapeResult.errorMessage || 'ההתחברות לחשבון נכשלה. בדוק את פרטי הזיהוי.';
        return;
      }

      session.status = 'PARSING';
      session.progress = 85;
      session.message = 'מנרמל תנועות ומזהה עסקאות...';

      const accountType = (companyType === 'max' || companyType === 'visaCal' || companyType === 'isracard' || companyType === 'amex')
        ? 'CREDIT_CARD'
        : 'BANK';

      const rawAccounts = scrapeResult.accounts || [];
      const allUnifiedTxs = [];

      for (const acc of rawAccounts) {
        const txList = acc.txns || [];
        for (const rawTx of txList) {
          const unified = normalizeTransaction(rawTx, accountType, companyType);
          allUnifiedTxs.push(unified);
        }
      }

      session.status = 'COMPLETED';
      session.progress = 100;
      session.message = `הסנכרון הושלם בהצלחה! זוהו ${allUnifiedTxs.length} תנועות.`;
      session.transactions = allUnifiedTxs;

    } catch (err) {
      console.error(`[Scraper Error - Session ${sessionId}]:`, err);
      session.status = 'FAILED';
      session.progress = 100;
      session.errorMessage = err.message || 'שגיאה בלתי צפויה במהלך הסנכרון.';
    }
  })();

  return session;
}

/**
 * Submits OTP code to a waiting session
 */
function submitSessionOtp(sessionId, otpCode) {
  const session = activeSessions.get(sessionId);
  if (!session) {
    throw new Error('סשן הסנכרון לא נמצא או שפג תוקפו.');
  }

  if (session.status !== 'WAITING_FOR_OTP') {
    throw new Error('הסשן אינו ממתין כרגע לקוד אימות.');
  }

  session.emitter.emit('OTP_SUBMITTED', otpCode);
  return { success: true, message: 'קוד האימות נשלח להמשך עיבוד' };
}

/**
 * Returns current session status and results
 */
function getSessionStatus(sessionId) {
  const session = activeSessions.get(sessionId);
  if (!session) {
    return { status: 'NOT_FOUND', message: 'סשן לא נמצא או פג תוקפו.' };
  }

  return {
    sessionId: session.sessionId,
    status: session.status,
    progress: session.progress,
    message: session.message,
    errorMessage: session.errorMessage,
    transactionsCount: session.transactions ? session.transactions.length : 0,
    transactions: session.status === 'COMPLETED' ? session.transactions : []
  };
}

module.exports = {
  startScrapeSession,
  submitSessionOtp,
  getSessionStatus,
  CompanyTypes
};
