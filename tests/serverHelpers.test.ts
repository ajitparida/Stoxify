import { describe, expect, it } from 'vitest';
import { runWithConcurrency } from '../server/lib/concurrency.ts';
import { isQuotaOrRateLimitError, safeParseJsonObject } from '../server/lib/gemini.ts';
import { formatRouteError } from '../server/routes/routeUtils.ts';

describe('server/lib/concurrency — runWithConcurrency', () => {
  it('returns an empty array for empty inputs without invoking workers', async () => {
    let called = false;
    const result = await runWithConcurrency([], 4, async () => {
      called = true;
      return 1;
    });
    expect(result).toEqual([]);
    expect(called).toBe(false);
  });

  it('preserves input ordering and respects the concurrency bound', async () => {
    const inputs = [40, 10, 30, 5, 25, 15];
    let inFlight = 0;
    let peakInFlight = 0;

    const result = await runWithConcurrency(inputs, 2, async (delayMs, idx) => {
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      inFlight -= 1;
      return `${idx}:${delayMs}`;
    });

    expect(peakInFlight).toBeLessThanOrEqual(2);
    expect(result).toEqual(['0:40', '1:10', '2:30', '3:5', '4:25', '5:15']);
  });
});

describe('server/lib/gemini — safeParseJsonObject & isQuotaOrRateLimitError', () => {
  it('parses clean JSON, markdown-fenced JSON, and prose-wrapped JSON', () => {
    expect(safeParseJsonObject<{ ok: boolean }>('{"ok":true}')).toEqual({ ok: true });
    expect(safeParseJsonObject<{ score: number }>('```json\n{"score": 82}\n```')).toEqual({
      score: 82,
    });
    expect(
      safeParseJsonObject<{ rating: string }>('Here is the result:\n{"rating":"BUY"}\nThanks!')
    ).toEqual({ rating: 'BUY' });
    expect(safeParseJsonObject('')).toBeNull();
    expect(safeParseJsonObject('not json at all')).toBeNull();
  });

  it('classifies 429 / RESOURCE_EXHAUSTED quota errors accurately', () => {
    expect(isQuotaOrRateLimitError(new Error('429 RESOURCE_EXHAUSTED'))).toBe(true);
    expect(isQuotaOrRateLimitError('Daily quota exceeded')).toBe(true);
    expect(isQuotaOrRateLimitError(new Error('Network timeout'))).toBe(false);
  });
});

describe('server/routes/routeUtils — formatRouteError', () => {
  it('translates quota errors into actionable guidance and preserves ordinary messages', () => {
    const quotaMsg = formatRouteError(
      new Error('429 RESOURCE_EXHAUSTED retryDelay'),
      'Fallback error'
    );
    expect(quotaMsg).toContain('Zerodha Kite / Coin CSV');

    expect(formatRouteError(new Error('Invalid ticker'), 'Fallback error')).toBe('Invalid ticker');
    expect(formatRouteError(null, 'Fallback error')).toBe('Fallback error');
  });
});
