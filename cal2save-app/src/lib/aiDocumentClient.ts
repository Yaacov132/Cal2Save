import { auth, functions } from '@/lib/firebase';
import { httpsCallable } from 'firebase/functions';

export type FinancialDocumentType = 'receipt' | 'bank_statement' | 'mortgage' | 'portfolio';

export interface AnalyzeFinancialDocumentPayload {
  base64Data?: string;
  mimeType?: string;
  textContent?: string;
  documentType: FinancialDocumentType;
}

export interface AnalyzeFinancialDocumentResult {
  success: boolean;
  data: any;
}

const ALLOWED_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf'
];

// The extraction prompts live on the server only (functions/index.js).

/**
 * Analyzes financial documents (receipts, bank statements, mortgages, portfolios)
 * using zero-client-key execution strategies:
 * 1. Free External Proxy (Cloudflare Worker / Vercel) authenticated via Firebase ID Token
 * 2. Firebase Cloud Function (rate-limited per user on the server)
 * There is deliberately no direct client-to-Gemini path: it would bypass the server limits.
 */
export async function analyzeFinancialDocumentSecure(
  payload: AnalyzeFinancialDocumentPayload
): Promise<AnalyzeFinancialDocumentResult> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('גישה נדחתה: פעולה זו דורשת משתמש מחובר ומאומת במערכת Cal2Save.');
  }

  const hasTextContent = typeof payload.textContent === 'string' && payload.textContent.trim().length > 0;
  const hasBinaryContent = typeof payload.base64Data === 'string' && payload.base64Data.length > 0;

  if (!hasBinaryContent && !hasTextContent) {
    throw new Error('חסר תוכן מסמך לעיבוד (תמונה, PDF או טקסט).');
  }

  if (hasBinaryContent && payload.base64Data!.length > 14 * 1024 * 1024) {
    throw new Error('קובץ התמונה גדול מדי. אנא צמצם את גודל הקובץ עד 10MB.');
  }

  if (hasTextContent && payload.textContent!.length > 60000) {
    throw new Error('תוכן הטקסט גדול מדי לעיבוד.');
  }

  const mimeType = payload.mimeType || 'image/jpeg';
  if (hasBinaryContent && !ALLOWED_MIMES.includes(mimeType)) {
    throw new Error('פורמט הקובץ אינו נתמך לעיבוד AI.');
  }

  const idToken = await currentUser.getIdToken();

  // Strategy 1: External Free-Tier Proxy (Cloudflare Workers / Vercel)
  const proxyUrl = (process.env.NEXT_PUBLIC_AI_PROXY_URL || '').trim();
  if (proxyUrl) {
    try {
      const res = await fetch(proxyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({
          ...payload,
          mimeType: hasBinaryContent ? mimeType : undefined
        })
      });

      if (res.ok) {
        const json = await res.json();
        if (json?.success && json.data !== undefined) {
          return { success: true, data: json.data };
        }
      }
    } catch (proxyErr) {
      console.warn('External AI proxy notice:', proxyErr);
    }
  }

  // Strategy 2: Firebase Cloud Function (Blaze server-side GEMINI_API_KEY)
  try {
    const analyzeDoc = httpsCallable(functions, 'analyzeFinancialDocument');
    const cloudRes: any = await analyzeDoc({
      base64Data: payload.base64Data,
      mimeType: hasBinaryContent ? mimeType : undefined,
      textContent: payload.textContent,
      documentType: payload.documentType
    });

    if (cloudRes?.data?.success && cloudRes.data.data !== undefined) {
      return { success: true, data: cloudRes.data.data };
    }
  } catch (cloudErr: unknown) {
    console.warn('Cloud Function AI scan fallback notice:', cloudErr);
    // Over the per-user AI limit: show the server's message instead of a generic error.
    const errInfo = cloudErr as { code?: string; message?: string } | null;
    if (errInfo?.code === 'functions/resource-exhausted' && errInfo.message) {
      throw new Error(errInfo.message);
    }
  }

  throw new Error('שירות ה-AI אינו זמין כרגע. אנא נסה שוב מאוחר יותר.');
}
