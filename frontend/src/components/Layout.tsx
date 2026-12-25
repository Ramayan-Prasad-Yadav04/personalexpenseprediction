import React, { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Menu,
  PiggyBank,
  Sparkles,
  UploadCloud,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { PageRoute } from '../types';

interface LayoutProps {
  route: PageRoute;
  onNavigate: (r: PageRoute) => void;
  openAnomaliesCount: number;
  lowConfidenceCount: number;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: PageRoute; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'transactions', label: 'Transactions', icon: ListOrdered },
  { id: 'upload', label: 'Upload CSV', icon: UploadCloud },
  { id: 'forecast', label: 'Forecast & ML', icon: BarChart3 },
  { id: 'anomalies', label: 'Anomaly Alerts', icon: AlertTriangle },
  { id: 'budgets', label: 'Budgets & Goals', icon: PiggyBank },
];

export const Layout: React.FC<LayoutProps> = ({
  route,
  onNavigate,
  openAnomaliesCount,
  lowConfidenceCount,
  children,
}) => {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const initials = (user?.name || 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-charcoal text-ivory">
      {/* Brand */}
      <div className="flex items-center gap-3 px-6 pt-7 pb-6">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-terracotta text-white shadow-sm">
          <Wallet className="h-5 w-5" />
        </div>
        <div>
          <div className="font-display text-xl font-semibold leading-none tracking-tight text-ivory">
            Artha
          </div>
          <div className="mt-1 text-[11px] font-medium uppercase tracking-[0.14em] text-apricot">
            Expense Predictor
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 px-3 py-2">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = route === item.id;
          const badge =
            item.id === 'anomalies' && openAnomaliesCount > 0
              ? openAnomaliesCount
              : item.id === 'transactions' && lowConfidenceCount > 0
              ? lowConfidenceCount
              : null;

          return (
            <button
              key={item.id}
              onClick={() => {
                onNavigate(item.id);
                setMobileOpen(false);
              }}
              className={`group flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                active
                  ? 'bg-terracotta text-white shadow-sm'
                  : 'text-ivory/75 hover:bg-white/10 hover:text-ivory'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon
                  className={`h-4 w-4 ${
                    active ? 'text-white' : 'text-ivory/55 group-hover:text-apricot'
                  }`}
                />
                {item.label}
              </span>
              {badge !== null && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    active
                      ? 'bg-white/20 text-white'
                      : item.id === 'anomalies'
                      ? 'bg-terracotta/90 text-white'
                      : 'bg-apricot text-charcoal'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* ML Status Mini-Card */}
      <div className="mx-3 mb-4 rounded-2xl border border-white/10 bg-white/5 p-3.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-apricot">
          <Sparkles className="h-3.5 w-3.5" />
          Dual ML Engine Active
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-ivory/60">
          TF-IDF + Logistic Regression · XGBoost · Isolation Forest
        </p>
      </div>

      {/* User Footer */}
      <div className="border-t border-white/10 p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-apricot text-xs font-bold text-charcoal">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-ivory">{user?.name}</div>
            <div className="truncate text-[11px] text-ivory/55">{user?.email}</div>
          </div>
          <button
            onClick={logout}
            title="Sign out"
            className="rounded-lg p-2 text-ivory/60 transition hover:bg-white/10 hover:text-apricot"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-ivory text-charcoal">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:block lg:w-64">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-charcoal/50 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative h-full w-72 max-w-[82vw] shadow-2xl">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3 rounded-lg p-2 text-ivory/75 hover:bg-white/10"
              aria-label="Close navigation"
            >
              <X className="h-5 w-5" />
            </button>
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        {/* Mobile Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-ivory-border bg-ivory/90 px-4 py-3 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-xl border border-ivory-border bg-ivory-light p-2 text-charcoal"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="font-display text-lg font-semibold text-charcoal">Artha</span>
          </div>
          <button
            onClick={() => onNavigate('upload')}
            className="rounded-xl bg-terracotta px-3 py-1.5 text-xs font-semibold text-white"
          >
            Upload CSV
          </button>
        </header>

        <main className="mx-auto w-full max-w-[1380px] flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
};
