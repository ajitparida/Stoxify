export const YAHOO_HOSTS = [
  'https://query1.finance.yahoo.com',
  'https://query2.finance.yahoo.com',
] as const;

export const YAHOO_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export const YAHOO_HEADERS: Record<string, string> = {
  'User-Agent': YAHOO_USER_AGENT,
  Accept: 'application/json',
};

/**
 * Fetches a Yahoo Finance JSON endpoint with automatic host failover (query1 -> query2)
 * and bounded request timeout.
 */
export async function fetchYahooJsonWithFailover<T>(
  pathWithQuery: string,
  options?: {
    timeoutMs?: number;
    extraHeaders?: Record<string, string>;
  }
): Promise<T | null> {
  const timeoutMs = options?.timeoutMs ?? 10_000;
  const headers = options?.extraHeaders
    ? { ...YAHOO_HEADERS, ...options.extraHeaders }
    : YAHOO_HEADERS;

  for (const host of YAHOO_HOSTS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${host}${pathWithQuery}`, {
        headers,
        signal: controller.signal,
      });
      if (!res.ok) continue;
      return (await res.json()) as T;
    } catch {
      // Try secondary host
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}
