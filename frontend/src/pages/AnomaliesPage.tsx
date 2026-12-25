import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldAlert, XCircle } from 'lucide-react';
import { CategoryBadge } from '../components/CategoryBadge';
import { EmptyState } from '../components/EmptyState';
import { apiRequest } from '../lib/api';
import { formatDate, formatINR } from '../lib/format';
import type { AnomalyAlert } from '../types';

export const AnomaliesPage: React.FC<{ onDataMutated: () => void }> = ({ onDataMutated }) => {
  const [alerts, setAlerts] = useState<AnomalyAlert[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'confirmed' | 'dismissed'>(
    'all',
  );
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AnomalyAlert[]>(`/api/anomalies?status=${statusFilter}`);
      setAlerts(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [statusFilter]);

  const handleStatus = async (id: number, status: 'open' | 'confirmed' | 'dismissed') => {
    await apiRequest(`/api/anomalies/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await load();
    onDataMutated();
  };

  const handleScan = async () => {
    setScanning(true);
    try {
      await apiRequest('/api/anomalies/scan', { method: 'POST' });
      await load();
      onDataMutated();
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">
            Isolation Forest + μ + 2.5σ Guard
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-charcoal">
            Anomaly Alerts
          </h1>
          <p className="mt-1 text-sm text-charcoal-muted">
            One-off spikes isolated automatically so recurring budget forecasts stay undistorted
          </p>
        </div>

        <button onClick={handleScan} disabled={scanning} className="btn-charcoal">
          <RefreshCw className={`h-4 w-4 ${scanning ? 'animate-spin' : ''}`} />
          {scanning ? 'Scanning…' : 'Rescan Ledger'}
        </button>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {(['all', 'open', 'confirmed', 'dismissed'] as const).map((s) => (
          <button
            key={s}
            onClick={() => setStatusFilter(s)}
            className={`rounded-xl border px-4 py-2 text-xs font-semibold capitalize transition ${
              statusFilter === s
                ? 'border-charcoal bg-charcoal text-ivory'
                : 'border-ivory-border bg-ivory-light text-charcoal-muted hover:bg-ivory-muted'
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-ivory-muted" />
          ))}
        </div>
      ) : alerts.length === 0 ? (
        <EmptyState
          icon={ShieldAlert}
          title="No alerts in this view"
          description="Your dual anomaly detector didn't find any matching unusual outflows."
        />
      ) : (
        <div className="space-y-4">
          {alerts.map((a) => (
            <div
              key={a.id}
              className={`card flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center ${
                a.status === 'dismissed' ? 'opacity-70' : ''
              }`}
            >
              <div className="flex min-w-0 items-start gap-4">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                    a.severity === 'high'
                      ? 'bg-terracotta text-white'
                      : 'bg-apricot-light text-apricot-dark'
                  }`}
                >
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate font-semibold text-charcoal">
                      {a.raw_narration || a.cleaned_narration || a.category}
                    </h3>
                    <CategoryBadge category={a.category} />
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        a.severity === 'high'
                          ? 'bg-terracotta text-white'
                          : 'bg-apricot-light text-apricot-dark'
                      }`}
                    >
                      {a.severity}
                    </span>
                    <span className="rounded-full border border-ivory-border bg-ivory px-2 py-0.5 text-[10px] font-semibold uppercase text-charcoal-muted">
                      {a.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-charcoal-muted">
                    {formatDate(a.tx_date)} · {a.trigger_reason}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-charcoal-subtle">
                    <span>
                      Expected avg: <strong className="text-charcoal">{formatINR(a.expected_amount)}</strong>
                    </span>
                    <span>
                      Z-Score: <strong className="text-charcoal">{a.z_score.toFixed(2)}σ</strong>
                    </span>
                    <span>
                      Isolation Score:{' '}
                      <strong className="text-charcoal">{a.iso_score.toFixed(2)}</strong>
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center justify-between gap-4 border-t border-ivory-border pt-3 lg:flex-col lg:items-end lg:border-t-0 lg:pt-0">
                <div className="font-display text-2xl font-semibold text-terracotta-dark">
                  {formatINR(a.amount)}
                </div>
                <div className="flex items-center gap-2">
                  {a.status !== 'confirmed' && (
                    <button
                      onClick={() => handleStatus(a.id, 'confirmed')}
                      className="inline-flex items-center gap-1 rounded-lg bg-sage-light px-3 py-1.5 text-xs font-semibold text-sage transition hover:opacity-90"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Genuine
                    </button>
                  )}
                  {a.status !== 'dismissed' && (
                    <button
                      onClick={() => handleStatus(a.id, 'dismissed')}
                      className="inline-flex items-center gap-1 rounded-lg border border-ivory-border bg-ivory-light px-3 py-1.5 text-xs font-semibold text-charcoal-muted transition hover:bg-ivory-muted"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Dismiss
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
