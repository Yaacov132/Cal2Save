/**
 * Express Web API for Cal2Save Financial Scraper Service
 * Provides endpoints for initiating scraping, providing OTP, and fetching status.
 */

const express = require('express');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const { 
  startScrapeSession, 
  submitSessionOtp, 
  getSessionStatus, 
  CompanyTypes 
} = require('./financialScraperService');

const app = express();
const PORT = process.env.PORT || 8080;

// Enable CORS for frontend clients
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json());

// Health Check Endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'HEALTHY',
    service: 'Cal2Save Financial Scraper Service',
    time: new Date().toISOString()
  });
});

// List supported financial companies
app.get('/api/sync/providers', (req, res) => {
  res.json({
    providers: [
      { id: 'pepper', name: 'פפר (Pepper Bank)', type: 'BANK', fields: ['username', 'password'] },
      { id: 'hapoalim', name: 'בנק הפועלים', type: 'BANK', fields: ['userCode', 'password'] },
      { id: 'leumi', name: 'בנק לאומי', type: 'BANK', fields: ['username', 'password'] },
      { id: 'discount', name: 'בנק דיסקונט', type: 'BANK', fields: ['id', 'password', 'num'] },
      { id: 'mizrahi', name: 'בנק מזרחי טפחות', type: 'BANK', fields: ['username', 'password'] },
      { id: 'yahav', name: 'בנק יהב', type: 'BANK', fields: ['username', 'password'] },
      { id: 'otsarHahayal', name: 'אוצר החייל', type: 'BANK', fields: ['username', 'password'] },
      { id: 'max', name: 'מקס (Max / לאומי קארד)', type: 'CREDIT_CARD', fields: ['username', 'password'] },
      { id: 'visaCal', name: 'כאל (Cal / Diners)', type: 'CREDIT_CARD', fields: ['username', 'password'] },
      { id: 'isracard', name: 'ישראכרט (Isracard)', type: 'CREDIT_CARD', fields: ['id', 'card6Digits', 'password'] },
      { id: 'amex', name: 'אמריקן אקספרס (Amex)', type: 'CREDIT_CARD', fields: ['id', 'card6Digits', 'password'] }
    ]
  });
});

/**
 * POST /api/sync/start
 * Starts a scraping session
 * Body: { companyType: string, credentials: { ... }, startDate?: string }
 */
app.post('/api/sync/start', async (req, res) => {
  try {
    const { companyType, credentials, startDate } = req.body;

    if (!companyType || !credentials) {
      return res.status(400).json({
        error: 'Missing companyType or credentials'
      });
    }

    const sessionId = uuidv4();
    await startScrapeSession(sessionId, { companyType, credentials, startDate });

    res.status(202).json({
      sessionId,
      status: 'INITIALIZING',
      message: 'הסנכרון החל בהצלחה'
    });
  } catch (err) {
    console.error('Error starting sync:', err);
    res.status(500).json({
      error: err.message || 'Failed to start sync session'
    });
  }
});

/**
 * POST /api/sync/submit-otp
 * Submits SMS OTP verification code
 * Body: { sessionId: string, otpCode: string }
 */
app.post('/api/sync/submit-otp', (req, res) => {
  try {
    const { sessionId, otpCode } = req.body;

    if (!sessionId || !otpCode) {
      return res.status(400).json({
        error: 'Missing sessionId or otpCode'
      });
    }

    const result = submitSessionOtp(sessionId, otpCode);
    res.json(result);
  } catch (err) {
    console.error('Error submitting OTP:', err);
    res.status(400).json({
      error: err.message || 'Failed to submit OTP'
    });
  }
});

/**
 * GET /api/sync/status/:sessionId
 * Returns progress and final transactions
 */
app.get('/api/sync/status/:sessionId', (req, res) => {
  try {
    const { sessionId } = req.params;
    const statusData = getSessionStatus(sessionId);
    res.json(statusData);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Cal2Save Scraper Service listening on port ${PORT}`);
});
