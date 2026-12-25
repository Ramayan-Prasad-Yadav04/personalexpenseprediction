import React, { useCallback, useEffect, useState } from 'react';
import { Layout } from './components/Layout';
import { useAuth } from './context/AuthContext';
import { apiRequest } from './lib/api';
import { AnomaliesPage } from './pages/AnomaliesPage';
import { AuthPage } from './pages/AuthPage';
import { BudgetsPage } from './pages/BudgetsPage';
import { ForecastPage } from './pages/ForecastPage';
import { OverviewPage } from './pages/OverviewPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { UploadPage } from './pages/UploadPage';
import type { DashboardSummary, PageRoute } from './types';

export default function App() {
  const { user, loading } = useAuth();
  const [route, setRoute] = useState<PageRoute>('overview');
  const [openAnomalies, setOpenAnomalies] = useState(0);
  const [lowConfCount, setLowConfCount] = useState(0);

  const refreshCounts = useCallback(async () => {
    if (!user) return;
    try {
      const s = await apiRequest<DashboardSummary>('/api/dashboard/summary');
      setOpenAnomalies(s.open_anomalies_count);
      setLowConfCount(s.low_confidence_count);
    } catch {
      // Ignore silent badge refresh failures
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      refreshCounts();
    }
  }, [user, refreshCounts]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ivory text-charcoal">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-[3px] border-ivory-border border-t-terracotta" />
          <p className="mt-4 font-display text-lg font-medium text-charcoal-muted">
            Loading Artha…
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  const handleCountsChange = (anomalies: number, lowConf: number) => {
    setOpenAnomalies(anomalies);
    setLowConfCount(lowConf);
  };

  return (
    <Layout
      route={route}
      onNavigate={setRoute}
      openAnomaliesCount={openAnomalies}
      lowConfidenceCount={lowConfCount}
    >
      {route === 'overview' && (
        <OverviewPage onNavigate={setRoute} onCountsChange={handleCountsChange} />
      )}
      {route === 'transactions' && <TransactionsPage onDataMutated={refreshCounts} />}
      {route === 'upload' && <UploadPage onDataMutated={refreshCounts} />}
      {route === 'forecast' && <ForecastPage onDataMutated={refreshCounts} />}
      {route === 'anomalies' && <AnomaliesPage onDataMutated={refreshCounts} />}
      {route === 'budgets' && <BudgetsPage />}
    </Layout>
  );
}
