'use strict';
// Run: cd functions && node --test test/vertexGemini.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { callVertexGemini } = require('../vertexGemini');

function capture() {
  const calls = [];
  return {
    calls,
    fetchImpl: async (url, opts) => { calls.push({ url, opts }); return { ok: true, status: 200 }; },
  };
}

test('calls Vertex AI with a service-account token and no API key', async () => {
  const c = capture();
  await callVertexGemini('gemini-3.6-flash', { contents: [{ role: 'user', parts: [{ text: 'hi' }] }] }, {
    fetchImpl: c.fetchImpl, getToken: async () => 'tok', projectId: 'proj',
  });
  const { url, opts } = c.calls[0];
  assert.equal(url, 'https://aiplatform.googleapis.com/v1/projects/proj/locations/global/publishers/google/models/gemini-3.6-flash:generateContent');
  assert.equal(opts.headers.Authorization, 'Bearer tok');
  assert.ok(!('x-goog-api-key' in opts.headers));
});

test('adds the user role Vertex requires, without changing the caller payload', async () => {
  const c = capture();
  const payload = { contents: [{ parts: [{ text: 'scan' }] }] };
  await callVertexGemini('m', payload, { fetchImpl: c.fetchImpl, getToken: async () => 't', projectId: 'p' });
  assert.equal(JSON.parse(c.calls[0].opts.body).contents[0].role, 'user');
  assert.equal(payload.contents[0].role, undefined);
});
