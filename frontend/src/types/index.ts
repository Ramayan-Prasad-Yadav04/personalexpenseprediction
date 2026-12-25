export interface User {
  id: number;
  name: string;
  email: string;
  monthly_income: number;
  savings_goal: number;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface Transaction {
  id: number;
  tx_date: string;
  raw_narration: string;
  cleaned_narration: string;
  amount: number;
  tx_type: 'debit' | 'credit';
  category: string;
  predicted_category: string | null;
  confidence: number;
  needs_confirmation: boolean;
  user_confirmed: boolean;
  is_anomaly: boolean;
  anomaly_score: number | null;
  notes: string | null;
  created_at: string;
}

export interface TransactionListResponse {
  items: Transaction[];
  total: number;
  page: number;
  page_size: number;
}

export interface DashboardSummary {
  total_transactions: number;
  history_days: number;
  current_month_spend: number;
  prev_month_spend: number;
  spend_change_pct: number;
  current_month_income: number;
  predicted_30d_spend: number;
  projected_savings: number;
  savings_goal: number;
  open_anomalies_count: number;
  low_confidence_count: number;
  nlp_macro_f1: number | null;
  xgboost_r2: number | null;
  cold_start_warning: boolean;
  last_trained_at: string | null;
}

export interface MonthlyTrendPoint {
  month: string;
  actual: number;
  income: number;
  forecast: number | null;
}

export interface CategoryBreakdownItem {
  category: string;
  amount: number;
  share_pct: number;
  predicted_30d: number;
  tx_count: number;
}

export interface UploadPreviewRow {
  tx_date: string;
  raw_narration: string;
  cleaned_narration: string;
  amount: number;
  tx_type: string;
  category: string;
  confidence: number;
  needs_confirmation: boolean;
  is_anomaly: boolean;
}

export interface UploadResult {
  batch_id: number;
  filename: string;
  rows_total: number;
  rows_inserted: number;
  rows_skipped: number;
  low_confidence_count: number;
  anomalies_detected: number;
  preview: UploadPreviewRow[];
}

export interface UploadBatch {
  id: number;
  filename: string;
  rows_total: number;
  rows_inserted: number;
  rows_skipped: number;
  low_confidence_count: number;
  anomalies_detected: number;
  created_at: string;
}

export interface ForecastCategory {
  category: string;
  predicted_spend: number;
  baseline_spend: number;
  lower_bound: number;
  upper_bound: number;
  budget_limit: number | null;
  model_used: string;
}

export interface ForecastSeriesPoint {
  date: string;
  predicted: number;
  lower: number;
  upper: number;
}

export interface ModelMetric {
  id: number;
  run_type: 'forecast' | 'nlp';
  model_name: string;
  mae: number | null;
  rmse: number | null;
  mape: number | null;
  r2_score: number | null;
  macro_f1: number | null;
  precision_score: number | null;
  sample_count: number;
  is_active: boolean;
  trained_at: string;
}

export interface ForecastResponse {
  horizon_days: number;
  total_predicted_spend: number;
  total_baseline_spend: number;
  projected_savings_surplus: number;
  monthly_income: number;
  cold_start_warning: boolean;
  history_days: number;
  generated_at: string | null;
  categories: ForecastCategory[];
  daily_series: ForecastSeriesPoint[];
  benchmarks: ModelMetric[];
  nlp_metric: ModelMetric | null;
}

export interface AnomalyAlert {
  id: number;
  transaction_id: number;
  tx_date: string;
  category: string;
  amount: number;
  expected_amount: number;
  z_score: number;
  iso_score: number;
  trigger_reason: string;
  severity: 'low' | 'medium' | 'high';
  status: 'open' | 'confirmed' | 'dismissed';
  raw_narration: string | null;
  cleaned_narration: string | null;
  created_at: string;
}

export interface BudgetItem {
  category: string;
  monthly_limit: number;
  current_month_spend: number;
  predicted_30d_spend: number;
  utilization_pct: number;
  projected_pct: number;
}

export type PageRoute =
  | 'overview'
  | 'transactions'
  | 'upload'
  | 'forecast'
  | 'anomalies'
  | 'budgets';
