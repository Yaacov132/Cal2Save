'use strict';
/**
 * Gemini through Vertex AI. Authenticates with the function's own service account (no API key)
 * and is billed on the project's Google Cloud billing account.
 * Replaces generativelanguage.googleapis.com, whose key started answering 402 on 2026-12-08.
 */
const admin = require('firebase-admin');

const LOCATION = 'global';
let credential = null;
let cached = { token: '', expiresAt: 0 };

async function serviceAccountToken() {
  if (cached.token && Date.now() < cached.expiresAt) return cached.token;
  credential = credential || admin.credential.applicationDefault();
  const t = await credential.getAccessToken();
  cached = { token: t.access_token, expiresAt: Date.now() + (t.expires_in - 300) * 1000 };
  return cached.token;
}

async function callVertexGemini(model, payload, opts = {}) {
  const {
    signal,
    fetchImpl = fetch,
    getToken = serviceAccountToken,
    projectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT,
    stream = false,
  } = opts;
  const url = `https://aiplatform.googleapis.com/v1/projects/${projectId}/locations/${LOCATION}/publishers/google/models/${model}:${stream ? 'streamGenerateContent?alt=sse' : 'generateContent'}`;
  const body = { ...payload, contents: payload.contents.map((c) => ({ role: 'user', ...c })) };
  return fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await getToken()}` },
    body: JSON.stringify(body),
    signal,
  });
}

/** Reads a streamGenerateContent SSE body. onText gets the whole text so far. */
async function readSse(body, onText) {
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let usage;
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const data = JSON.parse(line.slice(5));
      usage = data.usageMetadata || usage;
      const piece = (data.candidates?.[0]?.content?.parts || [])
        .filter((p) => p && typeof p.text === 'string' && !p.thought)
        .map((p) => p.text)
        .join('');
      if (piece) {
        text += piece;
        onText(text);
      }
    }
  }
  return { text, usage };
}

module.exports = { callVertexGemini, readSse };
