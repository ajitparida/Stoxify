import { GoogleGenAI, ThinkingLevel } from '@google/genai';

export interface GeminiModelCandidate {
  model: string;
  thinkingLevel: ThinkingLevel;
}

export const GEMINI_MODEL_CASCADE: readonly GeminiModelCandidate[] = [
  { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
  { model: 'gemini-3.5-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
];

export function hasGeminiApiKey(): boolean {
  return Boolean((process.env.GEMINI_API_KEY || '').trim());
}

/**
 * Creates a server-side @google/genai client with the required User-Agent header.
 */
export function createGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function isQuotaOrRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : JSON.stringify(err);
  return /429|RESOURCE_EXHAUSTED|quota|rate[-_\s]?limit|retryDelay/i.test(msg);
}

/**
 * Safely parses a JSON object from LLM text output, stripping optional markdown fences
 * and falling back to the outermost `{ ... }` block when trailing prose is present.
 */
export function safeParseJsonObject<T>(rawText: string | undefined | null): T | null {
  if (!rawText) return null;
  const stripped = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!stripped) return null;

  try {
    return JSON.parse(stripped) as T;
  } catch {
    const firstBrace = stripped.indexOf('{');
    const lastBrace = stripped.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        return JSON.parse(stripped.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

