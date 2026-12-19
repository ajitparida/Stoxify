import { INDIAN_STOCK_UNIVERSE } from '../indianMarketCatalog.ts';
import type {
  IntrinsicFairValue,
  LiveFundamentalsSnapshot,
  ValuationModelPoint,
} from '../../src/types/market.ts';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Number(v.toFixed(2));
}

const INDIAN_SECTOR_BASELINES: Array<{
  match: RegExp;
  pe: number;
  evEbitda: number;
  isFinancial?: boolean;
}> = [
  { match: /bank/i, pe: 16.5, evEbitda: 11.0, isFinancial: true },
  { match: /financ|nbfc|insur|capital market/i, pe: 24.5, evEbitda: 14.0, isFinancial: true },
  { match: /\bit\b|tech|software|services/i, pe: 23.0, evEbitda: 15.5 },
  { match: /energy|oil|gas|power|utilit|conglomerate/i, pe: 19.5, evEbitda: 12.8 },
  { match: /metal|mining|commodit|cement|material/i, pe: 15.5, evEbitda: 9.2 },
  { match: /auto|mobility/i, pe: 23.5, evEbitda: 14.5 },
  { match: /pharma|health|hospital/i, pe: 26.5, evEbitda: 17.5 },
  { match: /fmcg|consumer|retail|telecom/i, pe: 29.0, evEbitda: 20.5 },
  { match: /infra|capital goods|industrial|defence|engineering/i, pe: 24.5, evEbitda: 15.5 },
];

function getSectorBaseline(sector: string): {
  pe: number;
  evEbitda: number;
  isFinancial: boolean;
} {
  const sectorClean = (sector || '').trim();
  for (const rule of INDIAN_SECTOR_BASELINES) {
    if (rule.match.test(sectorClean)) {
      return {
        pe: rule.pe,
        evEbitda: rule.evEbitda,
        isFinancial: Boolean(rule.isFinancial),
      };
    }
  }

  const sectorLower = sectorClean.toLowerCase();
  const sectorPeers = INDIAN_STOCK_UNIVERSE.filter(
    (s) =>
      s.sector.toLowerCase() === sectorLower &&
      typeof s.peRatio === 'number' &&
      s.peRatio > 6 &&
      s.peRatio < 85
  )
    .map((s) => s.peRatio as number)
    .sort((a, b) => a - b);

  if (sectorPeers.length >= 2) {
    const mid = Math.floor(sectorPeers.length / 2);
    const med =
      sectorPeers.length % 2 === 1
        ? sectorPeers[mid]
        : (sectorPeers[mid - 1] + sectorPeers[mid]) / 2;
    return {
      pe: clamp(med, 14, 30),
      evEbitda: 14.0,
      isFinancial: /bank|financ|nbfc|insur/i.test(sectorLower),
    };
  }

  return { pe: 22.0, evEbitda: 14.0, isFinancial: false };
}

export function computeIntrinsicFairValue(params: {
  symbol: string;
  sector: string;
  livePrice: number;
  peRatio: number | null;
  roce: number | null;
  fundamentals: LiveFundamentalsSnapshot | null;
}): IntrinsicFairValue | null {
  const { symbol, sector, livePrice, peRatio, roce, fundamentals } = params;
  if (!symbol || symbol.startsWith('^') || !Number.isFinite(livePrice) || livePrice <= 0) {
    return null;
  }

  const trailingPE = fundamentals?.trailingPE ?? peRatio ?? null;
  const forwardPE = fundamentals?.forwardPE ?? null;
  const priceToBook = fundamentals?.priceToBook ?? null;
  const evToEbitda = fundamentals?.evToEbitda ?? null;
  const roe = fundamentals?.roePct ?? fundamentals?.roceProxyPct ?? roce ?? null;
  const revGrowth = fundamentals?.revenueGrowthPct ?? null;
  const earnGrowth = fundamentals?.earningsGrowthPct ?? null;
  const fcfMargin = fundamentals?.fcfMarginPct ?? null;
  const opMargin = fundamentals?.operatingMarginPct ?? null;

  const sectorInfo = getSectorBaseline(sector);
  const sectorMedianPE = round2(sectorInfo.pe);

  const validTrailingPE =
    trailingPE !== null && trailingPE > 3 && trailingPE < 220 ? trailingPE : null;
  const validForwardPE =
    forwardPE !== null && forwardPE > 3 && forwardPE < 220 ? forwardPE : null;

  const trailingEps = validTrailingPE !== null ? livePrice / validTrailingPE : null;
  const rawForwardEps = validForwardPE !== null ? livePrice / validForwardPE : null;
  // Cap forward EPS uplift at +28% / -20% vs trailing EPS to guard against noisy consensus outliers
  const cappedForwardEps =
    rawForwardEps !== null && trailingEps !== null
      ? clamp(rawForwardEps, trailingEps * 0.8, trailingEps * 1.28)
      : rawForwardEps;

  const anchorEps =
    trailingEps !== null && cappedForwardEps !== null
      ? trailingEps * 0.55 + cappedForwardEps * 0.45
      : cappedForwardEps ?? trailingEps;

  const growthInputs = [earnGrowth, revGrowth].filter(
    (g): g is number => typeof g === 'number' && Number.isFinite(g)
  );
  // Dampen single-year cyclical spikes toward sustainable multi-year compounding pace
  const rawBlendedGrowth =
    growthInputs.length > 0
      ? growthInputs.reduce((a, b) => a + b, 0) / growthInputs.length
      : roe !== null
      ? clamp(roe * 0.48, 4, 18)
      : 10;
  const sustainableGrowth = clamp(
    rawBlendedGrowth > 20 ? 20 + (rawBlendedGrowth - 20) * 0.35 : rawBlendedGrowth,
    -5,
    25
  );

  const rawModels: Array<{ name: string; value: number; rawWeight: number; basis: string }> = [];

  // Model 1: Sector Peer P/E Multiple (quality + growth adjusted)
  if (anchorEps !== null && anchorEps > 0) {
    const roeAdj = roe !== null ? clamp(1 + (roe - 16) * 0.006, 0.9, 1.15) : 1.0;
    const highGrowthFinBonus =
      sectorInfo.isFinancial && sustainableGrowth >= 18
        ? clamp(1 + (sustainableGrowth - 16) * 0.015, 1.0, 1.16)
        : 1.0;
    const peerTargetPE = clamp(sectorMedianPE * roeAdj * highGrowthFinBonus, 10, 36);
    const val = clamp(anchorEps * peerTargetPE, livePrice * 0.65, livePrice * 1.55);
    rawModels.push({
      name: 'Sector Peer P/E',
      value: round2(val),
      rawWeight: 0.38,
      basis: `${peerTargetPE.toFixed(1)}x adj. multiple (sector baseline ${sectorMedianPE.toFixed(1)}x)`,
    });
  }

  // Model 2: GARP Growth-Adjusted Multiple (sustainable earnings compounding)
  if (anchorEps !== null && anchorEps > 0) {
    const baseMultiple = sectorInfo.isFinancial ? 11.5 : 12.0;
    const growthSlope = sectorInfo.isFinancial ? 0.56 : 0.52;
    const qualityBonus =
      (roe !== null ? clamp((roe - 15) * 0.14, -2.0, 3.5) : 0) +
      (!sectorInfo.isFinancial && fcfMargin !== null
        ? fcfMargin >= 12
          ? 1.8
          : fcfMargin < 0
          ? -1.8
          : 0
        : 0);

    const garpPE = clamp(baseMultiple + sustainableGrowth * growthSlope + qualityBonus, 10, 36);
    const val = clamp(anchorEps * garpPE, livePrice * 0.65, livePrice * 1.55);
    rawModels.push({
      name: 'GARP Growth Multiple',
      value: round2(val),
      rawWeight: 0.36,
      basis: `${garpPE.toFixed(1)}x fair P/E (${sustainableGrowth >= 0 ? '+' : ''}${sustainableGrowth.toFixed(1)}% sustainable pace)`,
    });
  }

  // Model 3: Sector-appropriate third anchor
  // - Non-financials with live EV/EBITDA (e.g., conglomerates, energy, industrials): EV/EBITDA Multiple
  // - Banks & NBFCs: 2-Stage Residual Income P/B calibrated to India CoE (10.8%) & compounding franchise
  // - Asset-light compounders without EV/EBITDA: Earnings Yield DCF proxy vs India 10Y G-Sec
  if (
    !sectorInfo.isFinancial &&
    evToEbitda !== null &&
    evToEbitda > 3 &&
    evToEbitda < 55
  ) {
    const growthAdj = clamp(1 + (sustainableGrowth - 12) * 0.012, 0.88, 1.18);
    const marginAdj =
      opMargin !== null ? clamp(1 + (opMargin - 14) * 0.004, 0.92, 1.12) : 1.0;
    const fairEvEbitda = clamp(sectorInfo.evEbitda * growthAdj * marginAdj, 6.5, 28);
    const ratio = clamp(fairEvEbitda / evToEbitda, 0.68, 1.5);
    const val = clamp(livePrice * ratio, livePrice * 0.65, livePrice * 1.55);
    rawModels.push({
      name: 'EV/EBITDA Multiple',
      value: round2(val),
      rawWeight: 0.26,
      basis: `${fairEvEbitda.toFixed(1)}x fair EV/EBITDA vs live ${evToEbitda.toFixed(1)}x`,
    });
  } else if (
    sectorInfo.isFinancial &&
    priceToBook !== null &&
    priceToBook > 0.3 &&
    priceToBook < 12 &&
    roe !== null &&
    roe > 4
  ) {
    const bvps = livePrice / priceToBook;
    // 2-Stage Residual Income / Franchise P/B calibrated for India financials (CoE 10.8%)
    const costOfEquity = 10.8;
    const retainedG = clamp(sustainableGrowth * 0.36, 2.5, Math.min(8.6, roe * 0.5));
    const baseGordonPB = (roe - retainedG) / Math.max(2.2, costOfEquity - retainedG);
    const franchisePremium =
      sustainableGrowth >= 16 && roe >= 16
        ? clamp((sustainableGrowth - 15) * 0.08, 0, 0.8)
        : 0;
    const fairPB = clamp(baseGordonPB + franchisePremium, 0.95, 5.8);
    const val = clamp(bvps * fairPB, livePrice * 0.65, livePrice * 1.55);
    rawModels.push({
      name: '2-Stage Franchise P/B',
      value: round2(val),
      rawWeight: 0.26,
      basis: `${fairPB.toFixed(2)}x fair P/B (ROE ${roe.toFixed(1)}% vs live ${priceToBook.toFixed(2)}x)`,
    });
  } else if (anchorEps !== null && anchorEps > 0) {
    const indiaRiskFree = 6.9;
    const marginQualityAdj =
      (opMargin !== null ? clamp((opMargin - 16) * 0.04, -0.6, 0.7) : 0) +
      (fcfMargin !== null ? clamp((fcfMargin - 8) * 0.05, -0.5, 0.6) : 0);
    const targetEarningsYieldPct = clamp(
      indiaRiskFree - sustainableGrowth * 0.14 - marginQualityAdj,
      3.5,
      8.5
    );
    const yieldFairPE = 100 / targetEarningsYieldPct;
    const val = clamp(anchorEps * yieldFairPE, livePrice * 0.65, livePrice * 1.55);
    rawModels.push({
      name: 'Earnings Yield DCF',
      value: round2(val),
      rawWeight: 0.26,
      basis: `${targetEarningsYieldPct.toFixed(1)}% req. yield (${yieldFairPE.toFixed(1)}x vs 6.9% G-Sec)`,
    });
  }

  if (rawModels.length === 0) return null;

  const weightSum = rawModels.reduce((acc, m) => acc + m.rawWeight, 0);
  const models: ValuationModelPoint[] = rawModels.map((m) => ({
    name: m.name,
    value: m.value,
    weightPct: Math.round((m.rawWeight / weightSum) * 100),
    basis: m.basis,
  }));

  const fairValue = round2(
    rawModels.reduce((acc, m) => acc + m.value * (m.rawWeight / weightSum), 0)
  );
  const upsidePercent = round2(((fairValue - livePrice) / livePrice) * 100);

  const values = models.map((m) => m.value);
  const spreadPct =
    values.length >= 2
      ? ((Math.max(...values) - Math.min(...values)) / Math.max(1, fairValue)) * 100
      : 16;

  const uncertainty: 'Low' | 'Medium' | 'High' =
    models.length >= 3 && spreadPct <= 20
      ? 'Low'
      : models.length >= 2 && spreadPct <= 35
      ? 'Medium'
      : 'High';

  const bandPct = uncertainty === 'Low' ? 0.08 : uncertainty === 'Medium' ? 0.12 : 0.16;
  const lowEstimate = round2(Math.min(Math.min(...values), fairValue * (1 - bandPct)));
  const highEstimate = round2(Math.max(Math.max(...values), fairValue * (1 + bandPct)));

  const verdict: IntrinsicFairValue['verdict'] =
    upsidePercent >= 8 ? 'Undervalued' : upsidePercent <= -8 ? 'Overvalued' : 'Fairly Valued';

  return {
    fairValue,
    lowEstimate,
    highEstimate,
    upsidePercent,
    verdict,
    uncertainty,
    sectorMedianPE,
    models,
    basisNote: `Blends ${models.length} valuation ${models.length === 1 ? 'model' : 'models'} (${models.map((m) => m.name).join(' · ')}) vs live ₹${livePrice.toFixed(0)}.`,
  };
}
