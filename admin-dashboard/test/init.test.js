'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const admin = require('firebase-admin');
const { init } = require('../lib/firestoreSource');

// The hosted function initializes firebase-admin (for token checks) before the loader runs.
test('loader reuses an already initialized Firebase app', () => {
  const existing = admin.initializeApp();
  assert.equal(init(), existing);
});
