'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sendWeeklyReport } = require('../lib/weeklyReport');

const users = [1, 2, 3].map((i) => ({
  pid: 'p' + i, email: `person${i}@example.com`, createdAt: '2026-10-01', lastLoginAt: new Date().toISOString(), plan: 'free', profile: null,
  transactions: [{ amountAgorot: 1000, type: 'expense', category: 'אחר', merchant: 'SECRETSHOP', date: new Date().toISOString().slice(0, 10), source: 'manual' }],
}));

function fakeMailer() {
  const sent = [];
  return { sent, createTransport: (cfg) => ({ sendMail: async (m) => sent.push({ cfg, m }) }) };
}

test('goes only to the owner, with aggregates only', async () => {
  const mail = fakeMailer();
  await sendWeeklyReport({ adminEmail: 'owner@example.com', password: 'abcd efgh', loadUsers: async () => users, createTransport: mail.createTransport });
  assert.equal(mail.sent.length, 1);
  const { cfg, m } = mail.sent[0];
  assert.equal(m.to, 'owner@example.com');
  assert.equal(m.cc, undefined);
  assert.equal(m.bcc, undefined);
  assert.equal(cfg.auth.pass, 'abcdefgh');
  const everything = m.subject + m.text + m.attachments[0].content;
  for (const secret of ['person1@', 'SECRETSHOP', 'p1,']) assert.equal(everything.includes(secret), false, secret);
  assert.ok(m.text.includes('משתמשים: 3'));
});

test('sends nothing when the address or password is missing or is a list', async () => {
  const mail = fakeMailer();
  for (const [adminEmail, password] of [['', 'x'], ['a@b.com,c@d.com', 'x'], ['owner@example.com', '']]) {
    await assert.rejects(sendWeeklyReport({ adminEmail, password, loadUsers: async () => users, createTransport: mail.createTransport }));
  }
  assert.equal(mail.sent.length, 0);
});
