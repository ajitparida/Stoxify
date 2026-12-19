import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Loader2, X } from 'lucide-react';
import type { ObJournalSetupType, ObTimeframe } from '../../types/market';
import { formatINR } from '../../utils/portfolioAnalytics';
import {
  computePnlAndR,
  todayIso,
  type JournalFormState,
  type JournalPrefill,
} from './orderBlockHelpers';

export interface OrderBlockJournalModalProps {
  isOpen: boolean;
  prefill: JournalPrefill | null;
  defaultSymbol: string;
  defaultCompanyName: string;
  defaultLtp: number | null;
  defaultTimeframe: ObTimeframe;
  onClose: () => void;
  onSaveJournalEntry: (input: {
    id?: string;
    symbol: string;
    ticker: string;
    companyName: string;
    direction: 'LONG' | 'SHORT';
    timeframe: ObTimeframe;
    setupType: ObJournalSetupType;
    entryPrice: number;
    stopLoss: number;
    targetPrice: number;
    exitPrice: number | null;
    quantity: number;
    status: 'OPEN' | 'CLOSED';
    realizedPnl: number;
    rMultiple: number;
    entryDate: string;
    exitDate?: string;
    thesis?: string;
    lesson?: string;
  }) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function OrderBlockJournalModal({
  isOpen,
  prefill,
  defaultSymbol,
  defaultCompanyName,
  defaultLtp,
  defaultTimeframe,
  onClose,
  onSaveJournalEntry,
  onNotify,
}: OrderBlockJournalModalProps) {
  const [journalForm, setJournalForm] = useState<JournalFormState>({
    symbol: 'RELIANCE.NS',
    ticker: 'RELIANCE',
    companyName: 'Reliance Industries Ltd',
    direction: 'LONG',
    timeframe: '15m',
    setupType: 'BULLISH_OB',
    entryPrice: '',
    stopLoss: '',
    targetPrice: '',
    exitPrice: '',
    quantity: '10',
    status: 'OPEN',
    entryDate: todayIso(),
    exitDate: '',
    thesis: '',
    lesson: '',
  });
  const [journalSaving, setJournalSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (prefill) {
      setJournalForm({
        id: prefill.id,
        symbol: prefill.symbol,
        ticker: prefill.ticker,
        companyName: prefill.companyName,
        direction: prefill.direction,
        timeframe: prefill.timeframe,
        setupType: prefill.setupType,
        entryPrice: String(prefill.entryPrice),
        stopLoss: String(prefill.stopLoss),
        targetPrice: String(prefill.targetPrice),
        exitPrice: prefill.exitPrice ? String(prefill.exitPrice) : '',
        quantity: String(prefill.quantity ?? 10),
        status: prefill.status ?? 'OPEN',
        entryDate: prefill.entryDate || todayIso(),
        exitDate: prefill.exitDate || '',
        thesis: prefill.thesis || '',
        lesson: prefill.lesson || '',
      });
    } else {
      const sym = defaultSymbol || 'RELIANCE.NS';
      setJournalForm({
        symbol: sym,
        ticker: sym.replace(/\.(NS|BO)$/, ''),
        companyName: defaultCompanyName || 'NSE Equity',
        direction: 'LONG',
        timeframe: defaultTimeframe,
        setupType: 'BULLISH_OB',
        entryPrice: defaultLtp ? String(defaultLtp) : '',
        stopLoss: defaultLtp ? String(Number((defaultLtp * 0.985).toFixed(2))) : '',
        targetPrice: defaultLtp ? String(Number((defaultLtp * 1.03).toFixed(2))) : '',
        exitPrice: '',
        quantity: '10',
        status: 'OPEN',
        entryDate: todayIso(),
        exitDate: '',
        thesis: '',
        lesson: '',
      });
    }
  }, [isOpen, prefill, defaultSymbol, defaultCompanyName, defaultLtp, defaultTimeframe]);

  if (!isOpen) return null;

  const handleSubmitJournalForm = async (e: FormEvent) => {
    e.preventDefault();
    const entry = Number(journalForm.entryPrice);
    const stop = Number(journalForm.stopLoss);
    const target = Number(journalForm.targetPrice);
    const qty = Math.max(1, Number(journalForm.quantity) || 1);
    const exitVal = journalForm.exitPrice.trim() ? Number(journalForm.exitPrice) : null;

    if (!journalForm.symbol.trim() || !Number.isFinite(entry) || entry <= 0) {
      onNotify('Enter a valid symbol and positive entry price.', 'error');
      return;
    }
    if (!Number.isFinite(stop) || stop <= 0 || !Number.isFinite(target) || target <= 0) {
      onNotify('Stop-loss and target prices must be positive numbers.', 'error');
      return;
    }
    if (journalForm.status === 'CLOSED' && (!exitVal || exitVal <= 0)) {
      onNotify('Enter a valid exit price to mark the trade as CLOSED.', 'error');
      return;
    }

    const finalExit = journalForm.status === 'CLOSED' ? exitVal : null;
    const { realizedPnl, rMultiple } = computePnlAndR(
      journalForm.direction,
      entry,
      stop,
      finalExit,
      qty
    );

    const cleanSym = journalForm.symbol.trim().toUpperCase().includes('.')
      ? journalForm.symbol.trim().toUpperCase()
      : `${journalForm.symbol.trim().toUpperCase()}.NS`;

    setJournalSaving(true);
    try {
      await onSaveJournalEntry({
        id: journalForm.id,
        symbol: cleanSym,
        ticker: journalForm.ticker.trim().toUpperCase() || cleanSym.replace(/\.(NS|BO)$/, ''),
        companyName: journalForm.companyName.trim() || cleanSym.replace(/\.(NS|BO)$/, ''),
        direction: journalForm.direction,
        timeframe: journalForm.timeframe,
        setupType: journalForm.setupType,
        entryPrice: entry,
        stopLoss: stop,
        targetPrice: target,
        exitPrice: finalExit,
        quantity: qty,
        status: journalForm.status,
        realizedPnl,
        rMultiple,
        entryDate: journalForm.entryDate || todayIso(),
        exitDate: journalForm.status === 'CLOSED' ? journalForm.exitDate || todayIso() : '',
        thesis: journalForm.thesis.trim(),
        lesson: journalForm.lesson.trim(),
      });
      onClose();
    } finally {
      setJournalSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            {journalForm.id ? 'Update SMC Trade Journal Entry' : 'Log SMC Trade Entry'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-500 hover:text-slate-800 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmitJournalForm(e)} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-xs text-slate-700 space-y-1">
              <span className="font-medium">NSE Symbol</span>
              <input
                type="text"
                required
                disabled={Boolean(journalForm.id)}
                value={journalForm.symbol}
                onChange={(e) =>
                  setJournalForm((f) => ({
                    ...f,
                    symbol: e.target.value.toUpperCase(),
                    ticker: e.target.value.toUpperCase().replace(/\.(NS|BO)$/, ''),
                  }))
                }
                placeholder="RELIANCE.NS"
                className="w-full px-3 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg disabled:opacity-60"
              />
            </label>

            <label className="text-xs text-slate-700 space-y-1">
              <span className="font-medium">Direction</span>
              <select
                disabled={Boolean(journalForm.id)}
                value={journalForm.direction}
                onChange={(e) =>
                  setJournalForm((f) => ({
                    ...f,
                    direction: e.target.value as 'LONG' | 'SHORT',
                  }))
                }
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg disabled:opacity-60"
              >
                <option value="LONG">LONG</option>
                <option value="SHORT">SHORT</option>
              </select>
            </label>

            <label className="text-xs text-slate-700 space-y-1">
              <span className="font-medium">SMC Setup Tag</span>
              <select
                disabled={Boolean(journalForm.id)}
                value={journalForm.setupType}
                onChange={(e) =>
                  setJournalForm((f) => ({
                    ...f,
                    setupType: e.target.value as ObJournalSetupType,
                  }))
                }
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg disabled:opacity-60"
              >
                <option value="BULLISH_OB">Bullish OB Retest</option>
                <option value="BEARISH_OB">Bearish OB Retest</option>
                <option value="LIQUIDITY_SWEEP">Liquidity Sweep Reversal</option>
                <option value="FVG_BOS">FVG Fill + BOS</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="text-xs text-slate-700 space-y-1">
              <span className="font-medium">Entry (₹)</span>
              <input
                type="number"
                step="0.05"
                required
                value={journalForm.entryPrice}
                onChange={(e) => setJournalForm((f) => ({ ...f, entryPrice: e.target.value }))}
                className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg"
              />
            </label>
            <label className="text-xs text-slate-700 space-y-1">
              <span className="font-medium">Stop-Loss (₹)</span>
              <input
                type="number"
                step="0.05"
                required
                value={journalForm.stopLoss}
                onChange={(e) => setJournalForm((f) => ({ ...f, stopLoss: e.target.value }))}
                className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg"
              />
            </label>
            <label className="text-xs text-slate-700 space-y-1">
              <span className="font-medium">Target (₹)</span>
              <input
                type="number"
                step="0.05"
                required
                value={journalForm.targetPrice}
                onChange={(e) => setJournalForm((f) => ({ ...f, targetPrice: e.target.value }))}
                className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg"
              />
            </label>
            <label className="text-xs text-slate-700 space-y-1">
              <span className="font-medium">Quantity</span>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={journalForm.quantity}
                onChange={(e) => setJournalForm((f) => ({ ...f, quantity: e.target.value }))}
                className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-xs text-slate-700 space-y-1">
              <span className="font-medium">Trade Status</span>
              <select
                value={journalForm.status}
                onChange={(e) =>
                  setJournalForm((f) => ({
                    ...f,
                    status: e.target.value as 'OPEN' | 'CLOSED',
                  }))
                }
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="OPEN">OPEN</option>
                <option value="CLOSED">CLOSED</option>
              </select>
            </label>

            <label className="text-xs text-slate-700 space-y-1">
              <span className="font-medium">Exit Price (₹)</span>
              <input
                type="number"
                step="0.05"
                disabled={journalForm.status !== 'CLOSED'}
                value={journalForm.exitPrice}
                onChange={(e) => setJournalForm((f) => ({ ...f, exitPrice: e.target.value }))}
                placeholder={journalForm.status === 'CLOSED' ? 'Required' : 'When closed'}
                className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg disabled:opacity-50"
              />
            </label>

            <label className="text-xs text-slate-700 space-y-1">
              <span className="font-medium">Entry Date</span>
              <input
                type="date"
                required
                value={journalForm.entryDate}
                onChange={(e) => setJournalForm((f) => ({ ...f, entryDate: e.target.value }))}
                className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg"
              />
            </label>
          </div>

          {journalForm.status === 'CLOSED' &&
            Number(journalForm.exitPrice) > 0 &&
            (() => {
              const preview = computePnlAndR(
                journalForm.direction,
                Number(journalForm.entryPrice) || 0,
                Number(journalForm.stopLoss) || 0,
                Number(journalForm.exitPrice) || null,
                Number(journalForm.quantity) || 1
              );
              return (
                <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-xs font-mono-tabular">
                  <span className="font-sans text-slate-600">Calculated Outcome</span>
                  <span
                    className={`font-bold ${
                      preview.realizedPnl >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {preview.realizedPnl >= 0 ? '+' : ''}
                    {formatINR(preview.realizedPnl)} ({preview.rMultiple >= 0 ? '+' : ''}
                    {preview.rMultiple.toFixed(2)}R)
                  </span>
                </div>
              );
            })()}

          <label className="block text-xs text-slate-700 space-y-1">
            <span className="font-medium">
              Pre-Trade Thesis (Order Block &amp; Liquidity Context)
            </span>
            <textarea
              rows={2}
              maxLength={600}
              value={journalForm.thesis}
              onChange={(e) => setJournalForm((f) => ({ ...f, thesis: e.target.value }))}
              placeholder="e.g. PDL swept on 15m, strong Bullish BOS left unmitigated OB with FVG..."
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            />
          </label>

          <label className="block text-xs text-slate-700 space-y-1">
            <span className="font-medium">Post-Trade Execution Lesson</span>
            <textarea
              rows={2}
              maxLength={600}
              value={journalForm.lesson}
              onChange={(e) => setJournalForm((f) => ({ ...f, lesson: e.target.value }))}
              placeholder="e.g. Waited patiently for 50% OB equilibrium fill instead of chasing..."
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            />
          </label>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={journalSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {journalSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              {journalForm.id ? 'Save Changes' : 'Save to SMC Journal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
