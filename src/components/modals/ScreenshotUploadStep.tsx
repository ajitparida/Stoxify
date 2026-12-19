import { FileImage, FileSpreadsheet, Trash2, Upload } from 'lucide-react';

export interface SelectedImageFile {
  id: string;
  name: string;
  mimeType: string;
  base64: string;
  previewUrl: string;
  sizeBytes: number;
}

export interface SelectedCsvFile {
  name: string;
  size: number;
  text: string;
}

export type ImportMode = 'csv' | 'screenshots';

interface ScreenshotUploadStepProps {
  mode: ImportMode;
  csvFile: SelectedCsvFile | null;
  csvRawText: string;
  files: SelectedImageFile[];
  dragActive: boolean;
  onSelectMode: (mode: ImportMode) => void;
  onDragActiveChange: (active: boolean) => void;
  onFilesSelected: (fileList: FileList | null) => void;
  onClearCsvFile: () => void;
  onChangeCsvRawText: (value: string) => void;
  onRemoveImageFile: (id: string) => void;
}

export function ScreenshotUploadStep({
  mode,
  csvFile,
  csvRawText,
  files,
  dragActive,
  onSelectMode,
  onDragActiveChange,
  onFilesSelected,
  onClearCsvFile,
  onChangeCsvRawText,
  onRemoveImageFile,
}: ScreenshotUploadStepProps) {
  return (
    <div className="space-y-4">
      {/* Source Switcher */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => onSelectMode('csv')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'csv'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Zerodha Kite / Broker CSV
          </button>
          <button
            type="button"
            onClick={() => onSelectMode('screenshots')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'screenshots'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileImage className="w-3.5 h-3.5" />
            Broker Screenshots ({files.length}/15)
          </button>
        </div>

        {mode === 'csv' && (
          <span className="text-[11px] text-slate-500">
            Kite / Console path: Holdings -&gt; Download CSV (Instrument, Qty., Avg. cost, LTP)
          </span>
        )}
      </div>

      {mode === 'csv' ? (
        <div className="space-y-4">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              onDragActiveChange(true);
            }}
            onDragLeave={() => onDragActiveChange(false)}
            onDrop={(e) => {
              e.preventDefault();
              onDragActiveChange(false);
              onFilesSelected(e.dataTransfer.files);
            }}
            className={`flex flex-col items-center justify-center border border-dashed rounded-xl p-7 cursor-pointer transition-colors ${
              dragActive
                ? 'border-blue-600 bg-blue-50/40'
                : 'border-slate-300 bg-slate-50 hover:bg-slate-100/70'
            }`}
          >
            <FileSpreadsheet className="w-7 h-7 text-blue-700 mb-2" />
            <span className="text-sm font-semibold text-slate-900">
              Drop or click to upload Zerodha Kite holdings CSV
            </span>
            <span className="text-xs text-slate-500 mt-1">
              Supports Kite holdings.csv, Zerodha Console CSV, Groww/Upstox &amp; Stoxify exports (.csv)
            </span>
            <input
              type="file"
              accept=".csv,.tsv,text/csv"
              onChange={(e) => onFilesSelected(e.target.files)}
              className="hidden"
            />
          </label>

          {csvFile && (
            <div className="flex items-center justify-between gap-3 px-4 py-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <FileSpreadsheet className="w-4 h-4 text-blue-700 shrink-0" />
                <span className="font-semibold text-slate-900 truncate">{csvFile.name}</span>
                <span className="text-slate-500 font-mono-tabular shrink-0">
                  {(csvFile.size / 1024).toFixed(1)} KB
                </span>
              </div>
              <button
                type="button"
                onClick={onClearCsvFile}
                className="text-slate-400 hover:text-red-700 shrink-0"
                aria-label="Remove CSV file"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Or paste Kite CSV rows directly (Optional)
            </label>
            <textarea
              value={csvRawText}
              onChange={(e) => onChangeCsvRawText(e.target.value)}
              rows={4}
              placeholder={
                'Instrument,Qty.,Avg. cost,LTP,Cur. val,P&L\nRELIANCE,12,2450.00,2910.50,34926.00,5526.00\nHDFCBANK,25,1540.00,1712.20,42805.00,4305.00'
              }
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              onDragActiveChange(true);
            }}
            onDragLeave={() => onDragActiveChange(false)}
            onDrop={(e) => {
              e.preventDefault();
              onDragActiveChange(false);
              onFilesSelected(e.dataTransfer.files);
            }}
            className={`flex flex-col items-center justify-center border border-dashed rounded-xl p-8 cursor-pointer transition-colors ${
              dragActive
                ? 'border-blue-600 bg-blue-50/40'
                : 'border-slate-300 bg-slate-50 hover:bg-slate-100/70'
            }`}
          >
            <Upload className="w-7 h-7 text-blue-700 mb-2" />
            <span className="text-sm font-semibold text-slate-900">
              Click or drop up to 15 portfolio screenshots
            </span>
            <span className="text-xs text-slate-500 mt-1">
              PNG, JPG, or WebP showing Stock Name, Qty, Avg Cost, and LTP ({files.length}/15 selected)
            </span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              onChange={(e) => onFilesSelected(e.target.files)}
              className="hidden"
            />
          </label>

          {files.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 max-h-60 overflow-y-auto pr-1">
              {files.map((file) => (
                <div
                  key={file.id}
                  className="relative border border-slate-200 rounded-lg p-2 bg-white"
                >
                  <img
                    src={file.previewUrl}
                    alt={file.name}
                    className="w-full h-24 object-cover rounded"
                  />
                  <div className="flex items-center justify-between gap-1 mt-1.5">
                    <span className="text-[11px] text-slate-600 truncate flex items-center gap-1">
                      <FileImage className="w-3 h-3 shrink-0" />
                      {file.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveImageFile(file.id)}
                      className="text-slate-400 hover:text-red-600"
                      aria-label="Remove screenshot"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
