import { ThinkingLevel, Type, type GoogleGenAI } from '@google/genai';
import { createGeminiClient, hasGeminiApiKey } from './lib/gemini.ts';
import { INDIAN_STOCK_UNIVERSE, type CatalogStock } from './indianMarketCatalog.ts';
import { getYahooCrumbSession } from './fundamentalsService.ts';
import type {
  CorporateActionMetrics,
  CorporateAlertCategory,
  CorporateAlertImpact,
  CorporateAlertItem,
  CorporateAlertsFeedResponse,
  CorporateEarningsMetrics,
} from '../src/types/market.ts';

const ALLOWED_FILING_HOSTS = new Set([
  'bseindia.com',
  'www.bseindia.com',
  'nseindia.com',
  'www.nseindia.com',
  'finance.yahoo.com',
]);

const DEFAULT_FLAGSHIP_SYMBOLS = [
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

interface CachedFeedEntry {
  data: CorporateAlertItem[];
  ts: number;
}

const bseFeedCache: { data: CorporateAlertItem[]; ts: number } = { data: [], ts: 0 };
const symbolActionsCache = new Map<string, CachedFeedEntry>();
const aiSummaryCache = new Map<string, CorporateAlertItem>();

const BSE_TTL_MS = 3 * 60 * 1000; // 3 minutes
const SYMBOL_EVENTS_TTL_MS = 15 * 60 * 1000; // 15 minutes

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

function normalizeSymbolKey(raw: string): string {
  const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9^._&-]/g, '');
  if (!clean) return '';
  if (clean.endsWith('.NS') || clean.endsWith('.BO') || clean.startsWith('^')) return clean;
  return `${clean}.NS`;
}

function tickerFromSymbol(symbol: string): string {
  return symbol.replace(/\.(NS|BO)$/i, '').toUpperCase();
}

function findCatalogMatch(rawNameOrTicker: string): CatalogStock | null {
  const clean = rawNameOrTicker.trim().toUpperCase();
  if (!clean) return null;
  const direct = catalogBySymbol.get(clean) || catalogByTicker.get(clean.replace(/\.(NS|BO)$/i, ''));
  if (direct) return direct;

  const compact = clean.replace(/[^A-Z0-9]/g, '');
  if (catalogByTicker.has(compact)) return catalogByTicker.get(compact) ?? null;

  for (const stock of INDIAN_STOCK_UNIVERSE) {
    const stockNameNorm = stock.name.toUpperCase().replace(/\b(LTD|LIMITED|INDIA)\b/g, '').trim();
    if (stockNameNorm.length >= 4 && clean.includes(stockNameNorm)) {
      return stock;
    }
  }
  return null;
}

function classifyAnnouncement(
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

function formatYyyymmdd(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}${mm}${dd}`;
}

function parseRsAmountFromText(text: string): string | null {
  const m = text.match(/(?:rs\.?|inr|₹)\s*([0-9]+(?:\.[0-9]{1,2})?)/i);
  if (!m) return null;
  return `₹${m[1]} / share`;
}

function parseRatioFromText(text: string): string | null {
  const m = text.match(/\b(\d+\s*:\s*\d+)\b/);
  return m ? m[1].replace(/\s+/g, '') : null;
}

function extractSimpleNumber(text: string, regex: RegExp): number | null {
  const match = text.match(regex);
  if (!match || !match[1]) return null;
  const val = Number(match[1].replace(/,/g, ''));
  return Number.isFinite(val) ? val : null;
}

function buildDeterministicAlertCopy(params: {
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
      highlights.push('Click AI Brief to extract Revenue, EBITDA, and PAT commentary from this filing.');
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
            earningsMetrics.revenueCr !== null ? `₹${earningsMetrics.revenueCr.toLocaleString('en-IN')} Cr` : 'N/A'
          }, EBITDA margin ${
            earningsMetrics.ebitdaMarginPct !== null ? `${earningsMetrics.ebitdaMarginPct.toFixed(1)}%` : 'N/A'
          }, PAT ${
            earningsMetrics.patCr !== null ? `₹${earningsMetrics.patCr.toLocaleString('en-IN')} Cr` : 'N/A'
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
        `Payout: ${amt}${actionMetrics?.yieldPct ? ` (~${actionMetrics.yieldPct.toFixed(2)}% yield)` : ''}`,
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
    proSummary: `Capital return via share repurchase (${actionMetrics?.amountOrRatio || 'details in filing'}). Reduces float and is typically EPS-accretive.`,
    highlights: [
      `Buyback Terms: ${actionMetrics?.amountOrRatio || headline.slice(0, 100)}`,
      actionMetrics?.recordDate
        ? `Record Date: ${actionMetrics.recordDate}`
        : 'Open original filing for tender price, acceptance ratio, and record date.',
    ],
  };
}

async function fetchBseCorporateAnnouncements(): Promise<CorporateAlertItem[]> {
  if (bseFeedCache.data.length > 0 && Date.now() - bseFeedCache.ts < BSE_TTL_MS) {
    return bseFeedCache.data;
  }

  const today = new Date();
  const prev = new Date(today.getTime() - 14 * 24 * 60 * 60 * 1000);
  const url = new URL('https://api.bseindia.com/BseIndiaAPI/api/AnnSubCategoryGetData/w');
  url.searchParams.set('pageno', '1');
  url.searchParams.set('strCat', '-1');
  url.searchParams.set('strPrevDate', formatYyyymmdd(prev));
  url.searchParams.set('strToDate', formatYyyymmdd(today));
  url.searchParams.set('strScrip', '');
  url.searchParams.set('strSearch', 'P');
  url.searchParams.set('strType', 'C');
  url.searchParams.set('subcategory', '-1');

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    const res = await fetch(url.toString(), {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Referer: 'https://www.bseindia.com/',
        Origin: 'https://www.bseindia.com',
        Accept: 'application/json, text/plain, */*',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) return bseFeedCache.data;
    const json = (await res.json()) as {
      Table?: Array<{
        NEWSID?: string;
        SCRIP_CD?: number | string;
        SLONGNAME?: string;
        NEWSSUB?: string;
        HEADLINE?: string;
        MORE?: string;
        CATEGORYNAME?: string;
        SUBCATNAME?: string;
        NEWS_DT?: string;
        ATTACHMENTNAME?: string;
      }>;
    };

    const rows = Array.isArray(json.Table) ? json.Table : [];
    const alerts: CorporateAlertItem[] = [];

    for (const row of rows.slice(0, 120)) {
      const subject = String(row.NEWSSUB || row.HEADLINE || '').trim();
      const subcat = String(row.SUBCATNAME || '').trim();
      const catName = String(row.CATEGORYNAME || '').trim();
      const companyRaw = String(row.SLONGNAME || '').trim();
      if (!subject || !companyRaw) continue;

      const category = classifyAnnouncement(subject, subcat, catName);
      if (!category) continue;

      const catalog = findCatalogMatch(companyRaw) || findCatalogMatch(subject);
      const fallbackTicker =
        catalog?.ticker ||
        companyRaw
          .toUpperCase()
          .replace(/[^A-Z0-9\s]/g, '')
          .split(/\s+/)
          .filter((w) => w && !['LTD', 'LIMITED', 'INDIA', 'THE'].includes(w))
          .slice(0, 2)
          .join('')
          .slice(0, 14) ||
        `BSE${row.SCRIP_CD || ''}`;
      const symbol = catalog?.symbol || `${fallbackTicker}.BO`;

      const attachment = String(row.ATTACHMENTNAME || '').trim();
      const filingUrl =
        attachment && /^[a-zA-Z0-9._-]+\.pdf$/i.test(attachment)
          ? sanitizeFilingUrl(`https://www.bseindia.com/xml-data/corpfiling/AttachLive/${attachment}`)
          : null;

      const publishedDate = row.NEWS_DT ? new Date(row.NEWS_DT) : new Date();
      const publishedIso = Number.isFinite(publishedDate.getTime())
        ? publishedDate.toISOString()
        : new Date().toISOString();

      const fullText = `${subject} ${row.MORE || ''}`;
      let actionMetrics: CorporateActionMetrics | null = null;
      if (category !== 'EARNINGS') {
        const amt = parseRsAmountFromText(fullText);
        const ratio = parseRatioFromText(fullText);
        actionMetrics = {
          actionLabel:
            category === 'DIVIDEND'
              ? 'Dividend Announcement'
              : category === 'SPLIT'
              ? 'Stock Split'
              : category === 'BONUS'
              ? 'Bonus Issue'
              : 'Share Buyback',
          amountOrRatio:
            category === 'DIVIDEND'
              ? amt || 'See exchange filing'
              : category === 'BUYBACK'
              ? amt || 'Buyback update'
              : ratio || 'See exchange filing',
          yieldPct: null,
          exDate: null,
          recordDate: null,
          daysUntilExDate: null,
        };
      }

      const id = `bse_${String(row.NEWSID || `${symbol}_${publishedIso}`).replace(/[^a-zA-Z0-9_-]/g, '')}`;
      const cachedAi = aiSummaryCache.get(id);
      if (cachedAi) {
        alerts.push(cachedAi);
        continue;
      }

      const copy = buildDeterministicAlertCopy({
        ticker: fallbackTicker,
        companyName: catalog?.name || companyRaw,
        category,
        headline: subject.slice(0, 180),
        earningsMetrics: null,
        actionMetrics,
      });

      alerts.push({
        id,
        symbol,
        ticker: fallbackTicker,
        companyName: catalog?.name || companyRaw,
        sector: catalog?.sector || 'Indian Equities',
        category,
        source: 'BSE_FILING',
        impact: copy.impact,
        publishedAt: publishedIso,
        headline: subject.slice(0, 180),
        beginnerSummary: copy.beginnerSummary,
        proSummary: copy.proSummary,
        highlights: copy.highlights,
        earningsMetrics: null,
        actionMetrics,
        filingUrl,
        aiSummarized: false,
        trackedReason: 'MARKET',
      });
    }

    if (alerts.length > 0) {
      bseFeedCache.data = alerts;
      bseFeedCache.ts = Date.now();
    }
    return alerts;
  } catch {
    return bseFeedCache.data;
  }
}

async function fetchYahooSymbolCorporateEvents(rawSymbol: string): Promise<CorporateAlertItem[]> {
  const symbol = normalizeSymbolKey(rawSymbol);
  if (!symbol || symbol.startsWith('^')) return [];

  const cached = symbolActionsCache.get(symbol);
  if (cached && Date.now() - cached.ts < SYMBOL_EVENTS_TTL_MS) {
    return cached.data;
  }

  const catalog = findCatalogMatch(symbol);
  const ticker = catalog?.ticker || tickerFromSymbol(symbol);
  const companyName = catalog?.name || ticker;
  const sector = catalog?.sector || 'Indian Equities';
  const items: CorporateAlertItem[] = [];

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const chartUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      symbol
    )}?range=1y&interval=1d&events=div%2Csplits`;
    const res = await fetch(chartUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; Stoxify/1.0)',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.ok) {
      const payload = (await res.json()) as {
        chart?: {
          result?: Array<{
            meta?: {
              regularMarketPrice?: number;
              shortName?: string;
              longName?: string;
            };
            events?: {
              dividends?: Record<string, { amount?: number; date?: number }>;
              splits?: Record<
                string,
                { numerator?: number; denominator?: number; splitRatio?: string; date?: number }
              >;
            };
          }>;
        };
      };

      const result = payload.chart?.result?.[0];
      const livePrice = Number(result?.meta?.regularMarketPrice || 0);
      const resolvedName = catalog?.name || result?.meta?.longName || result?.meta?.shortName || companyName;
      const nowMs = Date.now();
      const financeUrl = sanitizeFilingUrl(`https://finance.yahoo.com/quote/${encodeURIComponent(symbol)}`);

      // Dividends (most recent 2)
      const divObj = result?.events?.dividends;
      if (divObj && typeof divObj === 'object') {
        const divList = Object.values(divObj)
          .filter((d) => typeof d.amount === 'number' && d.amount > 0 && typeof d.date === 'number')
          .sort((a, b) => (b.date || 0) - (a.date || 0))
          .slice(0, 2);

        for (const div of divList) {
          const exDateObj = new Date((div.date || 0) * 1000);
          const exDateIso = exDateObj.toISOString().slice(0, 10);
          const daysUntil = Math.round((exDateObj.getTime() - nowMs) / (24 * 60 * 60 * 1000));
          const yieldPct =
            livePrice > 0 ? Number((((div.amount || 0) / livePrice) * 100).toFixed(2)) : null;

          const actionMetrics: CorporateActionMetrics = {
            actionLabel: daysUntil >= 0 ? 'Upcoming Dividend' : 'Declared Dividend',
            amountOrRatio: `₹${(div.amount || 0).toFixed(2)} / share`,
            yieldPct,
            exDate: exDateIso,
            recordDate: exDateIso,
            daysUntilExDate: daysUntil,
          };

          const id = `div_${ticker}_${exDateIso.replace(/-/g, '')}`;
          const cachedAi = aiSummaryCache.get(id);
          if (cachedAi) {
            items.push(cachedAi);
            continue;
          }

          const headline = `${resolvedName} Dividend of ₹${(div.amount || 0).toFixed(2)} per share (Ex-Date ${exDateIso})`;
          const copy = buildDeterministicAlertCopy({
            ticker,
            companyName: resolvedName,
            category: 'DIVIDEND',
            headline,
            earningsMetrics: null,
            actionMetrics,
          });

          items.push({
            id,
            symbol,
            ticker,
            companyName: resolvedName,
            sector,
            category: 'DIVIDEND',
            source: 'EXCHANGE_DATA',
            impact: copy.impact,
            publishedAt: exDateObj.toISOString(),
            headline,
            beginnerSummary: copy.beginnerSummary,
            proSummary: copy.proSummary,
            highlights: copy.highlights,
            earningsMetrics: null,
            actionMetrics,
            filingUrl: financeUrl,
            aiSummarized: false,
            trackedReason: 'MARKET',
          });
        }
      }

      // Splits / Bonus events (within last 12 months)
      const splitObj = result?.events?.splits;
      if (splitObj && typeof splitObj === 'object') {
        const splitList = Object.values(splitObj)
          .filter((s) => typeof s.date === 'number')
          .sort((a, b) => (b.date || 0) - (a.date || 0))
          .slice(0, 1);

        for (const sp of splitList) {
          const exDateObj = new Date((sp.date || 0) * 1000);
          const exDateIso = exDateObj.toISOString().slice(0, 10);
          const daysUntil = Math.round((exDateObj.getTime() - nowMs) / (24 * 60 * 60 * 1000));
          const ratioStr =
            sp.splitRatio ||
            (sp.numerator && sp.denominator ? `${sp.numerator}:${sp.denominator}` : 'Share Split');
          const isBonusLike = Boolean(sp.numerator === 2 && sp.denominator === 1);
          const category: CorporateAlertCategory = isBonusLike ? 'BONUS' : 'SPLIT';

          const actionMetrics: CorporateActionMetrics = {
            actionLabel: category === 'BONUS' ? 'Bonus / 2:1 Share Adjustment' : 'Stock Split',
            amountOrRatio: ratioStr,
            yieldPct: null,
            exDate: exDateIso,
            recordDate: exDateIso,
            daysUntilExDate: daysUntil,
          };

          const id = `spl_${ticker}_${exDateIso.replace(/-/g, '')}`;
          const cachedAi = aiSummaryCache.get(id);
          if (cachedAi) {
            items.push(cachedAi);
            continue;
          }

          const headline = `${resolvedName} ${category === 'BONUS' ? 'Bonus / Split' : 'Stock Split'} (${ratioStr}) · Ex-Date ${exDateIso}`;
          const copy = buildDeterministicAlertCopy({
            ticker,
            companyName: resolvedName,
            category,
            headline,
            earningsMetrics: null,
            actionMetrics,
          });

          items.push({
            id,
            symbol,
            ticker,
            companyName: resolvedName,
            sector,
            category,
            source: 'EXCHANGE_DATA',
            impact: copy.impact,
            publishedAt: exDateObj.toISOString(),
            headline,
            beginnerSummary: copy.beginnerSummary,
            proSummary: copy.proSummary,
            highlights: copy.highlights,
            earningsMetrics: null,
            actionMetrics,
            filingUrl: financeUrl,
            aiSummarized: false,
            trackedReason: 'MARKET',
          });
        }
      }
    }
  } catch {
    // Non-fatal; continue to earnings summary check
  }

  // Try Yahoo quoteSummary with authenticated crumb/cookie for live quarterly financials (Revenue, EBITDA, PAT, YoY growth)
  try {
    const session = await getYahooCrumbSession(false);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    const crumbSuffix = session ? `&crumb=${encodeURIComponent(session.crumb)}` : '';
    const qsUrl = `https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(
      symbol
    )}?modules=financialData,defaultKeyStatistics,incomeStatementHistoryQuarterly,calendarEvents${crumbSuffix}`;
    const res = await fetch(qsUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'application/json',
        ...(session ? { Cookie: session.cookie } : {}),
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.ok) {
      const qs = (await res.json()) as {
        quoteSummary?: {
          result?: Array<{
            financialData?: {
              totalRevenue?: { raw?: number };
              ebitda?: { raw?: number };
              ebitdaMargins?: { raw?: number };
              operatingMargins?: { raw?: number };
              profitMargins?: { raw?: number };
              revenueGrowth?: { raw?: number };
              earningsGrowth?: { raw?: number };
            };
            defaultKeyStatistics?: {
              trailingEps?: { raw?: number };
              netIncomeToCommon?: { raw?: number };
            };
            incomeStatementHistoryQuarterly?: {
              incomeStatementHistory?: Array<{
                endDate?: { fmt?: string; raw?: number };
                totalRevenue?: { raw?: number };
                ebit?: { raw?: number };
                netIncome?: { raw?: number };
              }>;
            };
          }>;
        };
      };

      const r = qs.quoteSummary?.result?.[0];
      const qList = r?.incomeStatementHistoryQuarterly?.incomeStatementHistory || [];
      const latestQ = qList[0];
      const fd = r?.financialData;
      const ks = r?.defaultKeyStatistics;

      const revenueRaw = latestQ?.totalRevenue?.raw ?? (fd?.totalRevenue?.raw ? fd.totalRevenue.raw / 4 : null);
      const patRaw =
        latestQ?.netIncome?.raw ??
        (ks?.netIncomeToCommon?.raw
          ? ks.netIncomeToCommon.raw / 4
          : revenueRaw && typeof fd?.profitMargins?.raw === 'number'
          ? revenueRaw * fd.profitMargins.raw
          : null);
      const ebitdaRaw =
        fd?.ebitda?.raw
          ? fd.ebitda.raw / 4
          : latestQ?.ebit?.raw ??
            (revenueRaw && typeof fd?.operatingMargins?.raw === 'number'
              ? revenueRaw * fd.operatingMargins.raw
              : null);
      const marginRaw = fd?.ebitdaMargins?.raw ?? fd?.operatingMargins?.raw ?? null;

      if (revenueRaw || patRaw) {
        const toCr = (v: number | null) =>
          typeof v === 'number' && Number.isFinite(v) ? Number((v / 1e7).toFixed(1)) : null;
        const periodDate = latestQ?.endDate?.fmt || new Date().toISOString().slice(0, 10);
        const earningsMetrics: CorporateEarningsMetrics = {
          periodLabel: latestQ?.endDate?.fmt ? `Quarter Ended ${periodDate}` : 'Latest Quarter (TTM/4)',
          revenueCr: toCr(revenueRaw),
          revenueYoYPct:
            typeof fd?.revenueGrowth?.raw === 'number'
              ? Number((fd.revenueGrowth.raw * 100).toFixed(1))
              : null,
          ebitdaCr: toCr(ebitdaRaw),
          ebitdaMarginPct:
            typeof marginRaw === 'number' ? Number((marginRaw * 100).toFixed(1)) : null,
          patCr: toCr(patRaw),
          patYoYPct:
            typeof fd?.earningsGrowth?.raw === 'number'
              ? Number((fd.earningsGrowth.raw * 100).toFixed(1))
              : null,
          eps: typeof ks?.trailingEps?.raw === 'number' ? Number(ks.trailingEps.raw.toFixed(2)) : null,
        };

        const id = `earn_${ticker}_${periodDate.replace(/-/g, '')}`;
        const cachedAi = aiSummaryCache.get(id);
        if (cachedAi) {
          items.push(cachedAi);
        } else {
          const headline = `${companyName} Quarterly Results (${earningsMetrics.periodLabel})`;
          const copy = buildDeterministicAlertCopy({
            ticker,
            companyName,
            category: 'EARNINGS',
            headline,
            earningsMetrics,
            actionMetrics: null,
          });
          items.push({
            id,
            symbol,
            ticker,
            companyName,
            sector,
            category: 'EARNINGS',
            source: 'EXCHANGE_DATA',
            impact: copy.impact,
            publishedAt: new Date(periodDate).toISOString(),
            headline,
            beginnerSummary: copy.beginnerSummary,
            proSummary: copy.proSummary,
            highlights: copy.highlights,
            earningsMetrics,
            actionMetrics: null,
            filingUrl: sanitizeFilingUrl(
              `https://finance.yahoo.com/quote/${encodeURIComponent(symbol)}/financials`
            ),
            aiSummarized: false,
            trackedReason: 'MARKET',
          });
        }
      }
    }
  } catch {
    // Non-fatal fallback
  }

  symbolActionsCache.set(symbol, { data: items, ts: Date.now() });
  return items;
}

async function runWithConcurrency<T, R>(
  list: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  let idx = 0;
  const runners = Array.from({ length: Math.min(limit, list.length) }, async () => {
    while (idx < list.length) {
      const current = list[idx++];
      results.push(await worker(current));
    }
  });
  await Promise.all(runners);
  return results;
}

export async function getCorporateAlertsFeed(params: {
  portfolioSymbols: string[];
  watchlistSymbols: string[];
  customSymbols: string[];
  mutedSymbols: string[];
  categories?: CorporateAlertCategory[];
  forceRefresh?: boolean;
}): Promise<CorporateAlertsFeedResponse> {
  if (params.forceRefresh) {
    bseFeedCache.ts = 0;
    symbolActionsCache.clear();
  }

  const mutedSet = new Set(params.mutedSymbols.map(normalizeSymbolKey).filter(Boolean));
  const portfolioSet = new Set(
    params.portfolioSymbols.map(normalizeSymbolKey).filter((s) => s && !mutedSet.has(s))
  );
  const watchlistSet = new Set(
    params.watchlistSymbols.map(normalizeSymbolKey).filter((s) => s && !mutedSet.has(s))
  );
  const customSet = new Set(
    params.customSymbols.map(normalizeSymbolKey).filter((s) => s && !mutedSet.has(s))
  );

  const trackedSymbols = Array.from(new Set([...portfolioSet, ...watchlistSet, ...customSet]));
  const querySymbols = (trackedSymbols.length > 0 ? trackedSymbols : DEFAULT_FLAGSHIP_SYMBOLS).slice(
    0,
    18
  );

  const [bseAlerts, symbolEventBatches] = await Promise.all([
    fetchBseCorporateAnnouncements(),
    runWithConcurrency(querySymbols, 4, fetchYahooSymbolCorporateEvents),
  ]);

  const sourcesUsed: string[] = [];
  if (bseAlerts.length > 0) sourcesUsed.push('BSE Corporate Filings');
  if (symbolEventBatches.some((b) => b.length > 0)) {
    sourcesUsed.push('Exchange Dividends, Splits & Earnings');
  }

  const allRaw = [...bseAlerts, ...symbolEventBatches.flat()];
  const deduped = new Map<string, CorporateAlertItem>();

  const enabledCats =
    params.categories && params.categories.length > 0 ? new Set(params.categories) : null;

  for (const item of allRaw) {
    if (mutedSet.has(item.symbol)) continue;
    if (enabledCats && !enabledCats.has(item.category)) continue;

    const trackedReason: CorporateAlertItem['trackedReason'] = portfolioSet.has(item.symbol)
      ? 'HOLDING'
      : watchlistSet.has(item.symbol)
      ? 'WATCHLIST'
      : customSet.has(item.symbol)
      ? 'CUSTOM'
      : 'MARKET';

    const enriched: CorporateAlertItem = {
      ...item,
      trackedReason,
    };

    const existing = deduped.get(enriched.id);
    if (!existing || (enriched.aiSummarized && !existing.aiSummarized)) {
      deduped.set(enriched.id, enriched);
    }
  }

  const sorted = Array.from(deduped.values())
    .sort((a, b) => {
      const aTracked = a.trackedReason !== 'MARKET' ? 1 : 0;
      const bTracked = b.trackedReason !== 'MARKET' ? 1 : 0;
      if (aTracked !== bTracked) return bTracked - aTracked;
      return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
    })
    .slice(0, 80);

  const counts = {
    total: sorted.length,
    earnings: sorted.filter((a) => a.category === 'EARNINGS').length,
    actions: sorted.filter((a) => a.category !== 'EARNINGS').length,
    trackedMatches: sorted.filter((a) => a.trackedReason !== 'MARKET').length,
  };

  return {
    alerts: sorted,
    trackedSymbols,
    counts,
    sourcesUsed: sourcesUsed.length > 0 ? sourcesUsed : ['Exchange Feed'],
    fetchedAt: new Date().toISOString(),
  };
}

function getGeminiClient(): GoogleGenAI | null {
  if (!hasGeminiApiKey()) return null;
  return createGeminiClient();
}

const ALERT_AI_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    impact: { type: Type.STRING, enum: ['POSITIVE', 'NEUTRAL', 'NEGATIVE'] },
    headline: { type: Type.STRING },
    beginnerSummary: { type: Type.STRING },
    proSummary: { type: Type.STRING },
    highlights: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    category: {
      type: Type.STRING,
      enum: ['EARNINGS', 'DIVIDEND', 'SPLIT', 'BONUS', 'BUYBACK'],
    },
    ticker: { type: Type.STRING },
    companyName: { type: Type.STRING },
    periodLabel: { type: Type.STRING },
    revenueCr: { type: Type.NUMBER },
    revenueYoYPct: { type: Type.NUMBER },
    ebitdaCr: { type: Type.NUMBER },
    ebitdaMarginPct: { type: Type.NUMBER },
    patCr: { type: Type.NUMBER },
    patYoYPct: { type: Type.NUMBER },
    eps: { type: Type.NUMBER },
    actionLabel: { type: Type.STRING },
    amountOrRatio: { type: Type.STRING },
    exDate: { type: Type.STRING },
    recordDate: { type: Type.STRING },
  },
  required: ['impact', 'headline', 'beginnerSummary', 'proSummary', 'highlights'],
};

interface GeminiAlertOutput {
  impact?: CorporateAlertImpact;
  headline?: string;
  beginnerSummary?: string;
  proSummary?: string;
  highlights?: string[];
  category?: CorporateAlertCategory;
  ticker?: string;
  companyName?: string;
  periodLabel?: string;
  revenueCr?: number;
  revenueYoYPct?: number;
  ebitdaCr?: number;
  ebitdaMarginPct?: number;
  patCr?: number;
  patYoYPct?: number;
  eps?: number;
  actionLabel?: string;
  amountOrRatio?: string;
  exDate?: string;
  recordDate?: string;
}

async function runGeminiCascade(
  contents: string | { parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> },
  systemInstruction: string
): Promise<GeminiAlertOutput | null> {
  const ai = getGeminiClient();
  if (!ai) return null;

  const attempts: Array<{ model: string; level: ThinkingLevel }> = [
    { model: 'gemini-4-hydrogen', level: ThinkingLevel.LOW },
    { model: 'gemini-3.5-flash-lite', level: ThinkingLevel.MINIMAL },
  ];

  for (const attempt of attempts) {
    try {
      const response = await ai.models.generateContent({
        model: attempt.model,
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: attempt.level },
          responseMimeType: 'application/json',
          responseSchema: ALERT_AI_SCHEMA,
        },
      });
      const text = (response.text || '').trim();
      if (!text) continue;
      return JSON.parse(text) as GeminiAlertOutput;
    } catch (err) {
      console.warn(`Corporate Alerts Gemini (${attempt.model}) fallback:`, err instanceof Error ? err.message : err);
    }
  }
  return null;
}

export async function summarizeCorporateAlertWithAi(
  alert: CorporateAlertItem
): Promise<{ alert: CorporateAlertItem; aiPowered: boolean; notice?: string }> {
  const cached = aiSummaryCache.get(alert.id);
  if (cached && cached.aiSummarized) {
    return { alert: cached, aiPowered: true };
  }

  const prompt = [
    `Analyze this Indian stock exchange corporate disclosure for ${alert.companyName} (${alert.ticker}).`,
    `Category: ${alert.category}`,
    `Headline: ${alert.headline}`,
    alert.earningsMetrics ? `Known Earnings Metrics: ${JSON.stringify(alert.earningsMetrics)}` : '',
    alert.actionMetrics ? `Known Corporate Action Metrics: ${JSON.stringify(alert.actionMetrics)}` : '',
    `Existing Highlights: ${alert.highlights.join(' | ')}`,
    'Produce a crisp Tijori Alerts-style brief with:',
    '1. beginnerSummary: 1-2 short plain-English sentences explaining what this means for a retail shareholder.',
    '2. proSummary: 1-2 tight institutional sentences focusing on margins, YoY trajectory, yield, or capital allocation.',
    '3. highlights: 3 concise scannable bullet points (no emojis, include exact numbers when known).',
    '4. impact: POSITIVE, NEUTRAL, or NEGATIVE based strictly on financial facts.',
  ]
    .filter(Boolean)
    .join('\n');

  const parsed = await runGeminiCascade(
    prompt,
    'You are an institutional Indian equity filing analyst creating ultra-concise Tijori Alerts style corporate briefs. Never invent numbers that are not provided.'
  );

  if (!parsed) {
    return {
      alert,
      aiPowered: false,
      notice:
        'Using factual exchange metrics (Gemini AI quota unavailable or key not configured).',
    };
  }

  const updated: CorporateAlertItem = {
    ...alert,
    impact: parsed.impact && ['POSITIVE', 'NEUTRAL', 'NEGATIVE'].includes(parsed.impact)
      ? parsed.impact
      : alert.impact,
    headline: parsed.headline?.trim() ? parsed.headline.trim().slice(0, 180) : alert.headline,
    beginnerSummary: parsed.beginnerSummary?.trim() || alert.beginnerSummary,
    proSummary: parsed.proSummary?.trim() || alert.proSummary,
    highlights:
      Array.isArray(parsed.highlights) && parsed.highlights.length > 0
        ? parsed.highlights.map((h) => String(h).trim()).filter(Boolean).slice(0, 4)
        : alert.highlights,
    aiSummarized: true,
  };

  aiSummaryCache.set(updated.id, updated);
  return { alert: updated, aiPowered: true };
}

export async function analyzeUploadedFilingPdf(params: {
  fileName: string;
  base64Data: string;
  mimeType: string;
  hintSymbol?: string;
}): Promise<{ alert: CorporateAlertItem; aiPowered: boolean; notice?: string }> {
  const cleanMime = params.mimeType === 'application/pdf' ? 'application/pdf' : 'text/plain';
  const cleanBase64 = (params.base64Data || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!cleanBase64 || cleanBase64.length > 16_000_000) {
    throw new Error('Filing PDF must be non-empty and under 12 MB.');
  }

  const hintCatalog = params.hintSymbol ? findCatalogMatch(params.hintSymbol) : null;

  const promptText = [
    `Extract a Tijori Alerts-style structured summary from this Indian stock exchange corporate filing (${params.fileName}).`,
    hintCatalog ? `User symbol hint: ${hintCatalog.ticker} (${hintCatalog.name})` : '',
    'Focus on:',
    '- If Quarterly/Annual Financial Results (EARNINGS): extract Revenue (in ₹ Cr), Revenue YoY %, EBITDA (₹ Cr), EBITDA Margin %, Net Profit / PAT (₹ Cr), PAT YoY %, EPS, and periodLabel (e.g. Q3 FY26).',
    '- If Dividend / Stock Split / Bonus / Buyback: extract actionLabel, amountOrRatio (e.g. "₹14 / share" or "1:5"), exDate (YYYY-MM-DD if stated), and recordDate (YYYY-MM-DD if stated).',
    '- Provide both beginnerSummary (plain English for new investors) and proSummary (institutional readout), plus 3-4 crisp bullet highlights.',
  ]
    .filter(Boolean)
    .join('\n');

  const parsed = await runGeminiCascade(
    {
      parts: [
        {
          inlineData: {
            mimeType: cleanMime,
            data: cleanBase64,
          },
        },
        { text: promptText },
      ],
    },
    'You are a precision Indian corporate filings parser (BSE/NSE). Extract exact financial numbers in ₹ Crore where reported. Never fabricate figures; omit optional numeric fields if absent.'
  );

  if (!parsed) {
    // Deterministic fallback for plain text / unavailable Gemini
    const fallbackText =
      cleanMime === 'text/plain' ? Buffer.from(cleanBase64, 'base64').toString('utf8') : params.fileName;
    const inferredCat = classifyAnnouncement(fallbackText, '', '') || 'EARNINGS';
    const ticker = hintCatalog?.ticker || tickerFromSymbol(params.hintSymbol || 'FILING');
    const symbol = hintCatalog?.symbol || `${ticker}.NS`;
    const companyName = hintCatalog?.name || ticker;
    const revCr = extractSimpleNumber(fallbackText, /revenue[^0-9]{0,20}([0-9,]+(?:\.[0-9]+)?)/i);
    const patCr = extractSimpleNumber(fallbackText, /(?:pat|net profit)[^0-9]{0,20}([0-9,]+(?:\.[0-9]+)?)/i);
    const earningsMetrics: CorporateEarningsMetrics | null =
      inferredCat === 'EARNINGS'
        ? {
            periodLabel: 'Uploaded Filing',
            revenueCr: revCr,
            revenueYoYPct: null,
            ebitdaCr: null,
            ebitdaMarginPct: null,
            patCr,
            patYoYPct: null,
            eps: null,
          }
        : null;
    const actionMetrics: CorporateActionMetrics | null =
      inferredCat !== 'EARNINGS'
        ? {
            actionLabel: inferredCat,
            amountOrRatio: parseRsAmountFromText(fallbackText) || parseRatioFromText(fallbackText) || 'See PDF',
            yieldPct: null,
            exDate: null,
            recordDate: null,
            daysUntilExDate: null,
          }
        : null;

    const copy = buildDeterministicAlertCopy({
      ticker,
      companyName,
      category: inferredCat,
      headline: `Uploaded Filing: ${params.fileName.slice(0, 120)}`,
      earningsMetrics,
      actionMetrics,
    });

    return {
      aiPowered: false,
      notice: 'Gemini PDF extraction quota reached or API key unavailable — showing filename/text fallback.',
      alert: {
        id: `pdf_${ticker}_${Date.now()}`,
        symbol,
        ticker,
        companyName,
        sector: hintCatalog?.sector || 'Indian Equities',
        category: inferredCat,
        source: 'UPLOADED_PDF',
        impact: copy.impact,
        publishedAt: new Date().toISOString(),
        headline: `Uploaded Filing: ${params.fileName.slice(0, 120)}`,
        beginnerSummary: copy.beginnerSummary,
        proSummary: copy.proSummary,
        highlights: copy.highlights,
        earningsMetrics,
        actionMetrics,
        filingUrl: null,
        aiSummarized: false,
        trackedReason: 'CUSTOM',
      },
    };
  }

  const matchedCatalog =
    findCatalogMatch(parsed.ticker || '') ||
    findCatalogMatch(parsed.companyName || '') ||
    hintCatalog;

  const ticker = (
    matchedCatalog?.ticker ||
    (parsed.ticker || '').toUpperCase().replace(/[^A-Z0-9&-]/g, '') ||
    tickerFromSymbol(params.hintSymbol || 'FILING')
  ).slice(0, 20);
  const symbol = matchedCatalog?.symbol || `${ticker}.NS`;
  const companyName = matchedCatalog?.name || parsed.companyName?.trim() || ticker;
  const category: CorporateAlertCategory =
    parsed.category &&
    (['EARNINGS', 'DIVIDEND', 'SPLIT', 'BONUS', 'BUYBACK'] as const).includes(parsed.category)
      ? parsed.category
      : 'EARNINGS';

  const hasEarningsNumbers =
    typeof parsed.revenueCr === 'number' ||
    typeof parsed.ebitdaCr === 'number' ||
    typeof parsed.patCr === 'number' ||
    category === 'EARNINGS';

  const earningsMetrics: CorporateEarningsMetrics | null = hasEarningsNumbers
    ? {
        periodLabel: parsed.periodLabel?.trim() || 'Latest Filing',
        revenueCr: typeof parsed.revenueCr === 'number' ? parsed.revenueCr : null,
        revenueYoYPct: typeof parsed.revenueYoYPct === 'number' ? parsed.revenueYoYPct : null,
        ebitdaCr: typeof parsed.ebitdaCr === 'number' ? parsed.ebitdaCr : null,
        ebitdaMarginPct: typeof parsed.ebitdaMarginPct === 'number' ? parsed.ebitdaMarginPct : null,
        patCr: typeof parsed.patCr === 'number' ? parsed.patCr : null,
        patYoYPct: typeof parsed.patYoYPct === 'number' ? parsed.patYoYPct : null,
        eps: typeof parsed.eps === 'number' ? parsed.eps : null,
      }
    : null;

  const cleanIsoDate = (raw?: string): string | null =>
    raw && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim()) ? raw.trim() : null;

  const exDate = cleanIsoDate(parsed.exDate);
  const recordDate = cleanIsoDate(parsed.recordDate);
  const daysUntilExDate = exDate
    ? Math.round((new Date(exDate).getTime() - Date.now()) / (24 * 60 * 60 * 1000))
    : null;

  const actionMetrics: CorporateActionMetrics | null =
    category !== 'EARNINGS'
      ? {
          actionLabel: parsed.actionLabel?.trim() || category,
          amountOrRatio: parsed.amountOrRatio?.trim() || 'See PDF details',
          yieldPct: null,
          exDate,
          recordDate,
          daysUntilExDate,
        }
      : null;

  const alert: CorporateAlertItem = {
    id: `pdf_${ticker}_${Date.now()}`,
    symbol,
    ticker,
    companyName,
    sector: matchedCatalog?.sector || 'Indian Equities',
    category,
    source: 'UPLOADED_PDF',
    impact:
      parsed.impact && ['POSITIVE', 'NEUTRAL', 'NEGATIVE'].includes(parsed.impact)
        ? parsed.impact
        : 'NEUTRAL',
    publishedAt: new Date().toISOString(),
    headline: parsed.headline?.trim() || `${companyName} Corporate Filing Brief`,
    beginnerSummary:
      parsed.beginnerSummary?.trim() ||
      `${companyName} published a corporate disclosure. Review the key financial highlights below.`,
    proSummary:
      parsed.proSummary?.trim() ||
      `${companyName} filing parsed via Gemini multimodal extraction.`,
    highlights:
      Array.isArray(parsed.highlights) && parsed.highlights.length > 0
        ? parsed.highlights.map((h) => String(h).trim()).filter(Boolean).slice(0, 4)
        : ['Extracted from uploaded exchange filing PDF.'],
    earningsMetrics,
    actionMetrics,
    filingUrl: null,
    aiSummarized: true,
    trackedReason: 'CUSTOM',
  };

  aiSummaryCache.set(alert.id, alert);
  return { alert, aiPowered: true };
}
