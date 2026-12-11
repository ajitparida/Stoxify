import type { RequestHandler } from 'express';
import type { AuthenticatedRequest } from '../lib/apiSecurity.ts';

export interface RawBodyRequest extends AuthenticatedRequest {
  rawBody?: Buffer;
}

export interface ApiRouteMiddlewares {
  aiRouteLimiter: RequestHandler;
  whatsappDispatchLimiter: RequestHandler;
}

export function formatRouteError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (/429|RESOURCE_EXHAUSTED|quota|rate[-_\s]?limit|retryDelay/i.test(raw)) {
    return 'Gemini free-tier daily quota (20 requests/day) reached. Use Zerodha Kite / Coin CSV upload (uses 0 AI quota), or add a billing-enabled Gemini API key in Settings > Secrets.';
  }
  return raw || fallback;
}
