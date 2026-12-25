import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  Sparkles,
  TrendingUp,
  UploadCloud,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CategoryBadge } from '../components/CategoryBadge';
import { StatCard } from '../components/StatCard';
import { apiRequest } from '../lib/api';
import {
  CATEGORIES,
  CATEGORY_COLORS,
  formatCompactINR,
  formatDate,
  formatINR,
  formatMonthLabel,
} from '../lib/format';
import type {
  AnomalyAlert,
  CategoryBreakdownItem,
  DashboardSummary,
  MonthlyTrendPoint,
  PageRoute,
  Transaction,
  TransactionListResponse,
} from '../types';

interface OverviewPageProps {
  onNavigate: (r: PageRoute) => void;
  onCountsChange: (anomalies: number, lowConf: number) => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({ onNavigate, onCountsChange }) => {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [trends, setTrends] = useState<MonthlyTrendPoint[]>([]);
  const [categories, setCategories] = useState<CategoryBreakdownItem[]>([]);
  const [anomalies, setAnomalies] = useState<AnomalyAlert[]>([]);
  const [reviewQueue, setReviewQueue] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmingId, setConfirmingId] = useState<number | null>(null);

  const loadAll = async () => {
    try {
      const [sumRes, trRes, catRes, anRes, txRes] = await Promise.all([
        apiRequest<DashboardSummary>('/api/dashboard/summary'),
        apiRequest<MonthlyTrendPoint[]>('/api/dashboard/trends?months=12'),
        apiRequest<CategoryBreakdownItem[]>('/api/dashboard/categories?days=30'),
        apiRequest<AnomalyAlert[]>('/api/anomalies?status=open'),
        apiRequest<TransactionListResponse>(
          '/api/transactions?needs_confirmation=true&page_size=5',
        ),
      ]);
      setSummary(sumRes);
      setTrends(trRes);
      setCategories(catRes);
      setAnomalies(anRes.slice(0, 4));
      setReviewQueue(txRes.items);
      onCountsChange(sumRes.open_anomalies_count, sumRes.low_confidence_count);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleQuickConfirm = async (txId: number, category: string) => {
    setConfirmingId(txId);
    try {
      await apiRequest(`/api/transactions/${txId}/confirm?category=${encodeURIComponent(category)}`, {
        method: 'POST',
      });
      await loadAll();
    } finally {
      setConfirmingId(null);
    }
  };

  if (loading || !summary) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-12 w-72 rounded-2xl bg-ivory-muted" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 rounded-2xl bg-ivory-muted" />
          ))}
        </div>
        <div className="h-80 rounded-2xl bg-ivory-muted" />
      </div>
    );
  }

  const trendChartData = trends.map((t) => ({
    label: formatMonthLabel(t.month),
    Actual: t.actual > 0 ? t.actual : null,
    Forecast: t.forecast,
    Income: t.income,
  }));

  const pieData = categories.filter((c) => c.amount > 0);
  const savingsPositive = summary.projected_savings >= 0;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">
            Personal Expense Intelligence
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-charcoal sm:text-[34px]">
            Financial Overview
          </h1>
          <p className="mt-1 text-sm text-charcoal-muted">
            {summary.total_transactions.toLocaleString('en-IN')} logged transactions across{' '}
            {summary.history_days} days
            {summary.nlp_macro_f1 ? ` · NLP Macro F1: ${summary.nlp_macro_f1.toFixed(3)}` : ''}
            {summary.xgboost_r2 !== null ? ` · XGBoost R²: ${summary.xgboost_r2.toFixed(2)}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button onClick={() => onNavigate('upload')} className="btn-primary">
            <UploadCloud className="h-4 w-4" />
            Upload Statement
          </button>
          <button onClick={() => onNavigate('forecast')} className="btn-ghost">
            <TrendingUp className="h-4 w-4" />
            Forecast & ML
          </button>
        </div>
      </div>

      {/* Cold-Start Advisory */}
      {summary.cold_start_warning && (
        <div className="flex items-start gap-3 rounded-2xl border border-apricot/40 bg-apricot-light/70 p-4 text-sm text-charcoal">
          <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-apricot-dark" />
          <div>
            <span className="font-semibold">Cold-Start Mode:</span> You currently have{' '}
            {summary.history_days} days of history. Upload 45–60+ days of CSV logs so XGBoost's
            30-day rolling lag features stabilize for peak accuracy.
          </div>
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="This Month Spend"
          value={formatINR(summary.current_month_spend)}
          badge={`${summary.spend_change_pct >= 0 ? '+' : ''}${summary.spend_change_pct}% vs last mo`}
          badgeTone={summary.spend_change_pct > 10 ? 'terracotta' : 'charcoal'}
          subtitle={`Prev: ${formatCompactINR(summary.prev_month_spend)}`}
          icon={Wallet}
        />
        <StatCard
          label="Next 30-Day Forecast"
          value={formatINR(summary.predicted_30d_spend)}
          badge="XGBoost Engine"
          badgeTone="apricot"
          subtitle="Category-wise sum"
          icon={TrendingUp}
          highlight
        />
        <StatCard
          label="Projected Surplus"
          value={formatINR(summary.projected_savings)}
          badge={savingsPositive ? 'On Track' : 'Over Budget'}
          badgeTone={savingsPositive ? 'sage' : 'terracotta'}
          subtitle={`Goal: ${formatCompactINR(summary.savings_goal)}`}
          icon={CheckCircle2}
        />
        <StatCard
          label="Action Needed"
          value={`${summary.open_anomalies_count + summary.low_confidence_count}`}
          badge={`${summary.open_anomalies_count} anomalies`}
          badgeTone={summary.open_anomalies_count > 0 ? 'terracotta' : 'sage'}
          subtitle={`${summary.low_confidence_count} low-conf tags`}
          icon={AlertTriangle}
        />
      </div>

      {/* Main Charts Row */}
      <div className="grid gap-6 xl:grid-cols-12">
        {/* Monthly Spend vs Income Trend */}
        <div className="card p-6 xl:col-span-8">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-semibold text-charcoal">
                Monthly Spend Trajectory
              </h2>
              <p className="mt-0.5 text-xs text-charcoal-muted">
                Actual outflows compared with income and next-month XGBoost projection
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs font-medium text-charcoal-muted">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-terracotta" />
                Actual Spend
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-apricot" />
                Forecast
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-charcoal" />
                Income
              </span>
            </div>
          </div>

          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="terracottaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#D46743" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#D46743" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="charcoalFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1A1A1A" stopOpacity={0.12} />
                    <stop offset="95%" stopColor="#1A1A1A" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5DBD0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#5F5952', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactINR(Number(v))}
                  tick={{ fill: '#5F5952', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#1A1A1A',
                    border: 'none',
                    borderRadius: '12px',
                    color: '#F7F3EE',
                    fontSize: '12px',
                    padding: '10px 14px',
                  }}
                  itemStyle={{ color: '#F7F3EE' }}
                  formatter={(value: unknown) => [formatINR(Number(value)), '']}
                />
                <Area
                  type="monotone"
                  dataKey="Income"
                  stroke="#1A1A1A"
                  strokeWidth={1.8}
                  strokeDasharray="4 4"
                  fill="url(#charcoalFill)"
                  connectNulls
                />
                <Area
                  type="monotone"
                  dataKey="Actual"
                  stroke="#D46743"
                  strokeWidth={2.5}
                  fill="url(#terracottaFill)"
                  connectNulls
                />
                <Area
                  type="monotone"
                  dataKey="Forecast"
                  stroke="#E89B5B"
                  strokeWidth={3}
                  fill="none"
                  dot={{ r: 5, fill: '#E89B5B', stroke: '#1A1A1A', strokeWidth: 2 }}
                  connectNulls
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Category Breakdown Donut */}
        <div className="card p-6 xl:col-span-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-semibold text-charcoal">
                30-Day Mix
              </h2>
              <p className="mt-0.5 text-xs text-charcoal-muted">Spend distribution by category</p>
            </div>
          </div>

          {pieData.length === 0 ? (
            <div className="flex h-[240px] items-center justify-center text-sm text-charcoal-muted">
              No debit transactions in the last 30 days.
            </div>
          ) : (
            <>
              <div className="h-[190px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="amount"
                      nameKey="category"
                      cx="50%"
                      cy="50%"
                      innerRadius={54}
                      outerRadius={82}
                      paddingAngle={2.5}
                    >
                      {pieData.map((entry) => (
                        <Cell
                          key={entry.category}
                          fill={CATEGORY_COLORS[entry.category] || '#C8B8A6'}
                          stroke="none"
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#1A1A1A',
                        border: 'none',
                        borderRadius: '10px',
                        color: '#F7F3EE',
                        fontSize: '12px',
                      }}
                      formatter={(v: unknown) => [formatINR(Number(v)), 'Spent']}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="mt-2 space-y-2">
                {pieData.map((item) => (
                  <div key={item.category} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-charcoal">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: CATEGORY_COLORS[item.category] || '#C8B8A6' }}
                      />
                      <span className="truncate font-medium">{item.category}</span>
                    </span>
                    <span className="font-semibold text-charcoal">
                      {formatCompactINR(item.amount)}{' '}
                      <span className="font-normal text-charcoal-subtle">({item.share_pct}%)</span>
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Bottom Action Row: Anomalies + Low-Confidence Review Queue */}
      <div className="grid gap-6 xl:grid-cols-2">
        {/* Recent Open Anomalies */}
        <div className="card p-6">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-terracotta-light text-terracotta">
                <AlertTriangle className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-display text-lg font-semibold text-charcoal">
                  Anomaly Alerts
                </h2>
                <p className="text-xs text-charcoal-muted">Isolation Forest + μ + 2.5σ spikes</p>
              </div>
            </div>
            <button
              onClick={() => onNavigate('anomalies')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-terracotta hover:text-terracotta-dark"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {anomalies.length === 0 ? (
            <div className="rounded-xl border border-dashed border-ivory-border bg-ivory/60 py-8 text-center text-sm text-charcoal-muted">
              No open anomalies right now. Spending looks steady!
            </div>
          ) : (
            <div className="space-y-2.5">
              {anomalies.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-ivory-border bg-ivory/50 px-3.5 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-charcoal">
                        {a.cleaned_narration || a.raw_narration || a.category}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          a.severity === 'high'
                            ? 'bg-terracotta text-white'
                            : 'bg-apricot-light text-apricot-dark'
                        }`}
                      >
                        {a.severity}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-charcoal-muted">
                      {formatDate(a.tx_date)} · {a.trigger_reason}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-sm font-bold text-terracotta-dark">
                      {formatINR(a.amount)}
                    </div>
                    <div className="text-[11px] text-charcoal-subtle">
                      avg {formatCompactINR(a.expected_amount)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Low-Confidence NLP Tag Confirmation Queue */}
        <div className="card p-6">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-apricot-light text-apricot-dark">
                <HelpCircle className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-display text-lg font-semibold text-charcoal">
                  Confirm NLP Tags
                </h2>
                <p className="text-xs text-charcoal-muted">
                  Flagged narrations with confidence &lt; 65%
                </p>
              </div>
            </div>
            <button
              onClick={() => onNavigate('transactions')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-terracotta hover:text-terracotta-dark"
            >
              Ledger <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {reviewQueue.length === 0 ? (
            <div className="rounded-xl border border-dashed border-ivory-border bg-ivory/60 py-8 text-center text-sm text-charcoal-muted">
              Every transaction is confidently categorized!
            </div>
          ) : (
            <div className="space-y-2.5">
              {reviewQueue.map((tx) => (
                <div
                  key={tx.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-ivory-border bg-ivory/50 px-3.5 py-3 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-charcoal">
                      {tx.raw_narration}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-charcoal-muted">
                      <span>{formatINR(tx.amount)}</span>
                      <span>·</span>
                      <CategoryBadge category={tx.category} />
                      <span className="font-semibold text-terracotta">
                        {Math.round(tx.confidence * 100)}%
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <select
                      defaultValue={tx.category}
                      disabled={confirmingId === tx.id}
                      onChange={(e) => handleQuickConfirm(tx.id, e.target.value)}
                      className="rounded-lg border border-ivory-border bg-ivory-light px-2.5 py-1.5 text-xs font-medium text-charcoal focus:border-terracotta focus:outline-none"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <button
                      disabled={confirmingId === tx.id}
                      onClick={() => handleQuickConfirm(tx.id, tx.category)}
                      className="rounded-lg bg-charcoal px-2.5 py-1.5 text-xs font-semibold text-ivory transition hover:bg-terracotta"
                    >
                      Confirm
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
