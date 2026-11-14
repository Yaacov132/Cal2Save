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
  const webhookSecret = process.env.TRANZILA_WEBHOOK_SECRET || '';
  const isCloudRuntime = Boolean(
    process.env.K_SERVICE ||
    process.env.FUNCTION_TARGET ||
    process.env.FIREBASE_CONFIG ||
    process.env.NODE_ENV === 'production'
  );
  const isLiveConfigured =
    process.env.TRANZILA_IS_LIVE === 'true' &&
    supplier !== 'cal2savetest' &&
    Boolean(password);
  const allowSandbox = !isCloudRuntime || process.env.ALLOW_SANDBOX_PAYMENTS === 'true';
  const isProduction = isCloudRuntime && isLiveConfigured;
  const isMock = allowSandbox && (!isLiveConfigured || process.env.TRANZILA_USE_MOCK === 'true');

  return {
    supplier,
    password,
    webhookSecret,
    isCloudRuntime,
    isLiveConfigured,
    allowSandbox,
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
 * Constant-time string comparison helper
 */
function safeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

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
 * Parse and verify Tranzila response parameters (with fail-closed webhook & amount validation)
 */
function verifyTranzilaResponse(payload, options = {}) {
  const safePayload = payload && typeof payload === 'object' ? payload : {};
  const { Response, TranzilaTK, tran_id, sum, u71, u72, myid, cardtype, expmonth, expyear, supplier } = safePayload;
  const config = getTranzilaConfig();
  const isWebhook = Boolean(options.isWebhook);

  let isSignatureValid = true;
  if (isWebhook) {
    if (!config.webhookSecret) {
      // Fail closed in Cloud/Production unless explicit non-prod sandbox testing
      isSignatureValid = !config.isCloudRuntime && config.allowSandbox;
    } else {
      const providedSecret = String(options.providedSecret || '');
      const providedSig = String(options.signature || safePayload.signature || '');
      const signedBody = `${tran_id || ''}:${sum || ''}:${u71 || ''}:${Response || ''}`;
      const expectedHmac = crypto
        .createHmac('sha256', config.webhookSecret)
        .update(signedBody)
        .digest('hex');

      const secretMatched = safeEqualStrings(providedSecret, config.webhookSecret);
      const hmacMatched = safeEqualStrings(providedSig.toLowerCase(), expectedHmac.toLowerCase());
      isSignatureValid = secretMatched || hmacMatched;
    }
  }

  const isValidSupplier = !supplier || config.isMock || String(supplier) === String(config.supplier);
  const expectedAmount = typeof options.expectedAmount === 'number' ? options.expectedAmount : config.monthlyPrice;
  const parsedAmount = sum !== undefined && sum !== null && sum !== '' ? parseFloat(String(sum)) : NaN;
  const isValidAmount = options.skipAmountCheck
    ? (Number.isNaN(parsedAmount) || parsedAmount >= expectedAmount)
    : (Number.isFinite(parsedAmount) && parsedAmount >= expectedAmount);

  // Response "000" is successful approval in Tranzila, contingent on valid signature, supplier & amount
  const responseApproved = Response === '000';
  const isApproved = responseApproved && isSignatureValid && isValidSupplier && isValidAmount;

  let failureReason = null;
  if (!isSignatureValid) {
    failureReason = 'אימות חתימת Webhook נכשל (Unauthorized)';
  } else if (!isValidSupplier) {
    failureReason = 'מזהה ספק טרנזילה אינו תואם';
  } else if (!responseApproved) {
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
    failureReason = errorCodes[Response] || `שגיאת סליקה קוד ${Response || 'לא ידוע'}`;
  } else if (!isValidAmount) {
    failureReason = 'סכום החיוב אינו עומד במחיר המנוי הנדרש';
  }

  return {
    isApproved,
    isSignatureValid,
    isValidSupplier,
    isValidAmount,
    responseCode: Response || '999',
    failureReason,
    token: TranzilaTK || null,
    transactionId: tran_id || null,
    chargedAmount: Number.isFinite(parsedAmount) ? parsedAmount : config.monthlyPrice,
    uid: u71 || null,
    sessionCode: u72 || null,
    cardMask: myid ? `**** ${String(myid).slice(-4)}` : '**** ****',
    cardBrand: cardtype || 'CreditCard',
    cardExpiry: expmonth && expyear ? `${expmonth}/${expyear}` : null,
    rawPayload: safePayload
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

    const mockTranId = `TRAN-SIM-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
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

    const verified = verifyTranzilaResponse(obj, { skipAmountCheck: true });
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
  const config = getTranzilaConfig();
  if (!config.isMock || !config.allowSandbox) {
    throw new Error('Sandbox payment simulation is disabled in production');
  }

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
  const mockTranId = `TRAN-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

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
