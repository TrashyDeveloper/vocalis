import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const apiKey = process.env.GEMINI_API_KEY || '';

export function hasGeminiKey(): boolean {
  return Boolean(apiKey && apiKey.trim().length > 0);
}

// Primary client for Gemini 4 text reasoning (Performance Director, Realism Analyzer)
export const ai = new GoogleGenAI({
  apiKey,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for Speech Generation (gemini-3.8-*-tts) & Voices API (voices.list / voices.create)
export const ttsAi = new GoogleGenAI({
  apiKey,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export { ThinkingLevel, Type };

export interface ParsedGeminiError {
  status: number;
  code: 'missing_key' | 'invalid_key' | 'voice_not_found_or_expired' | 'quota_exceeded' | 'invalid_argument' | 'model_unavailable' | 'unknown';
  message: string;
}

export function classifyGeminiError(err: any): ParsedGeminiError {
  const rawMessage = String(err?.message || err || 'Unknown error');
  const lower = rawMessage.toLowerCase();

  if (!hasGeminiKey()) {
    return {
      status: 503,
      code: 'missing_key',
      message: 'GEMINI_API_KEY is not configured in environment secrets.',
    };
  }
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      code: 'invalid_key',
      message: 'Gemini API key was rejected or lacks permission. Verify Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      code: 'quota_exceeded',
      message: 'API quota or rate limit reached. Wait briefly or review stored custom voice quota.',
    };
  }
  if (lower.includes('voice') && (lower.includes('not found') || lower.includes('expired') || lower.includes('404'))) {
    return {
      status: 404,
      code: 'voice_not_found_or_expired',
      message: 'The selected voice ID was not found or may have expired.',
    };
  }
  if (lower.includes('invalid_argument') || lower.includes('400')) {
    return {
      status: 400,
      code: 'invalid_argument',
      message: `Invalid request configuration: ${rawMessage}`,
    };
  }
  if (lower.includes('503') || lower.includes('unavailable') || lower.includes('overloaded')) {
    return {
      status: 503,
      code: 'model_unavailable',
      message: 'Gemini AI service is temporarily experiencing high demand. Retry in a moment.',
    };
  }
  return {
    status: 500,
    code: 'unknown',
    message: rawMessage,
  };
}

export async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: any;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastErr = err;
      const msg = String(err?.message || '').toLowerCase();
      const retryable = msg.includes('503') || msg.includes('unavailable') || msg.includes('timeout') || msg.includes('econnreset');
      if (!retryable || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
    }
  }
  throw lastErr;
}
