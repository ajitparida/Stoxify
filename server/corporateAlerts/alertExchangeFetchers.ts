import { YAHOO_HEADERS, YAHOO_HOSTS } from '../lib/yahoo.ts';
import { getYahooCrumbSession } from '../fundamentalsService.ts';
import type {
  CorporateActionMetrics,
  CorporateAlertCategory,
  CorporateAlertItem,
  CorporateEarningsMetrics,
} from '../../src/types/market.ts';
import {
  buildDeterministicAlertCopy,
  classifyAnnouncement,
  findCatalogMatch,
  formatYyyymmdd,
  normalizeSymbolKey,
  parseRatioFromText,
  parseRsAmountFromText,
  sanitizeFilingUrl,
  tickerFromSymbol,
} from './alertNormalizationAndCopy.ts';

interface CachedFeedEntry {
  data: CorporateAlertItem[];
  ts: number;
}

const bseFeedCache: { data: CorporateAlertItem[]; ts: number } = { data: [], ts: 0 };
const symbolActionsCache = new Map<string, CachedFeedEntry>();
export const aiSummaryCache = new Map<string, CorporateAlertItem>();

const BSE_TTL_MS = 3 * 60 * 1000; // 3 minutes
const SYMBOL_EVENTS_TTL_MS = 15 * 60 * 1000; // 15 minutes

export function clearExchangeAlertCaches(): void {
  bseFeedCache.ts = 0;
  symbolActionsCache.clear();
}

export async function fetchBseCorporateAnnouncements(): Promise<CorporateAlertItem[]> {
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

export async function fetchYahooSymbolCorporateEvents(
  rawSymbol: string
): Promise<CorporateAlertItem[]> {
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
    const chartUrl = `${YAHOO_HOSTS[0]}/v8/finance/chart/${encodeURIComponent(
      symbol
    )}?range=1y&interval=1d&events=div%2Csplits`;
    const res = await fetch(chartUrl, {
      headers: YAHOO_HEADERS,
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
      const resolvedName =
        catalog?.name || result?.meta?.longName || result?.meta?.shortName || companyName;
      const nowMs = Date.now();
      const financeUrl = sanitizeFilingUrl(
        `https://finance.yahoo.com/quote/${encodeURIComponent(symbol)}`
      );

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
    const qsUrl = `${YAHOO_HOSTS[1]}/v10/finance/quoteSummary/${encodeURIComponent(
      symbol
    )}?modules=financialData,defaultKeyStatistics,incomeStatementHistoryQuarterly,calendarEvents${crumbSuffix}`;
    const res = await fetch(qsUrl, {
      headers: {
        ...YAHOO_HEADERS,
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

      const revenueRaw =
        latestQ?.totalRevenue?.raw ?? (fd?.totalRevenue?.raw ? fd.totalRevenue.raw / 4 : null);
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
          periodLabel: latestQ?.endDate?.fmt
            ? `Quarter Ended ${periodDate}`
            : 'Latest Quarter (TTM/4)',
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
          eps:
            typeof ks?.trailingEps?.raw === 'number'
              ? Number(ks.trailingEps.raw.toFixed(2))
              : null,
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
