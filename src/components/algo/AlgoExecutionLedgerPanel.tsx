import { AlertTriangle, CandlestickChart } from 'lucide-react';
import type {
  AlgoBacktestResult,
  AlgoOrderRecord,
  MarketQuote,
  PaperPositionSnapshot,
} from '../../types/market';
import { formatINR, formatPercent } from '../../utils/portfolioAnalytics';

interface AlgoExecutionLedgerPanelProps {
  ledgerTab: 'backtest' | 'positions' | 'orders';
  setLedgerTab: (tab: 'backtest' | 'positions' | 'orders') => void;
  orderStatusFilter: 'ALL' | 'FILLED' | 'BLOCKED_RISK_CAP';
  setOrderStatusFilter: (filter: 'ALL' | 'FILLED' | 'BLOCKED_RISK_CAP') => void;
  backtestResult: AlgoBacktestResult | null;
  openPositions: PaperPositionSnapshot[];
  orders: AlgoOrderRecord[];
  filteredOrders: AlgoOrderRecord[];
  quotes: Record<string, MarketQuote>;
  onClearOrders: () => Promise<void>;
  onSquareOffPosition: (pos: PaperPositionSnapshot) => Promise<void>;
  onInspectChart: (symbol: string, levels?: { stopLoss?: number; targetPrice?: number; avgBuyPrice?: number }) => void;
}

export function AlgoExecutionLedgerPanel({
  ledgerTab,
  setLedgerTab,
  orderStatusFilter,
  setOrderStatusFilter,
  backtestResult,
  openPositions,
  orders,
  filteredOrders,
  quotes,
  onClearOrders,
  onSquareOffPosition,
  onInspectChart,
}: AlgoExecutionLedgerPanelProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setLedgerTab('backtest')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              ledgerTab === 'backtest'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Backtest Trade Log ({backtestResult?.trades.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setLedgerTab('positions')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              ledgerTab === 'positions'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Live Paper Positions ({openPositions.length})
          </button>
          <button
            type="button"
            onClick={() => setLedgerTab('orders')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              ledgerTab === 'orders'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Paper Order Book ({orders.length})
          </button>
        </div>

        {ledgerTab === 'orders' && (
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['ALL', 'FILLED', 'BLOCKED_RISK_CAP'] as const).map((statusKey) => (
                <button
                  key={statusKey}
                  type="button"
                  onClick={() => setOrderStatusFilter(statusKey)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    orderStatusFilter === statusKey
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {statusKey === 'ALL'
                    ? 'All'
                    : statusKey === 'FILLED'
                    ? 'Filled'
                    : 'Risk Blocked'}
                </button>
              ))}
            </div>
            {orders.length > 0 && (
              <button
                type="button"
                onClick={() => void onClearOrders()}
                className="px-2.5 py-1.5 text-[11px] font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 whitespace-nowrap shrink-0"
              >
                Clear Order Log
              </button>
            )}
          </div>
        )}
      </div>

      {/* Tab 1: Historical Backtest Trades */}
      {ledgerTab === 'backtest' && (
        <div className="space-y-4">
          {backtestResult && backtestResult.guardrailEvents.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-1">
              <div className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Daily Loss Cap Circuit-Breakers Triggered During Simulation</span>
              </div>
              <div className="text-xs text-amber-800 space-y-0.5">
                {backtestResult.guardrailEvents.slice(0, 5).map((ev, i) => (
                  <div key={i}>
                    <span className="font-mono-tabular font-semibold">{ev.dateLabel}</span>: {ev.message}
                  </div>
                ))}
              </div>
            </div>
          )}

          {!backtestResult || backtestResult.trades.length === 0 ? (
            <div className="text-xs text-slate-500 py-8 text-center">
              No historical trades triggered for these entry rules in this timeframe. Try loosening RSI/DMA thresholds or switching to a 1Y window.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2 pr-3">Stock</th>
                    <th className="py-2 px-3">Entry Date</th>
                    <th className="py-2 px-3">Exit Date</th>
                    <th className="py-2 px-3 text-right">Qty</th>
                    <th className="py-2 px-3 text-right">Entry ₹</th>
                    <th className="py-2 px-3 text-right">Exit ₹</th>
                    <th className="py-2 px-3 text-right">Net P&L</th>
                    <th className="py-2 px-3 text-right">Return</th>
                    <th className="py-2 pl-3">Exit Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {backtestResult.trades.slice(0, 60).map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-3 font-semibold text-slate-900">
                        <button
                          type="button"
                          onClick={() => onInspectChart(t.symbol)}
                          className="hover:text-blue-700 inline-flex items-center gap-1"
                        >
                          <span>{t.ticker}</span>
                          <CandlestickChart className="w-3 h-3 text-slate-400" />
                        </button>
                      </td>
                      <td className="py-2.5 px-3 font-mono-tabular text-slate-600">{t.entryDate}</td>
                      <td className="py-2.5 px-3 font-mono-tabular text-slate-600">{t.exitDate}</td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-900">
                        {t.quantity}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-700">
                        {formatINR(t.entryPrice)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-700">
                        {formatINR(t.exitPrice)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono-tabular font-semibold ${
                          t.netPnl >= 0 ? 'text-green-700' : 'text-red-700'
                        }`}
                      >
                        {t.netPnl >= 0 ? '+' : ''}
                        {formatINR(t.netPnl)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono-tabular font-semibold ${
                          t.pnlPct >= 0 ? 'text-green-700' : 'text-red-700'
                        }`}
                      >
                        {formatPercent(t.pnlPct)}
                      </td>
                      <td className="py-2.5 pl-3 text-[11px] font-medium text-slate-700">
                        {t.exitReason.replace(/_/g, ' ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Live Paper Positions */}
      {ledgerTab === 'positions' && (
        <div>
          {openPositions.length === 0 ? (
            <div className="text-xs text-slate-500 py-8 text-center">
              No open simulated paper positions. Activate a strategy and click <strong>Scan Live Ticks</strong> when NSE market rules trigger.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2 pr-3">Stock / Bot</th>
                    <th className="py-2 px-3 text-right">Qty</th>
                    <th className="py-2 px-3 text-right">Avg Entry</th>
                    <th className="py-2 px-3 text-right">Live LTP</th>
                    <th className="py-2 px-3 text-right">Guardrail SL / Target</th>
                    <th className="py-2 px-3 text-right">Unrealized P&L</th>
                    <th className="py-2 pl-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {openPositions.map((pos) => {
                    const live = quotes[pos.symbol]?.price ?? pos.livePrice;
                    const mktVal = live * pos.quantity;
                    const uPnl = mktVal - pos.investedValue;
                    const uPct = pos.investedValue > 0 ? (uPnl / pos.investedValue) * 100 : 0;
                    return (
                      <tr key={`${pos.strategyId}_${pos.symbol}`} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-slate-900">{pos.ticker}</div>
                          <div className="text-[11px] text-slate-500">{pos.strategyName}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-900">
                          {pos.quantity}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-700">
                          {formatINR(pos.avgEntryPrice)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-slate-900">
                          {formatINR(live)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular text-[11px]">
                          <span className="text-red-700">{formatINR(pos.stopLossPrice)}</span>
                          <span className="text-slate-400"> / </span>
                          <span className="text-green-700">{formatINR(pos.targetPrice)}</span>
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono-tabular font-semibold ${
                            uPnl >= 0 ? 'text-green-700' : 'text-red-700'
                          }`}
                        >
                          {uPnl >= 0 ? '+' : ''}
                          {formatINR(uPnl)} ({formatPercent(uPct)})
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                onInspectChart(pos.symbol, {
                                  avgBuyPrice: pos.avgEntryPrice,
                                  stopLoss: pos.stopLossPrice,
                                  targetPrice: pos.targetPrice,
                                })
                              }
                              className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 rounded hover:bg-slate-200 whitespace-nowrap shrink-0"
                            >
                              Chart
                            </button>
                            <button
                              type="button"
                              onClick={() => void onSquareOffPosition(pos)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-red-800 bg-red-50 border border-red-200 rounded hover:bg-red-100 whitespace-nowrap shrink-0"
                            >
                              Square Off
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Paper Order Book */}
      {ledgerTab === 'orders' && (
        <div>
          {filteredOrders.length === 0 ? (
            <div className="text-xs text-slate-500 py-8 text-center">
              No simulated orders recorded yet. Activate a paper strategy to start logging fills and guardrail checks.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2 pr-3">Timestamp</th>
                    <th className="py-2 px-3">Strategy</th>
                    <th className="py-2 px-3">Stock</th>
                    <th className="py-2 px-3">Side / Status</th>
                    <th className="py-2 px-3 text-right">Qty</th>
                    <th className="py-2 px-3 text-right">Fill Price</th>
                    <th className="py-2 px-3 text-right">Realized P&L</th>
                    <th className="py-2 pl-3">Trigger / Guardrail Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredOrders.map((ord) => (
                    <tr key={ord.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-3 font-mono-tabular text-[11px] text-slate-600 whitespace-nowrap">
                        {new Date(ord.executedAtIso).toLocaleString('en-IN', {
                          timeZone: 'Asia/Kolkata',
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false,
                        })}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900">
                        {ord.strategyName}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tabular font-semibold text-slate-900">
                        {ord.symbol.replace(/\.(NS|BO)$/, '')}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            ord.status !== 'FILLED'
                              ? 'text-amber-800'
                              : ord.side === 'BUY'
                              ? 'text-blue-700'
                              : 'text-red-700'
                          }`}
                        >
                          {ord.side} · {ord.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-900">
                        {ord.quantity}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-800">
                        {formatINR(ord.price)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono-tabular font-semibold ${
                          ord.realizedPnl > 0
                            ? 'text-green-700'
                            : ord.realizedPnl < 0
                            ? 'text-red-700'
                            : 'text-slate-400'
                        }`}
                      >
                        {ord.side === 'SELL' && ord.status === 'FILLED'
                          ? `${ord.realizedPnl >= 0 ? '+' : ''}${formatINR(ord.realizedPnl)}`
                          : '—'}
                      </td>
                      <td className="py-2.5 pl-3 text-[11px] text-slate-600 max-w-xs">
                        {ord.triggerReason}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
