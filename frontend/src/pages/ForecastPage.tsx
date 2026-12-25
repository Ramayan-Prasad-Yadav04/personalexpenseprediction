import React, { useEffect, useState } from 'react';
import { Award, RefreshCw, Sparkles, TrendingUp } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CategoryBadge } from '../components/CategoryBadge';
import { apiRequest } from '../lib/api';
import { formatCompactINR, formatINR, formatShortDate } from '../lib/format';
import type { ForecastResponse } from '../types';

export const ForecastPage: React.FC<{ onDataMutated: () => void }> = ({ onDataMutated }) => {
  const [horizon, setHorizon] = useState<7 | 14 | 30>(30);
  const [data, setData] = useState<ForecastResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [retraining, setRetraining] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const load = async (h: number) => {
    setLoading(true);
    try {
      const res = await apiRequest<ForecastResponse>(`/api/forecast?horizon=${h}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(horizon);
  }, [horizon]);

  const handleRetrain = async () => {
    setRetraining(true);
    setToast(null);
    try {
      await apiRequest('/api/forecast/retrain', { method: 'POST' });
      await load(horizon);
      onDataMutated();
      setToast('Retrained TF-IDF NLP, Isolation Forest, and XGBoost models on latest data.');
    } finally {
      setRetraining(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-12 w-72 rounded-2xl bg-ivory-muted" />
        <div className="h-80 rounded-2xl bg-ivory-muted" />
      </div>
    );
  }

  if (!data) return null;

  const seriesData = data.daily_series.map((p) => ({
    label: formatShortDate(p.date),
    Predicted: p.predicted,
    Upper: p.upper,
    Lower: p.lower,
  }));

  const catChartData = data.categories.map((c) => ({
    name: c.category.replace(' & ', '/').split(' ')[0],
    fullCategory: c.category,
    Forecast: c.predicted_spend,
    Baseline: c.baseline_spend,
    Budget: c.budget_limit || 0,
  }));

  const benchChartData = data.benchmarks.map((b) => ({
    name: b.model_name
      .replace(' (30-Day Baseline)', '')
      .replace(' (Proposed)', '')
      .replace(' Regressor', ''),
    MAE: b.mae || 0,
    isActive: b.is_active,
  }));

  const xgbMetric = data.benchmarks.find((b) => b.is_active);
  const lrMetric = data.benchmarks.find((b) => b.model_name.includes('Linear'));
  const maeImprovement =
    xgbMetric?.mae && lrMetric?.mae && lrMetric.mae > 0
      ? Math.round(((lrMetric.mae - xgbMetric.mae) / lrMetric.mae) * 100)
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">
            Stage 3 & 4 Engine
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-charcoal">
            Forecast & ML Benchmarks
          </h1>
          <p className="mt-1 text-sm text-charcoal-muted">
            Multi-horizon XGBoost projections evaluated fairly on a chronological 80/20 split
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-xl border border-ivory-border bg-ivory-light p-1">
            {([7, 14, 30] as const).map((h) => (
              <button
                key={h}
                onClick={() => setHorizon(h)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  horizon === h
                    ? 'bg-charcoal text-ivory'
                    : 'text-charcoal-muted hover:text-charcoal'
                }`}
              >
                {h}D
              </button>
            ))}
          </div>
          <button onClick={handleRetrain} disabled={retraining} className="btn-primary">
            <RefreshCw className={`h-4 w-4 ${retraining ? 'animate-spin' : ''}`} />
            {retraining ? 'Retraining…' : 'Retrain Models'}
          </button>
        </div>
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-2xl border border-sage/30 bg-sage-light px-4 py-3 text-sm font-medium text-sage">
          <Sparkles className="h-4 w-4" />
          {toast}
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl bg-charcoal p-5 text-ivory shadow-soft">
          <div className="text-xs font-semibold uppercase tracking-wider text-ivory/60">
            Predicted {horizon}-Day Spend
          </div>
          <div className="mt-2 font-display text-3xl font-semibold">
            {formatINR(data.total_predicted_spend)}
          </div>
          <div className="mt-1 text-xs text-apricot">
            Baseline: {formatINR(data.total_baseline_spend)}
          </div>
        </div>

        <div className="card p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-charcoal-muted">
            Projected Surplus
          </div>
          <div
            className={`mt-2 font-display text-3xl font-semibold ${
              data.projected_savings_surplus >= 0 ? 'text-sage' : 'text-terracotta-dark'
            }`}
          >
            {formatINR(data.projected_savings_surplus)}
          </div>
          <div className="mt-1 text-xs text-charcoal-subtle">
            Scaled income: {formatCompactINR(data.monthly_income)}
          </div>
        </div>

        <div className="card p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-charcoal-muted">
            NLP Macro F1-Score
          </div>
          <div className="mt-2 font-display text-3xl font-semibold text-charcoal">
            {data.nlp_metric?.macro_f1?.toFixed(3) ?? '—'}
          </div>
          <div className="mt-1 text-xs text-charcoal-subtle">
            Precision:{' '}
            {data.nlp_metric?.precision_score
              ? `${(data.nlp_metric.precision_score * 100).toFixed(1)}%`
              : '—'}
          </div>
        </div>

        <div className="card p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-charcoal-muted">
            Error vs Linear Model
          </div>
          <div className="mt-2 font-display text-3xl font-semibold text-terracotta">
            {maeImprovement !== null
              ? `${maeImprovement > 0 ? '-' : '+'}${Math.abs(maeImprovement)}%`
              : '—'}
          </div>
          <div className="mt-1 text-xs text-charcoal-subtle">
            XGBoost MAE: {xgbMetric?.mae ? formatINR(xgbMetric.mae) : '—'}
          </div>
        </div>
      </div>

      {/* Daily Forecast Band & Category Projection */}
      <div className="grid gap-6 xl:grid-cols-12">
        <div className="card p-6 xl:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-semibold text-charcoal">
                Daily {horizon}-Day Spend Projection
              </h2>
              <p className="text-xs text-charcoal-muted">
                Iterative XGBoost simulation with uncertainty envelope
              </p>
            </div>
            <TrendingUp className="h-5 w-5 text-terracotta" />
          </div>
          <div className="h-[290px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={seriesData} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="bandFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#E89B5B" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#E89B5B" stopOpacity={0.04} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5DBD0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#5F5952', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactINR(Number(v))}
                  tick={{ fill: '#5F5952', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#1A1A1A',
                    border: 'none',
                    borderRadius: '10px',
                    color: '#F7F3EE',
                    fontSize: '12px',
                  }}
                  formatter={(v: unknown) => [formatINR(Number(v)), '']}
                />
                <Area
                  type="monotone"
                  dataKey="Upper"
                  stroke="#E89B5B"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                  fill="url(#bandFill)"
                />
                <Area
                  type="monotone"
                  dataKey="Predicted"
                  stroke="#D46743"
                  strokeWidth={2.5}
                  fill="none"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-6 xl:col-span-5">
          <div className="mb-4">
            <h2 className="font-display text-xl font-semibold text-charcoal">
              Category Forecast vs Baseline
            </h2>
            <p className="text-xs text-charcoal-muted">Next {horizon} days per expense bucket</p>
          </div>
          <div className="h-[290px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={catChartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5DBD0" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#5F5952', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactINR(Number(v))}
                  tick={{ fill: '#5F5952', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#1A1A1A',
                    border: 'none',
                    borderRadius: '10px',
                    color: '#F7F3EE',
                    fontSize: '12px',
                  }}
                  formatter={(v: unknown) => [formatINR(Number(v)), '']}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Forecast" fill="#D46743" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Baseline" fill="#E89B5B" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Category Table */}
      <div className="card overflow-hidden">
        <div className="border-b border-ivory-border px-6 py-4">
          <h2 className="font-display text-lg font-semibold text-charcoal">
            Category-Wise {horizon}-Day Breakdown
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="bg-ivory-muted/50 text-[11px] font-bold uppercase tracking-wider text-charcoal-muted">
              <tr>
                <th className="px-6 py-3">Category</th>
                <th className="px-6 py-3">Model</th>
                <th className="px-6 py-3 text-right">Predicted</th>
                <th className="px-6 py-3 text-right">Range (Low–High)</th>
                <th className="px-6 py-3 text-right">30D Avg Baseline</th>
                <th className="px-6 py-3 text-right">Budget</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ivory-border/70">
              {data.categories.map((c) => {
                const over = c.budget_limit ? c.predicted_spend > c.budget_limit : false;
                return (
                  <tr key={c.category} className="hover:bg-ivory/60">
                    <td className="px-6 py-3.5">
                      <CategoryBadge category={c.category} />
                    </td>
                    <td className="px-6 py-3.5 text-xs font-medium text-charcoal-muted">
                      {c.model_used}
                    </td>
                    <td
                      className={`px-6 py-3.5 text-right font-bold ${
                        over ? 'text-terracotta-dark' : 'text-charcoal'
                      }`}
                    >
                      {formatINR(c.predicted_spend)}
                    </td>
                    <td className="px-6 py-3.5 text-right text-xs text-charcoal-muted">
                      {formatCompactINR(c.lower_bound)} – {formatCompactINR(c.upper_bound)}
                    </td>
                    <td className="px-6 py-3.5 text-right text-charcoal-muted">
                      {formatINR(c.baseline_spend)}
                    </td>
                    <td className="px-6 py-3.5 text-right text-xs font-medium text-charcoal">
                      {c.budget_limit ? formatINR(c.budget_limit) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Real Model Benchmark Comparison */}
      <div className="grid gap-6 xl:grid-cols-12">
        <div className="card overflow-hidden xl:col-span-8">
          <div className="flex items-center gap-2.5 border-b border-ivory-border px-6 py-4">
            <Award className="h-5 w-5 text-terracotta" />
            <div>
              <h2 className="font-display text-lg font-semibold text-charcoal">
                Live Model Benchmark (Chronological 80/20 Split)
              </h2>
              <p className="text-xs text-charcoal-muted">
                All 4 estimators trained & evaluated on the exact same test window (monthly-scale
                ₹ error)
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-ivory-muted/50 text-[11px] font-bold uppercase tracking-wider text-charcoal-muted">
                <tr>
                  <th className="px-6 py-3">Model</th>
                  <th className="px-6 py-3 text-right">MAE (₹)</th>
                  <th className="px-6 py-3 text-right">RMSE (₹)</th>
                  <th className="px-6 py-3 text-right">MAPE (%)</th>
                  <th className="px-6 py-3 text-right">R² Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-border/70">
                {data.benchmarks.map((b) => (
                  <tr
                    key={b.id}
                    className={b.is_active ? 'bg-apricot-light/45 font-semibold' : ''}
                  >
                    <td className="px-6 py-3.5 text-charcoal">
                      <span className="inline-flex items-center gap-2">
                        {b.model_name}
                        {b.is_active && (
                          <span className="rounded-full bg-terracotta px-2 py-0.5 text-[10px] font-bold text-white">
                            Active
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 text-right">{b.mae !== null ? formatINR(b.mae) : '—'}</td>
                    <td className="px-6 py-3.5 text-right">{b.rmse !== null ? formatINR(b.rmse) : '—'}</td>
                    <td className="px-6 py-3.5 text-right">
                      {b.mape !== null ? `${b.mape.toFixed(1)}%` : '—'}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      {b.r2_score !== null ? b.r2_score.toFixed(2) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card p-6 xl:col-span-4">
          <h3 className="font-display text-lg font-semibold text-charcoal">MAE Comparison</h3>
          <p className="mb-4 text-xs text-charcoal-muted">Lower error indicates better accuracy</p>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={benchChartData}
                layout="vertical"
                margin={{ top: 0, right: 18, left: 4, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E5DBD0" horizontal={false} />
                <XAxis
                  type="number"
                  tickFormatter={(v) => formatCompactINR(Number(v))}
                  tick={{ fill: '#5F5952', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  tick={{ fill: '#1A1A1A', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={102}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#1A1A1A',
                    border: 'none',
                    borderRadius: '10px',
                    color: '#F7F3EE',
                    fontSize: '12px',
                  }}
                  formatter={(v: unknown) => [formatINR(Number(v)), 'MAE']}
                />
                <Bar dataKey="MAE" radius={[0, 6, 6, 0]}>
                  {benchChartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.isActive ? '#D46743' : '#C8B8A6'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
