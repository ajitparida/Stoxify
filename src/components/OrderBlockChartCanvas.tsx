import { useMemo, useState } from 'react';
import type { ObChartResponse } from '../types/market';

export interface SmcLayerVisibility {
  orderBlocks: boolean;
  liquidityTraps: boolean;
  fvg: boolean;
  structureBreaks: boolean;
  tradePlan: boolean;
}

interface OrderBlockChartCanvasProps {
  chart: ObChartResponse;
  visibleBars: number;
  layers: SmcLayerVisibility;
  theme?: 'dark' | 'light';
  compact?: boolean;
  isBeginner?: boolean;
}

export function OrderBlockChartCanvas({
  chart,
  visibleBars,
  layers,
  theme = 'dark',
  compact = false,
  isBeginner = false,
}: OrderBlockChartCanvasProps) {
  const [hoverLocalIdx, setHoverLocalIdx] = useState<number | null>(null);

  const SVG_W = compact ? 760 : 1020;
  const SVG_H = compact ? 340 : 460;
  const PAD_L = 14;
  const PAD_R = 78;
  const PAD_T = 26;
  const PAD_B = 30;
  const VOL_H = compact ? 42 : 56;

  const isDark = theme === 'dark';

  const palette = useMemo(
    () =>
      isDark
        ? {
            bg: '#0b1220',
            grid: 'rgba(148, 163, 184, 0.11)',
            divider: 'rgba(148, 163, 184, 0.18)',
            axisText: '#94a3b8',
            bullCandle: '#10b981',
            bearCandle: '#f43f5e',
            bullVol: 'rgba(16, 185, 129, 0.25)',
            bearVol: 'rgba(244, 63, 94, 0.24)',
            bullObFill: 'rgba(16, 185, 129, 0.16)',
            bullObStroke: 'rgba(52, 211, 153, 0.72)',
            bullObText: '#6ee7b7',
            bearObFill: 'rgba(244, 63, 94, 0.15)',
            bearObStroke: 'rgba(251, 113, 133, 0.72)',
            bearObText: '#fda4af',
            mitFill: 'rgba(148, 163, 184, 0.07)',
            mitStroke: 'rgba(148, 163, 184, 0.26)',
            fvgBullFill: 'rgba(99, 102, 241, 0.13)',
            fvgBullStroke: 'rgba(129, 140, 248, 0.36)',
            fvgBearFill: 'rgba(192, 132, 252, 0.11)',
            fvgBearStroke: 'rgba(192, 132, 252, 0.34)',
            fvgText: '#a5b4fc',
            trapColor: '#fbbf24',
            liqColor: '#38bdf8',
            bosBull: '#2dd4bf',
            bosBear: '#fb7185',
            ltpLine: '#e2e8f0',
            ltpBg: '#f8fafc',
            ltpText: '#0f172a',
            crosshair: 'rgba(203, 213, 225, 0.48)',
            crosshairBg: '#1e293b',
            crosshairText: '#f8fafc',
            entryLine: '#60a5fa',
            riskFill: 'rgba(244, 63, 94, 0.11)',
            riskStroke: 'rgba(244, 63, 94, 0.55)',
            rewardFill: 'rgba(16, 185, 129, 0.11)',
            rewardStroke: 'rgba(16, 185, 129, 0.55)',
            t1Text: '#34d399',
            slText: '#fb7185',
          }
        : {
            bg: '#ffffff',
            grid: '#edf2f7',
            divider: '#e2e8f0',
            axisText: '#64748b',
            bullCandle: '#16a34a',
            bearCandle: '#dc2626',
            bullVol: 'rgba(22, 163, 74, 0.26)',
            bearVol: 'rgba(220, 38, 38, 0.24)',
            bullObFill: 'rgba(22, 163, 74, 0.14)',
            bullObStroke: 'rgba(21, 128, 61, 0.72)',
            bullObText: '#166534',
            bearObFill: 'rgba(220, 38, 38, 0.13)',
            bearObStroke: 'rgba(185, 28, 28, 0.72)',
            bearObText: '#991b1b',
            mitFill: 'rgba(148, 163, 184, 0.10)',
            mitStroke: 'rgba(100, 116, 139, 0.34)',
            fvgBullFill: 'rgba(79, 70, 229, 0.09)',
            fvgBullStroke: 'rgba(79, 70, 229, 0.32)',
            fvgBearFill: 'rgba(147, 51, 234, 0.09)',
            fvgBearStroke: 'rgba(147, 51, 234, 0.32)',
            fvgText: '#4338ca',
            trapColor: '#d97706',
            liqColor: '#0284c7',
            bosBull: '#0f766e',
            bosBear: '#be123c',
            ltpLine: '#0f172a',
            ltpBg: '#0f172a',
            ltpText: '#ffffff',
            crosshair: '#64748b',
            crosshairBg: '#0f172a',
            crosshairText: '#ffffff',
            entryLine: '#1d4ed8',
            riskFill: 'rgba(220, 38, 38, 0.08)',
            riskStroke: 'rgba(220, 38, 38, 0.48)',
            rewardFill: 'rgba(22, 163, 74, 0.08)',
            rewardStroke: 'rgba(22, 163, 74, 0.52)',
            t1Text: '#15803d',
            slText: '#b91c1c',
          },
    [isDark]
  );

  const sliceInfo = useMemo(() => {
    const total = chart.candles.length;
    const count = Math.min(total, Math.max(25, visibleBars));
    const offset = Math.max(0, total - count);
    const candles = chart.candles.slice(offset);
    return { offset, count: candles.length, candles };
  }, [chart.candles, visibleBars]);

  const { offset, candles } = sliceInfo;
  const plotW = SVG_W - PAD_L - PAD_R;
  const pricePlotH = SVG_H - PAD_T - PAD_B - VOL_H - 10;
  const volTopY = PAD_T + pricePlotH + 10;

  const { minPrice, maxPrice, maxVol } = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    let mv = 1;
    for (const c of candles) {
      if (c.low < lo) lo = c.low;
      if (c.high > hi) hi = c.high;
      if (c.volume > mv) mv = c.volume;
    }

    if (layers.orderBlocks) {
      for (const ob of chart.orderBlocks) {
        if (ob.status === 'MITIGATED' && ob.endIndex < offset) continue;
        if (ob.low < lo && ob.low > lo * 0.92) lo = Math.min(lo, ob.low);
        if (ob.high > hi && ob.high < hi * 1.08) hi = Math.max(hi, ob.high);
      }
    }

    if (layers.tradePlan && chart.tradePlan) {
      const tp = chart.tradePlan;
      const candidatePrices = [tp.stopLoss, tp.target1, tp.entryLow, tp.entryHigh];
      for (const p of candidatePrices) {
        if (p > 0 && p >= lo * 0.88 && p <= hi * 1.12) {
          if (p < lo) lo = p;
          if (p > hi) hi = p;
        }
      }
    }

    if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) {
      lo = Math.max(1, chart.ltp * 0.98);
      hi = chart.ltp * 1.02;
    }
    const pad = (hi - lo) * 0.09;
    return { minPrice: lo - pad, maxPrice: hi + pad, maxVol: mv };
  }, [
    candles,
    chart.ltp,
    chart.orderBlocks,
    chart.tradePlan,
    layers.orderBlocks,
    layers.tradePlan,
    offset,
  ]);

  const stepX = plotW / Math.max(1, candles.length);
  const candleW = Math.max(2.4, Math.min(11, stepX * 0.66));

  const xOfLocal = (localIdx: number) => PAD_L + (localIdx + 0.5) * stepX;
  const yOfPrice = (price: number) => {
    const ratio = (maxPrice - price) / Math.max(0.0001, maxPrice - minPrice);
    return PAD_T + Math.max(0, Math.min(1, ratio)) * pricePlotH;
  };

  // Memoize all heavy static SVG layers so mouse hover crosshair updates at 60fps without re-diffing candles
  const staticChartLayers = useMemo(() => {
    const xOfGlobal = (globalIdx: number) => xOfLocal(globalIdx - offset);

    const yTicks: number[] = [];
    const steps = compact ? 5 : 6;
    for (let i = 0; i <= steps; i++) {
      yTicks.push(maxPrice - ((maxPrice - minPrice) * i) / steps);
    }

    const xTicks: Array<{ idx: number; label: string }> = [];
    const count = candles.length;
    if (count > 0) {
      const desired = compact ? 4 : 6;
      const stride = Math.max(1, Math.floor((count - 1) / desired));
      for (let i = 0; i < count; i += stride) {
        xTicks.push({ idx: i, label: candles[i].dateLabel });
      }
      if (xTicks[xTicks.length - 1]?.idx !== count - 1) {
        xTicks.push({ idx: count - 1, label: candles[count - 1].dateLabel });
      }
    }

    // Track occupied label Y positions on right side to avoid overlapping text labels
    const usedLabelYs: number[] = [];
    const reserveLabelY = (y: number, minGap = 13): boolean => {
      if (usedLabelYs.some((prev) => Math.abs(prev - y) < minGap)) return false;
      usedLabelYs.push(y);
      return true;
    };

    return (
      <>
        {/* Horizontal Price Gridlines & Right Price Axis */}
        {yTicks.map((tick, idx) => {
          const y = yOfPrice(tick);
          return (
            <g key={`yt_${idx}`}>
              <line
                x1={PAD_L}
                y1={y}
                x2={SVG_W - PAD_R}
                y2={y}
                stroke={palette.grid}
                strokeWidth={1}
              />
              <text
                x={SVG_W - PAD_R + 7}
                y={y + 3.5}
                fontSize="10"
                fill={palette.axisText}
                fontFamily="JetBrains Mono, monospace"
              >
                {tick.toFixed(tick >= 1000 ? 0 : 1)}
              </text>
            </g>
          );
        })}

        {/* Volume Separator */}
        <line
          x1={PAD_L}
          y1={volTopY - 4}
          x2={SVG_W - PAD_R}
          y2={volTopY - 4}
          stroke={palette.divider}
          strokeWidth={1}
        />

        {/* LAYER 1: Fair Value Gaps (Unfilled highlighted, filled subtle) */}
        {layers.fvg &&
          chart.fairValueGaps.map((fvg) => {
            const startLocal = Math.max(0, fvg.startIndex - offset);
            const endLocal =
              fvg.filled && fvg.filledIndex !== null
                ? Math.min(candles.length - 1, fvg.filledIndex - offset)
                : candles.length - 1;
            if (endLocal < 0 || startLocal >= candles.length) return null;
            const x1 = xOfLocal(startLocal);
            const x2 = xOfLocal(endLocal) + stepX * 0.4;
            const yTop = yOfPrice(fvg.top);
            const yBot = yOfPrice(fvg.bottom);
            const h = Math.max(2, yBot - yTop);
            return (
              <g key={fvg.id}>
                <rect
                  x={x1}
                  y={yTop}
                  width={Math.max(4, x2 - x1)}
                  height={h}
                  fill={fvg.type === 'BULLISH' ? palette.fvgBullFill : palette.fvgBearFill}
                  stroke={fvg.type === 'BULLISH' ? palette.fvgBullStroke : palette.fvgBearStroke}
                  strokeWidth={0.7}
                  strokeDasharray={fvg.filled ? '2 2' : undefined}
                />
                {!fvg.filled && h >= 10 && !compact && (
                  <text
                    x={x1 + 4}
                    y={yTop + Math.min(11, h - 2)}
                    fontSize="8.5"
                    fill={palette.fvgText}
                    fontWeight="600"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {isBeginner ? 'Price Gap' : 'FVG'}
                  </text>
                )}
              </g>
            );
          })}

        {/* LAYER 2: Institutional Order Blocks (Historical boxes stay clean; labels restricted to active setups) */}
        {layers.orderBlocks &&
          chart.orderBlocks.map((ob) => {
            const endGlobal =
              ob.status === 'MITIGATED' && ob.mitigatedIndex !== null
                ? ob.mitigatedIndex
                : chart.candles.length - 1;
            if (endGlobal < offset) return null;
            const startLocal = Math.max(0, ob.startIndex - offset);
            const endLocal = Math.min(candles.length - 1, endGlobal - offset);
            const x1 = Math.max(PAD_L, xOfLocal(startLocal) - candleW / 2);
            const x2 =
              ob.status === 'MITIGATED' ? xOfLocal(endLocal) + candleW / 2 : SVG_W - PAD_R;
            const yTop = yOfPrice(ob.high);
            const yBot = yOfPrice(ob.low);
            const h = Math.max(4, yBot - yTop);
            const isBull = ob.type === 'BULLISH';
            const isMitigated = ob.status === 'MITIGATED';

            const fill = isMitigated
              ? palette.mitFill
              : isBull
                ? palette.bullObFill
                : palette.bearObFill;
            const stroke = isMitigated
              ? palette.mitStroke
              : isBull
                ? palette.bullObStroke
                : palette.bearObStroke;
            const textFill = isBull ? palette.bullObText : palette.bearObText;
            const labelY = yTop > PAD_T + 14 ? yTop - 4 : yTop + 11;
            const showLabel = !isMitigated && reserveLabelY(labelY, 13);

            return (
              <g key={ob.id}>
                <rect
                  x={x1}
                  y={yTop}
                  width={Math.max(8, x2 - x1)}
                  height={h}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={isMitigated ? 0.7 : 1.15}
                  strokeDasharray={isMitigated ? '3 3' : undefined}
                />
                {!isMitigated && h >= 10 && (
                  <line
                    x1={x1}
                    y1={yOfPrice(ob.midpoint)}
                    x2={x2}
                    y2={yOfPrice(ob.midpoint)}
                    stroke={stroke}
                    strokeWidth={0.75}
                    strokeDasharray="3 3"
                    opacity={0.7}
                  />
                )}
                {showLabel && (
                  <text
                    x={Math.max(x1 + 5, SVG_W - PAD_R - (isBeginner ? 138 : 118))}
                    y={labelY}
                    fontSize="9.5"
                    fontWeight="600"
                    fill={textFill}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {isBeginner
                      ? isBull
                        ? 'Buyer Zone'
                        : 'Seller Zone'
                      : isBull
                        ? 'Bull OB'
                        : 'Bear OB'}{' '}
                    · {ob.status === 'UNMITIGATED' ? 'Fresh' : 'Tested'}
                  </text>
                )}
              </g>
            );
          })}

        {/* LAYER 3: Liquidity Pools & Stop-Hunt Traps */}
        {layers.liquidityTraps &&
          chart.liquidityLevels.map((liq) => {
            if (liq.price < minPrice || liq.price > maxPrice) return null;
            const y = yOfPrice(liq.price);
            const startLocal = Math.max(0, liq.startIndex - offset);
            const x1 = xOfLocal(startLocal);
            const x2 = SVG_W - PAD_R;
            const color = liq.isTrap ? palette.trapColor : palette.liqColor;
            const showLabel = (liq.isTrap || !compact) && reserveLabelY(y - 3, 12);
            return (
              <g key={liq.id}>
                <line
                  x1={x1}
                  y1={y}
                  x2={x2}
                  y2={y}
                  stroke={color}
                  strokeWidth={liq.isTrap ? 1.3 : 0.95}
                  strokeDasharray="5 4"
                  opacity={liq.isTrap ? 0.95 : 0.72}
                />
                {showLabel && (
                  <text
                    x={x1 + 4}
                    y={y - 3.5}
                    fontSize="8.8"
                    fontWeight="600"
                    fill={color}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {isBeginner
                      ? liq.isTrap
                        ? `Fakeout Trap (${liq.price.toFixed(1)})`
                        : `${liq.label.replace('PDH', 'Prev High').replace('PDL', 'Prev Low').replace('EQH', 'Equal Highs').replace('EQL', 'Equal Lows')} (${liq.price.toFixed(1)})`
                      : `${liq.label} (${liq.price.toFixed(1)})`}
                  </text>
                )}
                {liq.swept && liq.sweptIndex !== null && liq.sweptIndex >= offset && (
                  <circle
                    cx={xOfGlobal(liq.sweptIndex)}
                    cy={y}
                    r={4}
                    fill={color}
                    stroke={palette.bg}
                    strokeWidth={1.5}
                  />
                )}
              </g>
            );
          })}

        {/* LAYER 4: BOS & CHoCH Structural Breaks (restrict to latest 4 breaks for clean readability) */}
        {layers.structureBreaks &&
          chart.structureBreaks.slice(-4).map((sb) => {
            if (sb.breakIndex < offset) return null;
            const x1 = Math.max(PAD_L, xOfGlobal(sb.pivotIndex));
            const x2 = xOfGlobal(sb.breakIndex);
            const y = yOfPrice(sb.price);
            const isBull = sb.kind === 'BOS_BULL' || sb.kind === 'CHOCH_BULL';
            const isChoch = sb.kind === 'CHOCH_BULL' || sb.kind === 'CHOCH_BEAR';
            const color = isBull ? palette.bosBull : palette.bosBear;
            const midX = (x1 + x2) / 2;
            return (
              <g key={sb.id}>
                <line
                  x1={x1}
                  y1={y}
                  x2={x2}
                  y2={y}
                  stroke={color}
                  strokeWidth={isChoch ? 1.35 : 1.05}
                  strokeDasharray={isChoch ? '2 2' : '4 2'}
                />
                <text
                  x={midX}
                  y={isBull ? y - 4 : y + 10}
                  textAnchor="middle"
                  fontSize="8.8"
                  fontWeight="700"
                  fill={color}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {isBeginner ? (isChoch ? 'Trend Flip' : 'Trend Break') : sb.label}
                </text>
              </g>
            );
          })}

        {/* LAYER 5: Automated Trade Plan (Entry / Stop-Loss / Target 1 Box) */}
        {layers.tradePlan &&
          chart.tradePlan &&
          (() => {
            const tp = chart.tradePlan;
            const boxX = Math.max(
              PAD_L + plotW * 0.74,
              xOfLocal(Math.max(0, candles.length - 14))
            );
            const boxW = SVG_W - PAD_R - boxX;
            const yEntry = yOfPrice(tp.entryMid);
            const yStop = yOfPrice(tp.stopLoss);
            const yT1 = yOfPrice(tp.target1);

            const riskTop = Math.min(yEntry, yStop);
            const riskH = Math.max(2, Math.abs(yStop - yEntry));
            const rewTop = Math.min(yEntry, yT1);
            const rewH = Math.max(2, Math.abs(yT1 - yEntry));

            return (
              <g>
                <rect
                  x={boxX}
                  y={riskTop}
                  width={boxW}
                  height={riskH}
                  fill={palette.riskFill}
                  stroke={palette.riskStroke}
                  strokeWidth={0.85}
                />
                <rect
                  x={boxX}
                  y={rewTop}
                  width={boxW}
                  height={rewH}
                  fill={palette.rewardFill}
                  stroke={palette.rewardStroke}
                  strokeWidth={0.85}
                />
                <line
                  x1={boxX}
                  y1={yEntry}
                  x2={SVG_W - PAD_R}
                  y2={yEntry}
                  stroke={palette.entryLine}
                  strokeWidth={1.3}
                />
                <text
                  x={boxX + 4}
                  y={yT1 + (tp.direction === 'LONG' ? 10 : -4)}
                  fontSize="8.8"
                  fontWeight="700"
                  fill={palette.t1Text}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {isBeginner ? 'Goal' : 'T1'} ₹{tp.target1.toFixed(1)} ({tp.riskReward1}R)
                </text>
                <text
                  x={boxX + 4}
                  y={yStop + (tp.direction === 'LONG' ? -4 : 10)}
                  fontSize="8.8"
                  fontWeight="700"
                  fill={palette.slText}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {isBeginner ? 'Stop' : 'SL'} ₹{tp.stopLoss.toFixed(1)}
                </text>
              </g>
            );
          })()}

        {/* LAYER 6: OHLC Candlesticks & Volume Histogram */}
        {candles.map((c, idx) => {
          const cx = xOfLocal(idx);
          const isUp = c.close >= c.open;
          const color = isUp ? palette.bullCandle : palette.bearCandle;
          const yHigh = yOfPrice(c.high);
          const yLow = yOfPrice(c.low);
          const yOpen = yOfPrice(c.open);
          const yClose = yOfPrice(c.close);
          const bodyTop = Math.min(yOpen, yClose);
          const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
          const volBarH = Math.max(1, (c.volume / maxVol) * (VOL_H - 6));

          return (
            <g key={`bar_${c.timestamp}_${idx}`}>
              <line x1={cx} y1={yHigh} x2={cx} y2={yLow} stroke={color} strokeWidth={1.15} />
              <rect
                x={cx - candleW / 2}
                y={bodyTop}
                width={candleW}
                height={bodyH}
                fill={color}
                rx={0.5}
              />
              <rect
                x={cx - candleW / 2}
                y={volTopY + (VOL_H - 6) - volBarH}
                width={candleW}
                height={volBarH}
                fill={isUp ? palette.bullVol : palette.bearVol}
              />
            </g>
          );
        })}

        {/* Live LTP Horizontal Price Tag */}
        {chart.ltp >= minPrice && chart.ltp <= maxPrice && (
          <g>
            <line
              x1={PAD_L}
              y1={yOfPrice(chart.ltp)}
              x2={SVG_W - PAD_R}
              y2={yOfPrice(chart.ltp)}
              stroke={palette.ltpLine}
              strokeWidth={0.9}
              strokeDasharray="2 3"
              opacity={0.55}
            />
            <rect
              x={SVG_W - PAD_R + 2}
              y={yOfPrice(chart.ltp) - 8.5}
              width={PAD_R - 6}
              height={17}
              rx={3}
              fill={palette.ltpBg}
            />
            <text
              x={SVG_W - PAD_R + 7}
              y={yOfPrice(chart.ltp) + 3.5}
              fontSize="9.5"
              fontWeight="700"
              fill={palette.ltpText}
              fontFamily="JetBrains Mono, monospace"
            >
              {chart.ltp.toFixed(1)}
            </text>
          </g>
        )}

        {/* X-Axis Timestamps */}
        {xTicks.map((t) => (
          <text
            key={`xt_${t.idx}`}
            x={xOfLocal(t.idx)}
            y={SVG_H - 8}
            textAnchor="middle"
            fontSize="9.5"
            fill={palette.axisText}
            fontFamily="JetBrains Mono, monospace"
          >
            {t.label}
          </text>
        ))}
      </>
    );
  }, [
    SVG_H,
    SVG_W,
    VOL_H,
    candleW,
    candles,
    chart,
    compact,
    isBeginner,
    layers,
    maxPrice,
    maxVol,
    minPrice,
    offset,
    palette,
    plotW,
    pricePlotH,
    stepX,
    volTopY,
  ]);

  const hoveredCandle =
    hoverLocalIdx !== null && hoverLocalIdx >= 0 && hoverLocalIdx < candles.length
      ? candles[hoverLocalIdx]
      : null;

  const latestCandle = candles[candles.length - 1] ?? null;
  const activeDisplayCandle = hoveredCandle ?? latestCandle;

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * SVG_W;
    const rawIdx = Math.floor((relX - PAD_L) / stepX);
    if (rawIdx >= 0 && rawIdx < candles.length) {
      if (rawIdx !== hoverLocalIdx) setHoverLocalIdx(rawIdx);
    } else if (hoverLocalIdx !== null) {
      setHoverLocalIdx(null);
    }
  };

  return (
    <div
      className={`rounded-xl border overflow-hidden ${
        isDark ? 'bg-[#0b1220] border-slate-800' : 'bg-white border-slate-200'
      }`}
    >
      {/* Inline Top OHLCV & Legend Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b text-[11px] ${
          isDark
            ? 'border-slate-800/90 text-slate-300 bg-[#0e172a]'
            : 'border-slate-100 text-slate-600 bg-slate-50/70'
        }`}
      >
        {activeDisplayCandle ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono-tabular">
            <span className={`font-sans font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
              {activeDisplayCandle.dateLabel}
            </span>
            <span>
              O{' '}
              <strong className={isDark ? 'text-slate-100' : 'text-slate-900'}>
                {activeDisplayCandle.open.toFixed(2)}
              </strong>
            </span>
            <span>
              H{' '}
              <strong className={isDark ? 'text-emerald-400' : 'text-emerald-700'}>
                {activeDisplayCandle.high.toFixed(2)}
              </strong>
            </span>
            <span>
              L{' '}
              <strong className={isDark ? 'text-rose-400' : 'text-red-700'}>
                {activeDisplayCandle.low.toFixed(2)}
              </strong>
            </span>
            <span>
              C{' '}
              <strong
                className={
                  activeDisplayCandle.close >= activeDisplayCandle.open
                    ? isDark
                      ? 'text-emerald-400'
                      : 'text-emerald-700'
                    : isDark
                      ? 'text-rose-400'
                      : 'text-red-700'
                }
              >
                {activeDisplayCandle.close.toFixed(2)}
              </strong>
            </span>
            <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>
              Vol {activeDisplayCandle.volume.toLocaleString('en-IN')}
            </span>
          </div>
        ) : (
          <span>No bars available</span>
        )}

        <div
          className={`hidden md:flex items-center gap-3 text-[10.5px] ${
            isDark ? 'text-slate-400' : 'text-slate-500'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-emerald-500/25 border border-emerald-400/80 inline-block" />
            {isBeginner ? 'Buyer Zone' : 'Bull OB'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-rose-500/25 border border-rose-400/80 inline-block" />
            {isBeginner ? 'Seller Zone' : 'Bear OB'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-indigo-500/20 border border-indigo-400/70 inline-block" />
            {isBeginner ? 'Price Gap' : 'FVG'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 border-t border-dashed border-amber-400 inline-block" />
            {isBeginner ? 'Fakeout / Levels' : 'Trap / Liq'}
          </span>
        </div>
      </div>

      {/* High-FPS SVG Candlestick & SMC Overlay Viewport */}
      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className={`w-full h-auto block select-none ${compact ? 'min-w-[540px]' : 'min-w-[680px]'}`}
          style={{ backgroundColor: palette.bg }}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverLocalIdx(null)}
        >
          {staticChartLayers}

          {/* Lightweight Hover Crosshair Layer */}
          {hoveredCandle && hoverLocalIdx !== null && (
            <g pointerEvents="none">
              <line
                x1={xOfLocal(hoverLocalIdx)}
                y1={PAD_T}
                x2={xOfLocal(hoverLocalIdx)}
                y2={SVG_H - PAD_B}
                stroke={palette.crosshair}
                strokeWidth={0.9}
                strokeDasharray="3 3"
              />
              <line
                x1={PAD_L}
                y1={yOfPrice(hoveredCandle.close)}
                x2={SVG_W - PAD_R}
                y2={yOfPrice(hoveredCandle.close)}
                stroke={palette.crosshair}
                strokeWidth={0.9}
                strokeDasharray="3 3"
              />
              <rect
                x={SVG_W - PAD_R + 2}
                y={yOfPrice(hoveredCandle.close) - 8.5}
                width={PAD_R - 6}
                height={17}
                rx={3}
                fill={palette.crosshairBg}
              />
              <text
                x={SVG_W - PAD_R + 7}
                y={yOfPrice(hoveredCandle.close) + 3.5}
                fontSize="9.5"
                fontWeight="600"
                fill={palette.crosshairText}
                fontFamily="JetBrains Mono, monospace"
              >
                {hoveredCandle.close.toFixed(1)}
              </text>
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}
