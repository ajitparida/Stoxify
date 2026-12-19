import { useState } from 'react';
import { Loader2, X } from 'lucide-react';
import type { Exchange, ScreenshotParseResponse } from '../types/market';
import { apiFetch, readApiError } from '../utils/apiClient';
import {
  compressImageForUpload,
  formatBytesCompact,
  MAX_UPLOAD_PAYLOAD_BYTES,
} from '../utils/imageCompress';
import {
  ScreenshotUploadStep,
  type ImportMode,
  type SelectedCsvFile,
  type SelectedImageFile,
} from './modals/ScreenshotUploadStep';
import { ScreenshotReviewTable, type EditableParsedRow } from './modals/ScreenshotReviewTable';

interface ScreenshotImportModalProps {
  open: boolean;
  existingCount?: number;
  onClose: () => void;
  onImportConfirmed: (
    rows: Array<{
      symbol: string;
      companyName: string;
      exchange: Exchange;
      sector: string;
      quantity: number;
      avgBuyPrice: number;
      buyDate: string;
      notes: string;
    }>,
    options?: { replaceExisting?: boolean }
  ) => Promise<void>;
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsText(file);
  });
}

function isCsvFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    lower.endsWith('.csv') ||
    lower.endsWith('.tsv') ||
    file.type === 'text/csv' ||
    file.type === 'application/vnd.ms-excel'
  );
}

export function ScreenshotImportModal({
  open,
  existingCount = 0,
  onClose,
  onImportConfirmed,
}: ScreenshotImportModalProps) {
  const [mode, setMode] = useState<ImportMode>('csv');
  const [csvFile, setCsvFile] = useState<SelectedCsvFile | null>(null);
  const [csvRawText, setCsvRawText] = useState('');
  const [files, setFiles] = useState<SelectedImageFile[]>([]);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [brokerDetected, setBrokerDetected] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [rows, setRows] = useState<EditableParsedRow[]>([]);
  const [replaceExisting, setReplaceExisting] = useState(false);

  if (!open) return null;

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    const list = Array.from(fileList);

    const firstCsv = list.find(isCsvFile);
    if (firstCsv) {
      try {
        const text = await readFileAsText(firstCsv);
        setMode('csv');
        setCsvFile({ name: firstCsv.name, size: firstCsv.size, text });
        setCsvRawText('');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to read CSV file.');
      }
      return;
    }

    const imageCandidates = list.filter((f) => f.type.startsWith('image/'));
    if (imageCandidates.length === 0) {
      setError('Upload a Zerodha Kite .csv file or PNG, JPEG, or WebP screenshots.');
      return;
    }

    setMode('screenshots');
    const incoming = imageCandidates.slice(0, 15 - files.length);
    const loaded: SelectedImageFile[] = [];

    for (const file of incoming) {
      const compressed = await compressImageForUpload(file);
      loaded.push({
        id: `${file.name}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        mimeType: compressed.mimeType,
        base64: compressed.base64,
        previewUrl: compressed.previewUrl,
        sizeBytes: compressed.compressedBytes,
      });
    }
    const merged = [...files, ...loaded].slice(0, 15);
    const totalPayloadBytes = merged.reduce((sum, f) => sum + f.sizeBytes, 0);
    if (totalPayloadBytes > MAX_UPLOAD_PAYLOAD_BYTES) {
      setError(
        `Compressed batch size (${formatBytesCompact(totalPayloadBytes)}) exceeds the 3.9 MB upload limit. Remove a few screenshots or use Zerodha Kite CSV upload.`
      );
    }
    setFiles(merged);
  };

  const handleParseInput = async () => {
    setParsing(true);
    setError(null);
    setRows([]);

    try {
      let res: Response;
      if (mode === 'csv') {
        const textToParse = csvFile?.text || csvRawText;
        if (textToParse.trim().length < 10) {
          throw new Error('Upload a Zerodha Kite holdings .csv file or paste CSV rows first.');
        }
        res = await apiFetch('/api/portfolio/parse-csv', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            csvText: textToParse,
            fileName: csvFile?.name,
          }),
        });
      } else {
        if (files.length === 0) {
          throw new Error('Select at least one portfolio screenshot first.');
        }
        const totalPayloadBytes = files.reduce((sum, f) => sum + f.sizeBytes, 0);
        if (totalPayloadBytes > MAX_UPLOAD_PAYLOAD_BYTES) {
          throw new Error(
            `Compressed screenshots (${formatBytesCompact(totalPayloadBytes)}) exceed the 3.9 MB server limit. Please upload fewer screenshots per batch or use Zerodha Kite CSV.`
          );
        }
        res = await apiFetch('/api/portfolio/parse-screenshot', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            images: files.map((f) => ({
              mimeType: f.mimeType,
              data: f.base64,
              fileName: f.name,
            })),
          }),
        });
      }

      if (!res.ok) {
        throw new Error(
          await readApiError(
            res,
            mode === 'csv'
              ? 'Failed to parse equity CSV file.'
              : 'Failed to parse portfolio screenshot.'
          )
        );
      }

      const data = (await res.json()) as ScreenshotParseResponse;
      setBrokerDetected(data.brokerDetected);
      setWarnings(data.warnings || []);
      const parsedRows = (data.holdings || []).map((h) => ({
        ...h,
        included: true,
      }));
      setRows(parsedRows);
      setReplaceExisting(mode === 'csv' && existingCount > 0 && parsedRows.length >= 10);
      if (!data.holdings || data.holdings.length === 0) {
        setError(
          mode === 'csv'
            ? 'No equity holdings with positive quantity and buy price were found in that CSV.'
            : 'No readable equity holdings were detected. Please upload a clearer portfolio screenshot.'
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : mode === 'csv'
            ? 'CSV parsing failed.'
            : 'Screenshot parsing failed.'
      );
    } finally {
      setParsing(false);
    }
  };

  const updateRow = (tempId: string, patch: Partial<EditableParsedRow>) => {
    setRows((prev) => prev.map((r) => (r.tempId === tempId ? { ...r, ...patch } : r)));
  };

  const handleConfirmImport = async () => {
    const selected = rows.filter(
      (r) => r.included && r.resolvedSymbol.trim() && r.quantity > 0 && r.avgBuyPrice > 0
    );
    if (selected.length === 0) {
      setError('Select at least one valid holding row to import.');
      return;
    }

    setImporting(true);
    setError(null);
    try {
      const today = new Date().toISOString().slice(0, 10);
      await onImportConfirmed(
        selected.map((r) => ({
          symbol: r.resolvedSymbol.trim().toUpperCase(),
          companyName: r.resolvedName.trim() || r.rawName,
          exchange: r.exchange,
          sector: r.sector || 'Equities',
          quantity: Number(r.quantity),
          avgBuyPrice: Number(r.avgBuyPrice),
          buyDate: today,
          notes: `Imported from ${brokerDetected || 'broker'}`,
        })),
        { replaceExisting: existingCount > 0 && replaceExisting }
      );
      resetAll();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save imported holdings.');
    } finally {
      setImporting(false);
    }
  };

  const resetAll = () => {
    setCsvFile(null);
    setCsvRawText('');
    setFiles([]);
    setRows([]);
    setBrokerDetected(null);
    setWarnings([]);
    setError(null);
  };

  const canExtract =
    mode === 'csv' ? Boolean(csvFile) || csvRawText.trim().length >= 10 : files.length > 0;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 shrink-0">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Import Equity Holdings (Kite CSV or Broker Screenshot)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload your Zerodha Kite holdings CSV export or broker screenshots — symbols are fact-checked against live NSE/BSE feeds before saving.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
            aria-label="Close importer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {rows.length === 0 && !parsing && (
            <ScreenshotUploadStep
              mode={mode}
              csvFile={csvFile}
              csvRawText={csvRawText}
              files={files}
              dragActive={dragActive}
              onSelectMode={(next) => {
                setMode(next);
                setError(null);
              }}
              onDragActiveChange={setDragActive}
              onFilesSelected={(fileList) => void handleFilesSelected(fileList)}
              onClearCsvFile={() => setCsvFile(null)}
              onChangeCsvRawText={setCsvRawText}
              onRemoveImageFile={(id) => setFiles((prev) => prev.filter((f) => f.id !== id))}
            />
          )}

          {parsing && (
            <div className="py-10 flex flex-col items-center justify-center gap-3 text-slate-600">
              <Loader2 className="w-6 h-6 animate-spin text-blue-700" />
              <div className="text-sm font-medium text-slate-900">
                {mode === 'csv'
                  ? 'Parsing CSV & verifying NSE/BSE ticker symbols...'
                  : 'Extracting holdings & verifying NSE/BSE ticker symbols...'}
              </div>
              <div className="text-xs text-slate-500">
                Matching stock names against live Yahoo Finance NSE/BSE exchange quotes
              </div>
            </div>
          )}

          {rows.length > 0 && !parsing && (
            <ScreenshotReviewTable
              brokerDetected={brokerDetected}
              warnings={warnings}
              rows={rows}
              onResetAll={resetAll}
              onUpdateRow={updateRow}
            />
          )}

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-xs text-red-800 font-medium">
              {error}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-slate-100 bg-slate-50 shrink-0">
          <div>
            {rows.length > 0 && existingCount > 0 && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={replaceExisting}
                  onChange={(e) => setReplaceExisting(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                <span>
                  Replace existing <span className="font-semibold">{existingCount}</span> holdings
                  (recommended for full broker CSV sync)
                </span>
              </label>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            {rows.length === 0 ? (
              <button
                type="button"
                disabled={!canExtract || parsing}
                onClick={() => void handleParseInput()}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {parsing
                  ? mode === 'csv'
                    ? 'Verifying CSV Tickers...'
                    : 'Analyzing Screenshots...'
                  : mode === 'csv'
                    ? 'Parse CSV & Verify NSE/BSE'
                    : `Extract & Fact-Check (${files.length})`}
              </button>
            ) : (
              <button
                type="button"
                disabled={importing}
                onClick={() => void handleConfirmImport()}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {importing
                  ? replaceExisting && existingCount > 0
                    ? 'Replacing Portfolio...'
                    : 'Importing...'
                  : replaceExisting && existingCount > 0
                    ? `Replace with ${rows.filter((r) => r.included).length} Holdings`
                    : `Import ${rows.filter((r) => r.included).length} Verified Holdings`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
