from datetime import date, datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field


# ---------- Auth ----------
class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=6, max_length=128)
    monthly_income: float = Field(default=65000.0, ge=0)
    savings_goal: float = Field(default=20000.0, ge=0)


class LoginRequest(BaseModel):
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=1, max_length=128)


class UserProfileUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    monthly_income: Optional[float] = Field(default=None, ge=0)
    savings_goal: Optional[float] = Field(default=None, ge=0)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    email: str
    monthly_income: float
    savings_goal: float
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---------- Transactions ----------
class TransactionCreate(BaseModel):
    tx_date: date
    raw_narration: str = Field(min_length=2, max_length=500)
    amount: float = Field(gt=0)
    tx_type: Literal["debit", "credit"] = "debit"
    category: Optional[str] = None
    notes: Optional[str] = None


class TransactionUpdate(BaseModel):
    tx_date: Optional[date] = None
    raw_narration: Optional[str] = Field(default=None, min_length=2, max_length=500)
    amount: Optional[float] = Field(default=None, gt=0)
    tx_type: Optional[Literal["debit", "credit"]] = None
    category: Optional[str] = None
    user_confirmed: Optional[bool] = None
    notes: Optional[str] = None


class TransactionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    tx_date: date
    raw_narration: str
    cleaned_narration: str
    amount: float
    tx_type: str
    category: str
    predicted_category: Optional[str]
    confidence: float
    needs_confirmation: bool
    user_confirmed: bool
    is_anomaly: bool
    anomaly_score: Optional[float]
    notes: Optional[str]
    created_at: datetime


class TransactionListResponse(BaseModel):
    items: list[TransactionOut]
    total: int
    page: int
    page_size: int


# ---------- Upload ----------
class UploadPreviewRow(BaseModel):
    tx_date: str
    raw_narration: str
    cleaned_narration: str
    amount: float
    tx_type: str
    category: str
    confidence: float
    needs_confirmation: bool
    is_anomaly: bool


class UploadResultResponse(BaseModel):
    batch_id: int
    filename: str
    rows_total: int
    rows_inserted: int
    rows_skipped: int
    low_confidence_count: int
    anomalies_detected: int
    preview: list[UploadPreviewRow]


class UploadBatchOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    filename: str
    rows_total: int
    rows_inserted: int
    rows_skipped: int
    low_confidence_count: int
    anomalies_detected: int
    created_at: datetime


# ---------- Anomalies ----------
class AnomalyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    transaction_id: int
    tx_date: date
    category: str
    amount: float
    expected_amount: float
    z_score: float
    iso_score: float
    trigger_reason: str
    severity: str
    status: str
    raw_narration: Optional[str] = None
    cleaned_narration: Optional[str] = None
    created_at: datetime


class AnomalyStatusUpdate(BaseModel):
    status: Literal["open", "confirmed", "dismissed"]


# ---------- Forecast & Metrics ----------
class ForecastCategoryOut(BaseModel):
    category: str
    predicted_spend: float
    baseline_spend: float
    lower_bound: float
    upper_bound: float
    budget_limit: Optional[float] = None
    model_used: str


class ForecastSeriesPoint(BaseModel):
    date: str
    predicted: float
    lower: float
    upper: float


class ModelMetricOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    run_type: str
    model_name: str
    mae: Optional[float]
    rmse: Optional[float]
    mape: Optional[float]
    r2_score: Optional[float]
    macro_f1: Optional[float]
    precision_score: Optional[float]
    sample_count: int
    is_active: bool
    trained_at: datetime


class ForecastResponse(BaseModel):
    horizon_days: int
    total_predicted_spend: float
    total_baseline_spend: float
    projected_savings_surplus: float
    monthly_income: float
    cold_start_warning: bool
    history_days: int
    generated_at: Optional[datetime]
    categories: list[ForecastCategoryOut]
    daily_series: list[ForecastSeriesPoint]
    benchmarks: list[ModelMetricOut]
    nlp_metric: Optional[ModelMetricOut]


# ---------- Budgets ----------
class BudgetItemOut(BaseModel):
    category: str
    monthly_limit: float
    current_month_spend: float
    predicted_30d_spend: float
    utilization_pct: float
    projected_pct: float


class BudgetUpdateItem(BaseModel):
    category: str
    monthly_limit: float = Field(ge=0)


class BudgetBulkUpdate(BaseModel):
    items: list[BudgetUpdateItem]
    monthly_income: Optional[float] = Field(default=None, ge=0)
    savings_goal: Optional[float] = Field(default=None, ge=0)


# ---------- Dashboard ----------
class DashboardSummary(BaseModel):
    total_transactions: int
    history_days: int
    current_month_spend: float
    prev_month_spend: float
    spend_change_pct: float
    current_month_income: float
    predicted_30d_spend: float
    projected_savings: float
    savings_goal: float
    open_anomalies_count: int
    low_confidence_count: int
    nlp_macro_f1: Optional[float]
    xgboost_r2: Optional[float]
    cold_start_warning: bool
    last_trained_at: Optional[datetime]


class MonthlyTrendPoint(BaseModel):
    month: str
    actual: float
    income: float
    forecast: Optional[float] = None


class CategoryBreakdownItem(BaseModel):
    category: str
    amount: float
    share_pct: float
    predicted_30d: float
    tx_count: int
