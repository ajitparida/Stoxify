import { INDIAN_STOCK_UNIVERSE } from '../indianMarketCatalog.ts';
import { resolveActiveMarketSymbol } from '../marketService.ts';
import type { CandlePoint, ObTimeframe } from '../../src/types/market.ts';

export interface FnoStockMeta {
  symbol: string;
  ticker: string;
  companyName: string;
  sector: string;
}

export const EXTRA_FNO_LEADERS: FnoStockMeta[] = [
  // Banking
  { symbol: 'INDUSINDBK.NS', ticker: 'INDUSINDBK', companyName: 'IndusInd Bank Ltd', sector: 'Banking' },
  { symbol: 'PNB.NS', ticker: 'PNB', companyName: 'Punjab National Bank', sector: 'Banking' },
  { symbol: 'BANKBARODA.NS', ticker: 'BANKBARODA', companyName: 'Bank of Baroda', sector: 'Banking' },
  { symbol: 'CANBK.NS', ticker: 'CANBK', companyName: 'Canara Bank', sector: 'Banking' },
  { symbol: 'IDFCFIRSTB.NS', ticker: 'IDFCFIRSTB', companyName: 'IDFC First Bank Ltd', sector: 'Banking' },
  { symbol: 'FEDERALBNK.NS', ticker: 'FEDERALBNK', companyName: 'Federal Bank Ltd', sector: 'Banking' },
  { symbol: 'AUBANK.NS', ticker: 'AUBANK', companyName: 'AU Small Finance Bank Ltd', sector: 'Banking' },
  // Financials & Insurance
  { symbol: 'CHOLAFIN.NS', ticker: 'CHOLAFIN', companyName: 'Cholamandalam Investment & Finance', sector: 'Financial Services' },
  { symbol: 'SHRIRAMFIN.NS', ticker: 'SHRIRAMFIN', companyName: 'Shriram Finance Ltd', sector: 'Financial Services' },
  { symbol: 'MUTHOOTFIN.NS', ticker: 'MUTHOOTFIN', companyName: 'Muthoot Finance Ltd', sector: 'Financial Services' },
  { symbol: 'PFC.NS', ticker: 'PFC', companyName: 'Power Finance Corporation Ltd', sector: 'Financial Services' },
  { symbol: 'RECLTD.NS', ticker: 'RECLTD', companyName: 'REC Ltd', sector: 'Financial Services' },
  { symbol: 'SBILIFE.NS', ticker: 'SBILIFE', companyName: 'SBI Life Insurance Company Ltd', sector: 'Financial Services' },
  { symbol: 'HDFCLIFE.NS', ticker: 'HDFCLIFE', companyName: 'HDFC Life Insurance Company Ltd', sector: 'Financial Services' },
  // IT Services
  { symbol: 'COFORGE.NS', ticker: 'COFORGE', companyName: 'Coforge Ltd', sector: 'IT Services' },
  { symbol: 'PERSISTENT.NS', ticker: 'PERSISTENT', companyName: 'Persistent Systems Ltd', sector: 'IT Services' },
  { symbol: 'MPHASIS.NS', ticker: 'MPHASIS', companyName: 'Mphasis Ltd', sector: 'IT Services' },
  // Automobiles
  { symbol: 'EICHERMOT.NS', ticker: 'EICHERMOT', companyName: 'Eicher Motors Ltd', sector: 'Automobiles' },
  { symbol: 'HEROMOTOCO.NS', ticker: 'HEROMOTOCO', companyName: 'Hero MotoCorp Ltd', sector: 'Automobiles' },
  { symbol: 'TVSMOTOR.NS', ticker: 'TVSMOTOR', companyName: 'TVS Motor Company Ltd', sector: 'Automobiles' },
  { symbol: 'ASHOKLEY.NS', ticker: 'ASHOKLEY', companyName: 'Ashok Leyland Ltd', sector: 'Automobiles' },
  { symbol: 'BHARATFORG.NS', ticker: 'BHARATFORG', companyName: 'Bharat Forge Ltd', sector: 'Automobiles' },
  // Pharma & Healthcare
  { symbol: 'DIVISLAB.NS', ticker: 'DIVISLAB', companyName: "Divi's Laboratories Ltd", sector: 'Pharma' },
  { symbol: 'AUROPHARMA.NS', ticker: 'AUROPHARMA', companyName: 'Aurobindo Pharma Ltd', sector: 'Pharma' },
  { symbol: 'LUPIN.NS', ticker: 'LUPIN', companyName: 'Lupin Ltd', sector: 'Pharma' },
  { symbol: 'APOLLOHOSP.NS', ticker: 'APOLLOHOSP', companyName: 'Apollo Hospitals Enterprise Ltd', sector: 'Pharma' },
  // Metals & Mining
  { symbol: 'VEDL.NS', ticker: 'VEDL', companyName: 'Vedanta Ltd', sector: 'Metals' },
  { symbol: 'JINDALSTEL.NS', ticker: 'JINDALSTEL', companyName: 'Jindal Steel & Power Ltd', sector: 'Metals' },
  { symbol: 'NMDC.NS', ticker: 'NMDC', companyName: 'NMDC Ltd', sector: 'Metals' },
  { symbol: 'SAIL.NS', ticker: 'SAIL', companyName: 'Steel Authority of India Ltd', sector: 'Metals' },
  // Energy & Power
  { symbol: 'BPCL.NS', ticker: 'BPCL', companyName: 'Bharat Petroleum Corporation Ltd', sector: 'Energy' },
  { symbol: 'IOC.NS', ticker: 'IOC', companyName: 'Indian Oil Corporation Ltd', sector: 'Energy' },
  { symbol: 'GAIL.NS', ticker: 'GAIL', companyName: 'GAIL (India) Ltd', sector: 'Energy' },
  { symbol: 'TATAPOWER.NS', ticker: 'TATAPOWER', companyName: 'Tata Power Company Ltd', sector: 'Energy' },
  // Capital Goods & Infrastructure
  { symbol: 'CUMMINSIND.NS', ticker: 'CUMMINSIND', companyName: 'Cummins India Ltd', sector: 'Capital Goods' },
  { symbol: 'ABB.NS', ticker: 'ABB', companyName: 'ABB India Ltd', sector: 'Capital Goods' },
  { symbol: 'CGPOWER.NS', ticker: 'CGPOWER', companyName: 'CG Power & Industrial Solutions', sector: 'Capital Goods' },
  { symbol: 'SIEMENS.NS', ticker: 'SIEMENS', companyName: 'Siemens Ltd', sector: 'Capital Goods' },
  { symbol: 'ADANIPORTS.NS', ticker: 'ADANIPORTS', companyName: 'Adani Ports & SEZ Ltd', sector: 'Infrastructure' },
  // Realty, Consumer & Aviation
  { symbol: 'DLF.NS', ticker: 'DLF', companyName: 'DLF Ltd', sector: 'Realty' },
  { symbol: 'GODREJPROP.NS', ticker: 'GODREJPROP', companyName: 'Godrej Properties Ltd', sector: 'Realty' },
  { symbol: 'OBEROIRLTY.NS', ticker: 'OBEROIRLTY', companyName: 'Oberoi Realty Ltd', sector: 'Realty' },
  { symbol: 'INDIGO.NS', ticker: 'INDIGO', companyName: 'InterGlobe Aviation Ltd', sector: 'Consumer' },
  { symbol: 'DIXON.NS', ticker: 'DIXON', companyName: 'Dixon Technologies (India) Ltd', sector: 'Consumer' },
  { symbol: 'HAVELLS.NS', ticker: 'HAVELLS', companyName: 'Havells India Ltd', sector: 'Consumer' },
  { symbol: 'VOLTAS.NS', ticker: 'VOLTAS', companyName: 'Voltas Ltd', sector: 'Consumer' },
  { symbol: 'BRITANNIA.NS', ticker: 'BRITANNIA', companyName: 'Britannia Industries Ltd', sector: 'FMCG' },
  { symbol: 'DABUR.NS', ticker: 'DABUR', companyName: 'Dabur India Ltd', sector: 'FMCG' },
  { symbol: 'GODREJCP.NS', ticker: 'GODREJCP', companyName: 'Godrej Consumer Products Ltd', sector: 'FMCG' },
];

export function normalizeSectorName(rawSector: string): string {
  const s = (rawSector || '').trim();
  const lower = s.toLowerCase();
  if (lower.includes('bank')) return 'Banking';
  if (lower.includes('financ') || lower.includes('nbfc') || lower.includes('insur')) {
    return 'Financials';
  }
  if (lower.includes('it') || lower.includes('tech') || lower.includes('software')) return 'IT Services';
  if (lower.includes('auto')) return 'Auto';
  if (lower.includes('pharma') || lower.includes('health')) return 'Pharma';
  if (lower.includes('metal') || lower.includes('steel') || lower.includes('mining')) return 'Metals';
  if (lower.includes('energy') || lower.includes('oil') || lower.includes('power') || lower.includes('gas')) {
    return 'Energy & Power';
  }
  if (lower.includes('fmcg') || lower.includes('consumer') || lower.includes('retail') || lower.includes('jewel')) {
    return 'Consumer & FMCG';
  }
  if (lower.includes('realty') || lower.includes('real estate')) return 'Realty';
  if (
    lower.includes('capital') ||
    lower.includes('infra') ||
    lower.includes('defence') ||
    lower.includes('cement') ||
    lower.includes('engineer')
  ) {
    return 'Capital & Infra';
  }
  if (lower.includes('telecom')) return 'Telecom';
  return s || 'NSE F&O';
}

function buildExpandedFnoUniverse(): FnoStockMeta[] {
  const map = new Map<string, FnoStockMeta>();
  for (const s of INDIAN_STOCK_UNIVERSE) {
    const resolved = resolveActiveMarketSymbol(s.symbol);
    map.set(resolved, {
      symbol: resolved,
      ticker: resolved.replace(/\.(NS|BO)$/, ''),
      companyName: s.name,
      sector: normalizeSectorName(s.sector),
    });
  }
  for (const extra of EXTRA_FNO_LEADERS) {
    const resolved = resolveActiveMarketSymbol(extra.symbol);
    if (!map.has(resolved)) {
      map.set(resolved, {
        symbol: resolved,
        ticker: resolved.replace(/\.(NS|BO)$/, ''),
        companyName: extra.companyName,
        sector: normalizeSectorName(extra.sector),
      });
    }
  }
  return Array.from(map.values());
}

export const EXPANDED_FNO_UNIVERSE = buildExpandedFnoUniverse();

export interface TimeframeFetchSpec {
  yahooRange: string;
  yahooInterval: string;
  ttlMs: number;
  maxBars: number;
}

export const TIMEFRAME_SPECS: Record<ObTimeframe, TimeframeFetchSpec> = {
  '5m': { yahooRange: '5d', yahooInterval: '5m', ttlMs: 45_000, maxBars: 180 },
  '15m': { yahooRange: '15d', yahooInterval: '15m', ttlMs: 60_000, maxBars: 180 },
  '1h': { yahooRange: '1mo', yahooInterval: '60m', ttlMs: 120_000, maxBars: 160 },
  '1d': { yahooRange: '6mo', yahooInterval: '1d', ttlMs: 180_000, maxBars: 140 },
};

export interface RawSeriesResult {
  symbol: string;
  companyName: string;
  ltp: number;
  prevClose: number;
  candles: CandlePoint[];
}

// Fast zero-allocation IST formatting (UTC+05:30 = +19800 seconds, no DST in India)
const IST_OFFSET_MS = 19_800_000;
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function pad2(v: number): string {
  return v < 10 ? `0${v}` : String(v);
}

export function formatIstLabel(unixSec: number, timeframe: ObTimeframe): string {
  const d = new Date(unixSec * 1000 + IST_OFFSET_MS);
  const dd = pad2(d.getUTCDate());
  const mon = SHORT_MONTHS[d.getUTCMonth()];
  if (timeframe === '1d') {
    return `${dd} ${mon}`;
  }
  const hh = pad2(d.getUTCHours());
  const mm = pad2(d.getUTCMinutes());
  return `${dd} ${mon} ${hh}:${mm}`;
}

export function getIstDateKey(unixSec: number): string {
  // Unique integer day bucket in IST (UTC+5:30)
  return String(Math.floor((unixSec + 19_800) / 86_400));
}

export function round2(n: number): number {
  return Number(n.toFixed(2));
}
