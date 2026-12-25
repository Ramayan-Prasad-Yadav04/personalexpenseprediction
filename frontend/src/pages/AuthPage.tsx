import React, { useState } from 'react';
import { ArrowRight, ShieldCheck, Sparkles, TrendingUp, Wallet } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const AuthPage: React.FC = () => {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [income, setIncome] = useState('65000');
  const [goal, setGoal] = useState('20000');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register({
          name,
          email,
          password,
          monthly_income: Number(income) || 0,
          savings_goal: Number(goal) || 0,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await login('demo@expenseai.in', 'demo1234');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-ivory lg:grid lg:grid-cols-12">
      {/* Left Editorial Hero Panel */}
      <div className="relative flex flex-col justify-between overflow-hidden bg-charcoal px-8 py-12 text-ivory lg:col-span-6 lg:px-14 lg:py-16">
        {/* Decorative warm glows */}
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-terracotta/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 -left-20 h-80 w-80 rounded-full bg-apricot/20 blur-3xl" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-terracotta text-white">
            <Wallet className="h-5 w-5" />
          </div>
          <div>
            <div className="font-display text-2xl font-semibold leading-none tracking-tight">
              Artha
            </div>
            <div className="mt-1 text-[11px] font-medium uppercase tracking-[0.16em] text-apricot">
              Personal Expense Prediction
            </div>
          </div>
        </div>

        <div className="relative z-10 my-12 max-w-lg">
          <span className="inline-flex items-center gap-2 rounded-full border border-apricot/30 bg-apricot/10 px-3.5 py-1 text-xs font-semibold text-apricot">
            <Sparkles className="h-3.5 w-3.5" />
            End-to-End ML Financial Forecasting
          </span>
          <h1 className="mt-6 font-display text-4xl font-semibold leading-[1.12] tracking-tight text-ivory sm:text-5xl">
            Predict your spending before the month ends.
          </h1>
          <p className="mt-5 text-base leading-relaxed text-ivory/70">
            Upload raw UPI or bank CSV statements. Our NLP pipeline normalizes messy narrations,
            XGBoost forecasts your 30-day category spend, and Isolation Forest flags unusual
            outflows early.
          </p>

          <div className="mt-9 grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <TrendingUp className="h-5 w-5 text-apricot" />
              <div className="mt-2.5 text-sm font-semibold text-ivory">XGBoost Forecasting</div>
              <p className="mt-1 text-xs leading-relaxed text-ivory/60">
                Calendar, payday & festival features with rolling 7d/30d lag signals.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <ShieldCheck className="h-5 w-5 text-terracotta" />
              <div className="mt-2.5 text-sm font-semibold text-ivory">Dual Anomaly Guard</div>
              <p className="mt-1 text-xs leading-relaxed text-ivory/60">
                Combines Isolation Forest path scores with μ + 2.5σ spike detection.
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-5 text-xs text-ivory/50">
          <span>FastAPI · SQLite (WAL) · Scikit-Learn · XGBoost · React</span>
          <span>TIT&S Bhopal · B.Tech CSE Project</span>
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex items-center justify-center px-6 py-12 lg:col-span-6 lg:px-14">
        <div className="w-full max-w-md">
          <div className="mb-8">
            <h2 className="font-display text-3xl font-semibold text-charcoal">
              {mode === 'login' ? 'Welcome back' : 'Create your workspace'}
            </h2>
            <p className="mt-2 text-sm text-charcoal-muted">
              {mode === 'login'
                ? 'Sign in to inspect forecasts, anomalies, and monthly budgets.'
                : 'Start with a clean personal ledger stored securely in the database.'}
            </p>
          </div>

          {/* Demo Workspace Quick Banner */}
          <div className="mb-6 rounded-2xl border border-apricot/40 bg-apricot-light/60 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-apricot-dark">
                  Pre-Loaded Demo Account
                </div>
                <p className="mt-0.5 text-xs text-charcoal-muted">
                  12 months of realistic UPI logs, trained models & live alerts.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDemoLogin}
                disabled={submitting}
                className="btn-charcoal shrink-0 px-3.5 py-2 text-xs"
              >
                Try Demo
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Mode Toggle */}
          <div className="mb-6 grid grid-cols-2 rounded-xl border border-ivory-border bg-ivory-muted/70 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                mode === 'login'
                  ? 'bg-ivory-light text-charcoal shadow-sm'
                  : 'text-charcoal-muted hover:text-charcoal'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                mode === 'register'
                  ? 'bg-ivory-light text-charcoal shadow-sm'
                  : 'text-charcoal-muted hover:text-charcoal'
              }`}
            >
              Register
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="label-text">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Ramayan Prasad Yadav"
                  className="input-field"
                />
              </div>
            )}

            <div>
              <label className="label-text">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="input-field"
              />
            </div>

            <div>
              <label className="label-text">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="input-field"
              />
            </div>

            {mode === 'register' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label-text">Monthly Income (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={income}
                    onChange={(e) => setIncome(e.target.value)}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="label-text">Savings Goal (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={goal}
                    onChange={(e) => setGoal(e.target.value)}
                    className="input-field"
                  />
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-terracotta/30 bg-terracotta-light px-3.5 py-2.5 text-sm font-medium text-terracotta-dark">
                {error}
              </div>
            )}

            <button type="submit" disabled={submitting} className="btn-primary w-full py-3">
              {submitting
                ? 'Please wait…'
                : mode === 'login'
                ? 'Sign In to Dashboard'
                : 'Create Workspace'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-charcoal-subtle">
            Demo credentials: <span className="font-semibold text-charcoal-muted">demo@expenseai.in</span>{' '}
            / <span className="font-semibold text-charcoal-muted">demo1234</span>
          </p>
        </div>
      </div>
    </div>
  );
};
