'use strict';
/** Synthetic users for local development. No real data (security-privacy 4.8). Deterministic per seed. */

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

const CATEGORIES = [
  ['סופר ומכולת', 0.22, 80, 450], ['מסעדות ובילויים', 0.14, 40, 300], ['תחבורה ודלק', 0.12, 30, 350],
  ['חשבונות הבית', 0.1, 150, 900], ['קניות ואופנה', 0.08, 60, 600], ['בריאות', 0.06, 30, 400],
  ['ילדים וחינוך', 0.08, 100, 1500], ['תקשורת ומנויים', 0.07, 20, 200], ['חיות מחמד', 0.03, 40, 300],
  ['פנאי ותחביבים', 0.05, 50, 500], ['מתנות ותרומות', 0.03, 50, 400], ['טיפוח', 0.02, 40, 250],
];
const SOURCES = [['manual', 0.45], ['android', 0.25], ['wallet', 0.2], ['sms', 0.07], ['bank', 0.03]];
const PLANS = [['free', 0.55], ['trial', 0.15], ['active', 0.25], ['canceled', 0.05]];
const AGES = ['18-24', '25-34', '35-44', '45-54', '55+'];
const REGIONS = ['מרכז', 'צפון', 'דרום', 'ירושלים', 'שרון', 'שפלה'];
const OCC = ['שכיר', 'עצמאי', 'סטודנט', 'פנסיונר'];

function pick(r, weighted) {
  let x = r();
  for (const [v, w] of weighted) { x -= w; if (x <= 0) return v; }
  return weighted[weighted.length - 1][0];
}

function day(today, minus) {
  return new Date(Date.parse(today) - minus * 86400000).toISOString().slice(0, 10);
}

function loadDemoUsers({ count = 240, seed = 42, today = new Date().toISOString().slice(0, 10) } = {}) {
  const r = rng(seed);
  const users = [];
  for (let i = 0; i < count; i++) {
    const ageDays = Math.floor(r() * 360);
    const engagement = r();
    const loginAgo = engagement > 0.3 ? Math.floor(r() * 7) : Math.floor(r() * Math.min(ageDays + 1, 200));
    const txPerMonth = engagement < 0.1 ? 0 : Math.floor(5 + engagement * 70);
    const income = Math.round((7000 + r() * 18000) / 100) * 100;
    const transactions = [];
    const months = Math.min(6, Math.ceil(ageDays / 30));
    for (let m = 0; m < months; m++) {
      if (txPerMonth > 0) transactions.push({ amountAgorot: income * 100, type: 'income', category: 'משכורת', date: day(today, m * 30 + 2), source: 'manual' });
      for (let t = 0; t < txPerMonth; t++) {
        const cat = pick(r, CATEGORIES.map((c) => [c, c[1]]));
        const amount = cat[2] + r() * (cat[3] - cat[2]);
        const ago = m * 30 + Math.floor(r() * 30);
        if (ago > ageDays) continue;
        const tx = { amountAgorot: Math.round(amount * 100), type: 'expense', category: cat[0], date: day(today, ago), source: pick(r, SOURCES) };
        if (r() < 0.1) { tx.category = 'אחר'; tx.merchant = ['חנות לדוגמה א', 'חנות לדוגמה ב', 'קיוסק לדוגמה', 'העברה לדוגמה', ''][Math.floor(r() * 5)]; }
        transactions.push(tx);
      }
    }
    const hasProfile = r() < 0.7;
    users.push({
      pid: 'demo' + String(i).padStart(4, '0'),
      email: `demo${String(i).padStart(4, '0')}@example.com`,
      createdAt: day(today, ageDays),
      lastLoginAt: r() < 0.03 ? null : day(today, loginAgo),
      plan: pick(r, PLANS),
      profile: hasProfile ? {
        ageRange: AGES[Math.floor(r() * AGES.length)],
        region: REGIONS[Math.floor(r() * REGIONS.length)],
        occupation: OCC[Math.floor(r() * OCC.length)],
        consentInsights: r() < 0.8,
      } : null,
      onboarded: hasProfile && r() < 0.85,
      features: Object.fromEntries([['goals', 0.45], ['trips', 0.2], ['shifts', 0.15], ['paymentCards', 0.5], ['loans', 0.18], ['portfolio', 0.12], ['wishlist', 0.25], ['advisorLink', 0.07]].map(([f, p]) => [f, r() < p])),
      transactions,
    });
    const u = users[users.length - 1];
    if (r() < 0.4) {
      const n = 1 + Math.floor(r() * 25);
      u.ai = Array.from({ length: n }, () => {
        const chat = r() < 0.85;
        return { kind: chat ? 'chat' : 'document', model: chat ? 'gemini-3.8-flash' : 'gemini-3.5-flash-lite', status: r() < 0.97 ? 'ok' : 'failed', day: day(today, Math.floor(r() * 30)), calls: 1, inputTokens: 2000 + Math.floor(r() * 5000), outputTokens: 400 + Math.floor(r() * 1500) };
      });
    }
    if (u.plan !== 'free') {
      u.paid = u.plan === 'active' || (u.plan === 'canceled' && r() < 0.5);
      u.subscription = { status: u.plan, autoRenew: r() < 0.9, amountAgorot: u.paid ? 1990 : 0, periodEnd: day(today, -20), trialEndsAt: day(today, ageDays - 45) };
    }
  }
  return users;
}

module.exports = { loadDemoUsers };
