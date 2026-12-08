'use strict';
/** Free text from user data before it goes into the prompt: one line, no long numbers. */
function safeText(value, maxLen) {
  return String(value || '')
    .replace(/[\u0000-\u001F\u007F|#<>\[\]]+/g, ' ')
    .replace(/\d[\d\- ]{3,}\d/g, '***') // account, phone and card numbers
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

const money = (n) => `₪${(Math.round(n * 100) / 100).toLocaleString('en-US')}`;

module.exports = { safeText, money };
