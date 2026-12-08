'use strict';
// Run: cd functions && node --test test/vertexStream.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { readSse } = require('../vertexGemini');

test('reads SSE events split across network chunks, skipping thoughts', async () => {
  const event = (parts, extra = {}) => `data: ${JSON.stringify({ candidates: [{ content: { parts } }], ...extra })}\r\n\r\n`;
  const all = Buffer.from(event([{ text: 'thinking', thought: true }, { text: 'של' }]) + event([{ text: 'ום' }], { usageMetadata: { promptTokenCount: 7 } }));
  async function* body() { for (let i = 0; i < all.length; i += 5) yield all.subarray(i, i + 5); }
  const seen = [];
  const r = await readSse(body(), (full) => seen.push(full));
  assert.equal(r.text, 'שלום');
  assert.deepEqual(seen, ['של', 'שלום']);
  assert.equal(r.usage.promptTokenCount, 7);
});
