from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import BudgetGoal, ForecastSnapshot, ModelMetric, Transaction, User
from app.schemas import (
    ForecastCategoryOut,
    ForecastResponse,
    ForecastSeriesPoint,
    ModelMetricOut,
)
from app.security import get_current_user
from app.services.pipeline import load_user_transactions_df, retrain_and_forecast
from app.ml.forecaster import generate_forecasts_and_metrics

router = APIRouter(prefix="/api/forecast", tags=["Forecasting & Models"])


@router.get("", response_model=ForecastResponse)
def get_forecast(
    horizon: int = Query(default=30, ge=7, le=30),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    allowed = 7 if horizon <= 7 else (14 if horizon <= 14 else 30)

    snapshots = (
        db.query(ForecastSnapshot)
        .filter(
            ForecastSnapshot.user_id == current_user.id,
            ForecastSnapshot.horizon_days == allowed,
        )
        .order_by(ForecastSnapshot.predicted_spend.desc())
        .all()
    )

    budgets = {
        b.category: float(b.monthly_limit)
        for b in db.query(BudgetGoal).filter(BudgetGoal.user_id == current_user.id).all()
    }

    min_d = db.query(func.min(Transaction.tx_date)).filter(Transaction.user_id == current_user.id).scalar()
    max_d = db.query(func.max(Transaction.tx_date)).filter(Transaction.user_id == current_user.id).scalar()
    history_days = (max_d - min_d).days + 1 if min_d and max_d else 0

    categories = [
        ForecastCategoryOut(
            category=s.category,
            predicted_spend=round(float(s.predicted_spend), 2),
            baseline_spend=round(float(s.baseline_spend), 2),
            lower_bound=round(float(s.lower_bound), 2),
            upper_bound=round(float(s.upper_bound), 2),
            budget_limit=round(budgets.get(s.category, 0.0) * (allowed / 30.0), 2) if s.category in budgets else None,
            model_used=s.model_used,
        )
        for s in snapshots
    ]

    total_pred = sum(c.predicted_spend for c in categories)
    total_base = sum(c.baseline_spend for c in categories)
    scaled_income = float(current_user.monthly_income) * (allowed / 30.0)

    benchmarks = (
        db.query(ModelMetric)
        .filter(ModelMetric.user_id == current_user.id, ModelMetric.run_type == "forecast")
        .order_by(ModelMetric.mae.asc())
        .all()
    )
    nlp_metric = (
        db.query(ModelMetric)
        .filter(ModelMetric.user_id == current_user.id, ModelMetric.run_type == "nlp")
        .order_by(ModelMetric.trained_at.desc())
        .first()
    )

    # Lightweight daily series preview from recent transactions + horizon scaling
    tx_df = load_user_transactions_df(db, current_user.id)
    daily_series: list[ForecastSeriesPoint] = []
    if not tx_df.empty and allowed in (7, 14, 30):
        res = generate_forecasts_and_metrics(tx_df, horizons=(allowed,), include_benchmarks=False)
        daily_series = [ForecastSeriesPoint(**pt) for pt in res["daily_series"][:allowed]]

    return ForecastResponse(
        horizon_days=allowed,
        total_predicted_spend=round(total_pred, 2),
        total_baseline_spend=round(total_base, 2),
        projected_savings_surplus=round(scaled_income - total_pred, 2),
        monthly_income=round(scaled_income, 2),
        cold_start_warning=history_days < 45,
        history_days=history_days,
        generated_at=snapshots[0].generated_at if snapshots else None,
        categories=categories,
        daily_series=daily_series,
        benchmarks=[ModelMetricOut.model_validate(b) for b in benchmarks],
        nlp_metric=ModelMetricOut.model_validate(nlp_metric) if nlp_metric else None,
    )


@router.post("/retrain")
def trigger_retrain(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    summary = retrain_and_forecast(db, current_user.id, retrain_nlp=True)
    return {
        "status": "ok",
        "message": "NLP categorizer, Anomaly Guard, and XGBoost forecasters retrained successfully.",
        **summary,
    }
