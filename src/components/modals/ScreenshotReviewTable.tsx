import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { Exchange, ParsedScreenshotHolding } from '../../types/market';
import { formatINR, formatPercent } from '../../utils/portfolioAnalytics';

export interface EditableParsedRow extends ParsedScreenshotHolding {
  included: boolean;
}

interface ScreenshotReviewTableProps {
  brokerDetected: string | null;
  warnings: string[];
  rows: EditableParsedRow[];
  onResetAll: () => void;
  onUpdateRow: (tempId: string, patch: Partial<EditableParsedRow>) => void;
}

export function ScreenshotReviewTable({
  brokerDetected,
  warnings,
  rows,
  onResetAll,
  onUpdateRow,
}: ScreenshotReviewTableProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg px-4 py-3">
        <div className="text-xs text-slate-700">
          Detected Source: <span className="font-semibold text-slate-900">{brokerDetected}</span>
          <span className="mx-2 text-slate-400">·</span>
          <span>{rows.length} holdings parsed &amp; cross-checked</span>
        </div>
        <button
          type="button"
          onClick={onResetAll}
          className="text-xs font-medium text-blue-700 hover:underline"
        >
          Upload Another File
        </button>
      </div>

      {warnings.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-900 space-y-1">
          {warnings.map((w, i) => (
            <div key={i} className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      <div className="border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
              <th className="py-2.5 px-3 w-10">Use</th>
              <th className="py-2.5 px-3">Source Name -&gt; Resolved NSE/BSE Symbol</th>
              <th className="py-2.5 px-3 text-right">Qty</th>
              <th className="py-2.5 px-3 text-right">Avg Buy (₹)</th>
              <th className="py-2.5 px-3 text-right">File LTP vs Live LTP</th>
              <th className="py-2.5 px-3">Fact Check</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {rows.map((row) => (
              <tr key={row.tempId} className="hover:bg-slate-50/70">
                <td className="py-2.5 px-3">
                  <input
                    type="checkbox"
                    checked={row.included}
                    onChange={(e) => onUpdateRow(row.tempId, { included: e.target.checked })}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                </td>
                <td className="py-2.5 px-3 min-w-[230px]">
                  <div className="text-[11px] text-slate-500 mb-1">Source: {row.rawName}</div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={row.resolvedSymbol}
                      onChange={(e) =>
                        onUpdateRow(row.tempId, {
                          resolvedSymbol: e.target.value.toUpperCase(),
                        })
                      }
                      className="w-36 px-2 py-1 text-xs font-mono-tabular font-semibold border border-slate-200 rounded bg-white"
                    />
                    <select
                      value={row.exchange}
                      onChange={(e) =>
                        onUpdateRow(row.tempId, {
                          exchange: e.target.value as Exchange,
                        })
                      }
                      className="px-2 py-1 text-xs border border-slate-200 rounded bg-white"
                    >
                      <option value="NSE">NSE</option>
                      <option value="BSE">BSE</option>
                    </select>
                  </div>
                </td>
                <td className="py-2.5 px-3 text-right">
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    value={row.quantity}
                    onChange={(e) => onUpdateRow(row.tempId, { quantity: Number(e.target.value) })}
                    className="w-20 px-2 py-1 text-right font-mono-tabular border border-slate-200 rounded bg-white"
                  />
                </td>
                <td className="py-2.5 px-3 text-right">
                  <input
                    type="number"
                    step="0.05"
                    min="0.05"
                    value={row.avgBuyPrice}
                    onChange={(e) =>
                      onUpdateRow(row.tempId, { avgBuyPrice: Number(e.target.value) })
                    }
                    className="w-24 px-2 py-1 text-right font-mono-tabular border border-slate-200 rounded bg-white"
                  />
                </td>
                <td className="py-2.5 px-3 text-right font-mono-tabular">
                  <div className="text-slate-900 font-medium">
                    {row.livePrice ? formatINR(row.livePrice) : '—'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    File: {row.screenshotLtp ? formatINR(row.screenshotLtp) : 'N/A'}
                    {row.priceDeviationPct !== null && (
                      <span className="ml-1">({formatPercent(row.priceDeviationPct)})</span>
                    )}
                  </div>
                </td>
                <td className="py-2.5 px-3">
                  {row.verified ? (
                    <span className="inline-flex items-center gap-1 text-green-700 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verified ({row.confidence})
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Check Ticker
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
