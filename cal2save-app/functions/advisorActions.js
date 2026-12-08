'use strict';
/**
 * The advisor may propose one change. Nothing is changed here: the app shows the proposal and
 * applies it only after the user taps approve.
 */
const MARKER = '[[ACTION]]';

const ACTION_RULES = `## פעולות
אם המשתמש מבקש להגדיר תקרת תקציב או לפתוח יעד חיסכון, הסבר בקצרה והוסף בשורה האחרונה בדיוק אחת מאלה:
${MARKER}{"type":"set_budget","category":"<שם קטגוריה מהנתונים>","limit":<מספר>}
${MARKER}{"type":"add_goal","title":"<שם היעד>","target":<מספר>}
אל תגיד שביצעת משהו: המשתמש צריך לאשר בכפתור. בלי בקשה מפורשת, אל תוסיף את השורה.`;

const amount = (v) => (Number.isFinite(v) && v > 0 && v <= 10000000 ? Math.round(v) : null);
const label = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001F<>]/g, '').trim().slice(0, 40) : '');

function validate(a) {
  if (a && a.type === 'set_budget' && label(a.category) && amount(a.limit)) {
    return { type: 'set_budget', category: label(a.category), limit: amount(a.limit) };
  }
  if (a && a.type === 'add_goal' && label(a.title) && amount(a.target)) {
    return { type: 'add_goal', title: label(a.title), target: amount(a.target) };
  }
  return null;
}

function extractAction(text) {
  const at = text.indexOf(MARKER);
  if (at === -1) return { reply: text.trim(), action: null };
  let action = null;
  try {
    action = validate(JSON.parse(text.slice(at + MARKER.length).trim().split('\n')[0]));
  } catch {
    action = null;
  }
  return { reply: text.slice(0, at).trim(), action };
}

/** The part of a partial reply that is safe to show while streaming. */
function visibleText(text) {
  const at = text.indexOf(MARKER);
  if (at !== -1) return text.slice(0, at);
  for (let n = MARKER.length - 1; n > 0; n--) {
    if (text.endsWith(MARKER.slice(0, n))) return text.slice(0, -n);
  }
  return text;
}

module.exports = { extractAction, visibleText, ACTION_RULES };
