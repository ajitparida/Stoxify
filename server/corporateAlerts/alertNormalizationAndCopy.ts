import { INDIAN_STOCK_UNIVERSE, type CatalogStock } from '../indianMarketCatalog.ts';
import type {
  CorporateActionMetrics,
  CorporateAlertCategory,
  CorporateAlertImpact,
  CorporateEarningsMetrics,
} from '../../src/types/market.ts';

const ALLOWED_FILING_HOSTS = new Set([
  'bseindia.com',
  'www.bseindia.com',
  'nseindia.com',
  'www.nseindia.com',
  'finance.yahoo.com',
]);

export const DEFAULT_FLAGSHIP_SYMBOLS = [
  'RELIANCE.NS',
  'TCS.NS',
  'HDFCBANK.NS',
  'INFY.NS',
  'ICICIBANK.NS',
  'ITC.NS',
  'SBIN.NS',
  'BHARTIARTL.NS',
  'LT.NS',
  'SUNPHARMA.NS',
  'BAJFINANCE.NS',
  'MARUTI.NS',
];

const catalogByTicker = new Map<string, CatalogStock>();
const catalogBySymbol = new Map<string, CatalogStock>();
for (const stock of INDIAN_STOCK_UNIVERSE) {
  catalogByTicker.set(stock.ticker.toUpperCase(), stock);
  catalogBySymbol.set(stock.symbol.toUpperCase(), stock);
  if (stock.aliases) {
    for (const alias of stock.aliases) {
      catalogByTicker.set(alias.toUpperCase().replace(/\s+/g, ''), stock);
    }
  }
}

export function sanitizeFilingUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_FILING_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function normalizeSymbolKey(raw: string): string {
  const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9^._&-]/g, '');
  if (!clean) return '';
  if (clean.endsWith('.NS') || clean.endsWith('.BO') || clean.startsWith('^')) return clean;
  return `${clean}.NS`;
}

export function tickerFromSymbol(symbol: string): string {
  return symbol.replace(/\.(NS|BO)$/i, '').toUpperCase();
}

export function findCatalogMatch(rawNameOrTicker: string): CatalogStock | null {
  const clean = rawNameOrTicker.trim().toUpperCase();
  if (!clean) return null;
  const direct =
    catalogBySymbol.get(clean) || catalogByTicker.get(clean.replace(/\.(NS|BO)$/i, ''));
  if (direct) return direct;

  const compact = clean.replace(/[^A-Z0-9]/g, '');
  if (catalogByTicker.has(compact)) return catalogByTicker.get(compact) ?? null;

  for (const stock of INDIAN_STOCK_UNIVERSE) {
    const stockNameNorm = stock.name
      .toUpperCase()
      .replace(/\b(LTD|LIMITED|INDIA)\b/g, '')
      .trim();
    if (stockNameNorm.length >= 4 && clean.includes(stockNameNorm)) {
      return stock;
    }
  }
  return null;
}

export function classifyAnnouncement(
  subject: string,
  subcat: string,
  categoryName: string
): CorporateAlertCategory | null {
  const haystack = `${subject} ${subcat} ${categoryName}`.toLowerCase();

  if (/\bbuyback\b|\bbuy-back\b|\brepurchase of equity\b/.test(haystack)) {
    return 'BUYBACK';
  }
  if (/\bbonus\b/.test(haystack) && !/\besop\b|\bemployee\b/.test(haystack)) {
    return 'BONUS';
  }
  if (/\bstock split\b|\bsub-division\b|\bsubdivision\b|\bsplit of shares\b/.test(haystack)) {
    return 'SPLIT';
  }
  if (/\bdividend\b/.test(haystack)) {
    return 'DIVIDEND';
  }
  if (
    /\bfinancial results\b|\bquarterly results\b|\baudited financial\b|\bunaudited financial\b|\boutcome of board meeting\b.*result|\bq[1-4]\s*fy\d{2}/i.test(
      haystack
    )
  ) {
    return 'EARNINGS';
  }
  return null;
}

export function formatYyyymmdd(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}${mm}${dd}`;
}

export function parseRsAmountFromText(text: string): string | null {
  const m = text.match(/(?:rs\.?|inr|₹)\s*([0-9]+(?:\.[0-9]{1,2})?)/i);
  if (!m) return null;
  return `₹${m[1]} / share`;
}

export function parseRatioFromText(text: string): string | null {
  const m = text.match(/\b(\d+\s*:\s*\d+)\b/);
  return m ? m[1].replace(/\s+/g, '') : null;
}

export function extractSimpleNumber(text: string, regex: RegExp): number | null {
  const match = text.match(regex);
  if (!match || !match[1]) return null;
  const val = Number(match[1].replace(/,/g, ''));
  return Number.isFinite(val) ? val : null;
}

export function buildDeterministicAlertCopy(params: {
  ticker: string;
  companyName: string;
  category: CorporateAlertCategory;
  headline: string;
  earningsMetrics: CorporateEarningsMetrics | null;
  actionMetrics: CorporateActionMetrics | null;
}): {
  impact: CorporateAlertImpact;
  beginnerSummary: string;
  proSummary: string;
  highlights: string[];
} {
  const { companyName, category, headline, earningsMetrics, actionMetrics } = params;

  if (category === 'EARNINGS') {
    const revYoY = earningsMetrics?.revenueYoYPct ?? null;
    const patYoY = earningsMetrics?.patYoYPct ?? null;
    const impact: CorporateAlertImpact =
      (patYoY !== null && patYoY >= 8) || (revYoY !== null && revYoY >= 10)
        ? 'POSITIVE'
        : patYoY !== null && patYoY <= -8
        ? 'NEGATIVE'
        : 'NEUTRAL';

    const highlights: string[] = [];
    if (earningsMetrics?.revenueCr !== null && earningsMetrics?.revenueCr !== undefined) {
      highlights.push(
        `Quarterly revenue stood at ₹${earningsMetrics.revenueCr.toLocaleString('en-IN', {
          maximumFractionDigits: 1,
        })} Cr${
          revYoY !== null ? ` (${revYoY >= 0 ? '+' : ''}${revYoY.toFixed(1)}% YoY)` : ''
        }.`
      );
    }
    if (earningsMetrics?.ebitdaMarginPct !== null && earningsMetrics?.ebitdaMarginPct !== undefined) {
      highlights.push(
        `Operating EBITDA margin printed at ${earningsMetrics.ebitdaMarginPct.toFixed(1)}%${
          earningsMetrics.ebitdaCr !== null
            ? ` (₹${earningsMetrics.ebitdaCr.toLocaleString('en-IN', { maximumFractionDigits: 1 })} Cr)`
            : ''
        }.`
      );
    }
    if (earningsMetrics?.patCr !== null && earningsMetrics?.patCr !== undefined) {
      highlights.push(
        `Net profit (PAT) came in at ₹${earningsMetrics.patCr.toLocaleString('en-IN', {
          maximumFractionDigits: 1,
        })} Cr${
          patYoY !== null ? ` (${patYoY >= 0 ? '+' : ''}${patYoY.toFixed(1)}% YoY)` : ''
        }.`
      );
    }
    if (highlights.length === 0) {
      highlights.push(`Official exchange earnings filing published: ${headline.slice(0, 140)}`);
      highlights.push(
        'Click AI Brief to extract Revenue, EBITDA, and PAT commentary from this filing.'
      );
    }

    const beginnerSummary =
      impact === 'POSITIVE'
        ? `${companyName} reported healthy quarterly profit and revenue momentum. Stronger earnings generally support long-term investor confidence.`
        : impact === 'NEGATIVE'
        ? `${companyName} saw softer quarterly profit compared to last year. Check margins and management guidance before reacting.`
        : `${companyName} released its official financial results filing. Review revenue growth, operating margins, and net profit trends before making changes.`;

    const proSummary =
      earningsMetrics && (earningsMetrics.revenueCr !== null || earningsMetrics.patCr !== null)
        ? `${earningsMetrics.periodLabel} scorecard: Revenue ${
            earningsMetrics.revenueCr !== null
              ? `₹${earningsMetrics.revenueCr.toLocaleString('en-IN')} Cr`
              : 'N/A'
          }, EBITDA margin ${
            earningsMetrics.ebitdaMarginPct !== null
              ? `${earningsMetrics.ebitdaMarginPct.toFixed(1)}%`
              : 'N/A'
          }, PAT ${
            earningsMetrics.patCr !== null
              ? `₹${earningsMetrics.patCr.toLocaleString('en-IN')} Cr`
              : 'N/A'
          }.`
        : `${companyName} filed financial results with the exchange. Run AI Brief for structured YoY/QoQ margin and PAT extraction.`;

    return { impact, beginnerSummary, proSummary, highlights };
  }

  if (category === 'DIVIDEND') {
    const amt = actionMetrics?.amountOrRatio || 'Dividend declared';
    const exTxt = actionMetrics?.exDate ? ` Ex-Date: ${actionMetrics.exDate}.` : '';
    return {
      impact: 'POSITIVE',
      beginnerSummary: `${companyName} is sharing cash profits with shareholders (${amt}). You must own the shares before the Ex-Date to receive this payout directly in your bank account.${exTxt}`,
      proSummary: `Cash distribution event (${amt})${
        actionMetrics?.yieldPct ? ` · Implied payout yield ${actionMetrics.yieldPct.toFixed(2)}%` : ''
      }.${exTxt}`,
      highlights: [
        `Payout: ${amt}${
          actionMetrics?.yieldPct ? ` (~${actionMetrics.yieldPct.toFixed(2)}% yield)` : ''
        }`,
        actionMetrics?.exDate
          ? `Ex-Dividend Date: ${actionMetrics.exDate}${
              actionMetrics.daysUntilExDate !== null && actionMetrics.daysUntilExDate >= 0
                ? ` (${actionMetrics.daysUntilExDate}d remaining)`
                : ''
            }`
          : 'Check exchange filing for finalized Ex-Date and Record Date.',
      ],
    };
  }

  if (category === 'SPLIT') {
    const ratio = actionMetrics?.amountOrRatio || 'Share sub-division';
    return {
      impact: 'POSITIVE',
      beginnerSummary: `${companyName} announced a stock split (${ratio}). Your share count increases while the share price adjusts proportionally—your total investment value stays the same, and liquidity often improves.`,
      proSummary: `Equity sub-division (${ratio})${
        actionMetrics?.exDate ? ` effective Ex-Date ${actionMetrics.exDate}` : ''
      }. Adjusts lot affordability and retail liquidity without altering market cap.`,
      highlights: [
        `Split Ratio: ${ratio}`,
        actionMetrics?.exDate
          ? `Ex-Split Date: ${actionMetrics.exDate}`
          : 'Watch exchange notice for finalized Record Date.',
      ],
    };
  }

  if (category === 'BONUS') {
    const ratio = actionMetrics?.amountOrRatio || 'Bonus issue';
    return {
      impact: 'POSITIVE',
      beginnerSummary: `${companyName} announced free bonus shares (${ratio}) for eligible shareholders held before the Ex-Date. Total portfolio value adjusts proportionally on the Ex-Date.`,
      proSummary: `Capitalization of reserves via bonus issue (${ratio})${
        actionMetrics?.exDate ? ` · Ex-Date ${actionMetrics.exDate}` : ''
      }. Signals management confidence in reserve strength.`,
      highlights: [
        `Bonus Ratio: ${ratio}`,
        actionMetrics?.exDate
          ? `Ex-Bonus Date: ${actionMetrics.exDate}`
          : 'Review exchange filing for Record Date eligibility.',
      ],
    };
  }

  // BUYBACK
  return {
    impact: 'POSITIVE',
    beginnerSummary: `${companyName} announced a share buyback, meaning the company is repurchasing its own shares from investors—often a signal that management believes the stock is attractively valued.`,
    proSummary: `Capital return via share repurchase (${
      actionMetrics?.amountOrRatio || 'details in filing'
    }). Reduces float and is typically EPS-accretive.`,
    highlights: [
      `Buyback Terms: ${actionMetrics?.amountOrRatio || headline.slice(0, 100)}`,
      actionMetrics?.recordDate
        ? `Record Date: ${actionMetrics.recordDate}`
        : 'Open original filing for tender price, acceptance ratio, and record date.',
    ],
  };
}
