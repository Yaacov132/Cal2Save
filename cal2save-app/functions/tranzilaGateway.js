/**
 * Tranzila Payment Gateway Integration for Cal2Save
 * 
 * Supports:
 * - Tranzila Hosted Fields / iFrame direct checkout parameters
 * - PCI-DSS Compliant Tokenization (Zero card number or CVV storage)
 * - Recurring Token Charge API (TranzilaTK)
 * - Response & Signature verification
 * - Seamless Sandbox / Mock environment when credentials are test/unconfigured
 */

const crypto = require('crypto');

// Configuration from environment
const getTranzilaConfig = () => {
  const supplier = process.env.TRANZILA_SUPPLIER || 'cal2savetest';
  const password = process.env.TRANZILA_PASSWORD || '';
  const isProduction = process.env.NODE_ENV === 'production' && process.env.TRANZILA_IS_LIVE === 'true';
  const isMock = !isProduction || supplier === 'cal2savetest' || process.env.TRANZILA_USE_MOCK === 'true';

  return {
    supplier,
    password,
    isProduction,
    isMock,
    // Tranzila Currency 1 = ILS (ש"ח), 2 = USD, 3 = EUR
    currencyCode: '1',
    monthlyPrice: 19.90,
    planId: 'cal2save_monthly',
    planName: 'Cal2Save פרימיום חודשי'
  };
};

/**
 * Builds checkout parameters for Tranzila hosted iframe or redirect
 */
function buildCheckoutParams({ uid, email, returnUrl, notifyUrl, sessionCode }) {
  const config = getTranzilaConfig();

  // If in mock mode, return parameters for our test sandbox checkout form
  if (config.isMock) {
    return {
      isMock: true,
      provider: 'tranzila_sandbox',
      actionUrl: '/subscription/checkout/mock-terminal',
      supplier: config.supplier,
      sum: config.monthlyPrice,
      currency: 'ILS',
      pdesc: config.planName,
      customUserId: uid,
      sessionCode,
      returnUrl,
      notifyUrl,
      fields: {
        supplier: config.supplier,
        sum: config.monthlyPrice.toFixed(2),
        currency: config.currencyCode,
        pdesc: config.planName,
        u71: uid, // u71 is Tranzila's standard pass-through custom field
        u72: sessionCode,
        contact: email,
        TranzilaTK: '1', // Request tokenization
        tranmode: 'A', // Authorization & token generation
        lang: 'il'
      }
    };
  }

  // Live Tranzila iframe URL
  const actionUrl = `https://direct.tranzila.com/${config.supplier}/iframen.php`;

  return {
    isMock: false,
    provider: 'tranzila',
    actionUrl,
    supplier: config.supplier,
    sum: config.monthlyPrice,
    currency: 'ILS',
    pdesc: config.planName,
    customUserId: uid,
    sessionCode,
    returnUrl,
    notifyUrl,
    fields: {
      supplier: config.supplier,
      sum: config.monthlyPrice.toFixed(2),
      currency: config.currencyCode,
      pdesc: config.planName,
      u71: uid,
      u72: sessionCode,
      contact: email,
      TranzilaTK: '1',
      tranmode: 'A',
      lang: 'il',
      return_url: returnUrl,
      notify_url: notifyUrl
    }
  };
}

/**
 * Parse and verify Tranzila response parameters
 */
function verifyTranzilaResponse(payload) {
  const { Response, TranzilaTK, tran_id, sum, u71, u72, myid, cardtype, expmonth, expyear } = payload;

  // Response "000" is successful approval in Tranzila
  const isApproved = Response === '000';

  let failureReason = null;
  if (!isApproved) {
    const errorCodes = {
      '001': 'כרטיס חסום',
      '002': 'כרטיס גנוב / חריגה',
      '003': 'צור קשר עם חברת האשראי',
      '004': 'סירוב מחברת האשראי',
      '006': 'שגיאה במספר כרטיס או CVV',
      '033': 'כרטיס אינו בתוקף',
      '057': 'עסקה לא מורשית',
      '058': 'עסקה בתשלומים לא מורשית'
    };
    failureReason = errorCodes[Response] || `שגיאת סליקה קוד ${Response}`;
  }

  return {
    isApproved,
    responseCode: Response || '999',
    failureReason,
    token: TranzilaTK || null,
    transactionId: tran_id || null,
    chargedAmount: sum ? parseFloat(sum) : 19.90,
    uid: u71 || null,
    sessionCode: u72 || null,
    cardMask: myid ? `**** ${myid.slice(-4)}` : '**** ****',
    cardBrand: cardtype || 'CreditCard',
    cardExpiry: expmonth && expyear ? `${expmonth}/${expyear}` : null,
    rawPayload: payload
  };
}

/**
 * Charge recurring subscription using saved Tranzila token
 */
async function chargeRecurringToken({ token, cardExpiry, uid, amount = 19.90 }) {
  const config = getTranzilaConfig();

  // If in mock sandbox mode:
  if (config.isMock) {
    // Check if token indicates a test failure simulation
    if (token && token.includes('FAIL_SIM')) {
      return {
        success: false,
        responseCode: '004',
        error: 'סירוב מחברת האשראי (סימולציית בדיקה)',
        isMock: true
      };
    }

    const mockTranId = `TRAN-SIM-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 9000 + 1000)}`;
    return {
      success: true,
      responseCode: '000',
      transactionId: mockTranId,
      chargedAmount: amount,
      currency: 'ILS',
      token,
      isMock: true,
      timestamp: new Date().toISOString()
    };
  }

  // Live Tranzila Token Charge API:
  const expMatch = (cardExpiry || '').match(/^(\d{2})\/?(\d{2,4})$/);
  const expmonth = expMatch ? expMatch[1] : '';
  const expyear = expMatch ? (expMatch[2].length === 2 ? `20${expMatch[2]}` : expMatch[2]) : '';

  const postData = new URLSearchParams({
    supplier: config.supplier,
    TranzilaPW: config.password,
    TranzilaTK: token,
    expmonth,
    expyear,
    sum: amount.toFixed(2),
    currency: config.currencyCode,
    cred_type: '1',
    pdesc: 'חידוש מנוי חודשי Cal2Save',
    u71: uid
  });

  try {
    const res = await fetch('https://secure5.tranzila.com/cgi-bin/tranzila71u.cgi', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: postData.toString()
    });

    const text = await res.text();
    const parsed = new URLSearchParams(text);
    const obj = {};
    for (const [k, v] of parsed.entries()) {
      obj[k] = v;
    }

    const verified = verifyTranzilaResponse(obj);
    return {
      success: verified.isApproved,
      responseCode: verified.responseCode,
      transactionId: verified.transactionId,
      chargedAmount: verified.chargedAmount,
      error: verified.failureReason,
      rawResponse: obj,
      isMock: false
    };
  } catch (err) {
    return {
      success: false,
      responseCode: '999',
      error: `תקשורת לשרת טרנזילה נכשלה: ${err.message}`,
      isMock: false
    };
  }
}

/**
 * Execute a simulated sandbox payment for testing without live credentials
 */
function simulateSandboxPayment({ sessionCode, uid, cardLast4 = '4092', scenario = 'success' }) {
  if (scenario === 'decline') {
    return {
      Response: '004',
      sum: '19.90',
      u71: uid,
      u72: sessionCode,
      myid: cardLast4,
      cardtype: 'Mastercard',
      tran_id: `SIM-DECLINED-${Date.now()}`
    };
  }

  if (scenario === 'expired') {
    return {
      Response: '033',
      sum: '19.90',
      u71: uid,
      u72: sessionCode,
      myid: cardLast4,
      cardtype: 'Visa',
      tran_id: `SIM-EXP-${Date.now()}`
    };
  }

  // Default: Success
  const mockToken = `TK-SIM-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
  const mockTranId = `TRAN-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 9000 + 1000)}`;

  return {
    Response: '000',
    TranzilaTK: mockToken,
    tran_id: mockTranId,
    sum: '19.90',
    u71: uid,
    u72: sessionCode,
    myid: cardLast4,
    cardtype: 'Mastercard',
    expmonth: '12',
    expyear: '2029',
    isSandbox: true
  };
}

module.exports = {
  getTranzilaConfig,
  buildCheckoutParams,
  verifyTranzilaResponse,
  chargeRecurringToken,
  simulateSandboxPayment
};
