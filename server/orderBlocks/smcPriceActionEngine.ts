import type {
  CandlePoint,
  ObBias,
  ObFairValueGap,
  ObLiquidityLevel,
  ObLiquidityTrapType,
  ObStructureBreak,
  ObStructureBreakType,
  ObTimeframe,
  ObTradePlan,
  ObZone,
} from '../../src/types/market.ts';
import { getIstDateKey, round2, type RawSeriesResult } from './fnoUniverse.ts';

function computeAtr14(candles: CandlePoint[]): number {
  if (candles.length < 2) return 0;
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const cur = candles[i];
    const prevClose = candles[i - 1].close;
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prevClose),
      Math.abs(cur.low - prevClose)
    );
    trs.push(tr);
  }
  const slice = trs.slice(-14);
  if (slice.length === 0) return 0;
  return Number((slice.reduce((acc, v) => acc + v, 0) / slice.length).toFixed(2));
}

function computeAvgVolume(candles: CandlePoint[], endIndex: number, window = 20): number {
  const start = Math.max(0, endIndex - window + 1);
  let sum = 0;
  let count = 0;
  for (let i = start; i <= endIndex; i++) {
    if (candles[i].volume > 0) {
      sum += candles[i].volume;
      count++;
    }
  }
  return count > 0 ? sum / count : 0;
}

interface SwingPivot {
  index: number;
  price: number;
  kind: 'HIGH' | 'LOW';
}

function detectSwingPivots(candles: CandlePoint[], leftRight = 3): SwingPivot[] {
  const pivots: SwingPivot[] = [];
  for (let i = leftRight; i < candles.length - leftRight; i++) {
    let isHigh = true;
    let isLow = true;
    for (let j = i - leftRight; j <= i + leftRight; j++) {
      if (j === i) continue;
      if (candles[j].high >= candles[i].high) isHigh = false;
      if (candles[j].low <= candles[i].low) isLow = false;
    }
    if (isHigh) pivots.push({ index: i, price: candles[i].high, kind: 'HIGH' });
    if (isLow) pivots.push({ index: i, price: candles[i].low, kind: 'LOW' });
  }
  return pivots;
}

export interface SmcAnalysisOutput {
  ltp: number;
  openPrice: number;
  prevClose: number;
  dayChangePct: number;
  moveFromOpenPct: number;
  cleanMoveRatio: number;
  volumeRatio: number;
  atr14: number;
  bias: ObBias;
  institutionalScore: number;
  orderBlocks: ObZone[];
  activeOrderBlock: ObZone | null;
  distanceToZonePct: number | null;
  inZoneNow: boolean;
  fairValueGaps: ObFairValueGap[];
  liquidityLevels: ObLiquidityLevel[];
  liquidityTrap: ObLiquidityTrapType;
  liquidityTrapLabel: string;
  structureBreaks: ObStructureBreak[];
  lastStructureBreak: ObStructureBreakType;
  tradePlan: ObTradePlan | null;
}

export function analyzeSmcPriceAction(
  series: RawSeriesResult,
  timeframe: ObTimeframe
): SmcAnalysisOutput {
  const { candles, ltp, prevClose } = series;
  const n = candles.length;
  const lastIdx = n - 1;
  const lastBar = candles[lastIdx];
  const atr14 = Math.max(computeAtr14(candles), ltp * 0.0025);

  // Identify current trading session bars (for intraday clean-move & opening range)
  const latestDateKey = getIstDateKey(lastBar.timestamp);
  let sessionStartIdx = lastIdx;
  if (timeframe !== '1d') {
    for (let i = lastIdx; i >= 0; i--) {
      if (getIstDateKey(candles[i].timestamp) === latestDateKey) {
        sessionStartIdx = i;
      } else {
        break;
      }
    }
  } else {
    sessionStartIdx = Math.max(0, lastIdx - 4); // 5-day swing anchor on daily
  }

  const openPrice = timeframe === '1d' ? lastBar.open : candles[sessionStartIdx].open;
  const dayChangePct = prevClose > 0 ? round2(((ltp - prevClose) / prevClose) * 100) : 0;
  const moveFromOpenPct =
    openPrice > 0 ? round2(((ltp - openPrice) / openPrice) * 100) : dayChangePct;

  // Session range & clean one-directional move ratio (0..1)
  let sessionHigh = -Infinity;
  let sessionLow = Infinity;
  let sessionVol = 0;
  for (let i = sessionStartIdx; i <= lastIdx; i++) {
    if (candles[i].high > sessionHigh) sessionHigh = candles[i].high;
    if (candles[i].low < sessionLow) sessionLow = candles[i].low;
    sessionVol += candles[i].volume;
  }
  const sessionRange = Math.max(sessionHigh - sessionLow, 0.01);
  const netMove = Math.abs(ltp - openPrice);
  const cleanMoveRatio = round2(Math.min(1, netMove / sessionRange));

  const avgVol20 = computeAvgVolume(candles, Math.max(0, lastIdx - 1), 20);
  const recentVol =
    timeframe === '1d'
      ? lastBar.volume
      : sessionVol / Math.max(1, lastIdx - sessionStartIdx + 1);
  const volumeRatio = avgVol20 > 0 ? round2(recentVol / avgVol20) : 1.0;

  // 1. Fractal Swing Pivots + BOS / CHoCH Detection
  const pivots = detectSwingPivots(candles, 3);
  const structureBreaks: ObStructureBreak[] = [];
  let trend: 'BULL' | 'BEAR' | null = null;
  let activeSwingHigh: SwingPivot | null = null;
  let activeSwingLow: SwingPivot | null = null;
  let pCursor = 0;

  for (let i = 0; i < n; i++) {
    // Register pivots that have fully confirmed by bar i (pivot.index + 3 <= i)
    while (pCursor < pivots.length && pivots[pCursor].index + 3 <= i) {
      const pv = pivots[pCursor];
      if (pv.kind === 'HIGH') activeSwingHigh = pv;
      else activeSwingLow = pv;
      pCursor++;
    }

    const bar = candles[i];
    if (activeSwingHigh && bar.close > activeSwingHigh.price) {
      const kind: ObStructureBreak['kind'] = trend === 'BEAR' ? 'CHOCH_BULL' : 'BOS_BULL';
      structureBreaks.push({
        id: `sb_${i}_bull`,
        kind,
        label: kind === 'CHOCH_BULL' ? 'CHoCH' : 'BOS',
        price: activeSwingHigh.price,
        pivotIndex: activeSwingHigh.index,
        breakIndex: i,
        breakLabel: bar.dateLabel,
      });
      trend = 'BULL';
      activeSwingHigh = null;
    } else if (activeSwingLow && bar.close < activeSwingLow.price) {
      const kind: ObStructureBreak['kind'] = trend === 'BULL' ? 'CHOCH_BEAR' : 'BOS_BEAR';
      structureBreaks.push({
        id: `sb_${i}_bear`,
        kind,
        label: kind === 'CHOCH_BEAR' ? 'CHoCH' : 'BOS',
        price: activeSwingLow.price,
        pivotIndex: activeSwingLow.index,
        breakIndex: i,
        breakLabel: bar.dateLabel,
      });
      trend = 'BEAR';
      activeSwingLow = null;
    }
  }

  const recentBreaks = structureBreaks.slice(-8);
  const bosIndexSet = new Set(structureBreaks.map((b) => b.breakIndex));
  const lastStructureBreak: ObStructureBreakType =
    recentBreaks.length > 0 ? recentBreaks[recentBreaks.length - 1].kind : 'NONE';

  // 2. Fair Value Gaps (FVG)
  const fairValueGaps: ObFairValueGap[] = [];
  const fvgBarSet = new Set<number>();
  for (let i = 2; i < n; i++) {
    const c0 = candles[i - 2];
    const c2 = candles[i];
    if (c2.low > c0.high && c2.low - c0.high >= atr14 * 0.15) {
      let filled = false;
      let filledIndex: number | null = null;
      for (let k = i + 1; k < n; k++) {
        if (candles[k].low <= c0.high) {
          filled = true;
          filledIndex = k;
          break;
        }
      }
      fvgBarSet.add(i - 1);
      fvgBarSet.add(i);
      fairValueGaps.push({
        id: `fvg_bull_${i}`,
        type: 'BULLISH',
        startIndex: i - 1,
        startTime: candles[i - 1].timestamp,
        top: c2.low,
        bottom: c0.high,
        filled,
        filledIndex,
      });
    } else if (c2.high < c0.low && c0.low - c2.high >= atr14 * 0.15) {
      let filled = false;
      let filledIndex: number | null = null;
      for (let k = i + 1; k < n; k++) {
        if (candles[k].high >= c0.low) {
          filled = true;
          filledIndex = k;
          break;
        }
      }
      fvgBarSet.add(i - 1);
      fvgBarSet.add(i);
      fairValueGaps.push({
        id: `fvg_bear_${i}`,
        type: 'BEARISH',
        startIndex: i - 1,
        startTime: candles[i - 1].timestamp,
        top: c0.low,
        bottom: c2.high,
        filled,
        filledIndex,
      });
    }
  }

  // Keep active/unfilled FVGs plus most recent few for chart clarity
  const chartFvgs = [
    ...fairValueGaps.filter((f) => !f.filled).slice(-6),
    ...fairValueGaps.filter((f) => f.filled).slice(-2),
  ].sort((a, b) => a.startIndex - b.startIndex);

  // 3. Institutional Order Block Detection (Displacement + Opposing Candle + Mitigation Tracking)
  const rawOrderBlocks: ObZone[] = [];
  for (let i = 4; i < n - 1; i++) {
    const bar = candles[i];
    const body = bar.close - bar.open;
    const absBody = Math.abs(body);
    const twoBarMove = i + 1 < n ? candles[i + 1].close - bar.open : body;
    const localAvgVol = computeAvgVolume(candles, i - 1, 15);
    const volMult = localAvgVol > 0 ? round2(bar.volume / localAvgVol) : 1.0;

    const isBullDisplacement =
      (body > 0 && absBody >= atr14 * 1.15) ||
      (twoBarMove >= atr14 * 1.65 && body > 0) ||
      (bosIndexSet.has(i) && body > 0);
    const isBearDisplacement =
      (body < 0 && absBody >= atr14 * 1.15) ||
      (twoBarMove <= -atr14 * 1.65 && body < 0) ||
      (bosIndexSet.has(i) && body < 0);

    if (isBullDisplacement) {
      let obIdx = -1;
      for (let k = i - 1; k >= Math.max(0, i - 4); k--) {
        if (candles[k].close < candles[k].open) {
          obIdx = k;
          break;
        }
      }
      if (obIdx === -1) {
        // Fallback: lowest-low base candle immediately before displacement
        let lowest = Infinity;
        for (let k = i - 1; k >= Math.max(0, i - 3); k--) {
          if (candles[k].low < lowest) {
            lowest = candles[k].low;
            obIdx = k;
          }
        }
      }
      if (obIdx >= 0) {
        const obCandle = candles[obIdx];
        const zoneLow = obCandle.low;
        const zoneHigh = Math.max(obCandle.open, obCandle.close, obCandle.high);
        if (zoneHigh > zoneLow && zoneHigh - zoneLow <= atr14 * 3.8) {
          let status: ObZone['status'] = 'UNMITIGATED';
          let mitigatedIndex: number | null = null;
          for (let m = i + 1; m < n; m++) {
            if (candles[m].close < zoneLow) {
              status = 'MITIGATED';
              mitigatedIndex = m;
              break;
            }
            if (candles[m].low <= zoneHigh && candles[m].close >= zoneLow) {
              status = 'TESTED';
            }
          }
          const confirmedByBos =
            bosIndexSet.has(i) || bosIndexSet.has(i + 1) || bosIndexSet.has(i + 2);
          const confirmedByFvg = fvgBarSet.has(i) || fvgBarSet.has(i + 1);
          const dispPct = round2((Math.max(absBody, twoBarMove) / obCandle.close) * 100);
          const strengthScore = Math.min(
            99,
            Math.round(
              42 +
                Math.min(22, dispPct * 12) +
                Math.min(15, Math.max(0, (volMult - 1) * 14)) +
                (confirmedByBos ? 12 : 0) +
                (confirmedByFvg ? 8 : 0) +
                (status === 'UNMITIGATED' ? 4 : status === 'TESTED' ? 2 : -18)
            )
          );
          rawOrderBlocks.push({
            id: `ob_bull_${obIdx}`,
            type: 'BULLISH',
            status,
            startIndex: obIdx,
            endIndex: mitigatedIndex ?? lastIdx,
            startTime: obCandle.timestamp,
            startLabel: obCandle.dateLabel,
            high: round2(zoneHigh),
            low: round2(zoneLow),
            midpoint: round2((zoneHigh + zoneLow) / 2),
            displacementPct: dispPct,
            volumeMultiplier: volMult,
            strengthScore: Math.max(20, strengthScore),
            mitigatedIndex,
            confirmedByBos,
            confirmedByFvg,
          });
        }
      }
    } else if (isBearDisplacement) {
      let obIdx = -1;
      for (let k = i - 1; k >= Math.max(0, i - 4); k--) {
        if (candles[k].close > candles[k].open) {
          obIdx = k;
          break;
        }
      }
      if (obIdx === -1) {
        let highest = -Infinity;
        for (let k = i - 1; k >= Math.max(0, i - 3); k--) {
          if (candles[k].high > highest) {
            highest = candles[k].high;
            obIdx = k;
          }
        }
      }
      if (obIdx >= 0) {
        const obCandle = candles[obIdx];
        const zoneHigh = obCandle.high;
        const zoneLow = Math.min(obCandle.open, obCandle.close, obCandle.low);
        if (zoneHigh > zoneLow && zoneHigh - zoneLow <= atr14 * 3.8) {
          let status: ObZone['status'] = 'UNMITIGATED';
          let mitigatedIndex: number | null = null;
          for (let m = i + 1; m < n; m++) {
            if (candles[m].close > zoneHigh) {
              status = 'MITIGATED';
              mitigatedIndex = m;
              break;
            }
            if (candles[m].high >= zoneLow && candles[m].close <= zoneHigh) {
              status = 'TESTED';
            }
          }
          const confirmedByBos =
            bosIndexSet.has(i) || bosIndexSet.has(i + 1) || bosIndexSet.has(i + 2);
          const confirmedByFvg = fvgBarSet.has(i) || fvgBarSet.has(i + 1);
          const dispPct = round2((Math.max(absBody, Math.abs(twoBarMove)) / obCandle.close) * 100);
          const strengthScore = Math.min(
            99,
            Math.round(
              42 +
                Math.min(22, dispPct * 12) +
                Math.min(15, Math.max(0, (volMult - 1) * 14)) +
                (confirmedByBos ? 12 : 0) +
                (confirmedByFvg ? 8 : 0) +
                (status === 'UNMITIGATED' ? 4 : status === 'TESTED' ? 2 : -18)
            )
          );
          rawOrderBlocks.push({
            id: `ob_bear_${obIdx}`,
            type: 'BEARISH',
            status,
            startIndex: obIdx,
            endIndex: mitigatedIndex ?? lastIdx,
            startTime: obCandle.timestamp,
            startLabel: obCandle.dateLabel,
            high: round2(zoneHigh),
            low: round2(zoneLow),
            midpoint: round2((zoneHigh + zoneLow) / 2),
            displacementPct: dispPct,
            volumeMultiplier: volMult,
            strengthScore: Math.max(20, strengthScore),
            mitigatedIndex,
            confirmedByBos,
            confirmedByFvg,
          });
        }
      }
    }
  }

  // Deduplicate overlapping same-side OBs keeping fresher/stronger zone
  const dedupedObs: ObZone[] = [];
  for (const ob of rawOrderBlocks) {
    const overlapIdx = dedupedObs.findIndex(
      (existing) =>
        existing.type === ob.type &&
        existing.status === ob.status &&
        Math.abs(existing.midpoint - ob.midpoint) / Math.max(existing.midpoint, 1) < 0.0055
    );
    if (overlapIdx >= 0) {
      if (
        ob.startIndex > dedupedObs[overlapIdx].startIndex ||
        ob.strengthScore > dedupedObs[overlapIdx].strengthScore
      ) {
        dedupedObs[overlapIdx] = ob;
      }
    } else {
      dedupedObs.push(ob);
    }
  }

  // Keep up to 4 active Bullish, 4 active Bearish, plus 2 recent mitigated for history
  const activeBullObs = dedupedObs
    .filter((o) => o.type === 'BULLISH' && o.status !== 'MITIGATED')
    .sort((a, b) => b.startIndex - a.startIndex)
    .slice(0, 4);
  const activeBearObs = dedupedObs
    .filter((o) => o.type === 'BEARISH' && o.status !== 'MITIGATED')
    .sort((a, b) => b.startIndex - a.startIndex)
    .slice(0, 4);
  const mitigatedObs = dedupedObs
    .filter((o) => o.status === 'MITIGATED')
    .sort((a, b) => b.startIndex - a.startIndex)
    .slice(0, 2);

  const orderBlocks = [...activeBullObs, ...activeBearObs, ...mitigatedObs].sort(
    (a, b) => a.startIndex - b.startIndex
  );

  // 4. Liquidity Levels & Stop-Hunt Traps (PDH/PDL, ORH/ORL, EQH/EQL + Sweeps)
  const liquidityLevels: ObLiquidityLevel[] = [];
  let liquidityTrap: ObLiquidityTrapType = 'NONE';
  let liquidityTrapLabel = 'No active trap';

  // Previous day High/Low
  let pdh = -Infinity;
  let pdl = Infinity;
  let prevDayStart = -1;
  if (timeframe !== '1d' && sessionStartIdx > 0) {
    const prevDateKey = getIstDateKey(candles[sessionStartIdx - 1].timestamp);
    for (let i = sessionStartIdx - 1; i >= 0; i--) {
      if (getIstDateKey(candles[i].timestamp) === prevDateKey) {
        if (candles[i].high > pdh) pdh = candles[i].high;
        if (candles[i].low < pdl) pdl = candles[i].low;
        prevDayStart = i;
      } else {
        break;
      }
    }
  } else if (timeframe === '1d' && n >= 2) {
    pdh = candles[lastIdx - 1].high;
    pdl = candles[lastIdx - 1].low;
    prevDayStart = lastIdx - 1;
  }

  const checkLiquiditySweep = (
    price: number,
    isHighPool: boolean,
    fromIdx: number
  ): { swept: boolean; sweptIndex: number | null; isTrap: boolean } => {
    for (let k = Math.max(0, fromIdx); k < n; k++) {
      const b = candles[k];
      if (isHighPool && b.high > price) {
        return { swept: true, sweptIndex: k, isTrap: b.close < price };
      }
      if (!isHighPool && b.low < price) {
        return { swept: true, sweptIndex: k, isTrap: b.close > price };
      }
    }
    return { swept: false, sweptIndex: null, isTrap: false };
  };

  if (prevDayStart >= 0 && Number.isFinite(pdh) && Number.isFinite(pdl)) {
    const pdhSweep = checkLiquiditySweep(pdh, true, sessionStartIdx);
    liquidityLevels.push({
      id: 'liq_pdh',
      kind: pdhSweep.isTrap ? 'SWEEP_HIGH' : 'PDH',
      label: pdhSweep.isTrap ? 'PDH Bull Trap Sweep' : 'PDH Liquidity',
      price: round2(pdh),
      startIndex: Math.max(0, prevDayStart),
      swept: pdhSweep.swept,
      sweptIndex: pdhSweep.sweptIndex,
      isTrap: pdhSweep.isTrap,
    });
    const pdlSweep = checkLiquiditySweep(pdl, false, sessionStartIdx);
    liquidityLevels.push({
      id: 'liq_pdl',
      kind: pdlSweep.isTrap ? 'SWEEP_LOW' : 'PDL',
      label: pdlSweep.isTrap ? 'PDL Bear Trap Sweep' : 'PDL Liquidity',
      price: round2(pdl),
      startIndex: Math.max(0, prevDayStart),
      swept: pdlSweep.swept,
      sweptIndex: pdlSweep.sweptIndex,
      isTrap: pdlSweep.isTrap,
    });

    if (pdlSweep.isTrap && pdlSweep.sweptIndex !== null && lastIdx - pdlSweep.sweptIndex <= 18) {
      liquidityTrap = 'BEAR_TRAP_SWEEP';
      liquidityTrapLabel = `PDL swept & reclaimed (₹${round2(pdl)})`;
    } else if (
      pdhSweep.isTrap &&
      pdhSweep.sweptIndex !== null &&
      lastIdx - pdhSweep.sweptIndex <= 18
    ) {
      liquidityTrap = 'BULL_TRAP_SWEEP';
      liquidityTrapLabel = `PDH swept & rejected (₹${round2(pdh)})`;
    }
  }

  // Equal Highs (EQH) & Equal Lows (EQL) from fractal pivots
  const swingHighs = pivots.filter((p) => p.kind === 'HIGH').slice(-10);
  const swingLows = pivots.filter((p) => p.kind === 'LOW').slice(-10);

  for (let a = swingHighs.length - 1; a >= 1; a--) {
    const p2 = swingHighs[a];
    const p1 = swingHighs[a - 1];
    if (Math.abs(p2.price - p1.price) / Math.max(p1.price, 1) <= 0.0028) {
      const level = round2((p1.price + p2.price) / 2);
      const sw = checkLiquiditySweep(level, true, p2.index + 1);
      liquidityLevels.push({
        id: `liq_eqh_${p2.index}`,
        kind: sw.isTrap ? 'SWEEP_HIGH' : 'EQH',
        label: sw.isTrap ? 'EQH Bull Trap' : 'EQH Pool',
        price: level,
        startIndex: p1.index,
        swept: sw.swept,
        sweptIndex: sw.sweptIndex,
        isTrap: sw.isTrap,
      });
      if (sw.isTrap && sw.sweptIndex !== null && lastIdx - sw.sweptIndex <= 16) {
        liquidityTrap = 'BULL_TRAP_SWEEP';
        liquidityTrapLabel = `EQH stop-hunt rejection (₹${level})`;
      } else if (liquidityTrap === 'NONE' && !sw.swept && level > ltp) {
        liquidityTrap = 'EQH_POOL';
        liquidityTrapLabel = `Buy-side EQH pool at ₹${level}`;
      }
      break;
    }
  }

  for (let a = swingLows.length - 1; a >= 1; a--) {
    const p2 = swingLows[a];
    const p1 = swingLows[a - 1];
    if (Math.abs(p2.price - p1.price) / Math.max(p1.price, 1) <= 0.0028) {
      const level = round2((p1.price + p2.price) / 2);
      const sw = checkLiquiditySweep(level, false, p2.index + 1);
      liquidityLevels.push({
        id: `liq_eql_${p2.index}`,
        kind: sw.isTrap ? 'SWEEP_LOW' : 'EQL',
        label: sw.isTrap ? 'EQL Bear Trap' : 'EQL Pool',
        price: level,
        startIndex: p1.index,
        swept: sw.swept,
        sweptIndex: sw.sweptIndex,
        isTrap: sw.isTrap,
      });
      if (sw.isTrap && sw.sweptIndex !== null && lastIdx - sw.sweptIndex <= 16) {
        liquidityTrap = 'BEAR_TRAP_SWEEP';
        liquidityTrapLabel = `EQL stop-hunt reclaim (₹${level})`;
      } else if (liquidityTrap === 'NONE' && !sw.swept && level < ltp) {
        liquidityTrap = 'EQL_POOL';
        liquidityTrapLabel = `Sell-side EQL pool at ₹${level}`;
      }
      break;
    }
  }

  // 5. Directional Bias & Institutional Score
  const directionalMove = timeframe === '1d' ? dayChangePct : moveFromOpenPct;
  const structScore =
    lastStructureBreak === 'BOS_BULL' || lastStructureBreak === 'CHOCH_BULL'
      ? 12
      : lastStructureBreak === 'BOS_BEAR' || lastStructureBreak === 'CHOCH_BEAR'
        ? -12
        : 0;
  const compositePolarity =
    directionalMove * 10 +
    dayChangePct * 4 +
    structScore +
    (liquidityTrap === 'BEAR_TRAP_SWEEP' ? 10 : liquidityTrap === 'BULL_TRAP_SWEEP' ? -10 : 0);

  let bias: ObBias = 'NEUTRAL';
  if (compositePolarity >= 4) bias = 'BULLISH';
  else if (compositePolarity <= -4) bias = 'BEARISH';

  // Pick nearest aligned active Order Block
  const alignedObs =
    bias === 'BEARISH'
      ? activeBearObs
      : bias === 'BULLISH'
        ? activeBullObs
        : [...activeBullObs, ...activeBearObs];

  const candidatePool = alignedObs.length > 0 ? alignedObs : [...activeBullObs, ...activeBearObs];
  let activeOrderBlock: ObZone | null = null;
  let bestDist = Infinity;
  for (const ob of candidatePool) {
    const distPct = Math.abs(ltp - ob.midpoint) / Math.max(ltp, 1);
    if (distPct < bestDist) {
      bestDist = distPct;
      activeOrderBlock = ob;
    }
  }

  let inZoneNow = false;
  let distanceToZonePct: number | null = null;
  if (activeOrderBlock) {
    if (ltp >= activeOrderBlock.low && ltp <= activeOrderBlock.high) {
      inZoneNow = true;
      distanceToZonePct = 0;
    } else if (ltp > activeOrderBlock.high) {
      distanceToZonePct = round2(((ltp - activeOrderBlock.high) / ltp) * 100);
    } else {
      distanceToZonePct = round2(((activeOrderBlock.low - ltp) / ltp) * 100);
    }
  }

  // Compute transparent Institutional Score (0-100)
  const moveStrengthPts = Math.min(28, Math.abs(directionalMove) * 10);
  const cleanMovePts = Math.round(cleanMoveRatio * 20);
  const volPts = Math.min(12, Math.max(0, (volumeRatio - 0.8) * 10));
  const obPts = activeOrderBlock
    ? Math.round(activeOrderBlock.strengthScore * 0.22) +
      (inZoneNow ? 8 : distanceToZonePct !== null && distanceToZonePct <= 1.2 ? 5 : 0)
    : 4;
  const structureAligned =
    (bias === 'BULLISH' &&
      (lastStructureBreak === 'BOS_BULL' || lastStructureBreak === 'CHOCH_BULL')) ||
    (bias === 'BEARISH' &&
      (lastStructureBreak === 'BOS_BEAR' || lastStructureBreak === 'CHOCH_BEAR'));
  const trapAligned =
    (bias === 'BULLISH' && liquidityTrap === 'BEAR_TRAP_SWEEP') ||
    (bias === 'BEARISH' && liquidityTrap === 'BULL_TRAP_SWEEP');

  const institutionalScore = Math.max(
    18,
    Math.min(
      98,
      Math.round(
        18 +
          moveStrengthPts +
          cleanMovePts +
          volPts +
          obPts +
          (structureAligned ? 7 : 0) +
          (trapAligned ? 8 : 0)
      )
    )
  );

  // 6. Auto-Computed Institutional Trade Plan (Entry, SL, Target 1/2, R:R)
  let tradePlan: ObTradePlan | null = null;
  const planOb = activeOrderBlock;
  if (planOb) {
    const isLong = planOb.type === 'BULLISH';
    const buffer = Math.max(atr14 * 0.25, planOb.midpoint * 0.0015);
    const entryLow = planOb.low;
    const entryHigh = planOb.high;
    const entryMid = planOb.midpoint;
    const stopLoss = isLong
      ? round2(Math.max(0.05, entryLow - buffer))
      : round2(entryHigh + buffer);
    const riskPerShare = Math.max(Math.abs(entryMid - stopLoss), ltp * 0.003);

    const t1 = isLong
      ? round2(entryMid + riskPerShare * 2.0)
      : round2(Math.max(0.05, entryMid - riskPerShare * 2.0));

    // Look for opposing liquidity pool or opposing OB for Target 2
    let t2 = isLong
      ? round2(entryMid + riskPerShare * 3.2)
      : round2(Math.max(0.05, entryMid - riskPerShare * 3.2));
    if (isLong) {
      const upperTargets = [
        ...liquidityLevels.filter((l) => l.price > t1).map((l) => l.price),
        ...activeBearObs.filter((o) => o.low > t1).map((o) => o.low),
      ].sort((a, b) => a - b);
      if (upperTargets.length > 0) {
        t2 = round2(upperTargets[0]);
      }
    } else {
      const lowerTargets = [
        ...liquidityLevels.filter((l) => l.price < t1 && l.price > 0).map((l) => l.price),
        ...activeBullObs.filter((o) => o.high < t1).map((o) => o.high),
      ].sort((a, b) => b - a);
      if (lowerTargets.length > 0) {
        t2 = round2(lowerTargets[0]);
      }
    }

    const riskPct = round2((riskPerShare / entryMid) * 100);
    const reward1Pct = round2((Math.abs(t1 - entryMid) / entryMid) * 100);
    const reward2Pct = round2((Math.abs(t2 - entryMid) / entryMid) * 100);
    const rr1 = round2(Math.abs(t1 - entryMid) / riskPerShare);
    const rr2 = round2(Math.abs(t2 - entryMid) / riskPerShare);

    tradePlan = {
      direction: isLong ? 'LONG' : 'SHORT',
      entryLow,
      entryHigh,
      entryMid,
      stopLoss,
      target1: t1,
      target2: t2,
      riskPct,
      reward1Pct,
      reward2Pct,
      riskReward1: rr1,
      riskReward2: rr2,
      basisLabel: `${planOb.status === 'UNMITIGATED' ? 'Fresh' : 'Tested'} ${isLong ? 'Bullish' : 'Bearish'} OB (${planOb.startLabel})`,
    };
  }

  return {
    ltp,
    openPrice: round2(openPrice),
    prevClose,
    dayChangePct,
    moveFromOpenPct,
    cleanMoveRatio,
    volumeRatio,
    atr14,
    bias,
    institutionalScore,
    orderBlocks,
    activeOrderBlock,
    distanceToZonePct,
    inZoneNow,
    fairValueGaps: chartFvgs,
    liquidityLevels: liquidityLevels.slice(0, 6),
    liquidityTrap,
    liquidityTrapLabel,
    structureBreaks: recentBreaks,
    lastStructureBreak,
    tradePlan,
  };
}
