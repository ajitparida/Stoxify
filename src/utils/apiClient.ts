import { auth } from '../firebase';

/**
 * Fetches a Stoxify backend API route, automatically attaching the signed-in
 * user's Firebase ID token as `Authorization: Bearer <token>` when available.
 */
export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);

  const currentUser = auth.currentUser;
  if (currentUser && !headers.has('Authorization')) {
    try {
      const idToken = await currentUser.getIdToken();
      if (idToken) {
        headers.set('Authorization', `Bearer ${idToken}`);
      }
    } catch {
      // Proceed without token; protected endpoints will return 401 with a clear message.
    }
  }

  return fetch(input, {
    ...init,
    headers,
  });
}

export async function readApiError(res: Response, fallback: string): Promise<string> {
  if (res.status === 413) {
    return 'Upload payload exceeds the 4.5 MB server limit. Please upload fewer screenshots or use Zerodha Kite / Coin CSV upload.';
  }
  try {
    const body = (await res.json()) as { error?: string };
    if (body && typeof body.error === 'string' && body.error.trim()) {
      return body.error.trim();
    }
  } catch {
    // ignore non-JSON body
  }
  if (res.status === 401) {
    return 'Please sign in with Google to use AI analysis, document imports, and WhatsApp alerts.';
  }
  if (res.status === 429) {
    return 'Too many requests in a short time. Please wait a moment and try again.';
  }
  return fallback;
}

export function formatApiError(rawMsg: string, fallback: string): string {
  const trimmed = (rawMsg || '').trim();
  if (!trimmed) return fallback;
  if (/429|RESOURCE_EXHAUSTED|quota|rate[-_\s]?limit/i.test(trimmed)) {
    return 'Gemini API daily free-tier quota (20 requests/day) was reached. Upload CSV files instead (0 AI quota used) or select a billing-enabled Gemini API key in Settings > Secrets.';
  }
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: { message?: string } | string };
      if (typeof parsed.error === 'string' && parsed.error) return parsed.error;
      if (parsed.error && typeof parsed.error === 'object' && parsed.error.message) {
        return parsed.error.message.slice(0, 220);
      }
    } catch {
      // ignore invalid JSON
    }
  }
  return trimmed.slice(0, 260);
}

/**
 * Convenience wrapper around `apiFetch` that validates `res.ok`, surfaces structured
 * backend errors via `readApiError`, and parses the JSON response body.
 */
export async function apiJson<T>(
  input: string,
  init: RequestInit = {},
  fallbackError = 'API request failed.'
): Promise<T> {
  const res = await apiFetch(input, init);
  if (!res.ok) {
    throw new Error(await readApiError(res, fallbackError));
  }
  return (await res.json()) as T;
}

/**
 * Convenience wrapper for JSON `POST` requests to Stoxify backend routes.
 */
export async function apiPostJson<T>(
  input: string,
  body: unknown,
  fallbackError = 'API request failed.',
  init: Omit<RequestInit, 'method' | 'body'> = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return apiJson<T>(
    input,
    {
      ...init,
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    },
    fallbackError
  );
}


