'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHandler, isOwner } = require('../lib/hostedApi');

const good = { email: 'Owner@example.com', email_verified: true, firebase: { sign_in_provider: 'google.com' } };

test('only the verified Google account in ADMIN_EMAIL is the owner', () => {
  assert.equal(isOwner(good, 'owner@example.com'), true);
  assert.equal(isOwner(good, ''), false);
  assert.equal(isOwner(good, undefined), false);
  assert.equal(isOwner(good, 'other@example.com'), false);
  assert.equal(isOwner(good, 'other@example.com, OWNER@example.com'), true);
  assert.equal(isOwner(good, 'xowner@example.com,owner@example.com.evil.com'), false);
  assert.equal(isOwner({ ...good, email_verified: false }, 'owner@example.com'), false);
  assert.equal(isOwner({ ...good, firebase: { sign_in_provider: 'password' } }, 'owner@example.com'), false);
});

function call(handler, { url = '/api/dashboard', token, method = 'GET' } = {}) {
  const out = { headers: {} };
  const res = {
    set: (k, v) => { out.headers[k] = v; return res; },
    status: (c) => { out.status = c; return res; },
    json: (b) => { out.body = b; return out; },
    send: (b) => { out.body = b; return out; },
    end: () => out,
  };
  const req = { method, originalUrl: url, get: () => (token ? 'Bearer ' + token : '') };
  return handler(req, res).then(() => out);
}

test('no data is loaded or returned for anyone else', async () => {
  let loads = 0;
  const handler = createHandler({
    adminEmail: () => 'owner@example.com',
    verifyIdToken: async (t) => {
      if (t === 'owner') return good;
      if (t === 'stranger') return { ...good, email: 'x@example.com' };
      throw new Error('bad token');
    },
    loadData: async () => { loads += 1; return { users: [], aiAvailable: false }; },
  });
  assert.equal((await call(handler)).status, 401);
  assert.equal((await call(handler, { token: 'forged' })).status, 401);
  assert.equal((await call(handler, { token: 'stranger' })).status, 403);
  assert.equal((await call(handler, { token: 'stranger', url: '/api/export.csv' })).status, 403);
  assert.equal((await call(handler, { token: 'owner', method: 'POST' })).status, 405);
  assert.equal(loads, 0);
  const ok = await call(handler, { token: 'owner' });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers['Cache-Control'], 'no-store');
  assert.equal(loads, 1);
  assert.equal((await call(handler, { token: 'owner', url: '/api/export.csv' })).status, 200);
});
