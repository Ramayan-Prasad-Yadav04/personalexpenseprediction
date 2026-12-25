import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { CategoryBadge } from '../components/CategoryBadge';
import { apiRequest, getApiUrl, isUsingLocalMode } from '../lib/api';
import { getSampleCsvContent } from '../lib/localEngine';
import { formatDate, formatINR } from '../lib/format';
import type { UploadBatch, UploadResult } from '../types';

export const UploadPage: React.FC<{ onDataMutated: () => void }> = ({ onDataMutated }) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<UploadResult | null>(null);
  const [batches, setBatches] = useState<UploadBatch[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadBatches = async () => {
    const res = await apiRequest<UploadBatch[]>('/api/upload/batches');
    setBatches(res);
  };

  useEffect(() => {
    loadBatches();
  }, []);

  const processFile = async (file: File) => {
    setError(null);
    setResult(null);
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError('Please upload a .csv file.');
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiRequest<UploadResult>('/api/upload', {
        method: 'POST',
        body: fd,
      });
      setResult(res);
      await loadBatches();
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">
            Stage 1 & 2 Pipeline
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-charcoal">
            Upload Bank / UPI CSV
          </h1>
          <p className="mt-1 text-sm text-charcoal-muted">
            Automatically sanitizes VPA handles, predicts categories, flags low-confidence tags,
            and refreshes forecasts
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (isUsingLocalMode()) {
              const blob = new Blob([getSampleCsvContent()], { type: 'text/csv;charset=utf-8;' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'sample_upi_statement.csv';
              a.click();
              URL.revokeObjectURL(url);
            } else {
              window.location.href = getApiUrl('/api/upload/sample-csv');
            }
          }}
          className="btn-ghost"
        >
          <Download className="h-4 w-4" />
          Download Sample CSV
        </button>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const f = e.dataTransfer.files?.[0];
          if (f) processFile(f);
        }}
        onClick={() => inputRef.current?.click()}
        className={`cursor-pointer rounded-3xl border-2 border-dashed p-12 text-center transition-all ${
          dragging
            ? 'border-terracotta bg-terracotta-light/40'
            : 'border-ivory-border bg-ivory-light hover:border-apricot hover:bg-apricot-light/20'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".csv"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) processFile(f);
            e.target.value = '';
          }}
        />
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-charcoal text-apricot">
          <UploadCloud className="h-7 w-7" />
        </div>
        <h2 className="mt-5 font-display text-2xl font-semibold text-charcoal">
          {uploading ? 'Sanitizing & analyzing statement…' : 'Drop your CSV statement here'}
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm text-charcoal-muted">
          Supports columns like <code className="rounded bg-ivory-muted px-1.5 py-0.5 text-xs">Date</code>,{' '}
          <code className="rounded bg-ivory-muted px-1.5 py-0.5 text-xs">Narration</code>, and{' '}
          <code className="rounded bg-ivory-muted px-1.5 py-0.5 text-xs">Debit / Credit</code> or{' '}
          <code className="rounded bg-ivory-muted px-1.5 py-0.5 text-xs">Amount</code>.
        </p>
        <button
          type="button"
          disabled={uploading}
          className="btn-primary mt-6"
          onClick={(e) => {
            e.stopPropagation();
            inputRef.current?.click();
          }}
        >
          <FileSpreadsheet className="h-4 w-4" />
          {uploading ? 'Processing Pipeline…' : 'Choose CSV File'}
        </button>
      </div>

      {error && (
        <div className="rounded-2xl border border-terracotta/30 bg-terracotta-light px-4 py-3 text-sm font-medium text-terracotta-dark">
          {error}
        </div>
      )}

      {/* Upload Result Summary */}
      {result && (
        <div className="card space-y-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-6 w-6 text-sage" />
              <div>
                <h3 className="font-display text-xl font-semibold text-charcoal">
                  Imported {result.rows_inserted} transactions from {result.filename}
                </h3>
                <p className="text-xs text-charcoal-muted">
                  Models, anomalies, and 30-day forecasts have been updated automatically.
                </p>
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-ivory p-3.5">
              <div className="text-xs text-charcoal-muted">Inserted Rows</div>
              <div className="mt-1 font-display text-2xl font-semibold text-charcoal">
                {result.rows_inserted}
              </div>
            </div>
            <div className="rounded-xl bg-ivory p-3.5">
              <div className="text-xs text-charcoal-muted">Skipped Rows</div>
              <div className="mt-1 font-display text-2xl font-semibold text-charcoal">
                {result.rows_skipped}
              </div>
            </div>
            <div className="rounded-xl bg-apricot-light/70 p-3.5">
              <div className="text-xs text-apricot-dark">Low-Confidence (&lt;65%)</div>
              <div className="mt-1 font-display text-2xl font-semibold text-apricot-dark">
                {result.low_confidence_count}
              </div>
            </div>
            <div className="rounded-xl bg-terracotta-light p-3.5">
              <div className="text-xs text-terracotta-dark">Anomalies Flagged</div>
              <div className="mt-1 font-display text-2xl font-semibold text-terracotta-dark">
                {result.anomalies_detected}
              </div>
            </div>
          </div>

          <div>
            <h4 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-charcoal-muted">
              <Sparkles className="h-3.5 w-3.5 text-terracotta" />
              Regex Sanitizer & NLP Tag Preview
            </h4>
            <div className="overflow-x-auto rounded-xl border border-ivory-border">
              <table className="w-full min-w-[700px] text-left text-xs">
                <thead className="bg-ivory-muted/60 uppercase tracking-wider text-charcoal-muted">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Raw Narration</th>
                    <th className="px-4 py-2.5">Cleaned Token</th>
                    <th className="px-4 py-2.5">Predicted Tag</th>
                    <th className="px-4 py-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ivory-border/70 bg-ivory-light">
                  {result.preview.map((row, idx) => (
                    <tr key={idx}>
                      <td className="whitespace-nowrap px-4 py-2.5 text-charcoal-muted">
                        {formatDate(row.tx_date)}
                      </td>
                      <td className="max-w-[220px] truncate px-4 py-2.5 font-medium text-charcoal">
                        {row.raw_narration}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-terracotta-dark">
                        {row.cleaned_narration}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <CategoryBadge category={row.category} />
                          {row.is_anomaly && (
                            <AlertTriangle className="h-3.5 w-3.5 text-terracotta" />
                          )}
                          <span className="text-charcoal-subtle">
                            {Math.round(row.confidence * 100)}%
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-semibold text-charcoal">
                        {row.tx_type === 'credit' ? '+' : ''}
                        {formatINR(row.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Batch History */}
      <div className="card p-6">
        <h3 className="font-display text-lg font-semibold text-charcoal">Recent Upload Batches</h3>
        {batches.length === 0 ? (
          <p className="mt-3 text-sm text-charcoal-muted">
            No CSV files uploaded yet. Try downloading the sample statement above!
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="border-b border-ivory-border text-[11px] font-bold uppercase tracking-wider text-charcoal-muted">
                <tr>
                  <th className="py-2.5 pr-4">File</th>
                  <th className="py-2.5 pr-4">Uploaded</th>
                  <th className="py-2.5 pr-4">Inserted</th>
                  <th className="py-2.5 pr-4">Review Flagged</th>
                  <th className="py-2.5">Anomalies</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-border/70">
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td className="py-3 pr-4 font-semibold text-charcoal">{b.filename}</td>
                    <td className="py-3 pr-4 text-xs text-charcoal-muted">
                      {formatDate(b.created_at)}
                    </td>
                    <td className="py-3 pr-4 text-charcoal">
                      {b.rows_inserted} / {b.rows_total}
                    </td>
                    <td className="py-3 pr-4 text-apricot-dark font-medium">
                      {b.low_confidence_count}
                    </td>
                    <td className="py-3 text-terracotta-dark font-semibold">
                      {b.anomalies_detected}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
