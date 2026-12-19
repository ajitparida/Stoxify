import { useMemo } from 'react';
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { BacktestCalibrationReport, BacktestRunResult } from '../../types/market';
import { formatNum, formatPlainPct } from './backtestFormatters';

interface BacktestCalibrationTabProps {
  runResult: BacktestRunResult;
  activeCalibration: BacktestCalibrationReport;
}

export function BacktestCalibrationTab({
  runResult,
  activeCalibration,
}: BacktestCalibrationTabProps) {
  const reliabilityChartData = useMemo(() => {
    return activeCalibration.buckets.map((b) => {
      const midpoint =
        b.minScore === 0 ? 35 : b.maxScore > 100 ? 90 : (b.minScore + b.maxScore) / 2;
      return {
        bucket: b.bucketLabel,
        ideal: midpoint,
        trainActual: b.trainActualWinRatePct,
        oosActual: b.oosActualWinRatePct,
        oosCalibrated: b.oosCalibratedProbPct,
        oosCount: b.oosCount,
        trainCount: b.trainCount,
      };
    });
  }, [activeCalibration]);

  return (
    <div className="space-y-6">
      {/* Calibration Quality Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">
            Train vs Out-of-Sample Split ({activeCalibration.horizonLabel})
          </div>
          <div className="text-xl font-bold font-mono-tabular text-slate-900 mt-1.5">
            {activeCalibration.trainSampleCount} / {activeCalibration.oosSampleCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Train ≤ {activeCalibration.trainCutoffDate} · OOS 2024–2026
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">
            OOS Brier Score (Lower is Better)
          </div>
          <div className="flex items-baseline gap-2 mt-1.5">
            <span className="text-xl font-bold font-mono-tabular text-blue-700">
              {activeCalibration.calibratedBrierScoreOos !== null
                ? activeCalibration.calibratedBrierScoreOos.toFixed(3)
                : '—'}
            </span>
            <span className="text-xs font-mono-tabular text-slate-500">
              Raw {activeCalibration.rawBrierScoreOos?.toFixed(3) ?? '—'}
            </span>
          </div>
          <div className="text-[11px] font-mono-tabular text-slate-500 mt-1">
            Log-Loss: {activeCalibration.calibratedLogLossOos?.toFixed(3) ?? '—'} (Raw{' '}
            {activeCalibration.rawLogLossOos?.toFixed(3) ?? '—'})
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">
            Expected Calibration Error (OOS ECE)
          </div>
          <div className="flex items-baseline gap-2 mt-1.5">
            <span className="text-xl font-bold font-mono-tabular text-green-700">
              {formatPlainPct(activeCalibration.calibratedEceOosPct)}
            </span>
            <span className="text-xs font-mono-tabular text-slate-500">
              Raw {formatPlainPct(activeCalibration.rawEceOosPct)}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Isotonic PAVA fitted strictly on Train ≤2023
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">
            OOS EXIT Signal Accuracy ({activeCalibration.exitSignalCountOos} calls)
          </div>
          <div className="flex items-baseline gap-2 mt-1.5">
            <span className="text-xl font-bold font-mono-tabular text-slate-900">
              {formatPlainPct(activeCalibration.exitUnderperformedNiftyRateOosPct)}
            </span>
            <span className="text-xs text-slate-500">lagged Nifty</span>
          </div>
          <div className="text-[11px] font-mono-tabular text-slate-500 mt-1">
            Negative return after EXIT:{' '}
            {formatPlainPct(activeCalibration.exitAvoidedNegativeRateOosPct)}
          </div>
        </div>
      </div>

      {/* Statistical Integrity & Survivorship Disclosure */}
      <div className="bg-amber-50/60 border border-amber-200/80 rounded-xl px-4 py-3 text-xs text-amber-950 leading-relaxed space-y-1">
        <div>
          <span className="font-semibold">Walk-Forward &amp; Look-Ahead Controls:</span> Historical
          signals (
          <span className="font-mono-tabular">
            {runResult.algorithmVersion ?? runResult.methodology}
          </span>
          ) exclude live Yahoo fundamentals; isotonic calibration is fitted strictly on{' '}
          <span className="font-mono-tabular">TRAIN ≤ {activeCalibration.trainCutoffDate}</span> and
          evaluated out-of-sample on{' '}
          <span className="font-mono-tabular">
            OOS ({runResult.portfolioMetrics.startDate.slice(0, 4)}–
            {runResult.portfolioMetrics.endDate.slice(0, 4)})
          </span>
          . Buckets with <span className="font-mono-tabular">OOS n &lt; 30</span> are automatically
          flagged as <span className="font-semibold">Low Validation</span> on live BUY cards.
        </div>
        <div className="text-amber-900">
          <span className="font-semibold">Survivorship Bias Caveat:</span>{' '}
          {runResult.survivorshipDisclosure ??
            'Active NSE universe only (Flagship 17 large-caps + user holdings from Yahoo Finance); delisted, suspended, and renamed historical equities are excluded.'}
        </div>
      </div>

      {/* Reliability Diagram */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Confidence Reliability Curve ({activeCalibration.horizonLabel} Horizon)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Compares raw confidence bucket midpoints (ideal diagonal) against empirical Train
              (≤2023) win rate, OOS (2024–2026) actual win rate, and Isotonic calibrated
              probability.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[11px] font-medium">
            <span className="flex items-center gap-1.5 text-slate-500">
              <span className="w-3 h-0.5 bg-slate-400 inline-block" /> Perfect Calibration
            </span>
            <span className="flex items-center gap-1.5 text-blue-700">
              <span className="w-3 h-0.5 bg-blue-700 inline-block" /> Isotonic Calibrated
            </span>
            <span className="flex items-center gap-1.5 text-green-700">
              <span className="w-3 h-0.5 bg-green-700 inline-block" /> OOS Actual (2024–26)
            </span>
            <span className="flex items-center gap-1.5 text-amber-700">
              <span className="w-3 h-0.5 bg-amber-600 inline-block" /> Train Actual (≤2023)
            </span>
          </div>
        </div>

        <div className="h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={reliabilityChartData}
              margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis
                dataKey="bucket"
                tick={{ fontSize: 11, fill: '#475569', fontFamily: 'JetBrains Mono' }}
                axisLine={{ stroke: '#CBD5E1' }}
                tickLine={false}
              />
              <YAxis
                domain={[0, 100]}
                tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'JetBrains Mono' }}
                tickFormatter={(v: number) => `${v}%`}
                axisLine={false}
                tickLine={false}
                width={46}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  borderColor: '#E2E8F0',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
                formatter={(val: unknown, name) => {
                  const key = String(name ?? '');
                  return [
                    val === null || val === undefined ? '—' : `${Number(val).toFixed(1)}%`,
                    key === 'ideal'
                      ? 'Ideal Diagonal'
                      : key === 'oosCalibrated'
                        ? 'Calibrated Win Odds'
                        : key === 'oosActual'
                          ? 'OOS Actual Win %'
                          : 'Train Actual Win %',
                  ];
                }}
              />
              <Line
                type="monotone"
                dataKey="ideal"
                stroke="#94A3B8"
                strokeDasharray="4 4"
                strokeWidth={1.5}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="trainActual"
                stroke="#D97706"
                strokeWidth={1.5}
                dot={{ r: 3 }}
                connectNulls
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="oosActual"
                stroke="#15803D"
                strokeWidth={2}
                dot={{ r: 4 }}
                connectNulls
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="oosCalibrated"
                stroke="#1D4ED8"
                strokeWidth={2.2}
                dot={{ r: 4 }}
                connectNulls
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Calibration Bucket Breakdown Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900">
            Bucket-Level Empirical Accuracy &amp; Wilson 95% Confidence Intervals
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-2.5 px-4">Confidence Bucket</th>
                <th className="py-2.5 px-3 text-right">Train n</th>
                <th className="py-2.5 px-3 text-right">Train Actual %</th>
                <th className="py-2.5 px-3 text-right">OOS n</th>
                <th className="py-2.5 px-3 text-right">OOS Raw Pred %</th>
                <th className="py-2.5 px-3 text-right">OOS Actual Win %</th>
                <th className="py-2.5 px-3 text-right">Calibrated Odds %</th>
                <th className="py-2.5 px-3 text-right">OOS 95% Wilson CI</th>
                <th className="py-2.5 px-4 text-right">OOS Excess vs Nifty</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeCalibration.buckets.map((b) => (
                <tr key={b.bucketLabel} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono-tabular font-bold text-slate-900">
                    {b.bucketLabel}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-600">
                    {b.trainCount}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-800">
                    {formatPlainPct(b.trainActualWinRatePct)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-600">
                    {b.oosCount}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-600">
                    {formatPlainPct(b.oosPredictedAvgPct)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-green-700">
                    {formatPlainPct(b.oosActualWinRatePct)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-tabular font-bold text-blue-700">
                    {formatPlainPct(b.oosCalibratedProbPct)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-500">
                    {b.oosCiLowPct !== null && b.oosCiHighPct !== null
                      ? `${b.oosCiLowPct.toFixed(0)}% – ${b.oosCiHighPct.toFixed(0)}%`
                      : '—'}
                  </td>
                  <td
                    className={`py-2.5 px-4 text-right font-mono-tabular font-semibold ${
                      (b.avgExcessReturnPct ?? 0) >= 0 ? 'text-green-700' : 'text-red-700'
                    }`}
                  >
                    {formatNum(b.avgExcessReturnPct)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
