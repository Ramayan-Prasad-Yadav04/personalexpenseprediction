import React, { useEffect, useState } from 'react';
import { CheckCircle2, PiggyBank, Save } from 'lucide-react';
import { CategoryBadge } from '../components/CategoryBadge';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatINR } from '../lib/format';
import type { BudgetItem } from '../types';

export const BudgetsPage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const [items, setItems] = useState<BudgetItem[]>([]);
  const [limits, setLimits] = useState<Record<string, string>>({});
  const [income, setIncome] = useState(String(user?.monthly_income ?? 65000));
  const [goal, setGoal] = useState(String(user?.savings_goal ?? 20000));
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const load = async () => {
    const res = await apiRequest<BudgetItem[]>('/api/budgets');
    setItems(res);
    const map: Record<string, string> = {};
    res.forEach((b) => {
      map[b.category] = String(b.monthly_limit);
    });
    setLimits(map);
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      const payload = {
        items: items.map((b) => ({
          category: b.category,
          monthly_limit: Math.max(0, Number(limits[b.category]) || 0),
        })),
        monthly_income: Math.max(0, Number(income) || 0),
        savings_goal: Math.max(0, Number(goal) || 0),
      };
      const res = await apiRequest<BudgetItem[]>('/api/budgets', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setItems(res);
      await refreshUser();
      setSavedMsg('Budgets, income, and savings goal saved.');
    } finally {
      setSaving(false);
    }
  };

  const totalBudget = items.reduce((s, b) => s + (Number(limits[b.category]) || 0), 0);
  const totalPred = items.reduce((s, b) => s + b.predicted_30d_spend, 0);

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">
            Planning & Guardrails
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-charcoal">
            Budgets & Savings Goal
          </h1>
          <p className="mt-1 text-sm text-charcoal-muted">
            Compare your monthly limits against current actuals and XGBoost 30-day projections
          </p>
        </div>

        <button type="submit" disabled={saving} className="btn-primary">
          <Save className="h-4 w-4" />
          {saving ? 'Saving…' : 'Save Changes'}
        </button>
      </div>

      {savedMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-sage/30 bg-sage-light px-4 py-3 text-sm font-medium text-sage">
          <CheckCircle2 className="h-4 w-4" />
          {savedMsg}
        </div>
      )}

      {/* Income & Goal Card */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="card p-5">
          <label className="label-text">Monthly Income (₹)</label>
          <input
            type="number"
            min={0}
            value={income}
            onChange={(e) => setIncome(e.target.value)}
            className="input-field font-display text-xl font-semibold"
          />
          <p className="mt-1.5 text-xs text-charcoal-subtle">
            Used when no salary credit is logged yet this month.
          </p>
        </div>

        <div className="card p-5">
          <label className="label-text">Monthly Savings Goal (₹)</label>
          <input
            type="number"
            min={0}
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            className="input-field font-display text-xl font-semibold"
          />
          <p className="mt-1.5 text-xs text-charcoal-subtle">
            Target surplus after projected 30-day outflows.
          </p>
        </div>

        <div className="rounded-2xl bg-charcoal p-5 text-ivory shadow-soft">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-apricot">
            <span>Total Allocated</span>
            <PiggyBank className="h-4 w-4" />
          </div>
          <div className="mt-2 font-display text-3xl font-semibold">{formatINR(totalBudget)}</div>
          <p className="mt-1 text-xs text-ivory/65">
            Forecasted: {formatINR(totalPred)} (
            {totalBudget > 0 ? Math.round((totalPred / totalBudget) * 100) : 0}% of budget)
          </p>
        </div>
      </div>

      {/* Category Budget Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {items.map((b) => {
          const limitNum = Math.max(1, Number(limits[b.category]) || 1);
          const actualPct = Math.min(100, Math.round((b.current_month_spend / limitNum) * 100));
          const projPct = Math.round((b.predicted_30d_spend / limitNum) * 100);
          const isRisk = projPct > 100;

          return (
            <div key={b.category} className="card p-5">
              <div className="flex items-center justify-between gap-3">
                <CategoryBadge category={b.category} />
                <div className="flex items-center gap-2">
                  <span className="text-xs text-charcoal-subtle">₹ Limit</span>
                  <input
                    type="number"
                    min={0}
                    step={100}
                    value={limits[b.category] ?? ''}
                    onChange={(e) =>
                      setLimits((prev) => ({ ...prev, [b.category]: e.target.value }))
                    }
                    className="input-field w-28 py-1.5 text-right font-semibold"
                  />
                </div>
              </div>

              <div className="mt-4 flex items-end justify-between text-xs">
                <div>
                  <span className="text-charcoal-muted">Spent this month: </span>
                  <strong className="text-charcoal">{formatINR(b.current_month_spend)}</strong>
                </div>
                <div className={isRisk ? 'font-semibold text-terracotta-dark' : 'text-charcoal-muted'}>
                  30D Forecast: <strong>{formatINR(b.predicted_30d_spend)}</strong> ({projPct}%)
                </div>
              </div>

              <div className="relative mt-2.5 h-3 w-full overflow-hidden rounded-full bg-ivory-muted">
                {/* Forecast marker bar */}
                <div
                  className={`absolute inset-y-0 left-0 rounded-full transition-all ${
                    isRisk ? 'bg-terracotta/30' : 'bg-apricot/45'
                  }`}
                  style={{ width: `${Math.min(100, projPct)}%` }}
                />
                {/* Actual progress bar */}
                <div
                  className={`absolute inset-y-0 left-0 rounded-full transition-all ${
                    actualPct > 90 ? 'bg-terracotta' : 'bg-charcoal'
                  }`}
                  style={{ width: `${actualPct}%` }}
                />
              </div>

              <div className="mt-2 flex items-center justify-between text-[11px] text-charcoal-subtle">
                <span>Actual: {actualPct}%</span>
                <span>
                  {isRisk
                    ? `Over budget by ${formatINR(b.predicted_30d_spend - limitNum)}`
                    : `${formatINR(Math.max(0, limitNum - b.predicted_30d_spend))} projected headroom`}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </form>
  );
};
